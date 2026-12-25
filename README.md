# 思迹 TrailMind

> **把思考画成图，让AI替你记脚印。让人类和Agent都能读懂“这个产品是怎么做出来的”。**

`Java 21 · Spring Boot 3.3` | `React 18 · TypeScript · React Flow` | `SQLite + FTS5` | `Wails v2` | `Stdio MCP` | `Local-First`

**思迹（TrailMind）**是一款面向**vibecoder**（与AI协作编程的开发者）的本地优先（Local-First）Windows桌面端工具，将**统一弹性思维导图**、**过程记录时间线（含Git绑定）**与**受控MCP自动记录**融于同一个工作区，帮助你沉淀可检索、可交接、不膨胀的项目演进图谱。

[为什么做思迹](#为什么做思迹) · [核心功能](#核心功能) · [快速开始](#快速开始) · [使用指南](#使用指南3分钟上手) · [接入AI编程工具](#接入ai编程工具mcp配置) · [架构与技术栈](#架构与技术栈) · [开发与测试](#开发与测试) · [设计文档](#设计文档)

---

## 为什么做思迹

用AI从0到1做一个项目时，最容易同时踩进两个坑：

| 常见做法                                                | 问题                                                   |
| ------------------------------------------------------- | ------------------------------------------------------ |
| 靠人手双倍记账（给Agent发一句提示，再去笔记软件抄一遍） | 阻力太大，写着写着就断更，回头只剩一地聊天记录         |
| 放任Agent往导图里自由发挥、把每次改动都写成节点         | 两轮下来画布变成又臭又长的“节点垃圾场”，彻底失去可读性 |

思迹给出的解法是：**人类守骨架，AI记脚印。**

- 你只需要在开头铺几个核心想法节点，后续**决策、踩坑、进展、待办**由干活的AI通过本地Stdio MCP静默挂接到已有节点下，并可通过SSE实时热同步到画布；
- 只有现有节点完全装不下新模块时，AI才能按**4道防膨胀闸门**长出虚线萌芽态“草稿新枝”（深度≤4层、单父≤8子节点、严格字数上限、单会话默认≤2个），最终保留与合并仍由你拍板。

---

## 核心功能

### 1. 统一弹性思维导图

- **单一画布，不再割裂**：取消繁琐的“树状模式/自由模式”切换。默认拖动节点本体即可自由排布（弹性拉伸连线）；按住`Shift`拖动本体可连同整棵子树整体移动。
- **直观结构编辑**：将鼠标悬停到节点左侧，拖动左缘6点手柄即可调整父子层级或同级顺序；拖动期间按住`Ctrl`移到目标节点上可执行无损合并。
- **轻盈工作台布局**：左上角悬浮胶囊工具栏聚合缩放比例、整理布局（保留自由边并支持撤销）、保存状态、导出（PNG/Markdown）与更多操作；右侧300px节点详情栏常态隐藏，选中节点才展开、点击画布空白即收起，把最大面积还给画布。
- **零摩擦创建**：新建项目自动创建第一张「主导图」并直达画布（同一项目建第二张导图起才询问名称）；新建节点自带默认名，无需先输入文字即可直接拖走排版，一次铺完再慢慢改名。

### 2. 与导图合一的过程记录流

- **4大核心记录类型**：收敛为`拍板`（decision）、`踩坑`（pitfall）、`进展`（progress）、`待办`（todo），节点卡片直显彩色类型微标。
- **零门槛隐形记录流**：无需先手动“新建会话”才能记录——首次打开时间线或随手记一句时，后台会自动创建并复用当前项目的默认记录流。
- **画布↔时间线一键切换**：顶部右上角固定「画布｜时间线」分段切换器（新建节点按钮位于其左侧，切换时开关位置恒定不位移），面包屑项目名也可一键回到画布。
- **双向挂接与底部纸张带**：节点可挂接多条记录，条目也可引用跨导图节点（点击双向跳转并定位）；画布底部「本次会话」纸张带支持随时浏览近期脚印。
- **Git提交感知与阶段总结**：基于JGit自动感知绑定仓库的提交历史、查看提交详情与Diff预览，并可将记录绑定到指定commit；原不可逆的“结束会话”已升级为不锁死记录流的「阶段总结」。

### 3. 本地Stdio MCP自动生长与实时推送

- 内置独立`trailmind-mcp`服务，暴露6个克制工具（查询工作区、读上下文、记里程碑、受控长新枝、全局搜索、结构修剪体检）。
- AI新增的节点默认呈虚线萌芽态，支持单个确认或一键「全部确认」。
- 后端提供SSE事件流，AI写记录或长新枝时画布会静默热刷新（若你当前有未保存编辑，会弹出提示而不会覆盖本地草稿）。

### 4. 本地优先与数据主权

- **单文件SQLite+FTS5**：彻底摆脱外部MySQL依赖，数据默认存储在`%APPDATA%\TrailMind\trailmind.db`（WAL模式+单写连接），零配置开箱即用。
- **毫秒级全局检索**：基于SQLite FTS5 `trigram`分词器（短词自动走LIKE多词AND兜底），支持跨导图节点、记录内容与会话标题检索并高亮跳转。
- **可带走的数据**：支持导图导出PNG/Markdown大纲、会话导出Markdown，以及设置页一键导出/恢复全量ZIP备份包。
- **三态主题**：设置弹窗（Antigravity风格居中两栏布局）提供浅色（温润暖纸）、深色（中性石墨）、跟随系统三种外观。

---

## 快速开始

### 环境要求

| 场景                          | 依赖                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------- |
| 本地开发联调（`npm run dev`） | `Node.js 20+`、`JDK 21+`、`Maven 3.9+`（**无需安装MySQL**）                  |
| AI MCP服务（`mcp/`）          | `Node.js 20+`                                                                |
| Wails桌面壳打包（可选）       | `Go 1.25+`、`Wails CLI v2`、Windows WebView2运行时（安装包打包另需NSIS 3.x） |

### 1. 克隆并安装依赖

```bash
git clone https://github.com/00000ooooorAngeeeee/mindtrail.git trailmind
cd trailmind
npm --prefix frontend install
npm --prefix mcp install
```

### 2. 一键启动开发态

```bash
npm run dev
```

该命令会并行启动：

- **后端REST API**：`http://127.0.0.1:17860`（首次启动会自动在`%APPDATA%\TrailMind\trailmind.db`幂等建表）
- **前端Vite开发服务器**：`http://localhost:5173`（已配置`/api`代理转发到`17860`）

浏览器打开`http://localhost:5173`即可使用。按`Ctrl+C`会整棵树终止前后端进程。

### 3. 桌面端运行与打包（可选）

```bash
npm run dev:shell          # 构建前端并同步到后端静态资源，再启动Wails桌面壳
npm run package            # 完整自包含打包（前端 → 后端app-image → Wails壳）
npm run package:installer  # 生成NSIS安装包（release/TrailMind-Setup-<版本>.exe）
npm run launch             # 拉起打包后的桌面端
```

---

## 使用指南（3分钟上手）

1. **新建项目并铺开节点**：点击左侧栏「新建项目」，思迹会自动建好「主导图」并直达画布；点击右上角「新建节点」或双击空白处，即可连续创建自带默认名的节点。
2. **自由排布与整理结构**：拖动节点本体自由摆位（`Shift`+拖动可移动整棵子树）；拖动节点左缘6点手柄调层级或顺序（按住`Ctrl`拖到目标节点上执行无损合并）；左上角悬浮胶囊可随时「整理布局」、查看保存状态或导出PNG/Markdown。
3. **点击节点记脚印**：单击任意节点后，右侧「节点详情」栏自动滑出，可就地编辑标题/摘句、调整样式、管理关联记录，或在栏底随手选择`拍板/踩坑/进展/待办`回车记账；点击画布空白处，详情栏自动收起。
4. **切换时间线与绑定Git**：点击右上角「画布｜时间线」查看完整记录流、关联导图节点、查看Git提交与Diff或生成不锁死的「阶段总结」；若项目已关联本地Git仓库，顶部会显示当前分支按钮，点击弹出近期提交浮层。
5. **全局搜索与备份**：通过侧栏搜索按钮快速定位历史节点与踩坑记录；在「设置 → 备份与恢复」随时导出或导入全量ZIP备份。

---

## 接入AI编程工具（MCP配置）

思迹采用标准**Stdio MCP**协议，兼容Antigravity、Claude Code、Cursor、Codex、DeepSeek Harness、Workbuddy等所有支持Stdio MCP的客户端。

> **最省事的方式**：启动思迹后打开「设置 → AI接入」，页面会自动填入你本机的真实绝对路径，一键复制JSON配置与协作规则即可。

### 1. MCP客户端配置示例

在客户端的MCP配置文件中添加`mcpServers`条目（先确保思迹前后端正在运行，并把`<你的思迹目录>`替换为实际路径）：

```json
{
  "mcpServers": {
    "trailmind": {
      "command": "node",
      "args": ["<你的思迹目录>/mcp/index.mjs"],
      "env": {
        "TRAILMIND_API_URL": "http://127.0.0.1:17860/api/v1"
      }
    }
  }
}
```

可通过环境变量`TRAILMIND_MAX_SPROUTS`调整单轮会话允许AI自动新增的草稿新枝上限（默认`2`）。

### 2. 项目协作规则模板（可直接放入`AGENTS.md`/系统指令）

```markdown
## 思迹（TrailMind）自动记录纪律
1. 新会话开始且项目已接入 `trailmind` MCP 时，先调用 `trailmind_get_context`（传当前仓库绝对路径）了解导图骨架与历史坑点。
2. 仅在 4 类转折点调用 `trailmind_log_milestone`：拍板取舍（`decision`）、真踩坑与根因（`pitfall`）、阶段完成（`progress`，可带 `commitHash="HEAD"`）、遗留待办（`todo`）。
3. 优先将记录挂到现有节点下（传 `nodeId`，可选用 `updateNodeNote` 刷新一句话状态）。单条 `summary` ≤40 字、`detail` ≤260 字。
4. 只有现有节点完全装不下新模块时，才调用 `trailmind_sprout_node` 长出草稿新枝（深度 ≤4 层、单轮最多新增 1–2 个）。严禁把单文件、报错或小修小补建成新节点。
```

### 3. 已暴露的6个MCP工具

| 工具名                      | 作用                                               | 闸门与说明                                             |
| --------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| `trailmind_list_workspaces` | 列出全部工作区ID、仓库路径与导图/会话计数          | 只读                                                   |
| `trailmind_get_context`     | 读取目标项目导图大纲与最近决策/踩坑记录            | 只读；新对话开场优先调用                               |
| `trailmind_log_milestone`   | 记录4类转折点并可选挂接节点、刷新摘句、绑定Git提交 | `summary`≤40字、`detail`≤260字、`updateNodeNote`≤120字 |
| `trailmind_sprout_node`     | 在导图中长出1个AI虚线草稿新枝                      | 深度≤4层、单父≤8子、单轮默认≤2个、`title`≤40字         |
| `trailmind_search`          | 全局检索导图节点、历史记录与会话标题               | 只读；支持按类型/工作区过滤                            |
| `trailmind_suggest_prune`   | 体检拥挤父节点（≥6子）、深层叶节点与悬空草稿       | 只读；绝不自动删除节点                                 |

---

## 架构与技术栈

```mermaid
flowchart LR
  subgraph AI["AI编程客户端"]
    Agent["Antigravity / DSH / Workbuddy / Cursor"]
    MCP["trailmind-mcp (Stdio)"]
    Agent <-->|MCP Stdio| MCP
  end

  subgraph Desktop["前端界面"]
    Web["React 18 + Vite + React Flow (浏览器或Wails v2 WebView2)"]
  end

  subgraph Backend["本地后端 (127.0.0.1:17860)"]
    API["Spring Boot 3.3 + MyBatis-Plus"]
    SSE["SSE实时事件流"]
    Git["JGit仓库感知"]
  end

  DB[("SQLite + FTS5 (trailmind.db)")]

  MCP -->|HTTP REST| API
  Web -->|HTTP REST| API
  SSE -->|热同步推送| Web
  API --> DB
  API --> Git
  API --> SSE
```

| 层级    | 技术栈                                                                                       |
| ------- | -------------------------------------------------------------------------------------------- |
| 桌面壳  | Wails v2（Go 1.25+WebView2），单进程拉起后端并注入`TRAILMIND_DB_PATH`                        |
| 前端    | React 18、TypeScript 5.7、Vite 5、Zustand 5、React Flow（`@xyflow/react` 12）、`markdown-it` |
| 后端    | Java 21、Spring Boot 3.3.5、MyBatis-Plus 3.5.7、JGit 6.10、REST+SSE                          |
| 存储    | 内嵌单文件SQLite（`sqlite-jdbc` 3.47.1）+FTS5（`trigram`分词器）                             |
| MCP服务 | Node.js ESM、`@modelcontextprotocol/sdk`、`zod`（Stdio传输）                                 |

### 仓库结构

```text
trailmind/
├── frontend/        # React前端（统一弹性画布、时间线、弹窗式设置、双向联动）
├── backend/         # Spring Boot本地后端（REST API、SSE、JGit、SQLite+FTS5）
├── mcp/             # 独立本地Stdio MCP Server（6个工具与防膨胀闸门）
├── desktop/wails/   # Wails v2 Go桌面壳（后端生命周期编排与同源反代）
├── scripts/         # 开发、验证、自包含打包与安装包构建脚本
├── docs/            # 完整产品、架构、数据模型、记录规范与演进文档
├── branding/        # 应用图标资源
└── AGENTS.md        # 给AI协作者的5分钟项目速览
```

---

## 开发与测试

```bash
# 前端类型检查与单元测试
cd frontend && npx tsc --noEmit && npx vitest run

# 后端单元测试
cd backend && mvn test

# MCP服务单元测试
npm run test:mcp

# 工具脚本纯函数测试
npm run test:scripts

# Wails桌面壳单元测试
cd desktop/wails && go test ./...

# 全链路冒烟验证 / 界面一致性验证
npm run verify
npm run verify:ui
```

---

## 设计文档

仓库保留了从产品构思到工程落地的完整文档（位于`docs/`目录）：

| 文档                                                             | 内容                                      |
| ---------------------------------------------------------------- | ----------------------------------------- |
| [docs/01-产品定位与愿景.md](docs/01-产品定位与愿景.md)           | 用户画像、痛点与差异化定位                |
| [docs/02-产品需求文档PRD.md](docs/02-产品需求文档PRD.md)         | 用户故事、功能/非功能需求与优先级         |
| [docs/03-交互与视觉设计规范.md](docs/03-交互与视觉设计规范.md)   | 信息架构、界面规范与交互原则              |
| [docs/04-技术架构设计.md](docs/04-技术架构设计.md)               | 进程模型、模块划分、API与选型决策         |
| [docs/05-数据模型与存储设计.md](docs/05-数据模型与存储设计.md)   | SQLite表结构、FTS5检索与ER关系            |
| [docs/06-过程记录规范.md](docs/06-过程记录规范.md)               | 条目类型、Markdown模板、Git绑定与导出协议 |
| [docs/07-开发路线图与里程碑.md](docs/07-开发路线图与里程碑.md)   | 里程碑演进、减法记录与验收清单            |
| [docs/08-Agent协作手册.md](docs/08-Agent协作手册.md)             | vibecoding协作约定与DoD                   |
| [docs/09-风险清单与开放问题.md](docs/09-风险清单与开放问题.md)   | 风险登记与待决策项                        |
| [docs/10-M0任务分解.md](docs/10-M0任务分解.md)                   | M0骨架期逐任务分解                        |
| [docs/11-维护与交接手册.md](docs/11-维护与交接手册.md)           | 维护与交接指引                            |
| [docs/12-Agent启动提示词手册.md](docs/12-Agent启动提示词手册.md) | 新会话启动提示词模板                      |
| [docs/CHANGELOG.md](docs/CHANGELOG.md)                           | 历次迭代变更记录                          |

> **给接手本仓库的AI Agent**：请先阅读根目录[`AGENTS.md`](AGENTS.md)与[docs/08-Agent协作手册.md](docs/08-Agent协作手册.md)，再开始协作。

## 产品名说明

**思迹 TrailMind**：`Trail`（足迹/路径）+`Mind`（思维）——“思维的足迹”，呼应“导图=思维、记录=足迹”的核心理念。
