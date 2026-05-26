/*
*  Power BI Visual CLI
*
*  Copyright (c) Microsoft Corporation
*  All rights reserved.
*  MIT License
*/
"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import { dataViewWildcard } from "powerbi-visuals-utils-dataviewutils";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;
import DrillType = powerbi.DrillType;

import { VisualFormattingSettingsModel } from "./settings";
import { parseDataView, getDemoTableViewModel, TableColumnMeta, TableRowModel, TableViewModel } from "./tableDataParser";
import { PaginationController } from "./paginationController";
import { applyCellStyleToElement, readColumnCellFormattings, TableCellStyle, CELL_OBJECT_NAME } from "./cellFormatting";

export class Visual implements IVisual {
    private readonly host: IVisualHost;
    private readonly events: IVisualEventService;
    private readonly target: HTMLElement;
    private readonly formattingSettingsService: FormattingSettingsService;
    private readonly selectionManager: ISelectionManager;
    private readonly pagination: PaginationController;

    private formattingSettings!: VisualFormattingSettingsModel;
    private tableRoot: HTMLElement;
    private messageEl: HTMLElement;
    private pageIndicatorEl: HTMLElement;
    private tableEl: HTMLTableElement; 
    private tbodyEl: HTMLTableSectionElement;
    private theadEl: HTMLTableSectionElement;

    private viewModel: TableViewModel = {
        headers: [],
        columnIsMeasure: [],
        columnMeta: [],
        rows: [],
        hasData: false
    };
    private originalRows: TableRowModel[] = [];
    private dataFingerprint = "";
    private columnCellFormattings: Map<string, TableCellStyle> = new Map();
    private currentDataView: powerbi.DataView | null = null;
    private selectedSelectionId: ISelectionId | null = null;
    private isHoverPaused = false;

    // Column resize state
    private columnWidths: number[] = [];
    private columnHidden: boolean[] = [];
    private isResizing = false;
    private resizeStartX = 0;
    private resizeStartWidth = 0;
    private resizeColIndex = -1;
    private resizeGhost: HTMLElement | null = null;
    private onMouseMoveHandler: (e: MouseEvent) => void;
    private onMouseUpHandler: () => void;

    // Sort state - multi-column sort support
    private sortOrder: Array<{colIndex: number; ascending: boolean}> = [];

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.events = options.host.eventService;
        this.formattingSettingsService = new FormattingSettingsService();
        this.selectionManager = this.host.createSelectionManager();
        this.target = options.element;
        this.pagination = new PaginationController();

        this.target.classList.add("scrollingVisual");

        this.messageEl = document.createElement("div");
        this.messageEl.className = "sv-message";
        this.target.appendChild(this.messageEl);

        this.pageIndicatorEl = document.createElement("div");
        this.pageIndicatorEl.className = "sv-page-indicator";
        this.target.appendChild(this.pageIndicatorEl);

        this.tableRoot = document.createElement("div");
        this.tableRoot.className = "sv-table-wrap";
        this.target.appendChild(this.tableRoot);

        this.tableEl = document.createElement("table");
        this.tableEl.className = "sv-table";
        this.theadEl = document.createElement("thead");
        this.tbodyEl = document.createElement("tbody");
        this.tableEl.appendChild(this.theadEl);
        this.tableEl.appendChild(this.tbodyEl);
        this.tableRoot.appendChild(this.tableEl);

        this.pagination.setPageChangeHandler((pageIndex) => {
            this.renderCurrentPage(pageIndex);
        });

        this.tableRoot.addEventListener("mouseenter", () => this.onTableHover(true));
        this.tableRoot.addEventListener("mouseleave", () => this.onTableHover(false));

