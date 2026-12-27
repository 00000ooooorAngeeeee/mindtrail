# AGENTS.md — 给 AI 协作者的项目速览

> 5 分钟速读版。完整约定见 [docs/08-Agent协作手册.md](docs/08-Agent协作手册.md)，**每次会话开始必须通读 08 与 07**。

## 这是什么

**思迹 TrailMind**：Windows 桌面端工具 = 双模式思维导图 + Git 绑定的 vibecoding 过程记录。当前仓库已完成 **M0–M4 全部里程碑**、**v1.1 P1 全部任务**（07 §8 Backlog P1 行全部勾选）与 **v1.2 P2**（导入恢复 §20、Markdown 大纲导出 §21、多标签批量合并 §22、自定义快捷键 §23；**可落地项已全部完成**），剩余仅为暂缓项（AI 会话自动摘要、每周复盘报告、会话/工作区模板、主题定制，见 09 §3 与 07 §8）。

## 技术栈（一句话）

- 壳：**Wails（Go+WebView2）**——自包含打包态桌面端`desktop/wails/`（单进程拉起后端app-image并注入`TRAILMIND_DB_PATH`，开**frameless 1440×900**WebView2窗口；窗口加载`http://wails.localhost/`，由壳内AssetServer同源反代`127.0.0.1:17860`并注入`/wails/runtime.js`供自绘窗口按钮使用）；2026-08-24起Electron壳已退役；2026-12起移除便携MySQL编排
- 前端：React 18+TypeScript+Vite+Zustand+React Flow（画布）+CodeMirror 6（Markdown）
- 后端：Java 21+Spring Boot 3+MyBatis-Plus+JGit，REST API监听`127.0.0.1:17860`
- 数据库：**内嵌单文件SQLite+FTS5（`trigram`分词器）**，默认`%APPDATA%/TrailMind/trailmind.db`（WAL+单写连接），schema见`backend/src/main/resources/db/schema.sql`与docs/05，幂等建表，零外部MySQL依赖

## 必守规则（违反 = 返工）

1. **开工前读文档**：docs/07（做什么）→ docs/02（需求）→ docs/04/05（架构/数据）→ docs/06（记录规范）
2. **一次会话只做一个验收项**：见 docs/07，小步提交（Conventional Commits，中文主题）
3. **表结构变更必须同步 docs/05 的 schema.sql**
4. **写操作走事务**；删除级联在 Service 层显式处理
5. **关键逻辑必须补单测**：树布局、seq 分配、导出还原、搜索
6. **过程记录是本产品的灵魂**：每次会话结束按 docs/06 写 review；M3 之后用产品本身记录（dogfooding）
7. **导出格式是协议**：docs/06 §4，改动必须升 version
8. **新写或修改界面从第一行代码就遵守下方「UI 设计与实现铁律」**，禁止先堆砌说明书/emoji/嵌套框/废阴影后再返工

## UI 设计与实现铁律（从第一行代码就遵守）

1. **删掉多余说明**：不写凑数副标题、上手说明书、主题卡片宣传语、搜索空态长句或内部实现细节（如配置回退链）；仅保留真正涉及不可撤销风险的短提示（如「覆盖当前全部数据，不可撤销」）。
2. **严禁装饰用 emoji**：全站界面禁止彩色 emoji 与装饰符号（如`📎`/`✓`），类型与语义区分统一用`Icons.tsx`线性 SVG 或`5–6px`类型色圆点。
3. **删掉标题上的小标签**：不在标题旁或卡片上方悬挂装饰状态胶囊（如`记录中`/`历史记录`、`● 实时`）、AI新枝浮标、无意义`#N`序号或空态`0`角标；状态差异优先靠边框风格（如虚线）、列表或显式操作入口表达。
4. **不要框套框**：单层合理分组卡可保留（如设置页「常规/外观/备份与恢复」的白底圆角卡与3张主题卡），但严禁在弹窗或侧栏内再套多余白卡壳形成3–4层嵌套框（如「AI接入」直接铺在弹窗底面上）；检视栏/侧栏内部统计与摘要优先用留白、细分隔线或柔和浅底色（无外框）。
5. **去掉没用的阴影**：仅真正悬浮在内容之上的浮层可用投影（弹窗、右键菜单、下拉切换菜单、悬浮胶囊工具条、Toast）；所有平面组件（导图节点卡片、边缘圆钮、侧栏按钮与选中行、切换器激活态、静态总览卡、底部输入条）一律`box-shadow: none`。
6. **去掉渐变、发光与模糊**：禁用 CSS 渐变、三层`text-shadow`文字光晕（改纯底色垫片如`background: var(--paper)`）及弹窗遮罩`backdrop-filter: blur(...)`；**明确例外**：画布节点选中态/定位高亮保留模糊半径为`0`的硬边实色外圈（`box-shadow: 0 0 0 3px var(--accent-soft)`，定位高亮用`4px`），不叠加灰投影。
7. **拉开间距节奏（别让间距都一样）**：全站建立清晰三档——**紧密关联`4–6px`**（标题与副信息、组头与代码块）/ **同组条目`8–10px`**（同天时间线条目、同组表单项）/ **跨大区`20–24px`**（时间线跨天日期分隔、设置大分区、检视栏模块间、侧栏导航与项目列表），禁止全页平均挤在`10–14px`。
8. **Windows 可读性与交互底线**：`--mono`须含中文无衬线兜底（`'Microsoft YaHei UI', 'PingFang SC'`）且`pre code { font-family: inherit; }`防退回新宋体点阵字，摘句用`--sans`常规体防宋体伪斜体；画布拖动/编辑/调窗严禁自动`fitView`破坏用户缩放（仅首开/切图与显式点击生效）；时间线默认倒序（最新置顶）且显示日期并按天分隔。

## 快速命令

- `npm run dev`：开发态联调（后端 `mvn spring-boot:run` + vite dev server → http://localhost:5173）
- `npm run dev:shell`：开发态桌面壳直连 Vite 热更新（`TRAILMIND_DEV_URL=http://127.0.0.1:5173`，零 `jpackage`，仅在壳源码变更或传入 `--rebuild-shell` 时重编 Go 壳；复用或按需拉起后端与 Vite）
- `npm run launch`：一键拉起桌面端（Wails 壳自拉便携 MySQL + 后端 app-image，窗口经 wails.localhost 同源反代加载；项目根「启动 TrailMind」快捷方式即调用它）
- `npm run package`：**完整自包含打包**（前端 → 后端 app-image → 便携 MySQL → 壳 → `release/`；无需预装 Java/MySQL）
- `npm run package:installer`：**出 NSIS 安装包**（`release/TrailMind-Setup-<版本>.exe`，双击安装即用；需先装 NSIS 3.x）
- `npm run package:backend`：只打后端 app-image（bundled JRE）
- `node scripts/e2e-packaged.mjs` / `node scripts/e2e-shell.mjs`：**打包产物验收**（前者验初始化→建表→ngram→搜索→无残留，后者验壳编排与强杀孤儿清理）
- `npm run verify:ui`：**界面一致性验收**（同一 headless Chrome 渲染原型 index.html 与发行产品，逐项比对 50 项壳层几何/字体/token/选中色/无动画，输出浅深两态截图；需后端在 17860 或 `--base=` 指定 Vite）
- `cd desktop/wails && go test ./...`：壳单测（编排 + 强杀孤儿清理 + 同源反代 20 子测试）
- `npm run test:scripts`：脚本纯函数单测（`node --test scripts/test/*.test.mjs`；受限沙箱下逐文件 `node <file>` 直跑）
- `scripts/verify`：里程碑验收冒烟

