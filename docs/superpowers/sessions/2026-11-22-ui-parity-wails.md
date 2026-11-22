# 会话记录：界面原型 02 严格实装重做 + Wails frameless 同源反代封装（2026-11-22）

> 本文件按 [06-过程记录规范](../06-过程记录规范.md) 记录本次会话。产品内 dogfooding 工作区暂未写入（自动化会话无 UI 输入通道），先以文档形式落盘，待人工按 06 格式补录。
> 需求原文：**「先阅读文档，然后严格按照 docs/prototypes/ 中产品原型的 UI 样式对已有产品进行重构（这个动作已由其他 ai 完成过一次但因未知原因产出物与操作前无异），最后确认发行产品与产品原型相同后以 wails 封装」**。

## [goal] 目标

1. 通读文档与 `docs/prototypes/2026-11-22-ui/`（index.html + README + 预览图），以原型为唯一视觉事实源；
2. 查清「上一位 AI 重构后产出物与操作前无异」的根因；
3. 按原型**严格**重构产品 UI（壳层 + 工作区头 + 侧栏 + 画布/节点/纸张带 + 右侧检视栏 + 快速记录 + 会话/设置/搜索/标签/总览）；
4. 建立可重复的「发行产品 vs 原型」一致性验收并实跑通过；
5. 以 Wails 自包含封装（前端 → 后端 app-image → 便携 MySQL → 壳 → `release/`）并实机验收。

## [action] 操作

**一、根因调查（先取证，再动手）**
- 读 docs/07 §28：上一位 AI 标记「已完成」，但偏差说明写着「原型中的右侧检视栏与横向纸带为原型专属布局，实装保留既有信息架构（竖向时间线、节点浮动工具条），仅套用视觉语言」——即只换了 token，**三栏布局、检视栏、纸张带、工作区头、底部快速记录均未实装**。
- 用 headless Chrome 截发行产物（`release/` 起后端后 17860）实拍：仍是「顶栏 + 多级树侧栏 + 居中欢迎语」的旧信息架构；与原型对比确认用户判断正确。
- 发现原型 `preview-*.png` 为旧版截图（选中行浅底），而 `index.html`/README（15:44 最后更新）为实底橄榄 + 窗口控制；**决定以 index.html 渲染结果作为对拍基准**（README §6 亦写「实底橄榄」）。

**二、原型拆解与并行实施**
- 用 headless Chrome 渲染 index.html（1440×900 浅/深）作为基准截图；提取全部 CSS 变量、尺寸（顶栏40/工作区头60/侧栏248/检视栏300/画布条40/纸张带80/快速记录72/纸面 margin6+border1/媒体查询断点）与 DOM 结构。
- 拆 3 个并行子任务（共享任务板 task-1/2/3，写作用域互不重叠）：
  - **导图主列**：MindMapEditor 改 `canvas-bar + stage + SessionTape`，forwardRef 暴露 `requestMode/addNode/linkEntryToSelected`、`onViewState` 上报；节点卡片按原型重绘；新建 NodeInspector（portal 填充 300px 检视栏）与 SessionTape；纯函数 + 单测。
  - **非导图视图**：SessionView 去掉页内返回/大标题/本地快速记录（新增 `refreshSignal/onEntryCountChange`）、SearchOverlay 改 `.cmdk`、Settings/Tag/EmptyGuide/linkage/Toast token 化。
  - **Wails 壳**：frameless 1440×900 + AssetServer 同源反代 `127.0.0.1:17860`（窗口 `wails.localhost`，注入 `/wails/runtime.js` 供自绘窗口按钮）；proxy.go + 20 子测试。
