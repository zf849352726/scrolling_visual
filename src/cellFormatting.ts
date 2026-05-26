"use strict";

import powerbi from "powerbi-visuals-api";

import DataViewTableRow = powerbi.DataViewTableRow;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import DataView = powerbi.DataView;

/** capabilities.json 中单元格格式对象名 */
export const CELL_OBJECT_NAME = "cell";

export interface TableCellStyle {
    fontColor?: string;
    background?: string;
    icon?: string;
    webUrl?: string;
}

/**
 * 从 metadata columns 读取每列的单元格格式设置。
 * 
 * 数据来源（从控制台确认）:
 *   metadata.columns[i].objects = {"cell":{"fontColor":{"solid":{"color":"#xxx"}}}}
 * 
 * 读取方法:
 *   直接读取 objects.cell.fontColor.solid.color 和 objects.cell.background.solid.color
 */

function secureRandom() {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    return array[0] / (0xffffffff + 1);
}

export function readColumnCellFormattings(
    dataView: DataView | undefined,
    columnsDef: DataViewMetadataColumn[] | undefined
): Map<string, TableCellStyle> {
    const map = new Map<string, TableCellStyle>();
    if (!columnsDef) return map;

    for (const col of columnsDef) {
        if (!col.objects) continue;

        const cellObj = (col.objects as any)[CELL_OBJECT_NAME];
        if (!cellObj) continue;

        const qn = col.queryName ?? col.displayName ?? "column_" + secureRandom();
        const style: TableCellStyle = {};

        // 直接读取 fontColor.solid.color
        if (cellObj.fontColor?.solid?.color) {
            style.fontColor = cellObj.fontColor.solid.color;
        }
        // 直接读取 background.solid.color
        if (cellObj.background?.solid?.color) {
            style.background = cellObj.background.solid.color;
        }

        if (style.fontColor || style.background) {
            map.set(qn, style);
            console.log(`[cellFormatting] READ column "${qn}" -> fontColor=${style.fontColor ?? "none"}, background=${style.background ?? "none"}`);
        }
    }

    // 如果什么都没找到，打印所有 column.objects 的完整结构用于调试
    if (map.size === 0) {
        for (const col of columnsDef) {
            console.log(`[cellFormatting] DEBUG column "${col.queryName ?? col.displayName}"`, {
                hasObjects: !!col.objects,
                objects: col.objects ? JSON.stringify(col.objects) : "none",
                queryName: col.queryName,
                displayName: col.displayName
            });
        }
    }

    console.log(`[cellFormatting] Final map has ${map.size} entries, keys:`, [...map.keys()]);
    return map;
}

/**
 * 解析 DataView 行级条件格式数据。
 * 条件格式存储在 row.objects 中。
 * Power BI 会将条件格式数据按 queryName 键存储。
 */