## 当前进度

- [x] v0：文档完备
- [x] M0：项目骨架与工程化（完成，验收见 docs/10 §12 与 CHANGELOG；打包安装待 Windows 开发者模式，见 docs/10 §10）
  - [x] 0.0 环境准备 ｜ 0.1 仓库初始化 ｜ 0.2 后端骨架 + /health ｜ 0.3 MySQL 连接 + 幂等建表 ｜ 0.4 workspace CRUD ｜ 0.5 前端工程 + 首页连通 ｜ 0.6 Electron 壳
  - [x] 0.7 一键脚本与打包 ｜ 0.8 M0 总验收（7/8 项硬证据通过；打包安装为环境待办）
- [x] M1：工作区 + 树状思维导图（实现完成；完整验收清单含性能项待最终 M1 验收）
  - [x] 工作区完整 CRUD + 工作区首页（详情/更新/级联删除；列表重命名/删除/详情页）
  - [x] 导图数据层：mindmap CRUD + content_json 存取 + search_text/node_count 维护 + PUT 乐观锁；工作区首页导图列表/新建/删除
  - [x] 树状模式画布（节点渲染/增删改/拖拽改层级/折叠/自研布局/缩放平移；React Flow 渲染 + 手动保存）
  - [x] 撤销/重做 ｜ 整图防抖保存（800ms）+ 乐观锁冲突提示
- [x] M2：自由画布模式（双模式）——已总验收（07 §5 全清单 + GUI 实机验证 23 项全过，见 CHANGELOG 会话 16）
  - [x] M2 任务一：画布模式基础（双模式切换、自由拖拽/连线、坐标持久化、严格树判定 + 三选一）
  - [x] 节点形状（圆角矩形/矩形/椭圆/菱形）+ 颜色
  - [x] 框选多选、批量删除/移动（P1）｜ 自由便签（P1）
  - [x] M2 总验收（100 节点拖拽流畅、GUI 实机验证：`node scripts/verify-m2-gui.mjs` 输出 M2 GUI: ALL PASS；人工验收反馈修复见 CHANGELOG 会话 17-20，回归套件已扩至 33 项）
- [x] M3：过程记录（灵魂功能，含 Git 绑定）——已完成，总验收全过（07 §6 全清单：10 条条目 ≤10s/条、commit ≤10s 感知 + 一键绑定、徽标/详情弹层/解绑、强杀重启完整、1000 条目 8.6ms、Git 面板与 git log 一致、dogfooding 导出往返 21/21 还原）
  - [x] M3 任务一：会话管理 + 时间线条目（开始/结束/列表/删除、start_head/end_head、总结写 review 条目；条目追加/编辑/删除、seq 事务分配、标签即时创建；前端会话列表/详情页；后端 83 + 前端 79 单测、SMOKE ALL PASS，见 CHANGELOG 会话 21）
  - [x] M3 任务二：快速记录框 + 时间线视图（底部常驻/Enter 提交/类型记忆/Ctrl+E；类型着色/图标/时间戳/无限滚动每页 50；前端 92/92 单测、1000 条目分页 4.8~13.7ms；**本会话起过程记录迁移到产品本身**，见产品工作区「TrailMind 开发」）
  - [x] M3 任务三：Git 服务（JGit）——仓库校验/提交历史读取/5s 新提交感知 + 未绑定缓冲/绑定解绑（entry_commit）/建议卡片（同会话最多 3 次提醒）/Git 时间线面板；后端 111 + 前端 106 单测、SMOKE ALL PASS 含 git 往返，过程记录见产品工作区「TrailMind 开发」
  - [x] M3 任务四：条目卡片完善（Markdown 渲染 GFM、commit 徽标 + 详情弹层 + 解绑）+ M3 总验收；会话 Markdown 导出提前落地（06 §4 协议 + 解析器 + 往返测试）；后端 120 + 前端 114 单测、SMOKE 8/8 含 M3 总验收段，过程记录见产品工作区「TrailMind 开发」
