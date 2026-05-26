# 介绍
这是一个用 TypeScript 开发一个专属的滚动视觉对象，项目结构已经构建好，不需要检查项目结构。
# 开始前言
主要设计一个power bi表视觉对象可以自动滚动展示，不用一次设计完全，一步一步来。
# 总设计
一、目标与边界（先定清楚再动 capabilities）
维度	建议先回答的问题
展示形态
是「类 Excel 多列表格」，还是「单行跑马灯 / 卡片轮播」？二者对 dataViewMappings 完全不同。
滚动方式
垂直连续滚动 / 分页翻页 / 水平滚动？是否循环、是否在悬停时暂停。
数据规模
全量在客户端滚动，还是只展示 Top N + 服务端 dataReductionAlgorithm？
交互
是否需要行选中、交叉筛选、排序、钻取？MVP 可全部关掉。
运行场景
Desktop 开发调试、Service 大屏、导出 PDF/PPT？影响动画与 privileges。
推荐 MVP：多列静态表 + 垂直自动循环滚动 + 格式窗格调速度/行高，不做选中与钻取。

二、对照官方能力模型（capabilities.json + Schema）
Schema 在 node_modules/powerbi-visuals-api/schema.capabilities.json，当前项目的 capabilities.json 仍是 category + measure + categorical，适合柱状图，不适合表。

设计时要按 Schema 五块来想（与 Power BI 视觉对象指南 一致）：

dataRoles 字段槽位
dataViewMappings 如何组 DataView
visual.ts 解析 DataView
objects 持久化格式
settings.ts 格式窗格
sorting / tooltips / privileges 等开关
2.1 dataRoles（表视觉草案）
角色名	kind	用途	MVP
columns
Grouping
行维度（可多字段拖入）
必需
values
Measure
数值列（可多个）
可选
（后期）details
Grouping
副标题/图片 URL 等
否
表类视觉通常用 table 映射（多列 Grouping + Measure），而不是现在的 categorical。

2.2 dataViewMappings
表映射：table.rows 绑定 columns（及可选 values）。
dataReductionAlgorithm：若数据可能上万行，在 mapping 里设 top: { count: N }；若必须「全表滚动」，要接受性能风险并在设计里写明上限。
条件：conditions 可区分「仅有维度 / 有度量」时的不同 mapping（参考 sampleBarChart 分阶段教程）。
2.3 objects（格式对象，与 settings.ts 一一对应）
建议新建对象，逐步替换模板里的 dataPoint：

对象	属性示例	格式窗格分组
scroll
enabled, speed, direction, pauseOnHover, loop
滚动行为
header
show, fontSize, fontColor, background
表头
grid
rowHeight, zebra, borderColor
表格样式
general
title（若需要）
常规
类型需符合 Schema：bool、numeric、formatting、fill 等（与现有 fontSize / defaultColor 写法同构）。

2.4 顶层能力开关（按需加）
属性	滚动表建议
supportsEmptyDataView
true（无数据时仍能配滚动参数）
supportsLandingPage
true（空画布引导拖字段）
sorting
MVP false，后期若支持列排序再开
supportsHighlight
有交叉筛选再做
privileges
默认 []；不调外部 API
三、运行时架构（visual.ts 逻辑分层）
参考 sampleBarChart 教程的「先静态、再绑定、再格式、再交互」，在实现层拆模块（概念上即可）：

┌─────────────────────────────────────────┐
│  update(options)                         │
│    ├─ parseDataView → TableViewModel    │
│    ├─ applyFormatting → RenderConfig      │
│    └─ render / updateScrollState          │
├─────────────────────────────────────────┤
│  ScrollController (requestAnimationFrame) │
│    ├─ start / stop / pause                │
│    └─ 循环：scrollTop 归零或无缝克隆行    │
├─────────────────────────────────────────┤
│  TableRenderer (DOM 或 双缓冲)           │
│    ├─ thead + tbody                       │
│    └─ 可选：仅渲染可视区 + 虚拟滚动(后期) │
└─────────────────────────────────────────┘
滚动实现选型（设计阶段就要定）：

CSS transform + requestAnimationFrame：易控速度，适合大屏。
原生 scrollTop + 定时器：简单，注意与 Power BI 宿主缩放。
无缝循环：tbody 复制一份拼接，滚到一半重置位置（常见跑马灯方案）。
生命周期：在 update 里根据 options.viewport 调整尺寸；在 destroy（若实现）或重复 update 时清除旧动画，避免泄漏（模板里已有 renderingStarted/Finished/Failed，沿用即可）。