export function parseCellStyles(
    row: DataViewTableRow,
    columnCount: number,
    rowIndex?: number,
    columnQueryNames?: string[]
): (TableCellStyle | undefined)[] {
    const styles: (TableCellStyle | undefined)[] = new Array(columnCount);
    const rowObjects = row.objects;
    if (!rowObjects) {
        if (rowIndex !== undefined && rowIndex === 0) {
            console.log(`[parseCellStyles] Row ${rowIndex} has NO objects, columnCount=${columnCount}`);
        }
        return styles;
    }

    const obj = rowObjects as Record<string, any>;

    // 策略1: 按 queryName 键查找 (Power BI 标准方式)
    if (columnQueryNames) {
        for (let colIndex = 0; colIndex < columnCount; colIndex++) {
            const qn = columnQueryNames[colIndex];
            if (!qn) continue;

            const colObj = obj[qn];
            if (!colObj || typeof colObj !== 'object') continue;

            // Power BI conditional formatting delivers: { style: { fontColor: { solid: { color } } } }
            // Try "style" wrapper first (standard Power BI conditional formatting delivery)
            let cellContainer = colObj["style"] ?? colObj;
            // Fallback: try "cell" wrapper for backward compatibility
            if (!cellContainer["fontColor"]?.solid?.color && !cellContainer["background"]?.solid?.color) {
                cellContainer = colObj[CELL_OBJECT_NAME] ?? cellContainer;
            }
            const style = extractFromCellObj(cellContainer);
            if (style) {
                styles[colIndex] = style;
            }
        }

        // 如果 queryName 方式找到了结果，直接返回
        if (styles.some(s => s !== undefined)) {
            if (rowIndex !== undefined && rowIndex === 0) {
                console.log(`[parseCellStyles] Row 0 resolved by queryName keys:`, 
                    styles.map((s, i) => s ? `col${i}=${s.fontColor ?? ''}/${s.background ?? ''}` : 'none').join(', '));
            }
            return styles;
        }
    }

    // 策略2: 按列索引数字键查找
    for (let colIndex = 0; colIndex < columnCount; colIndex++) {
        const colVal = obj[colIndex] ?? obj[String(colIndex)];
        if (!colVal || typeof colVal !== 'object') continue;

        const cellObj = colVal[CELL_OBJECT_NAME] ?? colVal;
        const style = extractFromCellObj(cellObj);
        if (style) {
            styles[colIndex] = style;
        }
    }

    if (styles.some(s => s !== undefined)) {
        return styles;
    }

    // 策略3: 深度遍历查找任意 solid.color 结构
    for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (!val || typeof val !== 'object') continue;

        const extracted = extractAnySolidColor(val);
        if (extracted.fontColor || extracted.background) {
            const keyNum = parseInt(key, 10);
            if (!isNaN(keyNum) && keyNum >= 0 && keyNum < columnCount && !styles[keyNum]) {
                styles[keyNum] = extracted;
            }
        }
    }

    return styles;
}

/** 从 cellObj 提取 fontColor/background/icon/webUrl 样式 */
function extractFromCellObj(cellObj: any): TableCellStyle | undefined {
    if (!cellObj || typeof cellObj !== 'object') return undefined;

    const style: TableCellStyle = {};
    if (cellObj.fontColor?.solid?.color) {
        style.fontColor = cellObj.fontColor.solid.color;
    }
    if (cellObj.background?.solid?.color) {
        style.background = cellObj.background.solid.color;
    }
    if (cellObj.icon?.value) {
        style.icon = cellObj.icon.value;
    } else if (cellObj.icon?.name) {
        style.icon = cellObj.icon.name;
    }
    if (cellObj.webUrl?.text) {
        style.webUrl = cellObj.webUrl.text;
    } else if (cellObj.webUrl?.expr) {
        style.webUrl = cellObj.webUrl.expr;
    }
    return style.fontColor || style.background || style.icon || style.webUrl ? style : undefined;
}

function extractAnySolidColor(obj: any, depth: number = 0): TableCellStyle {
    if (!obj || typeof obj !== 'object' || depth > 6) return {};

    const result: TableCellStyle = {};

    for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (!val || typeof val !== 'object') continue;

        // Check for { solid: { color } } at any level
        if (val.solid?.color) {
            const color = val.solid.color;
            if (typeof color === 'string') {
                const keyLower = key.toLowerCase();
                if (keyLower.includes('font') || keyLower === 'color') {
                    if (!result.fontColor) result.fontColor = color;
                } else if (keyLower.includes('back') || keyLower.includes('fill') || keyLower.includes('bg')) {
                    if (!result.background) result.background = color;
                } else if (!result.fontColor) {
                    result.fontColor = color;
                } else if (!result.background) {
                    result.background = color;
                }
            }
        }

        // Recurse
        if (!result.fontColor || !result.background) {
            const nested = extractAnySolidColor(val, depth + 1);
            if (nested.fontColor && !result.fontColor) result.fontColor = nested.fontColor;
            if (nested.background && !result.background) result.background = nested.background;
        }
    }

    return result;
}

export function applyCellStyleToElement(td: HTMLTableCellElement, style: TableCellStyle | undefined): void {
    if (!style) return;
    if (style.fontColor) {
        td.style.color = style.fontColor;
    }
    if (style.background) {
        td.style.backgroundColor = style.background;
    }
}
