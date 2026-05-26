# Current Task Context

## Problem
- 视觉对象数据更新逻辑
- 改为 categorical 后，你的视觉对象内读取数据的代码可能需要调整。原来可能通过 dataView.table.rows 获取数据，现在需要通过 dataView.categorical.categories 和 dataView.categorical.values 来读取。
- 示例：

typescript
const categories = dataView.categorical.categories;
const values = dataView.categorical.values;
// 遍历处理...

## Current Behavior
- capabilities.json变化
- 有bug

## Expected
- 修复已有bug
- 根据capabilities.json完成其他地方错误

## Constraints
- 必须遵守 Power BI lifecycle
- 必须符合 capabilities.json