- 主 agent 负责：index.css token、TopBar（品牌/居中标题/主题/窗口三键）、WorkspaceHeader（面包屑/标题/统计/视图级操作）、Sidebar（工作区 switcher + 导图/会话/标签/最近提交 + 折叠 56px 轨道 + 新建/设置/搜索/版本）、QuickRecordBar、App 状态机重写、useWorkspaceIndex 数据层、WorkspaceOverview、App.test 重写。
- 集成修复：树布局 ROW_GAP 64→112 / LEVEL_GAP 200→260（旧间距按 44px 小节点设计，新卡片 88–96px 会重叠）；工作区菜单绝对定位缺少 `position:relative` 导致横跨整窗；会话视图补「关闭会话」入口；当前激活标签才上报条目数；删除 §24 遗留死组件 `MindmapListSection/SessionSection`。

**三、一致性验收工具化**
- 新增 `scripts/verify-ui-parity.mjs`（`npm run verify:ui`）：同一 headless Chrome、1440×900 下分别渲染原型 index.html 与发行产品，逐项比对 **50 项**——7 项壳层几何、5 项字体/控件细节、4 项选中行/主按钮/根节点/普通节点底色、21 个浅/深 token、6 个壳层节点无动画、深色语义 7 项；自动灌入与原型同构的演示数据（含会话/条目/标签/节点挂接/真实 commit 绑定），结束自动清理；输出浅/深产品与原型四张截图。
- 纯函数（within/compareMetric/compareValue/tokenChecks/buildParityChecks/summarizeParity）+ 8 条 node:test 单测。

**四、Wails 封装与实机验收**
- `npm run package` 自包含打包成功；`release/` 实机启动 → `verify:ui` 默认对 `http://127.0.0.1:17860` 运行 **UI-PARITY ALL PASS（50/50）**。
- Win32 实测真实壳窗口：PrintWindow 截图确认渲染新 UI；点击自绘「最小化」→ `IsIconic=true`、点击「最大化」→ `IsZoomed=true`（证明 `wails.localhost` 页面成功注入 `window.runtime`）；点击「关闭」→ 后端/MySQL 反序清理、17860 端口关闭、无残留进程。
- `node scripts/e2e-packaged.mjs` → **S2 E2E ALL PASS（10/10）**；`node scripts/e2e-shell.mjs` → **S2b SHELL ALL PASS（5/5）**。
- 验收截图归档 `docs/prototypes/2026-11-22-ui/implementation/`（产品浅/深 + 真实壳窗口浅/深）。

## [decision] 决策

1. **以 index.html 渲染结果为唯一视觉基准**：PNG 预览与 HTML/README 冲突（预览是旧版），用户要的是「按原型重构」，以可执行原型为准并在文档中写明。
2. **严格保尺寸而非「视觉语言接近」**：三栏固定 248/1fr/300、60px 工作区头、80px 纸张带、72px 快速记录一个不省；检视栏只在导图视图出现，非导图视图 `flat` 两栏。
3. **右侧检视栏用 React portal**：App 持有 `aside.inspector` 网格列，MindMapEditor 通过 `createPortal` 填充（编辑器保留节点/挂接状态所有权，不给 App 造巨型 props 树）。
4. **导图工具条按需收纳**：原型只有「缩放% / 整理布局 / 已保存 / 导出」，产品必需的撤销/重做/便签/适应视图收进「⋯」菜单、三种导出收进「导出 ▾」菜单，静态截图与原型一致，能力不丢。
5. **全局快速记录条**：写入「本次会话」（激活标签 > 最近打开 > 工作区最新会话），导图视图下同时挂接到选中节点；会话视图/纸张带用 `recordSignal` 刷新，替代各页重复的输入框。
6. **壳改 `wails.localhost` 同源反代而非直连 17860**：这是拿到 `window.runtime` 的唯一干净路径（Wails 只向自己 AssetServer 返回的 HTML 注入 runtime.js）；同源反代同时消除 CORS，且可对 HTML 加 no-store 防旧 index.html 缓存。
7. **删除死组件**：`MindmapListSection/SessionSection` 已由新 Sidebar 统一承载，保留只会让下一位协作者误以为还在用。
8. **一致性验收进仓库**：不只截图人工看，把 50 项几何/token 断言脚本化 + 单测化，后续任何 UI 改动可 `npm run verify:ui` 回归。