- [x] M4 任务一：全局搜索——已完成（FULLTEXT ngram 布尔模式 + 短词/单字 LIKE 兜底、按类型分组（导图/条目/会话）、片段 + 关键词高亮、结果跳转（导图命中节点/条目 seq 定位，闪烁 2s）；后端 145 + 前端 130 单测、SMOKE 9/9 含搜索往返段、N3 实测 1 万条目首查 11ms；过程记录见产品工作区「TrailMind 开发」）
- [x] M4 任务二：标签——已完成（工作区级管理：创建/重命名/合并/删除 + 列表计数，重命名经 tag.id 引用全局生效、合并=条目重挂目标后删源；按标签过滤：工作区标签面板 + 会话过滤下拉，即时生效；后端 160 + 前端 138 单测、SMOKE 10/10 含标签往返段；过程记录见产品工作区「TrailMind 开发」）
- [x] M4 任务三：导出——已完成（会话 → Markdown 已随 M3 提前落地；新增会话 → JSON「trailmind-session-json v1」、导图 → PNG 整图「Java2D 绘制，画布坐标优先/树布局兜底，最长边 4096 等比缩放」与 OPML「parentId 派生树，_note/category 保留备注标签，自由边无法表达故忽略」；导出前先保存未落库修改；后端 169 + 前端 144 + 脚本 25 单测、SMOKE 11/11 含导出往返段；过程记录见产品工作区「TrailMind 开发」）
- [x] M4 任务四：设置页——已完成（数据库连接信息只读展示 host/port/库名/用户名/密码是否已配置（密码不回传）；主题 light/dark/system 三选一默认跟随系统，切换即时生效落库 setting 表，全站 CSS 变量深色主题（导图节点色板浅底深字保持便签效果）；默认仓库路径为会话创建回退链末端「会话 → 工作区 → 全局默认」，须为含 .git 目录的真实仓库；入口 ⚙ 按钮 + Ctrl+,；后端 186 + 前端 153 单测、SMOKE 12/12 含设置往返段；过程记录见产品工作区「TrailMind 开发」）
- [x] M4 任务五：空态与引导——已完成（03 §7 全部：新工作区居中引导卡片「新建第一张导图 / 开始第一次会话」+ 30 秒快速上手三步提示，导图与会话均空时展示、入口按钮聚焦对应创建输入框；会话 Git 面板无提交空态文案「尚未检测到提交，先关联仓库或完成一次 git commit」；搜索无结果空态「未找到，试试其他关键词」+「按标签浏览」快速过滤入口，跳转工作区标签面板并聚焦闪烁 2s；绑定建议同一会话最多 3 次提醒为 M3 任务三已实现，本轮验证单测覆盖；前端 158 单测、SMOKE 12/12 含全段回归；过程记录见产品工作区「TrailMind 开发」，会话「M4 任务五：空态与引导」）
- [x] M4 任务六：全量备份导出——已完成（`POST /backup/export` 导出全部表（v1.1 起 9 张，含 node_entry）为「trailmind-backup」v1 JSON，JDK 内置 ZipOutputStream 压缩 zip（零依赖）后 Base64 返回，协议与 06 §4A 同风格（format/version/exportedAt + 时间固定到秒），非表字段不进入备份，供 P2 导入恢复；设置页新增「数据备份」节导出全量备份按钮（zip Blob 下载）；verify.mjs 新增 unzipBackupJson 纯函数（Node 内建 zlib 解析 EOCD/中央目录/本地头）+ 备份往返段；后端 189 + 前端 160 + 脚本 28 单测、SMOKE 13/13 含备份往返段；过程记录见产品工作区「TrailMind 开发」，会话「M4 任务六：全量备份导出」）
- [x] M4 任务七：性能回归——已完成（04 §8 全预算 GUI 实机复测：新增 `scripts/perf-regression.mjs`（CDP + 合成事件 + rAF 帧率 + 页面内打点），N1 画布 500 节点缩放 194fps / 平移 165.5fps（≥45fps）、增删改 92/30/9ms（≤100ms）；N2 时间线 1000 条首屏 48ms（≤500ms）+ 分页 10ms；N3 复跑 perf-search.mjs 首查 43ms / 缓存 3ms（≤1s）；N4 参考 3098ms（正式验收仍为打包安装环境待办）；脚本单测 5、PERF-REGRESSION 12/12 ALL PASS；过程记录见产品工作区「TrailMind 开发」，会话「M4 任务七：性能回归」）
- [x] M4 任务八：缺陷清理——已完成（主路径冒烟回归：冒烟 13→14 段 ALL PASS（补导图重命名往返段）、后端 192 + 前端 161 + 脚本 33 单测、GUI 冒烟 31/31 全绿；补全 P0 遗留「导图重命名 PRD B4」——后端 PATCH /mindmaps/{id} 同步 search_text 的 name 部分 + 前端导图列表行内重命名 + 冒烟往返段；修正 07 §7 断网验收项编号错位为 PRD §6.5；过程记录见产品工作区「TrailMind 开发」，会话「M4 任务八：缺陷清理（主路径冒烟回归）」）
- [x] M4 收尾验收：已完成（07 §7 未勾两项全勾：① 断网状态全功能可用——死代理模拟断网实测（`OFFLINE_MODE=1 node scripts/verify-m2-gui.mjs` → M2 GUI 32/32：31 项冒烟在死代理下全过 + 运行期连接审计 3 采样 19-24 连接/6 进程全部仅回环），另附人工断网复测清单（07 §7）；② 7 天后复盘路径——「七日复盘·夹具会话」时间戳回填 10 天前，`node scripts/verify-m4-acceptance.mjs` → M4 ACCEPTANCE 10/10（搜索命中/标签过滤/会话打开条目渲染（review）/导出协议；GUI 实机 3 项 + API 5 项）；脚本单测 33→41、SMOKE 14 段 ALL PASS；过程记录见产品工作区「TrailMind 开发」，会话「M4 收尾验收」）
- [x] v1.1 P1：导图↔记录联动——已完成（07 §10 全清单：node_entry 第 9 张表（关系不入 content_json，05 §4 保存语义补充）；双向替换接口 PUT /mindmaps/{id}/nodes/{nodeId}/links 与 PUT /entries/{id}/nodes（先清后插幂等 + 同工作区校验）；双向查询（挂接图/节点挂接详情/条目引用列表/会话批量回填）+ 选择器（节点搜索含祖先链 path、工作区最近条目）；级联删除与整图保存差异清理；备份 9 表（trailmind-backup v1 形态不变）；前端节点 📎 挂接徽标 + 详情弹层（点击条目跳转会话定位闪烁）+ 挂接管理对话框、条目引用 chips（点击跳转导图节点闪烁）+ 引用管理对话框 + App 双向跳转接线；导出协议（06 §4/§4A）不变由全量备份覆盖；后端 192 → 216、前端 161 → 178、脚本 41 单测、SMOKE 14 → 15 段 ALL PASS；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1 导图↔记录联动」）
- [x] v1.1 P1「B2 完善：连线标签」——已完成（07 §11 全清单，PRD B2.2 验收要点「可编辑标签」；便签/框选已于 M2 落地）：画布自由连线标签——自定义边 FreeEdge（贝塞尔 + 箭头 + 中点胶囊标签，05 §4 edges[].label）；双击连线/标签进入编辑（Enter 确认 / Esc 取消 / 失焦提交，空白清除标签），提交经 store updateEdgeLabel 统一 apply（撤销/重做 + 800ms 防抖保存）；PNG 整图导出绘制自由边标签（贝塞尔中点 t=0.5 白底胶囊，与前端几何同构）；存储链路零改动（label 字段与 search_text 含边 label 为 M1/05 §4 既有能力，verify 导图往返段早已断言）；前端 178 → 188、后端 216 → 217 单测、SMOKE 15 段 ALL PASS；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1「B2 完善：连线标签」」）
- [x] v1.1 P1「C2.4 补记时间 / C2.5 插入条目」——已完成（07 §12 全清单，PRD C2.4/C2.5 补录场景）：追加/编辑条目可指定创建时间（ISO-8601 精确到秒，编辑面板 datetime-local 秒级输入、未改动不覆盖）；条目卡片「插入」→ 插入到该条之后（afterSeq，0=最前，越界 400），其后条目 seq+1 重排（EntryMapper.shiftSeq 降序更新，事务内）；GlobalExceptionHandler 补请求体不可读 → 400；存储链路零改动（created_at/seq 既有列）；后端 217 → 225、前端 188 → 197 单测、SMOKE 15 → 16 段 ALL PASS（新增条目插入/补记往返段）；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1「C2.4 补记时间 / C2.5 插入条目」」）
- [x] v1.1 P1「C3.6 diff 预览」——已完成（07 §13 全清单，PRD C3.5「diff 预览 P1」，04 §5 契约自 M3 起预留）：提交详情弹层 Diff 预览——后端 `GET /git/repo/commits/{hash}/diff`（JGit DiffFormatter 相对首父 unified diff，根提交全量按新增展示；每文件 {path, diff, added, deleted}，countDiffLines 纯函数统计；文件数 >100 或 >256KB 截断标记 truncated）；前端 CommitDetailModal 每文件 details 折叠 +/- 行着色 + 增删徽标 + 截断提示，diff 失败降级不阻塞详情；存储/导出零改动（diff 实时只读不落库）；后端 225 → 231、前端 197 → 202 单测、SMOKE 16 段 ALL PASS（git 段内补 diff 断言）；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1「C3.6 diff 预览」」）
- [x] v1.1 P1「标签云」——已完成（07 §14 全清单，PRD D4「标签云视图 P1」）：工作区标签面板顶部标签云——TagCloud 组件按使用计数分档字号（sm/md/lg/xl）+ 热度降序 + 循环色板着色，点击即时过滤（与列表同一 openFilter 路径）；tagCloudUtil.ts 纯函数（档位/色板/稳定排序）；管理操作仍在列表；后端零改动（数据源既有 GET /tags）；前端 202 → 206 单测、SMOKE 16 段回归全过；防坑：Windows 大小写不敏感导致 TagCloud.tsx 与 tagCloud.ts 冲突（import 解析到纯函数文件），纯函数改名 tagCloudUtil.ts；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1「标签云」」）
- [x] v1.1 P1「自适应缩放」——已完成（07 §15 全清单，PRD §5 P1）：画布视图随内容变化自动适应——fitCheck.ts 纯函数 contentExceedsViewport（包围盒 vs 视口可见区 flow 坐标换算，padRatio 边距）；MindMapEditor 三触发点（内容/布局变化防抖 300ms、画布拖拽停止双 rAF、window resize），仅当超出视口才 fitView（padding 0.12 动画 300ms），未超出保持视野不打扰；实时节点取 React Flow 实例 getNodes（拖拽后闭包滞后）；v12 无 onResize prop 改 window resize 监听；前端 206 → 215 单测（fitCheck 9 条）、SMOKE 16 段回归全过；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1「自适应缩放」」）
- [x] v1.1 P1「多会话并行视图」——已完成（07 §16 全清单，PRD §5 P1 / 02 §7「v1.1 再评估」落地 Tab 式）：App 会话视图改标签式——sessionTabs 全部挂载（非激活 display:none）状态各自保留（滚动/过滤/编辑）；标签栏点击激活/× 关闭（关激活自动切前一个）/「＋」回工作区继续打开（标签保留）；「← 返回」=关当前标签；标题占位 + getSession(size=1) 轻量回填；搜索/标签/联动跳转 upsert 标签，进导图清空；ARIA tablist/tab/tabpanel；前端 215 → 216 单测（多会话全流程）、SMOKE 16 段回归全过；**v1.1 P1 至此全部完成**；过程记录见产品工作区「TrailMind 开发」，会话「v1.1 P1「多会话并行视图」」）
- [x] v1.1 缺陷修复集（T4 评估落地）——已完成（07 §17）：① 会话标签栏 sticky 常驻；② 工作区计数实时刷新；③ 连线标签改纯文字浮于线条上方（去白底胶囊）；④ 进入导图自动适应改 React Flow fitView prop（测量完成即解析，首开/二次打开一致），按用户建议抽取 fitToView 与「适应视图」按钮共用并平滑动画（duration 300），verify-m2-gui 新增 S0d/S6a1 回归（M2 GUI 33/33）；【后续修复】fitView prop 的 fitViewQueued 在首个 updateNodeInternals 成功即解析、彼时仅部分节点已测量（getFitViewNodes 过滤未测量节点→包围盒残缺→错配，之后 fitViewQueued 已 false 不再重算；autoFit 兜底仅「超出视口」才触发，错配缩放过小亦不触发→用户须多次缩放，百节点/主图/asdfsda 复现），改由 InitialFitController（ReactFlow 子树内 useNodesInitialized 翻转=全部测量完成后再 fitView）承担首开/切图适应，移除 fitView prop、computeFitViewport 兜底；前端单测 224、tsc 通过；⑤ 连线标签 absolute 定位防多标签堆叠下移 + 上浮贴线；前端 218 单测、tsc 通过、后端 MindmapExportServiceTest 7/7、SMOKE 16 段回归；过程记录见产品工作区「TrailMind 开发」
- [x] 增量任务：批量删除 + 重命名失焦退出（用户即时需求，07 §18）——已完成：① 批量删除（4 列表：工作区/导图/会话/标签，后端 `POST /<entity>/batch-delete` 共享 `BatchDeleteRequest` + `@Transactional` 逐个级联、缺失 ID 整体回滚不删任何；前端 `useBatchSelect` hook + `BatchSelectToolbar` + `batchSelection` 纯函数，「选择模式」开关〔默认隐藏复选框〕+ 全选 + 批量删除（N）+ 二次确认）；② 重命名点击空白退出（`renameBlur` 纯函数 `focusLeftEditor`，relatedTarget 机制；WorkspaceItem/MindmapItem/TagSection input `onBlur` 失焦丢弃草稿保留原内容，Enter 仍保存、容器内按钮不触发）；后端 231 → 243（+12）、前端 → 239（+15：batchSelection 5 / renameBlur 4 / App 4 / TagSection 2）、tsc 通过、SMOKE 16 → 17 段 ALL PASS（含批量删除真实事务回滚段）；过程记录见产品工作区「TrailMind 开发」
- [x] 缺陷修复一：重命名工作区后列表计数归零（用户反馈，07 §19）——已完成：`useAppStore.rename` 用 `PUT /workspaces/{id}` 响应整对象替换列表项，而 `WorkspaceService.update` 经 `selectById` 不填充 `mindmapCount/sessionCount`（`@TableField(exist=false)`）→ 列表 `?? 0` 归零（07 §17 修复二遗漏的重命名路径）；后端 `WorkspaceMapper.selectWithCounts` + `update` 改回带计数单行查询（根因）+ 前端 `useAppStore.rename` 合并 `updated.mindmapCount ?? w.mindmapCount`（防御）；后端 243、前端 242 单测全绿、tsc 通过
- [x] 缺陷修复二：第三次进入导图适应视图失效停在左上角（用户反馈，07 §19）——**已完成**：先重建当前 HEAD（3c41383，InitialFitController 基线）的 frontend/dist 复现原 bug，加临时打点（InitialFitController 生命周期 + 内容 effect setNodes measured 分布 + RF store nodesInitialized/measured 转换）采集真实时序，**GUI 实机证实根因**：主路径 effect 依赖 `useNodesInitialized`，内容 effect 每次 `setNodes(buildNodes)` 重建节点对象使 React Flow `adoptUserNodes` 重置 `measured` → `useNodesInitialized` 翻 false → effect 清理 `cancelAnimationFrame` 掉已排程的双 rAF `fitView`，且 `doneKey` 已置位阻断重排与 800ms 兜底；是否失效取决于 outer rAF 与 cleanup 的子帧竞态（约第三次起，连接预热后 links 2 帧内返回时复现）。打点亦证 `measured` 确经 ResizeObserver 回填（0/11→11/11 约4ms），故上一会话 `carryMeasured`（保留旧 measured）前提错误、反致首开失效。修复：主路径 effect 不再依赖 `useNodesInitialized`，改 rAF 轮询 `rf.getNodes()` 的 measured，全部测量完成即一次性 `fitView` 并置 `doneKey`（提交 69f1954）。验收：GUI 实机同图 ×8 + 跨图交替 ×6 全部已适应、前端 242/242 + tsc、verify-m2-gui 33/33（S0d/S6a1）；过程记录见产品工作区「TrailMind 开发」

