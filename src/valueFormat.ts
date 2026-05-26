"use strict";

import powerbi from "powerbi-visuals-api";
import { valueFormatter } from "powerbi-visuals-utils-formattingutils";

import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import PrimitiveValue = powerbi.PrimitiveValue;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function isDateTimeColumn(column: DataViewMetadataColumn | undefined): boolean {
    return column?.type?.dateTime === true;
}

function looksLikeIsoDateString(value: string): boolean {
    return ISO_DATE_PATTERN.test(value.trim());
}

/**
 * Power BI table 行内日期常为 ISO 字符串；formattingutils 仅对 Date 实例做日期格式化。
 */
function coercePrimitiveForFormatting(
    value: PrimitiveValue,
    column: DataViewMetadataColumn | undefined
): PrimitiveValue {
    if (value instanceof Date) {
        return value;
    }

    const treatAsDate = isDateTimeColumn(column);

    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.length === 0) {
            return value;
        }
        if (treatAsDate || looksLikeIsoDateString(trimmed)) {
            const parsed = new Date(trimmed);
            if (!isNaN(parsed.getTime())) {
                return parsed;
            }
        }
        return value;
    }

    if (typeof value === "number" && treatAsDate) {
        // 毫秒时间戳
        if (Math.abs(value) > 1e11) {
            const fromEpoch = new Date(value);
            if (!isNaN(fromEpoch.getTime())) {
                return fromEpoch;
            }
        }
        // OLE 序列日（1899-12-30 起算）
        if (value > 0 && value < 1e7) {
            const oleEpochUtc = Date.UTC(1899, 11, 30);
            return new Date(oleEpochUtc + value * 86400000);
        }
    }

    return value;
}

function formatAsDate(value: Date, formatString: string, locale?: string): string {
    return valueFormatter.format(value, formatString, true, locale);
}

/**
 * 按字段元数据（含模型/报表中的数据格式 column.format）格式化单元格值。
 * 须在每次 update 中调用，以便字段格式变更后显示同步更新。
 */
export function formatDataValue(
    value: PrimitiveValue,
    column: DataViewMetadataColumn | undefined,
    locale?: string
): string {
    if (value === null || value === undefined) {
        return "";
    }

    const normalized = coercePrimitiveForFormatting(value, column);

    if (!column) {
        if (normalized instanceof Date) {
            return formatAsDate(normalized, valueFormatter.DefaultDateFormat, locale);
        }
        return String(normalized);
    }

    const formatString =
        valueFormatter.getFormatStringByColumn(column) ??
        (normalized instanceof Date ? valueFormatter.DefaultDateFormat : undefined);

    if (!formatString) {
        return String(normalized);
    }

    if (normalized instanceof Date) {
        return formatAsDate(normalized, formatString, locale);
    }

    try {
        const formatter = valueFormatter.create({
            format: formatString,
            value: normalized,
            columnType: column.type,
            formatSingleValues: true,
            allowFormatBeautification: true,
            cultureSelector: locale
        });
        return formatter.format(normalized);
    } catch {
        return valueFormatter.format(normalized, formatString, true, locale);
    }
}