## [error] 错误

1. **上轮「重构无效」根因**：不是产物 stale，而是实装范围就只到 token（§28 偏差说明白纸黑字）；教训：**验收标准必须可量化**（本轮补 50 项对拍脚本），否则「已完成」可以只完成最容易的部分。
2. **会话开始即被 Windows 文件权限阻断**：DSH workspace grant 失败（`SetNamedSecurityInfoW failed 5`）→ 用 `diagnose-windows-sandbox-acl` 为当前用户补 workspace 全控制后恢复；随后构建需要写已存在目录时仍被低完整性限制 → 用户切全权限会话后正常。
3. **打包产物无法启动（数据库启动超时）**：`release/` 位于继承「低完整性标签」的工作区，mysqld/shell/backend 打包后带 Low 标签 → 以低完整性运行 → 无法写 Medium 的 `%APPDATA%`。定位过程：排除端口占用/残留进程/数据损坏后，用「手动 init 到不同标签目录」二分证实「Medium 目录失败、Low 标签目录成功」，再把 mysqld 复制到 Medium 路径验证成功。修复：`icacls release /setintegritylevel (OI)(CI)Medium /T` 后启动正常；普通用户从下载/安装目录运行无此问题（已写入 docs/11 FAQ）。
4. **Wails 远程调试端口无法开启**：S5 迁移时假设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 可注入 `--remote-debugging-port`，实际 Wails v2.14 依赖的 go-webview2 在创建环境前会用自身 `AdditionalBrowserArgs` **清空该环境变量**，GUI 脚本（verify-m2-gui/perf-regression/verify-m4-acceptance）永久等待 CDP 超时。本轮以 `verify:ui` + Win32 窗口截图/按钮实测替代，并在 docs/11 FAQ 记录（恢复需 fork go-webview2 或自建调试通道）。
5. **工作区 switcher 浮层横跨整个窗口**：`.ws-menu` 是 `.side-top` 的兄弟节点且 `.side-full` 无 `position:relative`，绝对定位相对 `.app` 展开；补 `position:relative` 修复。
6. **树布局节点重叠**：ROW_GAP=64 是旧 44px 小节点时代的参数，新卡片 88–96px 必然叠；改 112 / LEVEL_GAP 260 并补注释。
7. **测试回归**：App 重写后 6 条壳层测试因「工作区菜单按钮重名 / 导图行出现两处」失败；工作区总览标题误用视图名导致 `getByRole('heading')` 断言失败——拆 `headerTitle` 后全绿。

## [test] 验证

- 前端：`npx tsc --noEmit` 通过；`npx vitest run` **307/307**（37 文件；App 壳层 10 条、nodeCard/tapeMeta/commitTime 等新增纯函数单测）。
- 后端：`npm run package` 内 `mvn clean package` **266/266**。
- Go 壳：`go test ./...` **25 + 20 子测试**（含新增 proxy 7 组：路径/查询/请求体透传、HTML no-store、非 HTML 保留头、后端不可达 502、非法 baseURL 不 panic）。
- 脚本：`node --test scripts/test/*.test.mjs` **114/114**（含 verify-ui-parity 8 条）。
- UI 一致性：`npm run verify:ui`（打包产物 17860）→ **UI-PARITY: ALL PASS（50/50）**；浅/深截图见 `docs/prototypes/2026-11-22-ui/implementation/product-*.png`。
- 真实 Wails 壳（`release/`）：窗口 1440×900 PrintWindow 截图（浅/深，见 `wails-window-*.png`）；自绘最小化/最大化按钮实测生效；关闭按钮完成反序清理、17860 关闭、无残留。
- 打包产物：`e2e-packaged` **10/10 ALL PASS**；`e2e-shell` **5/5 ALL PASS**。
- 演示数据已从产品库清理（`seed-demo.mjs --cleanup`），不污染用户数据。

## [artifact] 产出