        // Global mouse events for column resize (bind to document for reliable capture)
        this.onMouseMoveHandler = (e: MouseEvent) => this.onResizeMove(e);
        this.onMouseUpHandler = () => this.onResizeEnd();
        document.addEventListener("mousemove", this.onMouseMoveHandler);
        document.addEventListener("mouseup", this.onMouseUpHandler);
    }

    public update(options: VisualUpdateOptions): void {
        this.events.renderingStarted(options);

        try {
            const dataView = options.dataViews?.[0];
            this.currentDataView = dataView ?? null;
            this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(
                VisualFormattingSettingsModel,
                dataView
            );

            const parsed = parseDataView(dataView, this.host);
            const hasFieldBinding =
                (dataView?.table?.columns?.length ?? 0) > 0 ||
                (dataView?.matrix?.rows?.root?.children?.length ?? 0) > 0;
            this.viewModel = hasFieldBinding ? parsed : getDemoTableViewModel();

            const fingerprint = this.buildFingerprint(dataView, this.viewModel);
            const dataChanged = fingerprint !== this.dataFingerprint;
            this.dataFingerprint = fingerprint;

            // Reset sort state on data change
            if (dataChanged) {
                this.sortOrder = [];
                this.originalRows = this.viewModel.rows.slice();
            }

            // Read column-level static cell formattings from dataView metadata columns
            this.columnCellFormattings = readColumnCellFormattings(
                dataView,
                dataView?.metadata?.columns
            );

            // Debug: Check column objects for cell formatting
            if (dataView?.metadata?.columns) {
                dataView.metadata.columns.forEach((col, i) => {
                    const colAny = col as any;
                    if (colAny.objects?.cell) {
                        console.log(`[cellFormatting] FOUND cell formatting on col[${i}] "${col.queryName}":`, JSON.stringify(colAny.objects.cell));
                    }
                });
            }

            this.applyLayout(options);
            this.configurePagination(dataChanged);
            this.renderCurrentPage(this.pagination.getCurrentPage());
            this.updateDrillState(dataView);

            this.events.renderingFinished(options);
        } catch (error) {
            console.error("Visual update error", error);
            this.events.renderingFailed(options, String(error));
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        const model = this.formattingSettingsService.buildFormattingModel(this.formattingSettings);

        // 使用一个统一的格式组，所有字段共享同一套条件格式控件。
        // selector: InstancesAndTotals 让 Power BI 自动为每个字段创建一个实例，
        // 并显示"将设置运用于"下拉选择框，与原生的 Power BI 表行为完全一致。
        const slices: powerbi.visuals.FormattingSlice[] = [
            this.createConditionalSlice("fontColor", "字体颜色", "ColorPicker"),
            this.createConditionalSlice("background", "背景色", "ColorPicker")
        ];

        const cellGroup: powerbi.visuals.FormattingGroup = {
            displayName: "",
            uid: "cell_group",
            slices: slices
        };

        // Find the cell card and replace its structure with the single group
        const cellCardIndex = model.cards.findIndex(
            (c: any) => c.uid && typeof c.uid === "string" && c.uid.startsWith("cell")
        );
        if (cellCardIndex >= 0) {
            (model.cards[cellCardIndex] as any).groups = [cellGroup];
            (model.cards[cellCardIndex] as any).slices = [];
        }

        return model;
    }

    private createConditionalSlice(
        propertyName: string,
        displayName: string,
        componentType: string
    ): any {
        return {
            uid: `cell_${propertyName}`,
            displayName: displayName,
            control: {
                type: componentType,
                properties: {
                    descriptor: {
                        objectName: "cell",
                        propertyName: propertyName,
                        selector: dataViewWildcard.createDataViewWildcardSelector(
                            dataViewWildcard.DataViewWildcardMatchingOption.InstancesAndTotals
                        ),
                        instanceKind: powerbi.VisualEnumerationInstanceKinds.ConstantOrRule
                    },
                    value: { value: "" }
                }
            }
        };
    }

    private buildFingerprint(dataView: powerbi.DataView | undefined, model: TableViewModel): string {
        const columnOrder =
            dataView?.metadata?.columns
                ?.map((c) => {
                    const col = c as powerbi.DataViewMetadataColumn & { rolesIndex?: Record<string, number[]> };
                    const ri = col.rolesIndex;
                    if (ri?.values?.length) {
                        return `v${ri.values[0]}:${c.queryName ?? c.displayName}`;
                    }
                    if (ri?.columns?.length) {
                        return `c${ri.columns[0]}:${c.queryName ?? c.displayName}`;
                    }
                    return `${c.index ?? ""}:${c.queryName ?? c.displayName}`;
                })
                .join(",") ?? "";
        const formats =
            dataView?.table?.columns?.map((c) => c.format ?? "").join(",") ??
            dataView?.matrix?.valueSources?.map((c) => c.format ?? "").join(",") ??
            "";
        return `${model.headers.join("|")}#${model.rows.length}#${columnOrder}#${formats}`;
    }

    private applyLayout(_options: VisualUpdateOptions): void {
        const grid = this.formattingSettings.gridCard;
        const header = this.formattingSettings.headerCard;
        const columns = this.formattingSettings.columnsCard;
        const values = this.formattingSettings.valuesCard;
        const pagination = this.formattingSettings.paginationCard;

        const rowHeight = grid.rowHeight.value ?? 32;
        const cellPadding = grid.cellPadding.value ?? 8;
        const borderColor = grid.borderColor.value?.value || "#cccccc";
        const horizontalGridLineWidth = grid.horizontalGridLineWidth.value ?? 1;
        const verticalGridLineWidth = grid.verticalGridLineWidth.value ?? 1;
        const showHorizontalGridLines = grid.showHorizontalGridLines.value !== false;
        const showVerticalGridLines = grid.showVerticalGridLines.value !== false;

        this.tableRoot.style.setProperty("--sv-row-height", `${rowHeight}px`);
        this.tableRoot.style.setProperty("--sv-cell-padding", `${cellPadding}px`);
        this.tableRoot.style.setProperty("--sv-border-color", borderColor);
        this.tableRoot.style.setProperty("--sv-horizontal-grid-line-width", `${horizontalGridLineWidth}px`);
        this.tableRoot.style.setProperty("--sv-vertical-grid-line-width", `${verticalGridLineWidth}px`);
        this.tableRoot.style.setProperty("--sv-zebra-color", grid.zebraColor.value?.value || "#f7f7f7");

        this.tableEl.classList.toggle("sv-zebra", grid.zebra.value ?? true);
        this.tableEl.classList.toggle("sv-no-horizontal-grid-lines", !showHorizontalGridLines);
        this.tableEl.classList.toggle("sv-no-vertical-grid-lines", !showVerticalGridLines);

        this.applyTextStyleVars("header", header.fontFamily.value, header.fontSize.value, header.fontColor.value?.value, header.background.value?.value, header.textAlign.value, header.bold.value);
        this.applyTextStyleVars("columns", columns.fontFamily.value, columns.fontSize.value, columns.fontColor.value?.value, columns.background.value?.value, columns.textAlign.value, columns.bold.value);

        const valuesBg = values.background.value?.value;
        this.applyTextStyleVars(
            "values",
            values.fontFamily.value,
            values.fontSize.value,
            values.fontColor.value?.value,
            valuesBg && valuesBg.length > 0 ? valuesBg : "transparent",
            values.textAlign.value,
            values.bold.value
        );

        const pageFont = pagination.fontFamily.value || "Segoe UI";
        const pageSize = pagination.fontSize.value ?? 11;
        this.pageIndicatorEl.style.fontFamily = this.cssFontFamily(pageFont);
        this.pageIndicatorEl.style.fontSize = `${pageSize}px`;
        this.messageEl.style.fontFamily = this.cssFontFamily(columns.fontFamily.value || "Segoe UI");
        this.messageEl.style.fontSize = `${columns.fontSize.value ?? 12}px`;

        this.theadEl.style.display = header.show.value !== false ? "" : "none";
        this.tableEl.classList.toggle("sv-header-bold", header.bold.value === true);
        this.tableEl.classList.toggle("sv-columns-bold", columns.bold.value === true);
        this.tableEl.classList.toggle("sv-values-bold", values.bold.value === true);
        
        // Apply word wrap settings
        this.tableEl.classList.toggle("sv-columns-word-wrap", columns.wordWrap.value === true);
        this.tableEl.classList.toggle("sv-values-word-wrap", values.wordWrap.value === true);
    }

    private applyTextStyleVars(
        prefix: string,
        fontFamily: string | undefined,
        fontSize: number | undefined,
        color: string | undefined,
        background: string | undefined,
        textAlign: string | undefined,
        bold: boolean | undefined
    ): void {
        const family = fontFamily && fontFamily.length > 0 ? fontFamily : "Segoe UI";
        this.tableRoot.style.setProperty(`--sv-${prefix}-font-family`, this.cssFontFamily(family));
        this.tableRoot.style.setProperty(`--sv-${prefix}-font-size`, `${fontSize ?? 12}px`);
        if (color) {
            this.tableRoot.style.setProperty(`--sv-${prefix}-color`, color);
        }
        if (background) {
            this.tableRoot.style.setProperty(`--sv-${prefix}-bg`, background);
        }
        this.tableRoot.style.setProperty(`--sv-${prefix}-align`, this.normalizeTextAlign(textAlign));
        if (bold === true) {
            this.tableRoot.style.setProperty(`--sv-${prefix}-weight`, "700");
        } else {
            this.tableRoot.style.setProperty(`--sv-${prefix}-weight`, "400");
        }
    }

    private cssFontFamily(font: string): string {
        const trimmed = font.trim();
        if (trimmed.includes(",") || trimmed.startsWith("\"") || trimmed.startsWith("'")) {
            return trimmed;
        }
        return `"${trimmed}", "Segoe UI", sans-serif`;
    }

    private normalizeTextAlign(align: string | undefined): string {
        if (align === "center" || align === "right" || align === "left") {
            return align;
        }
        return "left";
    }

    private configurePagination(resetToFirst: boolean): void {
        const pagination = this.formattingSettings.paginationCard;
        const rowsPerPage = Math.max(1, this.formattingSettings.gridCard.rowsPerPage.value ?? 10);
        const pageCount = Math.max(1, Math.ceil(this.viewModel.rows.length / rowsPerPage));

        this.pagination.stop();
        this.pagination.configure(
            pagination.enabled.value !== false,
            pagination.intervalMs.value ?? 3000,
            pagination.loop.value !== false
        );
        this.pagination.setPageCount(pageCount, resetToFirst);
        this.pagination.start();
    }

    private onTableHover(inside: boolean): void {
        const pauseOnHover = this.formattingSettings?.paginationCard?.pauseOnHover?.value !== false;
        if (!pauseOnHover) {
            return;
        }
        this.isHoverPaused = inside;
        this.pagination.setPaused(inside);
    }

    private renderCurrentPage(pageIndex: number): void {
        const rowsPerPage = Math.max(1, this.formattingSettings.gridCard.rowsPerPage.value ?? 10);
        const pageCount = Math.max(1, Math.ceil(this.viewModel.rows.length / rowsPerPage));
        const safePage = Math.max(0, Math.min(pageIndex, pageCount - 1));

        const start = safePage * rowsPerPage;
        const pageRows = this.viewModel.rows.slice(start, start + rowsPerPage);

        this.renderHeader();
        this.renderBody(pageRows);
        this.updatePageIndicator(safePage + 1, pageCount);
        this.updateEmptyMessage();
    }

    private clearElement(el: HTMLElement): void {
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
    }

    private renderHeader(): void {
        this.clearElement(this.theadEl);
        const tr = document.createElement("tr");
        const colCount = this.viewModel.headers.length;

        // Initialize column widths and hidden state if needed
        if (this.columnWidths.length !== colCount) {
            this.columnWidths = new Array(colCount).fill(0);
        }
        if (this.columnHidden.length !== colCount) {
            this.columnHidden = new Array(colCount).fill(false);
        }

        this.viewModel.headers.forEach((header, i) => {
            const th = document.createElement("th");
            th.textContent = header;
            th.dataset.colIndex = String(i);

            // Apply saved column width or hidden state
            if (this.columnHidden[i]) {
                th.classList.add("sv-col-hidden");
            } else if (this.columnWidths[i] > 0) {
                th.style.width = `${this.columnWidths[i]}px`;
                th.style.minWidth = `${this.columnWidths[i]}px`;
            }

            // Add sort indicator
            const sortSpan = document.createElement("span");
            sortSpan.className = "sv-sort-indicator";
            const sortIdx = this.sortOrder.findIndex(s => s.colIndex === i);
            if (sortIdx >= 0) {
                const s = this.sortOrder[sortIdx];
                const dir = s.ascending ? "▲" : "▼";
                const priority = this.sortOrder.length > 1 ? `${sortIdx + 1}` : "";
                sortSpan.textContent = ` ${priority}${dir}`;
                sortSpan.classList.add("sv-sort-active");
            } else {
                sortSpan.textContent = " ▲▼";
            }
            th.appendChild(sortSpan);

            // Add click handler for sorting (only on th, not on resize handle)
            th.addEventListener("click", (e) => {
                // Ignore clicks on resize handle
                const target = e.target as HTMLElement;
                if (target.classList.contains("sv-resize-handle")) {
                    return;
                }
                this.onSortClick(i, e.shiftKey);
            });

            // Add resize handle for every column
            const handle = document.createElement("span");
            handle.className = "sv-resize-handle";
            handle.dataset.colIndex = String(i);
            handle.addEventListener("mousedown", (e) => {
                this.onResizeStart(e, i);
                e.stopPropagation();
            });
            th.appendChild(handle);

            tr.appendChild(th);
        });
        this.theadEl.appendChild(tr);
    }

    private renderBody(pageRows: TableRowModel[]): void {
        const selectionCard = this.formattingSettings.selectionCard;
        const showSelected = selectionCard.showSelectedRow.value !== false;
        const selectedColor = selectionCard.selectedColor.value?.value || "#cce5ff";

        this.clearElement(this.tbodyEl);

        for (const row of pageRows) {
            const tr = document.createElement("tr");
            tr.className = "sv-row";

            const isSelected =
                showSelected &&
                row.selectionId &&
                this.selectedSelectionId &&
                row.selectionId.equals(this.selectedSelectionId);

            if (isSelected) {
                tr.classList.add("sv-row-selected");
                tr.style.backgroundColor = selectedColor;
            }

            row.cells.forEach((cell, colIndex) => {
                const td = document.createElement("td");
                td.textContent = cell;
                td.title = cell;
                const isMeasure = this.viewModel.columnIsMeasure[colIndex] === true;
                td.classList.add(isMeasure ? "sv-cell-value" : "sv-cell-column");
                
                // Apply grid line styles
                td.style.borderTopWidth = `${this.formattingSettings.gridCard.horizontalGridLineWidth.value ?? 1}px`;
                td.style.borderBottomWidth = `${this.formattingSettings.gridCard.horizontalGridLineWidth.value ?? 1}px`;
                td.style.borderLeftWidth = `${this.formattingSettings.gridCard.verticalGridLineWidth.value ?? 1}px`;
                td.style.borderRightWidth = `${this.formattingSettings.gridCard.verticalGridLineWidth.value ?? 1}px`;
                
                // Apply column width or hidden state
                if (this.columnHidden[colIndex]) {
                    td.classList.add("sv-col-hidden");
                } else if (this.columnWidths[colIndex] > 0) {
                    td.style.width = `${this.columnWidths[colIndex]}px`;
                    td.style.minWidth = `${this.columnWidths[colIndex]}px`;
                }
                
                // Apply cell formatting
                if (!isSelected) {
                    const colMeta = this.viewModel.columnMeta[colIndex];
                    
                    // 1. Apply column-level static formatting (from metadata.columns objects)
                    if (colMeta) {
                        const columnStyle = this.columnCellFormattings.get(colMeta.queryName);
                        if (columnStyle) {
                            if (columnStyle.fontColor) {
                                td.style.color = columnStyle.fontColor;
                            }
                            if (columnStyle.background) {
                                td.style.backgroundColor = columnStyle.background;
                            }
                        }
                    }
                    
                    // 2. Overlay row-level conditional formatting (from row.objects via parseCellStyles)
                    //    This takes priority over static column formatting
                    if (row.cellStyles?.[colIndex]) {
                        applyCellStyleToElement(td, row.cellStyles[colIndex]);
                    }
                }
                tr.appendChild(td);
            });

            if (row.selectionId) {
                tr.addEventListener("click", (ev) => {
                    void this.onRowClick(row.selectionId as ISelectionId, ev.ctrlKey || ev.metaKey);
                });
                tr.addEventListener("dblclick", (ev) => {
                    ev.preventDefault();
                    void this.onRowDrill(row.selectionId as ISelectionId);
                });
            }

            this.tbodyEl.appendChild(tr);
        }
    }

    private async onRowClick(selectionId: ISelectionId, multiSelect: boolean): Promise<void> {
        await this.selectionManager.select(selectionId, multiSelect);
        this.selectedSelectionId = selectionId;
        this.renderCurrentPage(this.pagination.getCurrentPage());
    }

    private async onRowDrill(selectionId: ISelectionId): Promise<void> {
        await this.selectionManager.select(selectionId, false);
        this.selectedSelectionId = selectionId;
        this.host.drill({
            roleName: "columns",
            drillType: DrillType.Down
        });
    }

    private updatePageIndicator(current: number, total: number): void {
        const enabled = this.formattingSettings.paginationCard.enabled.value !== false;
        if (!enabled || total <= 1) {
            this.pageIndicatorEl.textContent = "";
            this.pageIndicatorEl.style.display = "none";
            return;
        }
        this.pageIndicatorEl.style.display = "";
        const paused = this.isHoverPaused ? " · 已暂停" : "";
        this.pageIndicatorEl.textContent = `${current} / ${total}${paused}`;
    }

    private updateEmptyMessage(): void {
        if (this.viewModel.rows.length === 0) {
            this.messageEl.textContent = "请将字段拖入「列」或「值」";
            this.messageEl.style.display = "";
            this.tableRoot.style.display = "none";
        } else {
            this.messageEl.style.display = "none";
            this.tableRoot.style.display = "";
        }
    }

    private updateDrillState(dataView: powerbi.DataView | undefined): void {
        const drillable = dataView?.metadata?.dataRoles?.drillableRoles?.columns;
        const canDrill = Array.isArray(drillable) && drillable.length > 0;
        try {
            this.host.setCanDrill(canDrill);
        } catch {
            // setCanDrill may not exist on all hosts
        }
    }

    // ===== Column resize handlers =====

    private onResizeStart(e: MouseEvent, colIndex: number): void {
        e.preventDefault();
        e.stopPropagation();

        this.isResizing = true;
        this.resizeColIndex = colIndex;
        this.resizeStartX = e.clientX;

        const ths = this.theadEl.querySelectorAll("th");
        const th = ths[colIndex] as HTMLElement;
        this.resizeStartWidth = th.offsetWidth;

        // Create ghost overlay
        this.resizeGhost = document.createElement("div");
        this.resizeGhost.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            z-index: 10000; cursor: col-resize; background: transparent;
        `;
        document.body.appendChild(this.resizeGhost);

        // Add active class to handle
        const handle = th.querySelector(".sv-resize-handle");
        if (handle) handle.classList.add("sv-resize-active");

        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
    }

    private onResizeMove(e: MouseEvent): void {
        if (!this.isResizing || this.resizeColIndex < 0) {
            return;
        }

        const delta = e.clientX - this.resizeStartX;
        let newWidth = Math.max(0, this.resizeStartWidth + delta); // can be 0 to hide column

        const ths = this.theadEl.querySelectorAll("th");
        const colCount = ths.length;

        // Don't let column get too wide - respect other columns
        let totalOtherWidth = 0;
        for (let i = 0; i < colCount; i++) {
            if (i !== this.resizeColIndex) {
                totalOtherWidth += (ths[i] as HTMLElement).offsetWidth;
            }
        }
        const maxWidth = this.tableEl.offsetWidth - totalOtherWidth - (colCount * 2); // border allowance
        if (maxWidth > 0) {
            newWidth = Math.min(newWidth, maxWidth);
        }

        // Visual feedback: apply width to all cells in this column
        const cells = this.tableEl.querySelectorAll(`td:nth-child(${this.resizeColIndex + 1})`);
        
        if (newWidth <= 0) {
            // Hide column using CSS class (collapses to 0 width but keeps handle visible)
            this.columnHidden[this.resizeColIndex] = true;
            ths[this.resizeColIndex].classList.add("sv-col-hidden");
            cells.forEach((cell) => {
                (cell as HTMLElement).classList.add("sv-col-hidden");
            });
        } else {
            // Show and resize column
            this.columnHidden[this.resizeColIndex] = false;
            ths[this.resizeColIndex].classList.remove("sv-col-hidden");
            ths[this.resizeColIndex].style.width = `${newWidth}px`;
            ths[this.resizeColIndex].style.minWidth = `${newWidth}px`;
            cells.forEach((cell) => {
                (cell as HTMLElement).classList.remove("sv-col-hidden");
                (cell as HTMLElement).style.width = `${newWidth}px`;
                (cell as HTMLElement).style.minWidth = `${newWidth}px`;
            });
        }
    }

    private onResizeEnd(): void {
        if (!this.isResizing) {
            return;
        }

        // Save the final width
        const ths = this.theadEl.querySelectorAll("th");
        if (this.resizeColIndex >= 0 && this.resizeColIndex < ths.length) {
            const th = ths[this.resizeColIndex] as HTMLElement;
            this.columnWidths[this.resizeColIndex] = th.offsetWidth;
        }

        // Clean up ghost overlay
        if (this.resizeGhost && this.resizeGhost.parentNode) {
            this.resizeGhost.parentNode.removeChild(this.resizeGhost);
        }
        this.resizeGhost = null;

        // Remove active class from handle
        const handle = ths[this.resizeColIndex]?.querySelector(".sv-resize-handle");
        if (handle) handle.classList.remove("sv-resize-active");

        this.isResizing = false;
        this.resizeColIndex = -1;

        document.body.style.cursor = "";
        document.body.style.userSelect = "";
    }

    // ===== Sort handlers =====

    private compareValues(valA: string, valB: string, ascending: boolean): number {
        // Try numeric comparison
        const numA = parseFloat(valA.replace(/[^0-9.\-]/g, ""));
        const numB = parseFloat(valB.replace(/[^0-9.\-]/g, ""));
        if (!isNaN(numA) && !isNaN(numB)) {
            return ascending ? numA - numB : numB - numA;
        }
        // String comparison
        const cmp = valA.localeCompare(valB, undefined, { numeric: true });
        return ascending ? cmp : -cmp;
    }

    private onSortClick(colIndex: number, shiftKey: boolean): void {
        if (shiftKey && this.sortOrder.length > 0) {
            // Shift+click: add to multi-column sort
            const existing = this.sortOrder.findIndex(s => s.colIndex === colIndex);
            if (existing >= 0) {
                // Toggle direction for existing column in sort order
                this.sortOrder[existing].ascending = !this.sortOrder[existing].ascending;
            } else {
                // Add new column with ascending sort
                this.sortOrder.push({ colIndex, ascending: true });
            }
        } else {
            // Normal click: replace sort with single column
            const existing = this.sortOrder.find(s => s.colIndex === colIndex);
            if (existing && this.sortOrder.length === 1) {
                // Toggle direction
                existing.ascending = !existing.ascending;
            } else {
                this.sortOrder = [{ colIndex, ascending: true }];
            }
        }

        this.applySort();
        this.pagination.goToPage(0);
        this.renderCurrentPage(0);
    }

    private applySort(): void {
        if (this.sortOrder.length === 0) {
            // No sort - restore original order
            this.viewModel.rows = this.originalRows.slice();
            return;
        }

        // Create a copy of rows and sort by all columns in order
        const sorted = this.originalRows.slice().sort((a, b) => {
            for (const s of this.sortOrder) {
                const colIndex = s.colIndex;
                if (colIndex < 0 || colIndex >= a.cells.length) continue;
                const valA = a.cells[colIndex] ?? "";
                const valB = b.cells[colIndex] ?? "";
                const result = this.compareValues(valA, valB, s.ascending);
                if (result !== 0) return result;
            }
            return 0;
        });

        this.viewModel.rows = sorted;
    }
}