- [x] v1.2 P2：导入恢复——已完成（07 §20 全清单，PRD E5「导入恢复」）：`POST /backup/import` 全量恢复——`BackupRestoreService.restore(base64)` 解 zip→校验 format/version→单 `@Transactional` 清空 9 表+按原 id 回填（保留主键保证 workspace_id/session_id/entry_id/mindmap_id 引用、content_json 节点 id、entry_commit/node_entry 关联一致；InnoDB 显式 id 回填后自动推进自增计数）→RestoreSummary；校验失败（空/非 zip/格式/版本/JSON）→ 400 不写库，写入失败事务回滚；前端 `SettingsPanel`「数据恢复」节（选 zip→二次确认→摘要+刷新，`utils/backupImport` 纯函数 arrayBufferToBase64/readFileAsArrayBuffer FileReader 兼容 jsdom/formatRestoreSummary）；备份协议 trailmind-backup v1 未改动（导入据此重建）；后端 243 → 252（+BackupRestoreServiceTest 8 + BackupControllerTest 1）、前端 242 → 251（+backupImport 6 + SettingsPanel 3）、脚本 41 单测、tsc 通过、SMOKE 16 → 17 段 ALL PASS（新增导入恢复段，恢复 543 行）；过程记录见产品工作区「TrailMind 开发」，会话「v1.2 P2 备份导入恢复」

