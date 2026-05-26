1. 建议立刻写的三份「设计产物」（仍无代码）
在动 capabilities.json 之前，用一页纸把下面三块写进 Target1.md 或新建 Target2-capabilities.md：

1.1 字段槽位（dataRoles 定名）
┌─────────────────────────────────────────────────────────┐
│  Power BI 字段窗格                                        │
│  ┌─ 列（Grouping，可多字段）──► dataRole: columns        │
│  └─ 值（Measure，可选多个）────► dataRole: values         │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
              dataViewMappings: table.rows
                          │
                          ▼
              visual.ts: TableViewModel { headers[], rows[][] }
columns：每一列对应表头 + 单元格文本（维度可多拖）。
values：数值列（可选）；若用户只拖维度，也要能只显示文本表。
钻取：若维度有层次结构，同一 columns 即可；宿主通过 options.dataViews[0].matrix / drill 元数据推进，视觉侧在 update 里读 drill 状态（实现阶段再查 API，设计先预留 onDrill / host.drill）。
1.2 分页语义（核心，避免和「滚动」混淆）
参数	含义	格式窗格建议
rowsPerPage
每页显示几行（按视口高度 ÷ rowHeight 或用户固定值）
grid.rowsPerPage 或 pagination.rowsPerPage
intervalMs
自动翻到下一页的间隔（你说的「速度」）
pagination.intervalMs
loop
最后一页后回到第一页
pagination.loop
pauseOnHover
鼠标在表格上暂停翻页
pagination.pauseOnHover
enabled
是否自动翻页（大屏关则可当静态表）
pagination.enabled
翻页实现思路（设计选型）：
每页只渲染 rowsPerPage 行（或 tbody 整体 translateY / 切换 display），定时器到点 currentPage++；不是连续滚动 + 克隆 tbody。循环：currentPage = (currentPage + 1) % pageCount。

1.3 MVP 验收标准（可截图）
拖入 3 个维度 + 2 个度量 → 表头、行列与 Power BI 表视觉一致。
自动每 N 秒翻一页，最后一页后回到第一页。
鼠标悬停表格 → 暂停；移出 → 继续。
格式窗格改 intervalMs、rowHeight → 立即生效。
点击一行 → 选中高亮；报表里其他视觉对象被交叉筛选（若你二期才做交叉筛选，验收可先只做「选中态可见」）。
有层次结构的维度 → 双击/钻取图标进入下一层（按 Power BI 钻取约定）。
2. 下一步：capabilities.json 蓝图（按 Target1 定稿）
对照 schema.capabilities.json，建议下一轮只改这一份 JSON 的设计稿（Agent 模式再落地）：

2.1 dataRoles
name	kind	displayName（中文）
columns
Grouping
列
values
Measure
值
2.2 dataViewMappings
主映射：table，rows 绑定 columns + values（与官方表类视觉一致）。
不设 dataReductionAlgorithm.top（符合「全量客户端」）；在 INDUCTION.md 风险节注明：行数 >500 可能卡，后期再加可选 Top N。
可选 conditions：仅 columns / columns+values 两种 mapping，避免空度量时报错。
2.3 objects（替换模板 dataPoint）
object	属性	类型要点
pagination
enabled, intervalMs, loop, pauseOnHover
bool / numeric
grid
rowHeight, rowsPerPage, zebra, borderColor
numeric / bool / fill
header
show, fontSize, fontColor, background
bool / formatting / fill
selection（可选）
showSelectedRow, selectedColor
fill / bool
scroll.direction 可不要（你已选分页，不是横向/纵向连续滚）。

2.4 顶层开关（因「选中 + 钻取」）
属性	建议值	原因
supportsEmptyDataView
true
无数据也能配翻页间隔
supportsLandingPage
true
空画布引导拖字段
supportsHighlight
true
交叉筛选 / 高亮数据
drilldown
按 Schema 开启焦点/层次钻取
你要钻取
sorting
先 false
Target1 未要求排序；以后再加
暂不写进 MVP：tooltips、privileges 外部 URL。