四、分阶段实施路线（对齐 sampleBarChart + 你的「一步一步」）
与 PowerBI-visuals-sampleBarChart 教程顺序类似，但换成「表 + 滚动」：

阶段 0：环境与基线（你已完成）
pbiviz start 能跑；pbiviz.json 中 apiVersion 与 package.json 里 powerbi-visuals-api 版本策略一致（避免类型不匹配）。
阶段 1：静态表格（无数据）
目标：固定 5～10 行 HTML 表 + 假表头。
不涉及改 capabilities 或只加 supportsEmptyDataView。
验收：画布内看到表，无报错。
阶段 2：数据绑定（核心）
改 capabilities.json：dataRoles + table 的 dataViewMappings。
update 中从 options.dataViews[0].table 解析列名与行。
处理边界：无数据、仅一列、null 值、文本过长截断/省略号。
验收：拖入模型字段后表内容与 Power BI 一致。
阶段 3：格式窗格
扩展 objects + settings.ts（scroll / header / grid 卡片）。
getFormattingModel() 已有，只需换 Model 内容。
验收：改速度、行高、表头开关即时生效。
阶段 4：自动滚动（产品核心）
ScrollController：开/关、速度、悬停暂停、循环。
与 update 协调：数据变、视口变时重置滚动位置。
验收：大屏 unattended 播放稳定，长时间不漂移、不叠多个定时器。
阶段 5：体验打磨
空状态 / Landing Page 文案。
高对比度、字体缩放、行高自适应。
可选：tooltips mapping + 行 hover 提示。
阶段 6：交互与高级（可选）
selectionManager 行点击、交叉筛选。
sorting 与宿主排序同步。
条件格式（列级颜色规则）。
阶段 7：打包与发布
pbiviz package → .pbiviz。
更新 pbiviz.json 的 description、supportUrl；README 写用法与字段要求。
五、capabilities.json 设计检查清单
改 JSON 前逐项过一遍（对照 schema.capabilities.json）：

每个 dataRoles[].name 都在某一 dataViewMappings 里被 bind / for.in 引用。
objects.*.properties 的类型在 Schema 里合法，且与 settings.ts 里 slice 的 name 完全一致。
table mapping 与「多 Grouping」拖放行为在 Desktop 里试拖，避免只能拖一个字段。
若用 top 缩减，文档里写清「最多显示 N 行」。
不需要的能力不要开（如 drilldown），减少宿主行为干扰。
六、与当前仓库的衔接点
文件	现状	设计上的下一步
capabilities.json
柱状图 categorical 模板
阶段 2 改为 table 映射 + 新 objects
src/settings.ts
DataPointCardSettings
阶段 3 改为 Scroll/Header/Grid 卡片
src/visual.ts
更新计数占位
阶段 1 起改为 TableRenderer + ScrollController
INDUCTION.md
仅一句话目标
可补充 MVP 范围、字段说明、阶段验收标准
七、风险与决策记录（设计文档里建议写一节）
性能：行数 > 500 时 DOM 全渲染可能卡顿 → 后期虚拟列表或强制 top。
导出：PDF/PPT 可能只抓静态帧 → 需提供「滚动开/关」或导出友好模式。
筛选器联动：每次 update 都会重绘，滚动状态要定义是「从头播」还是「保持位置」。
多列宽：窄视口下横向滚动 vs 列压缩，需 UX 定案。
八、建议的下一步（仍属设计，不写代码）
在 INDUCTION.md 用 5～10 行写死 MVP 表形态（多列表格 vs 单行跑马灯）。
画一张「字段拖放 → DataView → 表行」草图，列出最终 dataRoles 名称。
列出阶段 1～4 的验收标准（可截图的标准）。
再动 capabilities.json，避免边改 Schema 边改渲染逻辑纠缠在一起。
如果你希望，我可以在 Agent 模式下按「阶段 1 → 2」直接改 capabilities.json 和 visual.ts 骨架；当前 Ask 模式只能给到上述框架。你也可以先告诉我：表格是标准多列还是大屏单行滚动，我可以把阶段 2 的 dataViewMappings 结构再细化一版（仍不写代码）。

# 过程问题1