- [x] v1.2 P2：Markdown 大纲导出——已完成（07 §21 全清单，PRD B5）：导图第三种导出格式 type=MD，与 OPML 同棵 parentId 派生树，输出 ATX H1 标题 + 嵌套无序列表（2 空格/层）+ note 作 blockquote 子行 + tags 以 # 前缀内联（自由连线忽略）；抽取 buildChildren/resolveRoot 供 OPML/MD 共享；前端工具栏「导出 MD」按钮复用 downloadTextFile；scripts/mindmap-export.mjs 增 parseMarkdownOutline 还原层级/文本/备注/标签；非 06 会话导出协议（同 OPML，无需升 version，落 04 §6.7）；后端 252 → 254（+MindmapExportServiceTest 2）、脚本 41 → 43（+parseMarkdownOutline 2）、前端 251、tsc 通过、SMOKE 17 段 ALL PASS（导出段增 MD 往返，原 type=MD 非法断言改 DOC）；过程记录见产品工作区「TrailMind 开发」，会话「v1.2 P2 Markdown 大纲导出」

- [x] v1.2 P2：多标签批量合并——已完成（07 §22 全清单，PRD D3）：选 N 个标签→合并到一个目标（条目重挂目标、源删除）；后端 TagService.mergeBatch 循环 merge（跳过 target、事务回滚）+ POST /tags/batch-merge；前端 BatchSelectToolbar 增可选 onMerge（≥2 选中可用）、TagSection 增目标选择器 + batchMergeConfirmText 二次确认（复用 §18 useBatchSelect）；与单合并、§18 批量删除对称配套；后端 254 → 258（+TagServiceTest 4）、前端 251 → 253（+TagSection 1 + batchSelection 1）、脚本 43、tsc 通过、SMOKE 17 段 ALL PASS（标签段增批量合并子块）；过程记录见产品工作区「TrailMind 开发」，会话「v1.2 P2 多标签批量合并」

- [x] v1.2 P2：自定义快捷键——已完成（07 §23 全清单，PRD §5 P2）：设置页「快捷键」节列 03 §5 落地 10 项，点击修改捕获键位 + 冲突检测 + 持久化 setting 表 `keymap` diff JSON（空白=重置默认）；3 处 handler（App/MindMapEditor/SessionView）改读 keymap（默认=03 §5 不变，Ctrl+Y 保留重做别名）；后端 SettingsService/Controller 增 keymap 字段（GET/PUT，PATCH 语义）；前端 utils/keymap.ts 纯函数（DEFAULT_KEYMAP/parse/serialize/format/comboFromEvent/matchesCombo/findConflict）+ useKeymap hook + useSettingsStore.setKeymap + SettingsPanel 快捷键节（capture 拦全局 handler/冲突拒绝/Esc 取消/单项与全部恢复默认）；Enter 提交与 Ctrl+W 关闭视图暂不纳入可定制集；后端 258 → 262（+SettingsServiceTest 4）、前端 253 → 265（+keymap 9 + SettingsPanel 3）、脚本 43、tsc 通过、SMOKE 17 段 ALL PASS（设置段增 keymap 往返子块）；过程记录见产品工作区「TrailMind 开发」，会话「v1.2 P2 自定义快捷键」

- [x] 前端美化：悬浮岛式侧边栏——已完成（07 §24，用户即时美化需求，非 PRD §5 项）：悬浮岛式可隐藏双列壳层（顶栏 + 可隐藏 sidebar island + main island，`--shadow` 浮岛投影，原 640px 居中单列废弃）；`features/sidebar/Sidebar.tsx`（新）多级树（工作区作父节点→导图/会话[时间轴+状态点]/标签三组）；提取 `MindmapListSection`（镜像 SessionSection）；`utils/toast.ts`+`utils/undoDelete.ts`+`components/Toaster.tsx` 撤销 toast（乐观移除→撤销→到期真删，失败回退）；侧边栏单条删除接 undo-toast（工作区/导图/会话/标签），批量保留二次确认；App.tsx 右侧视图机 overview/导图(内联右侧，去 `position:fixed` 全屏、由 `.main-content.editor-mode` 满高 flex 承载、侧边栏常驻)/会话卡片标签/标签云 + workspace undo pending 过滤；侧边栏宽度可拖拽（`sidebar-resizer`，220–560，localStorage 持久化，拖拽期禁用过渡、mouseup 派发 resize 触发导图自适应）；`test/setup.ts` 增 ResizeObserver 桩（jsdom 无此 API、React Flow 测量依赖）；保留搜索/联动/标签聚焦/多会话/keymap 全部导航；前端 265 → 281（+toast 11 + App undo 2 + 内联导图/拖拽宽度/隐藏手柄 3）、tsc 通过、后端 262 不变（零后端改动）。注：导图内联与可拖拽宽度为用户反馈增补；「删除未现撤销 toast/二次确认」根因为运行了 §24 之前 stale `frontend/dist`（dist gitignore 不入库、Electron 加载本地构建产物），源码本身正确（`deleteWithUndo`+`Toaster`+批量 `confirm()` 已接线且有单测），重建 dist 后即恢复；过程记录见产品工作区「TrailMind 开发」，会话「前端美化：悬浮岛式侧边栏」

