"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import { dataViewWildcard } from "powerbi-visuals-utils-dataviewutils";

import AlignmentGroupMode = powerbi.visuals.AlignmentGroupMode;

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

const DEFAULT_FONT = "Segoe UI";

class PaginationCardSettings extends FormattingSettingsCard {
    enabled = new formattingSettings.ToggleSwitch({
        name: "enabled",
        displayName: "自动翻页",
        value: true
    });

    intervalMs = new formattingSettings.NumUpDown({
        name: "intervalMs",
        displayName: "翻页间隔(毫秒)",
        value: 3000,
        options: { minValue: { type: 0, value: 500 }, maxValue: { type: 1, value: 60000 } }
    });

    loop = new formattingSettings.ToggleSwitch({
        name: "loop",
        displayName: "循环播放",
        value: true
    });

    pauseOnHover = new formattingSettings.ToggleSwitch({
        name: "pauseOnHover",
        displayName: "悬停暂停",
        value: true
    });

    fontFamily = new formattingSettings.FontPicker({
        name: "fontFamily",
        displayName: "字体",
        value: DEFAULT_FONT
    });

    fontSize = new formattingSettings.NumUpDown({
        name: "fontSize",
        displayName: "字号",
        value: 11
    });

    name = "pagination";
    displayName = "分页";
    slices: Array<FormattingSettingsSlice> = [
        this.enabled,
        this.intervalMs,
        this.loop,
        this.pauseOnHover,
        this.fontFamily,
        this.fontSize
    ];
}

class GridCardSettings extends FormattingSettingsCard {
    rowHeight = new formattingSettings.NumUpDown({
        name: "rowHeight",
        displayName: "行高",
        value: 32,
        options: { minValue: { type: 0, value: 16 }, maxValue: { type: 1, value: 120 } }
    });

    rowsPerPage = new formattingSettings.NumUpDown({
        name: "rowsPerPage",
        displayName: "每页行数",
        value: 10,
        options: { minValue: { type: 0, value: 1 }, maxValue: { type: 1, value: 100 } }
    });

    cellPadding = new formattingSettings.NumUpDown({
        name: "cellPadding",
        displayName: "单元格内边距",
        value: 8,
        options: { minValue: { type: 0, value: 0 }, maxValue: { type: 1, value: 32 } }
    });

    zebra = new formattingSettings.ToggleSwitch({
        name: "zebra",
        displayName: "斑马纹",
        value: true
    });

    zebraColor = new formattingSettings.ColorPicker({
        name: "zebraColor",
        displayName: "斑马纹颜色",
        value: { value: "#f7f7f7" }
    });

    showHorizontalGridLines = new formattingSettings.ToggleSwitch({
        name: "showHorizontalGridLines",
        displayName: "显示水平网格线",
        value: true
    });

    showVerticalGridLines = new formattingSettings.ToggleSwitch({
        name: "showVerticalGridLines",
        displayName: "显示垂直网格线",
        value: true
    });

    borderColor = new formattingSettings.ColorPicker({
        name: "borderColor",
        displayName: "网格线颜色",
        value: { value: "#cccccc" }
    });

    horizontalGridLineWidth = new formattingSettings.NumUpDown({
        name: "horizontalGridLineWidth",
        displayName: "水平网格线粗细",
        value: 1,
        options: { minValue: { type: 0, value: 0 }, maxValue: { type: 1, value: 4 } }
    });

    verticalGridLineWidth = new formattingSettings.NumUpDown({
        name: "verticalGridLineWidth",
        displayName: "垂直网格线粗细",
        value: 1,
        options: { minValue: { type: 0, value: 0 }, maxValue: { type: 1, value: 4 } }
    });

    name = "grid";
    displayName = "网格";
    slices: Array<FormattingSettingsSlice> = [
        this.rowHeight,
        this.rowsPerPage,
        this.cellPadding,
        this.zebra,
        this.zebraColor,
        this.showHorizontalGridLines,
        this.showVerticalGridLines,
        this.borderColor,
        this.horizontalGridLineWidth,
        this.verticalGridLineWidth
    ];
}

class ColumnsCardSettings extends FormattingSettingsCard {
    fontFamily = new formattingSettings.FontPicker({
        name: "fontFamily",
        displayName: "字体",
        value: DEFAULT_FONT
    });

    fontSize = new formattingSettings.NumUpDown({
        name: "fontSize",
        displayName: "字号",
        value: 12
    });

    fontColor = new formattingSettings.ColorPicker({
        name: "fontColor",
        displayName: "文字颜色",
        value: { value: "#333333" }
    });

    background = new formattingSettings.ColorPicker({
        name: "background",
        displayName: "背景色",
        value: { value: "#ffffff" }
    });

    textAlign = new formattingSettings.AlignmentGroup({
        name: "textAlign",
        displayName: "对齐方式",
        value: "left",
        mode: AlignmentGroupMode.Horizonal
    });

