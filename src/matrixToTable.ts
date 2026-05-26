"use strict";

import powerbi from "powerbi-visuals-api";

import DataView = powerbi.DataView;
import DataViewMatrix = powerbi.DataViewMatrix;
import DataViewMatrixNode = powerbi.DataViewMatrixNode;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import PrimitiveValue = powerbi.PrimitiveValue;
import ISelectionId = powerbi.visuals.ISelectionId;

import { TableColumnMeta, TableRowModel, TableViewModel } from "./tableDataParser";
import { formatDataValue } from "./valueFormat";
import { orderMatrixValueSources } from "./columnOrder";

function getLevelLabel(node: DataViewMatrixNode, column: DataViewMetadataColumn | undefined, locale?: string): string {
    if (node.levelValues?.length) {
        const last = node.levelValues[node.levelValues.length - 1];
        return formatDataValue(last?.value, column, locale);
    }
    return formatDataValue(node.value, column, locale);
}

interface FlatColumnDef {
    header: string;
    isMeasure: boolean;
    valueKey: number;
    sourceColumn?: DataViewMetadataColumn;
}

function buildFlatColumns(matrix: DataViewMatrix, valueSources: DataViewMetadataColumn[]): FlatColumnDef[] {
    const columns: FlatColumnDef[] = [];
    let valueKey = 0;

    const walkCol = (node: DataViewMatrixNode, path: string[]): void => {
        if (node.children?.length) {
            for (const child of node.children) {
                walkCol(child, [...path, getLevelLabel(child, undefined)]);
            }
            return;
        }
        if (valueSources.length === 0) {
            columns.push({
                header: path.filter(Boolean).join(" - ") || "值",
                isMeasure: true,
                valueKey: valueKey++
            });
            return;
        }
        for (const vs of valueSources) {
            const prefix = path.filter(Boolean).join(" - ");
            columns.push({
                header: prefix ? `${prefix} - ${vs.displayName}` : vs.displayName,
                isMeasure: vs.isMeasure !== false,
                valueKey: valueKey++,
                sourceColumn: vs
            });
        }
    };

    const colRoot = matrix.columns?.root;
    if (colRoot?.children?.length) {
        for (const child of colRoot.children) {
            walkCol(child, [getLevelLabel(child, undefined)]);
        }
    } else if (valueSources.length > 0) {
        for (const vs of valueSources) {
            columns.push({
                header: vs.displayName,
                isMeasure: vs.isMeasure !== false,
                valueKey: valueKey++,
                sourceColumn: vs
            });
        }
    }

    return columns;
}

function getRowDimensionHeaders(matrix: DataViewMatrix): string[] {
    const levels = matrix.rows?.levels ?? [];
    if (levels.length > 0) {
        return levels.map((level, i) => level.sources?.[0]?.displayName ?? `行 ${i + 1}`);
    }
    return ["行"];
}

function extractValueCells(leaf: DataViewMatrixNode, flatColumns: FlatColumnDef[], locale?: string): string[] {
    const values = leaf.values;
    if (!values || flatColumns.length === 0) {
        return flatColumns.map(() => "");
    }
    return flatColumns.map((col) =>
        formatDataValue(values[col.valueKey]?.value, col.sourceColumn, locale)
    );
}

function getRowLevelColumn(matrix: DataViewMatrix, level: number | undefined): DataViewMetadataColumn | undefined {
    if (level === undefined || level === null) {
        return undefined;
    }
    return matrix.rows?.levels?.[level]?.sources?.[0];
}

function walkRowLeaves(
    matrix: DataViewMatrix,
    node: DataViewMatrixNode,
    path: string[],
    locale: string | undefined,
    onLeaf: (path: string[], leaf: DataViewMatrixNode) => void
): void {
    if (node.isSubtotal) {
        return;
    }
    if (node.children?.length) {
        for (const child of node.children) {
            const rowColumn = getRowLevelColumn(matrix, child.level);
            walkRowLeaves(matrix, child, [...path, getLevelLabel(child, rowColumn, locale)], locale, onLeaf);
        }
        return;
    }
    onLeaf(path, node);
}

/**
 * 将误下发的 matrix DataView 扁平为表结构（一行一条记录，每列一个字段）。
 */
export function parseMatrixAsFlatTable(
    dataView: DataView,
    createSelectionId?: (leaf: DataViewMatrixNode, rowIndex: number) => ISelectionId,
    locale?: string
): TableViewModel {
    const empty: TableViewModel = { headers: [], columnIsMeasure: [], columnMeta: [], rows: [], hasData: false };
    const matrix = dataView.matrix;
    if (!matrix?.rows?.root) {
        return empty;
    }

    const rowHeaders = getRowDimensionHeaders(matrix);
    const orderedValueSources = orderMatrixValueSources(dataView, matrix);
    const flatColumns = buildFlatColumns(matrix, orderedValueSources);
    const headers = [...rowHeaders, ...flatColumns.map((c) => c.header)];
    const columnIsMeasure = [
        ...rowHeaders.map(() => false),
        ...flatColumns.map((c) => c.isMeasure)
    ];
    const columnMeta: TableColumnMeta[] = headers.map((displayName, i) => ({
        queryName: displayName,
        displayName,
        isMeasure: columnIsMeasure[i] === true
    }));
    const columnCount = headers.length;

    const rows: TableRowModel[] = [];
    let rowIndex = 0;

    walkRowLeaves(matrix, matrix.rows.root, [], locale, (path, leaf) => {
        const valueCells = extractValueCells(leaf, flatColumns, locale);
        const cells = [...path, ...valueCells];
        while (cells.length < headers.length) {
            cells.push("");
        }
        let selectionId: ISelectionId | null = null;
        if (createSelectionId) {
            try {
                selectionId = createSelectionId(leaf, rowIndex);
            } catch {
                selectionId = null;
            }
        }
        rows.push({
            cells,
            cellStyles: new Array(columnCount),
            selectionId,
            globalIndex: rowIndex++
        });
    });

    return { headers, columnIsMeasure, columnMeta, rows, hasData: rows.length > 0 };
}