- [x] 缺陷修复三：切图往返随机「进入导图无法自动适应」（用户反馈，07 §25）——已完成：根因为 §19 修复二门控只校验「store 全部节点已测量」不校验节点归属，切图时 MindMapEditor 不重挂载（RF store 持久）、store 的 content 在 fetch 返回前不清空，fitView 用上一图边界算缩放且 doneKey 记到新图 key（Electron 实机 CDP + [fitdbg] 埋点反解证实：切回 26 节点图时 fit 用 4 节点旧边界、zoom 1.325、包围盒 y1=2426 溢出）；修复双保险——`fitCheck.ts` 纯函数 `nodesReadyForFit`（数量相等 + id 属本图 + 宽高已测量）门控 fitView + `useMindmapStore.load` 开头清空旧 content 消除陈旧窗口；前端 281 → 287 单测、tsc 通过、Electron CDP 往返压测 19 轮 0 失败、npm run build BUILD SUCCESS；过程记录见产品工作区「TrailMind 开发」

- [x] 自包含打包：壳与打包脚本改绑便携 MySQL（07 §26）——S1+S2+S5 已完成：原 Phase 0–4 已实现但端到端被「**MariaDB 不支持 MySQL `WITH PARSER ngram`**」阻塞（schema.sql/搜索建表即失败）。决策改捆绑**便携 MySQL 8.4 LTS**（用户三问确认：MySQL / NSIS 安装包 / 本期删 Electron），零搜索改动保留 ngram 与 N3 性能契约；`orchestrator.go` → `mysql.go`（`mysqld --initialize-insecure --basedir` + `--mysqlx=OFF` + `mysqladmin ping` 就绪判定，20 → **23 条 Go 单测**）、`mariadb-process.js` → `mysql-process.js`（22 条）、`package-desktop.mjs` 三级就位回退（12 条）；**新增强杀孤儿清理**（运行态文件 `%APPDATA%\TrailMind\run.json`，下次启动按「先后端后库」清理，修 M0/M2「强杀重启无残留」）；新增打包产物验收脚本 `scripts/e2e-packaged.mjs`（**S2 E2E ALL PASS 10/10**：初始化→建 9 表→**ngram 建索引**→search_text 维护→中文全文搜索命中→退出无残留）与 `scripts/e2e-shell.mjs`（**S2b SHELL ALL PASS 5/5**：壳自初始化+拉库+拉后端，强杀后重启清理孤儿并自行就绪，Electron 删除后复跑仍 ALL PASS）。**S5 已落地**：Electron 壳（`desktop/main|preload|test|package.json|electron-builder.yml` + `node_modules` 629MB）删除；`npm run launch` 改起壳、新增 `npm run dev:shell`、`npm run package` 改自包含打包、新增 `npm run package:installer`（NSIS）；`scripts/lib/shell-launcher.mjs`（壳启动器 + WebView2 `--remote-debugging-port` 开 CDP，15 条单测）与 `scripts/lib/proc.mjs`（killProcessTree 等，5 条单测）；`verify-m2-gui`/`perf-regression`/`verify-m4-acceptance` 三脚本已迁到壳 + CDP 并保持纯函数单测全绿。新增 `scripts/package-installer.mjs`（自生成 .nsi 解决「Wails 内置 NSIS 模板只带壳 exe」问题，14 条单测；实跑已生成脚本并正确报「缺 NSIS + 下载指引」）。回归：后端 **266** + 前端 **287** + 脚本 **105** 单测全绿；过程记录 `docs/superpowers/sessions/2026-09-17-wails-packaging.md`。**剩余：S3 实机出安装包（需人工装 NSIS）、S4 图标换图与 N4 启动验收、GUI 脚本实机复跑（需全权限会话）**

- [x] 接手清理：封装残留净化与打包链路修复（07 §27）——已完成：删除 Electron 用户数据/旧日志、混合态 `release/`（700MB）、过期 MariaDB zip 与诊断脚本；修复四处真实缺陷——① `e2e-*` 脚本硬编码旧仓库 `E://DeepseekHarness` 全改仓库相对路径、② jpackage 只读 exe 导致 `mvn clean` 失败（第二次打包必挂）→ 打完 chmod、③ `preferJdkDir` 无 21 回退 17（Java 21 字节码打不出可运行 runtime）→ 只升不降 + `parseJdkMajor`、④ `dev:shell` 只重建 target 不同步 release（壳跑 stale 产物）→ 每次重建并同步；另修 Git Bash 下 `tar.exe` 把盘符当远程主机（改用 System32 bsdtar）与孤儿清理 pid 复用误杀（先核对映像名）。校验：后端 266 / 前端 287 / 脚本 105 / Go 25 全绿；`npm run package` 成功产出 `release/`（壳 + 便携 MySQL 8.4.6 + 后端 app-image）；`e2e-packaged` 10/10、`e2e-shell` 5/5；壳实机 13306→17860 health 200，WebView2 已加载页面。过程记录 `docs/superpowers/sessions/2026-11-22-cleanup.md`

- [x] 界面原型 02 实装（办公静音版 UI，07 §28）——已完成：全局 token 重写（低饱和橄榄主色 / 暖纸浅色 / 中性石墨黑暗色、圆角 8·6、hover 与条目类型色变量、`--on-accent` 对比度保障）；壳层平铺（40px 顶栏：品牌 + 当前视图名 + 主题按钮 + 侧栏开关，取消悬浮岛圆角留白）；侧栏三段式（头部固定：标题 + 折叠 + 新建工作区；中部滚动分组，组间 16px > 行间 4px，分割线只分大块；底部固定：设置 / 搜索 / 后端版本）；当前工作区 / 导图 / 会话主色实底高亮；画布点阵背景 + token 化；tsc 通过、前端 **293** 测试（+6）。原型与说明 `docs/prototypes/2026-11-22-ui/`；偏差：产品无账户体系（底部入口为设置/搜索/版本），右侧检视栏与横向纸带为原型专属布局未实装。