- 前端壳层：`App.tsx`（重写）、`App.css`、`index.css`（原型 token + 11 类条目色 + 旧 token 别名）、`components/TopBar|WorkspaceHeader|QuickRecordBar`、`features/sidebar/Sidebar`（重写）+ `commitTime` 纯函数、`features/workspace/WorkspaceOverview` + `workspace-home.css` + `useWorkspaceIndex`、`types/wails.d.ts`。
- 导图主列：`MindMapEditor`（画布列 + forwardRef）、`MindmapNode`、`mindmap.css`、`NodeInspector` + `inspector.css`、`SessionTape` + `session-tape.css`、`nodeCard.ts`/`tapeMeta.ts`（+单测）。
- 非导图视图：`SessionView`（去头/去本地输入框 + refreshSignal/条目数上报）、`SearchOverlay`（cmdk）、`SettingsPanel`、`TagSection`（+initialTagId）、`EmptyGuide`、`linkage.css`、`BatchSelectToolbar`、`toaster.css` 及测试更新。
- Wails 壳：`desktop/wails/main.go`（frameless 1440×900 + Handler 反代）、`proxy.go`、`proxy_test.go`、`desktop/wails/frontend/index.html`（占位）。
- 验收：`scripts/verify-ui-parity.mjs` + `scripts/test/verify-ui-parity.test.mjs`；`package.json` 新增 `verify:ui`、`test:scripts` 修正为 glob。
- 文档：`docs/07` §29、`docs/04` §3/§6.5、`docs/11`（生产链路/代码索引/测试体系/FAQ）、`AGENTS.md`、本会话记录、验收截图目录。
- 删除：`frontend/src/features/mindmap/MindmapListSection.tsx`、`frontend/src/features/session/SessionSection.tsx`。

## [review] 复盘

- **「已完成」的标准先对齐再开工**：上轮把「套用视觉语言」当成了「按原型重构」，本轮第一步就是把原型尺寸/颜色/结构列成可断言的清单，最后用 50 项脚本对拍。以后 UI 类需求先写「可验证的完成定义」，再写代码。
- **并行拆分的边界要按文件写清**：三个 teammate 的写作用域完全不重叠（导图目录 / 非导图组件 / desktop-wails），主 agent 只做壳层与集成，冲突趋近于零；代价是接口契约（props/ref/状态上报）必须提前写死，否则集成时要返工（本轮 App↔MindMapEditor 的 forwardRef 契约就是这样省下大量时间）。
- **环境问题要用二分法取证**：低完整性标签导致 mysqld 写失败，表面看是「MySQL 坏了」，实际是「进程完整性 < 数据目录完整性」；用「不同标签目录手动 init」二分一次即定位。不要在没有证据时改业务代码。
- **不要把「能启动」当「已交付」**：本轮把「真实壳窗口截图 + 自绘窗口三键实测 + e2e 两套 + UI 对拍」都跑了一遍才算完成；其中 CDP 不可用这个历史遗留问题也如实写进文档而不是掩盖。
- **遗留**：GUI 脚本 CDP 恢复（需 fork go-webview2 / 自建调试通道）、NSIS 安装包（缺 makensis）、图标与 N4 启动验收、dogfooding 过程记录补录。

## [next] 下一步

- [ ] NSIS：安装 NSIS 3.x → `npm run package:installer` → 双击安装 → 07 §3「双击安装后 ≤3s 可交互」（N4）
- [ ] 图标换图（`branding/icon.ico`）并重打包三处同步
- [ ] GUI 脚本 CDP 恢复（fork go-webview2 注入 `--remote-debugging-port` 或自建调试通道），恢复后复跑 M2 GUI 33 项 / perf-regression N1–N4 / M4 验收
- [ ] 按 docs/06 将本次会话写入产品工作区「TrailMind 开发」（dogfooding）
- [ ] 暂缓项：AI 会话自动摘要、每周复盘报告、会话/工作区模板、主题定制（见 09 §3）