    bold = new formattingSettings.ToggleSwitch({
        name: "bold",
        displayName: "加粗",
        value: false
    });

    wordWrap = new formattingSettings.ToggleSwitch({
        name: "wordWrap",
        displayName: "自动换行",
        value: false
    });

    name = "columns";
    displayName = "列";
    slices: Array<FormattingSettingsSlice> = [
        this.fontFamily,
        this.fontSize,
        this.fontColor,
        this.background,
        this.textAlign,
        this.bold,
        this.wordWrap
    ];
}

class ValuesCardSettings extends FormattingSettingsCard {
    fontFamily = new formattingSettings.FontPicker({
        name: "fontFamily",
        displayName: "字体",
        value: DEFAULT_FONT
    });

    fontSize = new formattingSettings.NumUpDown({
        name: "fontSize",
        displayName: "字号",
        value: 12
    });

    fontColor = new formattingSettings.ColorPicker({
        name: "fontColor",
        displayName: "文字颜色",
        value: { value: "#1a1a1a" }
    });

    background = new formattingSettings.ColorPicker({
        name: "background",
        displayName: "背景色",
        value: { value: "" }
    });

    textAlign = new formattingSettings.AlignmentGroup({
        name: "textAlign",
        displayName: "对齐方式",
        value: "right",
        mode: AlignmentGroupMode.Horizonal
    });

    bold = new formattingSettings.ToggleSwitch({
        name: "bold",
        displayName: "加粗",
        value: false
    });

    wordWrap = new formattingSettings.ToggleSwitch({
        name: "wordWrap",
        displayName: "自动换行",
        value: false
    });

    name = "values";
    displayName = "值";
    slices: Array<FormattingSettingsSlice> = [
        this.fontFamily,
        this.fontSize,
        this.fontColor,
        this.background,
        this.textAlign,
        this.bold,
        this.wordWrap
    ];
}

class HeaderCardSettings extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({
        name: "show",
        displayName: "显示表头",
        value: true
    });

    fontFamily = new formattingSettings.FontPicker({
        name: "fontFamily",
        displayName: "字体",
        value: DEFAULT_FONT
    });

    fontSize = new formattingSettings.NumUpDown({
        name: "fontSize",
        displayName: "字号",
        value: 12
    });

    fontColor = new formattingSettings.ColorPicker({
        name: "fontColor",
        displayName: "文字颜色",
        value: { value: "#333333" }
    });

    background = new formattingSettings.ColorPicker({
        name: "background",
        displayName: "背景色",
        value: { value: "#f3f3f3" }
    });

    textAlign = new formattingSettings.AlignmentGroup({
        name: "textAlign",
        displayName: "对齐方式",
        value: "left",
        mode: AlignmentGroupMode.Horizonal
    });

    bold = new formattingSettings.ToggleSwitch({
        name: "bold",
        displayName: "加粗",
        value: true
    });

    name = "header";
    displayName = "表头";
    slices: Array<FormattingSettingsSlice> = [
        this.show,
        this.fontFamily,
        this.fontSize,
        this.fontColor,
        this.background,
        this.textAlign,
        this.bold
    ];
}

class SelectionCardSettings extends FormattingSettingsCard {
    showSelectedRow = new formattingSettings.ToggleSwitch({
        name: "showSelectedRow",
        displayName: "高亮选中行",
        value: true
    });

    selectedColor = new formattingSettings.ColorPicker({
        name: "selectedColor",
        displayName: "选中背景色",
        value: { value: "#cce5ff" }
    });

    name = "selection";
    displayName = "选中";
    slices: Array<FormattingSettingsSlice> = [this.showSelectedRow, this.selectedColor];
}

/**
 * 单元格元素选项卡 — 与 capabilities.json 中的 "cell" 对象绑定。
 * 条件格式的 fx 按钮在 getFormattingModel() 中手动构建，
 * 使用 instanceKind: ConstantOrRule 来启用 fx（条件格式）按钮。
 * 此处不定义任何静态 slices，所有格式化描述符在 visual.ts 中动态创建。
 */
export class CellCardSettings extends FormattingSettingsCard {
    name = "cell";
    displayName = "单元格元素";
    slices: Array<FormattingSettingsSlice> = [];
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
    paginationCard = new PaginationCardSettings();
    gridCard = new GridCardSettings();
    columnsCard = new ColumnsCardSettings();
    valuesCard = new ValuesCardSettings();
    headerCard = new HeaderCardSettings();
    selectionCard = new SelectionCardSettings();
    cellCard = new CellCardSettings();

    cards = [
        this.paginationCard,
        this.gridCard,
        this.columnsCard,
        this.valuesCard,
        this.headerCard,
        this.selectionCard,
        this.cellCard
    ];
}