- [x] **界面原型 02 严格实装重做 + Wails frameless 同源反代封装（07 §29）**——已完成：§28 只换 token 被判「与操作前无异」，本轮按 `docs/prototypes/2026-11-22-ui/index.html` 严格重做壳层与主路径——40px 顶栏（品牌 + 居中标题 + 主题 + 自绘窗口三键）/ 60px 工作区头 / 248px 侧栏（折叠 56px 轨道，工作区 switcher + 导图/会话/标签/最近提交 + 新建/设置/搜索/版本）/ 画布列（40px 工具条 + 原型节点卡片 + 80px 纸张会话带）/ 300px 节点详情检视栏（关联提交/关联记录/标签/样式浮层/定位/解除挂接）/ 72px 全局快速记录条（类型菜单 + 写入本次会话 + 导图下挂接选中节点）；无 animation/transition；保留双模式、撤销重做、便签、框选、连线标签、联动、批量、导入导出、快捷键。**Wails 壳改 frameless 1440×900 + AssetServer 同源反代**（窗口 `wails.localhost`，注入 runtime.js 自绘窗口按钮，HTML no-store，后端不可达 502，`proxy_test.go` 20 子测试）。验收：前端 **307** 单测 + tsc、后端 **266**、Go 壳 **25+20**、脚本 **114**；新增 `npm run verify:ui`（原型 vs 打包产品 50 项对拍）→ **UI-PARITY ALL PASS（50/50）**；`npm run package` 自包含产物实机运行，Wails 窗口截图 + 最小化/最大化按钮实测生效（证明 runtime 注入成功）。过程记录 `docs/superpowers/sessions/2026-11-22-ui-parity-wails.md`。

- [x] **旧打包清理 + 移除自定义快捷键 + 原型 02 完整修复与方案 A 交互重做（07 §30，2026-12，暂未打包 Wails）**——已完成：清理约 3.2GB 旧打包/调试垃圾（保留 `desktop/vendor/mysql-8.4.6-winx64.zip` 248.69MB）；彻底移除前后端 `keymap` 体系与设置页「快捷键」卡片；修通树状模式常驻 `<Handle>` 连线+箭头与画布模式蓝色虚线贝塞尔曲线、增强点阵可见度、规整 210px 卡片、去掉全部 `duration: 300` 动画、浏览器态隐藏空窗口三键、默认直达三栏导图工作台、退休 `Toaster`/`.mm-toast` 并收敛状态与撤销到底部 72px 快速记录条；全面实装方案 A 交互（全局右键菜单 `ContextMenu.tsx`、右缘微锚点、即点即改 `NodeInspector` 标题/摘句/标签/内联勾选关联记录、`SessionTape` 拖拽挂接节点）；补齐 `SearchOverlay` `↑↓`/`Enter` 键盘选择与 `verify-ui-parity.mjs` 连线数量硬断言。验证：前端 `tsc` 0 错 + vitest **309/309**（39 文件）、后端 `mvn test` **262/262**、脚本 **115/115**。

- [x] **统一弹性画布 + 结构/合并手柄 + 全站细节打磨（07 §31，2026-12，暂未打包 Wails）**——已完成：取消「树状 / 画布」双模式割裂与非树边三选一弹窗，父链圆角正交实线与蓝色虚线自由边共存；`content.ts` 新增 `order`/`reparentNode`/`reorderSibling`/`mergeNodes`，`structureDrag.ts` 负责落点判定与无重叠新节点落点；本体拖拽默认移动单节点（按住 `Shift` 拖动整棵子树），非根节点左缘专属 6 点手柄拖动调层级/顺序、按住 `Ctrl` 拖入执行无损合并（含挂接迁移与撤销）；「整理布局」原地重排并保留自由边/便签；升级 8 色低饱和文具色板、`Icons.tsx` 线性 SVG 图标集、悬停显隐条目操作、总览标签可点筛选、`TagSection` 对齐、深色主按钮一致与 `App.tsx` 开发态后端启动自动重试。验证：前端 `tsc` 0 错 + vitest **327/327**（40 文件）、脚本 **115/115**。

- [x] **AI 自动记录与受控生长 Phase 1：MCP Server + 4 道硬闸门 + 虚线萌芽态 + SSE 实时同步（07 §32，2026-12，暂未打包 Wails）**——已完成：后端新增 `LiveEventHub`+`GET /api/v1/events`、`MindmapSproutUtil`（深度≤4层/单父≤8子/标题≤40/摘句≤120）、`AgentService`+`AgentController`（`context`/`milestone`/`sprout`/`prune`/`setup`），零改表；新建 `mcp/` 独立 Stdio MCP Server（6 工具 + `trailmind_handoff` prompt，单会话自动生长上限闸门）与 `docs/templates/trailmind-agent-rules.md`；前端新增 `draft`/`source` 虚线萌芽态、`AI 新枝 ✓` 角标、工具条「全部确认」、编辑/拖动/合并自动转正、SSE 无感热刷新，以及设置页「AI 自动记录接入（MCP）」卡片（Antigravity / DeepSeek Harness / Workbuddy 一键复制配置与协作规则）。验证：后端 `mvn test` **271/271**、MCP **4/4**、前端 `tsc` 0 错 + vitest **333/333**（40 文件）、脚本 **115/115**。

- [x] **`beautiful-ui` 全站美学与交互精修（07 §33，2026-12，暂未打包 Wails）**——已完成：后端新增 `GET /api/v1/mindmaps/{id}/link-summary` 节点类型聚合接口；退休底部 72px 全局通栏，新建按需 `StatusPill` 胶囊，快速记录迁入右侧检视栏底部与会话页底部（收简为 4 主类型胶囊「拍板/踩坑/进展/待办」+ `…` 其余 7 类）；导图节点卡片直显彩色语义微标（`踩坑>拍板>待办>进展`）；检视栏未选中态升级「导图概览指挥板」、选中态去重复元信息；`SessionTape` 可折叠至 34px 单行条；顶栏 36px + 导图头 46px 瘦身；分屏抽屉开关、暗色柔和主按钮 `#7f8f6f`、全站字号下限 11px、侧栏 `.sec-tools` 键盘可达、120ms 克制微过渡（遵守 `prefers-reduced-motion`）。验证：后端 `mvn test` **272/272**、前端 `tsc` 0 错 + vitest **340/340**（42 文件）、MCP **4/4**、脚本 **115/115**。

- [x] **路线A：Antigravity极简扁平侧栏+顶栏导图/会话切换器+浏览器去冗余顶栏（07 §34，2026-12，暂未打包Wails）**——已完成：新增`sidebarState.ts`纯函数（`localStorage`固定项目、排序、紧凑相对时间、导航历史栈）与线性SVG图标；`Sidebar`收敛为顶部图标行/新建项目/时间线/AI接入/已固定与最近/设置+主题（折叠56px轨道条件渲染）；`TopBar`在纯浏览器态隐藏释放36px，Wails壳保留完整窗口控制；`WorkspaceHeader`迁入`.main-col`顶部并新增导图/会话切换浮层（支持内联新建/重命名/删除），移除重复搜索按钮；`SettingsPanel`支持`AI 接入`直达聚焦`#mcp-setup`。验证：前端`tsc`0错+vitest**344/344**（43文件）、MCP**4/4**、脚本**115/115**。