3. 修订后的分阶段路线（对齐 Target1）
原 INDUCTION.md 阶段 4「连续滚动」→ 改成「分页翻页」；阶段 6 的选中/钻取提前。

阶段	目标	动哪些文件	验收
1
静态多列表格（假数据 5×4）
主要 visual.ts + visual.less
画布见表，无数据也能看
2
数据绑定
capabilities.json + visual.ts 解析 table
拖字段后内容与模型一致
3
格式窗格
capabilities.objects + settings.ts
改间隔、行高、表头生效
4
分页自动翻页
PaginationController + pagination 对象
循环 + 悬停暂停，Service 长时间稳定
5
选中 + 钻取
selectionManager、drilldown、行点击/双击
选中可见；层次钻取可用
6
大屏体验
Landing、空数据、高对比、性能说明
空状态、>500 行警告策略
7
打包
pbiviz package、README
.pbiviz 可导入
阶段 1 可以先不改 capabilities（或只加 supportsEmptyDataView），避免和阶段 2 纠缠——这与 INDUCTION.md 八、166–169 一致。

4. 运行时模块（按分页 + 选中钻取重画）
update(options)
  ├─ parseTableDataView()     → headers, rows, drillLevel
  ├─ loadFormatting()         → rowsPerPage, intervalMs, ...
  ├─ TableRenderer.render()   → <table> 仅当前页或全量 DOM+隐藏
  ├─ PaginationController     → setInterval 翻页；hover 暂停；loop
  └─ SelectionDrillHandler    → click 选中；dblclick/钻取 host API
update 重复进入时：
  - 清除旧 interval
  - 数据/筛选变化：约定「从第 1 页重新播」（大屏常见）
  - 视口变化：重算 rowsPerPage（若按视口自动）
与全量数据：rows 全在内存，pageCount = ceil(rowCount / rowsPerPage)，每页切片 rows.slice(start, end) 渲染——简单、符合 Target1。

5. 你现在可以做的「下一步」清单（按顺序）
更新 Target1.md 第二节（5 行即可）：写死 columns / values、分页参数表、MVP 六条验收。
在 INDUCTION.md 顶部加一句「以 Target1.md 为准」，避免以后按「连续滚动 / 不做钻取」实现。
列出 capabilities.json 设计稿（第二节表格抄进文档即可）。
开工阶段 1：visual.ts 里用硬编码表 + 简单 less；pbiviz start 目视验收。
再阶段 2：一次性改 capabilities.json + 解析 dataView.table。
阶段 3–4：settings.ts 三张卡片 + PaginationController。
阶段 5：host.createSelectionManager()、钻取（参考 sampleBarChart 教程第 4、5 步交互部分，改成表行）。
6. 需要你二次确认的一点（避免返工）
Target1.md 第 12 行写了「要做选中与钻取」，但第 9 行仍保留「MVP 可全部关掉」模板文字。请在心里定一条：

A：MVP = 分页 + 格式 + 选中 + 钻取（上面路线按此排）
B：MVP 仅分页 + 格式；选中/钻取放阶段 5
若选 A，阶段 2 改 capabilities 时就把 supportsHighlight 和 drilldown 写上；若选 B，阶段 2 可保持极简，减少首轮调试难度。

7. 和当前仓库的衔接
文件	下一步
capabilities.json
等阶段 2 设计稿确认后，从 categorical 改为 table + 新 objects
src/settings.ts
阶段 3：PaginationCard / GridCard / HeaderCard
src/visual.ts
阶段 1 起：去掉 update 计数，改为表 + 分页控制器占位
Target1.md
补 1.1–1.3 与 MVP 验收
总结：边界已清，下一步不是改代码，而是（1）把分页参数与 dataRoles 写进 Target1.md；（2）按上文定一版 capabilities.json 设计稿；（3）从阶段 1 静态多列表格开始实现。分页翻页 + 全量数据 + 选中钻取，与原先「连续滚动、MVP 无交互」差异最大，务必先改文档再动 JSON。

若你确认选 A 还是 B，我可以再给出一份「阶段 2 的 capabilities.json 字段级草案」（JSON 结构说明，仍不直接改仓库）。需要我落地实现时，请切换到 Agent 模式。