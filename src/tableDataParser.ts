"use strict";

import powerbi from "powerbi-visuals-api";

import DataView = powerbi.DataView;
import DataViewTable = powerbi.DataViewTable;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import PrimitiveValue = powerbi.PrimitiveValue;
import ISelectionId = powerbi.visuals.ISelectionId;

import { parseMatrixAsFlatTable } from "./matrixToTable";
import { parseCellStyles, TableCellStyle } from "./cellFormatting";
import { formatDataValue } from "./valueFormat";
import { resolveTableColumnOrder } from "./columnOrder";

export interface TableColumnMeta {
    queryName: string;
    displayName: string;
    isMeasure: boolean;
}

export interface TableRowModel {
    cells: string[];
    /** 与 cells 同序，来自 DataView 行级 objects（条件格式等） */
    cellStyles: (TableCellStyle | undefined)[];
    selectionId: ISelectionId | null;
    globalIndex: number;
}

export interface TableViewModel {
    headers: string[];
    /** 与 headers 同序，标记度量列以便应用「值」格式 */
    columnIsMeasure: boolean[];
    columnMeta: TableColumnMeta[];
    rows: TableRowModel[];
    hasData: boolean;
}

function isMeasureColumn(column: DataViewMetadataColumn): boolean {
    return column.isMeasure === true || column.roles?.values === true;
}

export function parseTableDataView(
    dataView: DataView | undefined,
    createSelectionId: (table: DataViewTable, rowIndex: number) => ISelectionId,
    locale?: string
): TableViewModel {
    const empty: TableViewModel = { headers: [], columnIsMeasure: [], columnMeta: [], rows: [], hasData: false };

    if (!dataView?.table?.columns?.length) {
        return empty;
    }

    const table = dataView.table;
    const columnOrder = resolveTableColumnOrder(dataView, table);
    const orderedColumns = columnOrder.map((i) => table.columns[i]);

    const headers = orderedColumns.map((c) => c.displayName ?? c.queryName ?? "");
    const columnIsMeasure = orderedColumns.map((c) => isMeasureColumn(c));
    const columnMeta: TableColumnMeta[] = orderedColumns.map((c) => ({
        queryName: c.queryName ?? c.displayName ?? "",
        displayName: c.displayName ?? c.queryName ?? "",
        isMeasure: isMeasureColumn(c)
    }));
    const columnCount = table.columns.length;
    const tableRows = table.rows ?? [];

    const columnQueryNames = orderedColumns.map(c => c.queryName ?? c.displayName ?? "");

    const rows: TableRowModel[] = tableRows.map((row, rowIndex) => {
        const cells = columnOrder.map((sourceIdx, displayIdx) =>
            formatDataValue(row[sourceIdx], orderedColumns[displayIdx], locale)
        );
        // Pass columnQueryNames so parseCellStyles can look up by queryName keys
        const cellStylesBySource = parseCellStyles(row, columnCount, rowIndex, columnQueryNames);
        const cellStyles = columnOrder.map((sourceIdx) => cellStylesBySource[sourceIdx]);
        
        // Debug: log first row objects
        if (rowIndex === 0) {
            console.log(`[tableDataParser] Row 0, row.objects:`, row.objects ? JSON.stringify(row.objects) : "null/undefined");
            console.log(`[tableDataParser] Row 0, has row.objects:`, !!row.objects, "typeof:", typeof row.objects);
            console.log(`[tableDataParser] Row 0, cellStyles result:`, cellStylesBySource.map(s => s ? `fontColor=${s.fontColor ?? "none"}` : "none"));
            if (row.objects) {
                console.log(`[tableDataParser] Row 0 objects keys:`, Object.keys(row.objects).join(", "));
            }
        }
        let selectionId: ISelectionId | null = null;
        try {
            selectionId = createSelectionId(table, rowIndex);
        } catch {
            selectionId = null;
        }
        return { cells, cellStyles, selectionId, globalIndex: rowIndex };
    });

    return { headers, columnIsMeasure, columnMeta, rows, hasData: rows.length > 0 };
}

/**
 * 优先使用 table DataView（扁平表）；若无 table 则尝试将 matrix 扁平为表。
 */
export function parseDataView(
    dataView: DataView | undefined,
    host: powerbi.extensibility.visual.IVisualHost
): TableViewModel {
    if (!dataView) {
        return { headers: [], columnIsMeasure: [], columnMeta: [], rows: [], hasData: false };
    }

    const locale = host.locale;

    if (dataView.table?.columns?.length) {
        return parseTableDataView(
            dataView,
            (table, rowIndex) => host.createSelectionIdBuilder().withTable(table, rowIndex).createSelectionId(),
            locale
        );
    }

    if (dataView.matrix?.rows?.root) {
        const matrix = dataView.matrix;
        return parseMatrixAsFlatTable(
            dataView,
            (leaf, rowIndex) => {
                const levels = matrix.rows?.levels ?? [];
                return host.createSelectionIdBuilder().withMatrixNode(leaf, levels).createSelectionId();
            },
            locale
        );
    }

    return { headers: [], columnIsMeasure: [], columnMeta: [], rows: [], hasData: false };
}

/** Demo data when no fields are bound (supportsEmptyDataView / dev preview). */
export function getDemoTableViewModel(): TableViewModel {
    const headers = ["区域", "产品", "销售额", "数量"];
    const demoRows = [
        ["华东", "产品 A", "12,500", "320"],
        ["华北", "产品 B", "9,800", "210"],
        ["华南", "产品 C", "15,200", "410"],
        ["西南", "产品 D", "7,600", "180"],
        ["西北", "产品 E", "6,300", "150"],
        ["东北", "产品 F", "8,900", "240"],
        ["华中", "产品 G", "11,100", "290"],
        ["华东", "产品 H", "10,400", "275"]
    ];
    const columnMeta: TableColumnMeta[] = headers.map((displayName, i) => ({
        queryName: displayName,
        displayName,
        isMeasure: i >= 2
    }));

    return {
        headers,
        columnIsMeasure: [false, false, true, true],
        columnMeta,
        rows: demoRows.map((cells, i) => ({
            cells,
            cellStyles: new Array(cells.length),
            selectionId: null,
            globalIndex: i
        })),
        hasData: true
    };
}
