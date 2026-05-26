# Root Cause

条件格式的 **Fx 按钮不显示**、**行级格式对象无法注入**的根因有两个：

1. **`capabilities.json` 中 `cell` 对象的 `rule` 缺少 `input` 定义**  
   Power BI 要求条件格式的 `rule` 必须同时包含 `input` 和 `output`，缺一不可。当前只有 `output`，导致条件格式 UI 不会出现。

2. **`getFormattingModel` 中第二个切片使用了错误的属性名**  
   `createConditionalSlice` 被调用了两次，但第二次仍使用 `"fontColor"` 作为 `propertyName`，应为 `"background"`。这导致背景色条件格式无法正确映射。

---

# Fix Plan

## 第 1 步：修复 `capabilities.json` — 为 `cell` 对象的 `rule` 补充 `input`

**文件**：`capabilities.json`  
**位置**：`objects.cell.properties.fontColor.rule` 和 `objects.cell.properties.background.rule`

**修改前**（以 fontColor 为例）：
```json
"rule": {
    "output": {
        "property": "fontColor",
        "selector": ["row", "style"]
    }
}
```

**修改后**：
```json
"rule": {
    "input": {
        "scope": {}
    },
    "output": {
        "property": "fontColor",
        "selector": ["row", "style"]
    }
}
```

`background` 做相同修改。

**作用**：`"input": { "scope": {} }` 启用基于字段的作用域条件格式，让 Power BI 渲染 Fx 按钮并生成行级格式对象。

---

## 第 2 步：修复 `visual.ts` — 更正 `getFormattingModel` 中背景色切片的属性名

**文件**：`src/visual.ts`  
**位置**：`getFormattingModel` 方法中 `slices` 数组的第二个 `createConditionalSlice` 调用

**修改前**：
```ts
this.createConditionalSlice("fontColor", "背景色", powerbi.visuals.FormattingComponent.ColorPicker)
```

**修改后**：
```ts
this.createConditionalSlice("background", "背景色", powerbi.visuals.FormattingComponent.ColorPicker)
```

同时调整 `uid` 以防止冲突（`createConditionalSlice` 内部已使用 `cell_${propertyName}` 动态生成 uid，因此会自动变为 `"cell_background"`）。

**作用**：确保背景色条件格式绑定到正确的属性名 `"background"`，而非错误的 `"fontColor"`。

---

## 第 3 步：确认行级条件格式数据读取逻辑（无需修改，已验证）

**文件**：`src/cellFormatting.ts` 中的 `parseCellStyles` 函数  
**说明**：当前代码已实现按 queryName 键、按数字索引键、深度遍历三种策略，能够兼容 Power BI table 模式下 `row.objects` 的结构（键为列索引字符串，值为 `{ "style": { "fontColor": { "solid": { "color" } } } }`）。无需额外修改。

---

## 第 4 步：验证 `dataViewMappings`（无需修改）

**文件**：`capabilities.json` 中 `dataViewMappings[0].table.rows.row.objects.style`  
**当前状态**：已正确定义 `fontColor` 和 `background` 的填充映射，与 `rule.output.selector` 中的 `["row", "style"]` 一致。  
**结论**：无需修改。

---

## 执行顺序

1. 修改 `capabilities.json`（添加 `input`）
2. 修改 `visual.ts`（修复属性名）

两个修改相互独立，但建议先改 `capabilities.json`，因为它是条件格式的声明式基础。

---

## 验证方式

1. Power BI Desktop 中重新加载视觉对象 → 在设置面板中找到「单元格元素」→ 应能看到 **Fx 按钮**出现在字体颜色和背景色旁边。
2. 点击 Fx 按钮 → 能弹出条件格式规则对话框 → 选择字段并设置规则 → 视觉对象中对应行应应用条件格式颜色。
3. 当未使用条件格式时，常颜色值（黑色/白色）应生效。

---