- [x] **路线A实机7项问题修复+去标签+Antigravity居中弹窗设置页（07 §35，2026-12，暂未打包Wails）**——已完成：`useWorkspaceIndex`加`loadedWsId`同步守卫+稳定`EMPTY`引用根治切项目导图串台；重绘镂空齿轮`IconSettings`；修`.chip.drawer-btn`级联消除宽屏空遮罩；顶部`master`改为Git最近5条提交浮层；`SessionTape`合并单行元信息并调高至`86px`防两行裁切；`previewLine`清洗Markdown星号；Logo改为一键回当前项目画布；删除前端「标签」模块（`features/tag/`、`api/tags.ts`与全站入口，后端表结构不动）；`SettingsPanel`改为居中两栏悬浮弹窗（搜索+常规/外观/AI接入/备份与恢复），彻底移除「数据库连接」展示与侧栏主题按钮。验证：前端`tsc`0错+vitest**327/327**（41文件）、MCP**4/4**、脚本**115/115**。

- [x] **修复Logo假「加载中…」+A档位减法清理（07 §36，2026-12，暂未打包Wails）**——已完成：修`App.tsx`同导图重复点击Logo/切换/历史恢复误重置`mindmapView`导致的永久「加载中…」；已将A/B/C三档减法路线记入思迹`n6`；A档移除OPML与会话JSON导出、删除`BatchSelectToolbar`/`useBatchSelect`/`batchSelection`/`entryTime`等6个死文件、清理`App.css`约243行僵尸CSS及条目插入(`afterSeq`)与补记时间重表单。验证：前端`tsc`0错+vitest**310/310**（39文件）、MCP**4/4**、脚本**115/115**。

- [x] **B档位减法：形状/自由便签/多会话标签页/4类型收口（07 §37，2026-12，暂未打包Wails）**——已完成：移除`NODE_SHAPES`统一圆角卡片（保留8色板与加粗）；移除自由便签创建入口（保留存量`sticky`兼容）；收敛多会话标签栏为清爽单会话时间线+「返回画布」；`typeMemory.ts`新增`normalizePrimaryType()`，`QuickRecordBar`移除`…`更多下拉仅留`拍板`/`踩坑`/`进展`/`待办`4枚胶囊，`SessionView`编辑旧条目保留原标签防误改。验证：前端`tsc`0错+vitest**309/309**（39文件）、MCP**4/4**、脚本**115/115**。

- [x] **C档位减法：彻底摆脱外部MySQL，迁入内嵌单文件SQLite+FTS5（07 §38，2026-12，暂未打包Wails）**——已完成：后端切至`sqlite-jdbc:3.47.1.0`+WAL单写连接+FTS5 `trigram`与6个同步触发器（≥3字符走FTS5，1–2字符走`LIKE`多词`AND`）；旧MySQL备份（32行）与SQLite库内新建数据（15行）无损合并导入46行（`1260`/`1293`/`1`/`2`全部保留）；删除Wails `mysql.go`改单进程`orchestrator.go`并清理打包/启动/验收脚本中便携MySQL逻辑；已记入实时SQLite思迹`n6`（`entryId=26951`）。验证：后端`mvn test`**283/283**、Go壳全部通过、前端`tsc`0错+vitest**309/309**（39文件）、MCP**4/4**、脚本**106/106**。

- [x] **全站操作按钮图标化+导图×记录流合一+2个实机Bug修复（07 §39，2026-12，暂未打包Wails）**——已完成：`Icons.tsx`新增15枚1.5px线性SVG图标；`ContextMenu`支持`icon`槽位；重命名/删除/编辑/保存及检视栏底栏4钮改纯图标，`EntryCard`保留「图标+节点」，工具条/菜单/设置大按钮改图标+文字；剥离`selectedIds`与`scheduleAutoFit`修纸带定位弹回全景；顶部加`[画布|时间线]`切换器与可点面包屑；新建项目自动建「主导图」；隐形自建记录流取消先开会话门槛；「结束会话」改永不锁死「阶段总结」；新节点默认名`'新节点'`立即可拖拽。验证：前端`tsc`0错+vitest**310/310**（39文件）。

- _注：以下 P2 项**暂不实现**，列入待排期：AI 会话自动摘要（方案已定，[09 §3](docs/09-风险清单与开放问题.md)：自带 Key 外部 API 为主 + 规则模板兜底，本地大模型预留 provider 接口）、每周复盘报告、会话模板、工作区模板、主题定制（基础 light/dark/system 主题已随 M4 任务四落地，此项指进阶自定义）。_

下一任务：**收尾与增强（07 §26/§29 均已完成主体）** —— 自包含 Wails 打包（S1/S2/S5）、接手清理（§27）、界面原型 02 严格实装（§29）均已完成并实证（UI-PARITY 50/50、Wails 壳 frameless 窗口实机截图 + 窗口三键生效）。**剩余项（多为环境/人工前置）**：
1. **S3 NSIS 安装包**：先装 NSIS 3.x 并把 `makensis` 加 PATH，再 `npm run package:installer` → `release/TrailMind-Setup-0.0.1.exe`（脚本已就绪）；
2. **S4 图标与 N4 验收**：换 `branding/icon.ico` → 重打包（壳 exe / 后端 exe / 安装包三处同步）+ 补 07 §3 M0 唯一未勾项「双击安装后 ≤3s 可交互」；
3. **GUI 脚本 CDP 恢复**：`verify-m2-gui.mjs`/`perf-regression.mjs`/`verify-m4-acceptance.mjs` 依赖 WebView2 远程调试，但 Wails v2.14 的 go-webview2 会清空 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`（§29 实测），需 fork go-webview2 或自建调试通道；当前替代验收为 `npm run verify:ui` + Win32 窗口截图/按钮实测；
4. **dogfooding 补录**：`docs/superpowers/sessions/2026-09-17-wails-packaging.md` 与 `2026-11-22-ui-parity-wails.md` 需按 06 格式写入产品工作区「TrailMind 开发」（可用产品本身记录）。

**其余仍为暂缓项**：AI 会话自动摘要（方案见 09 §3）、每周复盘报告、会话/工作区模板、主题定制（基础 light/dark/system 已随 M4 任务四落地，此项指进阶自定义）；条件项：节点表化改造（搜索/引用成瓶颈时，05 §6）。见 09 §3 与 07 §8 Backlog P2 行。

## 文档索引

| 文档 | 一句话 |
|---|---|
| docs/01 | 定位与愿景（为什么做） |
| docs/02 | PRD（做什么、优先级） |
| docs/03 | 交互与视觉规范（界面怎么做） |
| docs/04 | 技术架构（怎么搭、接口契约） |
| docs/05 | 数据模型（表结构、JSON 结构） |
| docs/06 | 过程记录规范（灵魂：格式与协议） |
| docs/07 | 路线图与里程碑（先做哪、验收什么） |
| docs/08 | Agent 协作手册（完整工作约定） |
| docs/09 | 风险与开放问题 |
| docs/10 | M0 任务分解（会话级任务、实施步骤、验收清单） |
| docs/11 | 维护与交接手册（架构/维护/版本号/发布更新/代码索引/FAQ，接手必读） |
| docs/12 | Agent 启动提示词手册（人类如何启动 agent 改进维护本产品） |
