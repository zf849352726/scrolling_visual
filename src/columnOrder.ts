"use strict";

import powerbi from "powerbi-visuals-api";

import DataView = powerbi.DataView;
import DataViewTable = powerbi.DataViewTable;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import DataViewMatrix = powerbi.DataViewMatrix;

/** metadata 上未在公开 API 中声明，但宿主用于表示字段在角色槽位中的顺序 */
type MetadataColumnWithRolesIndex = DataViewMetadataColumn & {
    rolesIndex?: Record<string, number[]>;
};

const VALUES_ROLE_OFFSET = 10000;

function findTableColumnIndex(table: DataViewTable, metaCol: DataViewMetadataColumn): number {
    const queryName = metaCol.queryName;
    if (queryName) {
        const byQuery = table.columns.findIndex((c) => c.queryName === queryName);
        if (byQuery >= 0) {
            return byQuery;
        }
    }
    return table.columns.findIndex((c) => c.displayName === metaCol.displayName);
}

function isMeasureColumn(column: DataViewMetadataColumn): boolean {
    return column.isMeasure === true || column.roles?.values === true;
}

function computeProjectionSortKey(column: MetadataColumnWithRolesIndex): number {
    const rolesIndex = column.rolesIndex;
    const measure = isMeasureColumn(column);

    if (rolesIndex?.columns?.length && column.roles?.columns && !measure) {
        return rolesIndex.columns[0];
    }
    if (rolesIndex?.values?.length && measure) {
        return VALUES_ROLE_OFFSET + rolesIndex.values[0];
    }
    if (column.index !== undefined && column.index !== null) {
        return measure ? VALUES_ROLE_OFFSET + column.index : column.index;
    }
    return VALUES_ROLE_OFFSET * 2;
}

/**
 * 按 Power BI 字段窗格中的投影顺序（列 → 值）返回 table.columns 的下标排列。
 * 调整「值」槽位中字段顺序后，宿主通过 metadata.columns 的 rolesIndex / index 反映新顺序。
 */
export function resolveTableColumnOrder(dataView: DataView, table: DataViewTable): number[] {
    const columnCount = table.columns.length;
    const identity = Array.from({ length: columnCount }, (_, i) => i);
    const metaColumns = dataView.metadata?.columns;
    if (!metaColumns?.length) {
        return identity;
    }

    const entries: { tableIdx: number; sortKey: number }[] = [];

    for (const metaCol of metaColumns as MetadataColumnWithRolesIndex[]) {
        const tableIdx = findTableColumnIndex(table, metaCol);
        if (tableIdx < 0) {
            continue;
        }
        entries.push({ tableIdx, sortKey: computeProjectionSortKey(metaCol) });
    }

    entries.sort((a, b) => a.sortKey - b.sortKey);

    const used = new Set<number>();
    const permutation: number[] = [];
    for (const entry of entries) {
        if (!used.has(entry.tableIdx)) {
            used.add(entry.tableIdx);
            permutation.push(entry.tableIdx);
        }
    }

    for (let i = 0; i < columnCount; i++) {
        if (!used.has(i)) {
            permutation.push(i);
        }
    }

    return permutation.length === columnCount ? permutation : identity;
}

/**
 * matrix 度量列按「值」角色在字段窗格中的顺序排列（valueSources 在部分宿主上顺序不稳定）。
 */
export function orderMatrixValueSources(dataView: DataView, matrix: DataViewMatrix): DataViewMetadataColumn[] {
    const sources = matrix.valueSources ?? [];
    if (sources.length <= 1) {
        return sources;
    }

    const metaColumns = (dataView.metadata?.columns ?? []).filter((c) => isMeasureColumn(c));
    if (!metaColumns.length) {
        return sources;
    }

    const sortedMeta = [...metaColumns].sort(
        (a, b) =>
            computeProjectionSortKey(a as MetadataColumnWithRolesIndex) -
            computeProjectionSortKey(b as MetadataColumnWithRolesIndex)
    );

    const ordered: DataViewMetadataColumn[] = [];
    const used = new Set<DataViewMetadataColumn>();

    for (const meta of sortedMeta) {
        const match = sources.find(
            (s) =>
                (meta.queryName && s.queryName === meta.queryName) ||
                s.displayName === meta.displayName
        );
        if (match && !used.has(match)) {
            used.add(match);
            ordered.push(match);
        }
    }

    for (const source of sources) {
        if (!used.has(source)) {
            ordered.push(source);
        }
    }

    return ordered;
}
