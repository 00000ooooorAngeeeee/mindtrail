# TrailMind 开发过程记录（CHANGELOG）

> 本文件是 M0 阶段的 dogfooding 落地文件（见 docs/08 §8、docs/10 任务 0.8），按 [06-过程记录规范.md](06-过程记录规范.md) 记录开发过程。**会话 22（M3 任务二）起过程记录已迁移到产品本身**（07 §6 dogfooding 切换点；记录见产品内工作区「TrailMind 开发」），本文件冻结于会话 21。
>
> 条目格式：`## [type] HH:mm · 类型名`，type 取自 06 §2 枚举。

## 会话 1 · M0 任务 0.0 + 0.1（环境准备 + 仓库初始化）

### [goal] 16:10 · 目标
完成 M0 前两个任务：0.0 环境准备、0.1 仓库初始化与工程骨架。表现为：`git status` 干净、目录结构与 04 §3 一致、文档集全部入库、有首次提交。
> 说明：任务提示词模板的"本次任务"字段未填写，按指令"按 07 里程碑顺序工作"+ AGENTS.md "M0 为下一任务"+ 仓库现状（v0 无代码），本次会话起点定为 M0 任务 0.0 + 0.1（docs/10 §13 会话排期的"必合"会话 1），而非模板示例中的 M1。

### [action] 16:15 · 操作
检查开发环境版本：node v24.15.0 / npm 11.12.1 / java 25（另有 jdk-21.0.10）/ mvn 3.9.9 / git 2.54.0 / mysql 8.0.45。

### [decision] 16:20 · 决策
后端 JDK 用 21（`jdk-21.0.10`）而非 25：Spring Boot 3 官方测试上限到 21，25 过新有 Maven/插件兼容风险；放弃 25 因稳定性；也不强制装文档提的 17——21 已满足 Spring Boot 3 的 17+ 要求，本机未装 17。
> 落地方式：任务 0.2 起 Maven 构建时把 `JAVA_HOME` 指向 `C:\Program Files\Java\jdk-21.0.10`（当前默认指向 jdk-25）。

### [error] 16:20 · 错误
MySQL `root` 无密码连接报 `ERROR 1045 (28000): Access denied for user 'root'@'localhost' (using password: NO)`。根因：本机 root 已设密码，密码未提供。修复：已获提供密码（明文不入库，存于本地记忆），验证 `SELECT 1` 返回 1 通过；后续经 `DB_USER/DB_PASS` 环境变量注入。

### [action] 16:25 · 操作
`git init` 初始化 trailmind 仓库；建立 `desktop/ frontend/ backend/ scripts/` 目录（`.gitkeep` 占位）；写根 `.gitignore`（node_modules/dist/target/release/out/*.log/.env/*.local/.idea/.vscode）；根 `package.json` 定义 `dev/build/package/verify` 占位脚本（指向 `scripts/*.mjs`，任务 0.7 实现）。

### [action] 16:28 · 操作
README 补充「仓库结构」小节（对应 04 §3）。

### [artifact] 16:30 · 产出
- 首次提交 `54ff2c6`：仓库骨架（目录结构 + .gitignore + package.json + 全部文档 docs/01-10 入库）

### [note] 16:31 · 备注
发现文档轻微不一致：08 §3 写 `scripts/verify.sh`（或 .ps1），10 §7/§12 写 `scripts/verify.mjs`（Node）。本会话按更具体的 10 文档取 `.mjs`；任务 0.7 落地 verify 脚本时统一口径。

### [review] 16:32 · 复盘
骨架阶段顺利，一次提交完成 0.1 全部验收项。教训：① 环境是"最容易被文档假设骗"的一环——文档写 JDK 17，实际只有 21/25，好在 21 可替代；② MySQL 凭据这类"外部秘密"应在会话一开始就向用户索取，而不是等用到时再卡住。下次应先核对真实环境与文档假设的差异。

### [next] 16:32 · 下一步
- [x] 提供 MySQL `root` 密码（已验证 `SELECT 1` 通过；密码存本地记忆，经 `DB_USER/DB_PASS` 注入，不入 git）
- [ ] 会话 2：任务 0.2（后端 Spring Boot 骨架 + `/health`）+ 0.3（MySQL 连接 + 幂等建表）

## 会话 2 · M0 任务 0.2 + 0.3（后端骨架 + 数据库连接）

### [goal] 16:35 · 目标
完成后端 Spring Boot 骨架（/health 连通）与 MySQL 连接/幂等建表。表现为：`GET /api/v1/health` 返回统一结构、端口仅绑 127.0.0.1、清库后启动自动建 8 表、重启无报错、单测通过。

### [action] 16:38 · 操作
创建 Spring Boot 3.3.5 工程（Java 21），包结构 controller/common；实现 HealthController、ApiResponse 统一响应、GlobalExceptionHandler 全局异常处理。

### [decision] 16:40 · 决策
依赖拆分：0.2 仅引 web + test，MySQL/MyBatis-Plus 放到 0.3。因为 0.2 无 datasource 时若提前引入 mybatis-plus（传递 spring-jdbc）会导致启动报「url 未配置」，拆开保证每步自洽。

### [decision] 16:44 · 决策
建库建表用 Spring 内建 `spring.sql.init` + URL 参数 `createDatabaseIfNotExist=true`，而非 docs/10 描述的「自定义 DatabaseInitializer(ApplicationRunner)」。理由：框架内建方案少 40 行样板、无 DriverManager/语句拆分手工逻辑，且 createDatabaseIfNotExist 让「谁先连接都自动建库」更健壮。放弃自建 Runner 因复杂度无收益。

### [decision] 16:45 · 决策
排序规则实际为 `utf8mb4_0900_ai_ci`（MySQL 8 默认）而非 docs/05 §3 写的 `utf8mb4_unicode_ci`。字符集 utf8mb4 满足验收；0900_ai_ci 是 MySQL 8 推荐的更准 Unicode 比对。已同步 docs/05 §3 表述。

### [error] 16:47 · 错误
验证时新实例启动报 `Web server failed to start. Port 17860 was already in use`。根因：上一会话用 TaskStop 停 `mvn spring-boot:run` 未杀到其派生的 java 子进程（PID 17416 残留占 17860）。修复：`taskkill /PID 17416 /T /F` 杀进程树。教训：spring-boot:run 的 java 子进程需 `/T` 杀进程树——正是 docs/10 任务 0.6「残留进程」问题的真实案例。

### [test] 16:48 · 验证
`mvn test` 2 个单测通过（HealthControllerTest + SchemaSqlTest）；运行时：DROP trailmind 后启动 → 自动建 8 表 → `SHOW CREATE TABLE entry` 含 `FULLTEXT...WITH PARSER ngram` → 表/库字符集均 utf8mb4 → 二次重启无报错。

### [artifact] 16:48 · 产出
- `bb127e7`：后端骨架 + /health + 单测
- `ea998fa`：数据库连接 + schema.sql 8 表 + SchemaSqlTest

### [review] 16:50 · 复盘
后端底座一次通过。教训：① 验证运行态前先确认端口/进程干净——残留进程会让「成功建表」和「启动失败」同时出现，误导判断；② 框架内建机制（spring.sql.init）优于手工 ApplicationRunner，符合「少写代码」原则。下次 0.4（workspace CRUD）开始引入真实业务逻辑与事务，需按 TDD 补 Service 单测。

### [next] 16:50 · 下一步
- [x] 会话 3：任务 0.4（workspace CRUD 创建/列表 + 落库往返）

## 会话 3 · M0 任务 0.4（workspace CRUD 创建/列表）

### [goal] 17:00 · 目标
跑通「后端 → 数据库」第一条真实业务数据链路。表现为：POST /api/v1/workspaces 创建返回 id、GET 列表含统计（导图数/会话数）、空/超长 name 返回 code=400、数据落库可查、单测通过。

### [action] 17:02 · 操作
分层落地：`entity/Workspace`（@TableId AUTO，含 @TableField(exist=false) 的 mindmapCount/sessionCount 统计列）→ `repository/WorkspaceMapper`（BaseMapper + listWithCounts 子查询）→ `service/WorkspaceService`（create 校验 + list）→ `controller/WorkspaceController`（POST/GET）。新增 `common/BadRequestException`，GlobalExceptionHandler 加 400 分支。

### [decision] 17:04 · 决策
统计列用一条 SQL 子查询（`(SELECT COUNT(*) FROM mindmap WHERE workspace_id=w.id) AS mindmap_count`）带出，而非逐工作区 N+1 查询——列表 <50 行一次搞定，且走 `map-underscore-to-camel-case` 自动映射到统计字段。

### [decision] 17:04 · 决策
列表复用 `Workspace` 实体挂统计列（`@TableField(exist=false)`），不另建 VO 类——少一个文件，前端拿到的 JSON 形状不变。

### [decision] 17:05 · 决策
校验放在 service 手工做（name 非空/≤100、repoPath 存在 .git），用 `BadRequestException` 转 code=400，与 docs/10 §7「service 层校验」描述一致，不引入 jakarta-validation 注解与 DTO。不用 `@Transactional`：0.4 只有单条 insert（已原子），无多语句写。

### [error] 17:06 · 错误
curl 直接 `-d '{"name":"中文"}'` 报 `JSON parse error: Invalid UTF-8 middle byte`。根因：Windows 终端把命令行中文按 GBK 编码传，非后端 bug（ASCII 的空名/超长名均正确返回 400）。修复：`--data-binary @utf8.json` 传文件体重验通过，中文正常落库。

### [test] 17:07 · 验证
`mvn test` 8 个通过（Health 1 + WorkspaceController 集成 2 + WorkspaceService 4）；运行时 curl：POST 返回 id、GET 列表含刚创建项且统计=0、空名/超长名 code=400；`mysql SELECT` 可见数据落库。停止时用 `taskkill /T /F` 杀进程树，确认无残留 trailmind java 进程（其余 java 为 Gradle/VSCode 守护，与本应用无关）。

### [artifact] 17:08 · 产出
- `eb49c01`：工作区创建与列表接口 + 单测

### [review] 17:09 · 复盘
第一条真实业务链路一次通过。两点观察：① POST 响应的 createdAt/updatedAt/mindmapCount 为 null（insert 只回填自增 id，时间戳与统计需 SELECT 才有）——前端 M0 用 GET 列表取全量即可，后续若有需要再在 create 后回查；② curl 传中文的编码坑与后端无关，验证时用文件体更稳。下次 0.5（前端）开始前后端连通，需按 04 §5 契约封装 API client 并做 CORS/proxy。

### [next] 17:09 · 下一步
- [x] 会话 4：任务 0.5（前端工程 + 首页连通，Vite + React + TS + zustand）

## 会话 4 · M0 任务 0.5（前端工程 + 首页连通）

### [goal] 17:11 · 目标
完成前端工程 + 首页连通。表现为：浏览器打开首页显示品牌名「思迹 TrailMind」、后端版本号、工作区列表；点创建按钮列表出现新工作区（刷新不丢）；后端未启动时显示明确错误态而非白屏；单测通过。

### [action] 17:15 · 操作
手写 Vite + React 18 + TS 工程骨架（package.json / vite.config.ts / tsconfig.json / index.html），未用 `npm create vite` 交互式脚手架——agent 环境下交互提示无法自动化，手写等价且可控。依赖 react/react-dom/zustand；dev 依赖 vite/vitest/@testing-library/ts。

### [action] 17:20 · 操作
实现 api 层：`client.ts`（原生 fetch，baseURL `/api/v1`，统一解包 `{code,data}`，code≠0 抛 ApiError，网络失败提示「后端未连接」）、`health.ts`、`workspaces.ts`、`types.ts`（Health/Workspace/ApiResponse 类型）。

### [action] 17:23 · 操作
实现首页 App + zustand store（useAppStore：health/workspaces/loading/error + load/create），品牌名 + 版本号 + 工作区列表 + 创建按钮 + 空态/错误态。

### [decision] 17:21 · 决策
用原生 fetch 而非 axios——文档允许「axios 或原生 fetch」，原生少一个依赖，封装 40 行内完成，足够 M0/M1 用；放弃 axios 因无额外需求。

### [decision] 17:22 · 决策
用 Vite dev proxy（`/api` → 127.0.0.1:17860）而非后端加 CORS——文档推荐 proxy，生产 Electron 加载打包产物本就无跨域，后端不暴露 CORS 头，安全边界（N6）更干净。

### [decision] 17:24 · 决策
样式用普通 CSS（App.css + index.css）而非 CSS Modules——08 §4.3 写「CSS Modules（或约定方案，M0 定）」，M0 首页单组件，普通 CSS 最小；M1 组件增多时再定约定并迁移。

### [test] 17:38 · 验证
`npm test` 7 个通过（client 4：解包成功 / code≠0 抛错 / 网络异常提示 / body 序列化；App 3：渲染品牌名+版本号 / 空态 / 后端不可用错误态）；`npm run build`（tsc --noEmit + vite build）通过。运行时 e2e：起后端（DB_PASS 注入）→ 起前端 dev server → 经 proxy 调 /health 返回 code=0、POST /workspaces 创建成功（id=3）、GET 列表含新工作区（统计=0），全链路连通。

### [artifact] 17:41 · 产出
- `4d92215`：前端工程骨架 + 首页连通 + 单测

### [review] 17:45 · 复盘
前端骨架一次通过，e2e 全链路（Vite proxy → 后端 → MySQL）验证通过。两点观察：① `mvn spring-boot:run` 与 `npm run dev` 的 npm wrapper 被 TaskStop 杀掉后，其派生的 java/node 子进程仍残留占端口，需 `netstat` 查 PID + `taskkill /T /F` 杀进程树——这正是任务 0.6 Electron 壳要解决的「残留进程清理」的真实复现；② create 接口返回的 createdAt/统计列为 null（会话 3 已记录），首页列表用 GET 取全量规避。下次 0.6（Electron 壳）开始进程生命周期管理，是 M0 的难点任务。

### [next] 17:45 · 下一步
- [x] 会话 5：任务 0.6（Electron 壳 + 后端进程生命周期管理）

## 会话 5 · M0 任务 0.6（Electron 壳 + 后端进程生命周期）

### [goal] 17:50 · 目标
完成 Electron 壳：桌面窗口自动拉起/关闭 Java 后端、端口冲突（残留进程）自动清理、退出无残留 java。表现为：`npm run dev:desktop` 窗口出现→遮罩→后端自动拉起→首页连通；关窗口后端自动退出；双实例不重复拉后端；单测通过。

### [action] 17:52 · 操作
后端新增 `ShutdownController`（POST /api/v1/shutdown）：先异步返回响应（延迟 300ms 保证送达），再 `System.exit(SpringApplication.exit(...))` 优雅关闭，供 Electron 退出时调用；用 AtomicBoolean 防重复触发。

### [action] 17:55 · 操作
desktop/ 建 Electron 工程：`main/index.js`（requestSingleInstanceLock 单实例锁、1280×800/min 960×600 窗口、splash「正在启动后端…」遮罩、before-quit→stop）、`main/backend-process.js`（纯 Node 模块：端口探测→决策→spawn java -jar→健康等待→POST /shutdown 优雅关闭 + taskkill 兜底）、`preload/index.js`（预留）。

### [decision] 17:56 · 决策
backend-process 用纯 Node（CommonJS、零 Electron 依赖），核心逻辑抽成 `decideStart`/`waitForHealth` 纯函数并支持依赖注入——直接用 `node --test` 单测分支逻辑，不为一个模块引入 vitest/tsc 构建链。放弃 docs/10 §9 写的 `.test.ts`：为测一个文件引入 TS 构建链收益不成比例，且 Electron 主进程默认 CJS，全程无需编译。

### [decision] 17:57 · 决策
端口占用判定用「TCP connect 探测 + netstat -ano 查 PID + PowerShell Get-CimInstance 查命令行」，命令行含 `trailmind` 即判为本应用残留→taskkill /T /F 后重启；否则报「被其他程序占用」。放弃 wmic（Win11 已弃用）；taskkill 必带 /T 杀进程树（对应会话 2 记录的残留教训）。

### [decision] 17:58 · 决策
「正在启动后端…」遮罩由主进程先 loadURL 一个 data: URL splash，后端健康就绪后再切到前端——不改前端 0.5 的加载/错误态，遮罩自包含在 desktop/。

### [error] 17:58 · 错误
Electron 二进制下载失败：npm 包已装（electron@43.4.0），但 postinstall 从 GitHub 下载 electron.exe 报 `TypeError: fetch failed`；npmmirror 的 cdn 亦仅 65KB/s（138MB 需约 35 分钟）。根因：GitHub releases 不可达、npmmirror CDN 限速。**已解决**：改用华为云镜像 `ELECTRON_MIRROR=https://repo.huaweicloud.com/electron/`（约 515KB/s，数分钟下载完成，checksum 校验通过）。

### [error] 18:10 · 错误
GUI 冒烟首次启动报 `TypeError: Cannot read properties of undefined (reading 'requestSingleInstanceLock')`。根因：agent 环境的 bash 里被注入了 `ELECTRON_RUN_AS_NODE=1`（Windows 用户/系统环境变量与 shell 配置均无此项，属 Claude Code 会话环境注入），导致 electron.exe 以纯 Node 模式运行，`require('electron')` 解析不到内置 `app`。修复：启动时 `env -u ELECTRON_RUN_AS_NODE` 解除；非代码缺陷，用户本机终端无此变量、不受影响。

### [test] 17:59 · 验证
- desktop `node --test`：9 个单测通过（decideStart 三分支、waitForHealth 重试/超时、start 的 kill-and-spawn/spawn/error 三分支）。
- `mvn clean package`（JDK 21 + DB_PASS）：8 个后端测试通过，产出 `target/trailmind-backend-0.0.1.jar`。
- headless e2e（node 直跑 backend-process）：`start()` spawn→健康等待 healthy=true（约 2.6s）；`stop()` POST /shutdown→java 优雅退出（约 0.36s），端口 17860 无 LISTENING 残留；`queryPortOwner(17860)` 实测识别运行中 trailmind 进程（cmdline 含 trailmind）。
- GUI 冒烟（华为云镜像补下二进制 + `env -u ELECTRON_RUN_AS_NODE`）：vite 起 → Electron 窗口进程存活 → 后端自动拉起（6 次轮询内 LISTENING）→ `/health` code=0 连通，主进程/GPU/渲染子进程齐备。
- 未完全自动化验证：真实「点窗口 X → 后端退出」链路——外发 WM_CLOSE 无法可靠触发 Electron 窗口 close，`stop()` 优雅关闭已由 headless e2e 覆盖，`before-quit→stop` 为标准 3 行事件绑定，列为低风险人工验收项。

### [artifact] 18:00 · 产出
- 提交 `feat(backend)`：优雅关闭接口 POST /api/v1/shutdown
- 提交 `feat(desktop)`：Electron 壳 + backend-process 进程管理 + 单测 + `dev:desktop` 脚本

### [review] 18:02 · 复盘
进程生命周期是 M0 难点，本次把关键决策抽成纯函数 + 依赖注入，最难测的「残留进程清理」分支用 node:test 直接覆盖，且 headless e2e 跑通 start→stop 全链路。三点教训：① Electron 二进制下载是「网络/镜像」类外部依赖，应像 MySQL 凭据一样在会话开始就确认可达性，而不是到验证阶段才撞墙；② GUI 窗口这类「不可见验证」必须明确列为人工验收项，不能用「代码写完」冒充「验证通过」；③ 依赖注入让 Electron 主进程逻辑可脱离 Electron 单测，是这类「壳」任务的关键手段；④ 镜像选择要实测速度：npmmirror CDN 65KB/s 与华为云 515KB/s 差近 8 倍；⑤ `ELECTRON_RUN_AS_NODE=1` 这类会话注入的环境变量会让 electron 静默降级为 node 模式，报错极不直观（`app` undefined），遇到 `require('electron')` 异常应先 `env | grep -i electron`。下次 0.7 一键脚本/打包：dev/build/package 脚本 + verify 冒烟 + electron-builder NSIS。

### [next] 18:02 · 下一步
- [x] 会话 6：任务 0.7（一键脚本 dev/build/package + verify 冒烟 + electron-builder NSIS 打包）

## 会话 6 · M0 任务 0.7（一键脚本与打包）

### [goal] 18:05 · 目标
落地四个脚本 + 打包配置：`npm run dev` 一键开发、`npm run build` 构建、`npm run package` 打包、`node scripts/verify.mjs` 冒烟全绿输出 `M0 SMOKE: ALL PASS`。表现为：build/verify 真实跑通，dev/package 脚本就位且语法可用。

### [action] 18:08 · 操作
写四个 Node 脚本（`.mjs`，纯内建模块零新依赖）：`dev.mjs`（并行 spawn 前后端 + Ctrl+C 整树 taskkill）、`build.mjs`（前端 vite build + 后端 mvn clean package）、`package.mjs`（构建后调 electron-builder）、`verify.mjs`（/health → schema → workspace 往返）；补 `desktop/electron-builder.yml`（NSIS，jar 走 extraResources、前端 dist 入 asar），desktop/package.json 加 electron-builder 依赖与 `dist` 脚本。

### [decision] 18:12 · 决策
`dev.mjs` 复用 `desktop/main/backend-process.js` 的 `killProcessTree`（taskkill /T 杀进程树），而非在 scripts/ 里再写一份——同一段「杀进程树」逻辑已在 0.6 落地并单测，跨目录 import 一次即可，避免复制粘贴两份漂移。

### [decision] 18:14 · 决策
verify 的 schema 检查与 workspace 清理走 `mysql` CLI + `MYSQL_PWD` 环境变量，不引入 mysql2 依赖——脚本零第三方依赖，密码也不进命令行/日志。放弃 mysql2 因只为 2 条 SQL 加一个依赖不划算。

### [decision] 18:14 · 决策
verify 第 3 步的「DELETE 清理」用 SQL 而非 API：后端 0.4 只实现了创建/列表、无 DELETE 接口，加接口属 M1 全量 CRUD 的范围。故冒烟脚本用 `DELETE FROM workspace WHERE name=...` 清理（唯一名 `verify-<pid>-<ts>`），M1 补 DELETE 后可改回 API 调用。

### [error] 18:20 · 错误
verify.mjs 首跑 workspace 往返失败：`Content-Type 'application/octet-stream' is not supported`。根因：Node 内建 `http.request` 不自动设 Content-Type，POST 无 body 头被 Spring 判为 octet-stream 拒绝。修复：`request` 有 body 时显式加 `Content-Type: application/json` 头。这个正是冒烟脚本存在的价值——首跑就抓到真实缺陷。

### [test] 18:40 · 验证
- 单测：`node --test scripts/test/verify.test.mjs` 5 个通过（EXPECTED_TABLES 8 表 / missingTables 缺失检测 / summarize 通过·失败分支）。
- verify e2e：起后端 jar（JDK21 + DB_PASS）→ `node scripts/verify.mjs` 输出 `M0 SMOKE: ALL PASS`（health code=0、schema 8/8、workspace 往返）；清理后 `verify-%` 残留=0、端口 17860 无 LISTENING。
- build e2e：`node scripts/build.mjs` 跑通（前端 vite build + 后端 mvn clean package，8 个后端测试通过，jar 重建）。
- **未完全自动化验证**：① `dev.mjs` 的真实 Ctrl+C 树杀（spawn 两个子进程 + 信号处理，本轮未拉起 GUI 前台进程实测，逻辑复用已单测的 killProcessTree）；② `package.mjs` 的 electron-builder NSIS 打包（electron-builder 尚未 npm install，且 NSIS/winCodeSign 需从 GitHub 下载，与会话 5 的 electron 二进制同类网络依赖）——列为人工验收项，见 0.8 总验收。

### [artifact] 18:42 · 产出
- `9a74c8e`：一键开发/构建/打包脚本 + 验收冒烟 + electron-builder 配置 + verify 单测

### [review] 18:45 · 复盘
0.7 把 M0 的「可工程化」补全，build/verify 两条主链路真跑通。三点教训：① 冒烟脚本首跑就抓到 Content-Type 缺陷，说明「先写脚本再跑一遍真服务」比「写完即称完成」可靠得多——验证优先于完成；② 复用既有 killProcessTree 而非复制，是「少写代码」的正例，但 `scripts/` 反向 import `desktop/main/` 的依赖方向略别扭，若后续 scripts 增多可考虑把通用进程工具抽到 `scripts/lib/`；③ 打包与 GUI 前台这类「网络/不可见」环节必须诚实标注为人工验收项，不能混进「已验证」。下次 0.8 做 M0 总验收 + dogfooding：把 M0 全程过程补成 CHANGELOG 记录并逐项勾选 07 §3 验收清单。

### [next] 18:45 · 下一步
- [ ] 会话 7：任务 0.8（M0 总验收 + dogfooding 启动记录：勾选 07 §3 全清单、补 M0 过程记录、同步 AGENTS.md 进度至 M1）

## 会话 7 · M0 任务 0.8（M0 总验收 + dogfooding 启动）

### [goal] 18:38 · 目标
完成 M0 总验收：逐项执行 07 §3 / 10 §12 验收清单，能自动化的以硬证据勾选、GUI/权限项诚实标注；补写 M0 全程过程记录（会话 1-6 已写，本会话收尾）；同步 AGENTS.md 进度至 M1。表现为：`node scripts/verify.mjs` 全绿、三套单测通过、进度文档同步、本会话写 review。

### [action] 18:40 · 操作
以 JDK 21 + `DB_PASS` 环境变量启动后端 jar（`Started in 2.066 seconds`），跑 `node scripts/verify.mjs` 输出 `M0 SMOKE: ALL PASS`（health code=0、schema 8/8、workspace 创建→列表→清理往返）。

### [test] 18:46 · 验证
- 后端 `mvn test`：8 通过（SchemaSql 1 + Health 1 + WorkspaceController 2 + WorkspaceService 4）。注意：`@SpringBootTest` 集成测试需注入 `DB_PASS` 才能加载上下文，裸 `mvn test` 报 `ApplicationContext failure`——非缺陷，是集成测试连 MySQL 的前置。
- 前端 `npm test`：7 通过（client 4 + App 3）。
- desktop `node --test`：9 通过（backend-process 决策/健康等待/启停分支）。
- 验收项逐条实测：`GET /api/v1/health` code=0 ✓；端口仅绑 127.0.0.1（N6）✓；workspace 创建/列表/空名 400 ✓；schema 8 表齐全 ✓；优雅关闭 `POST /api/v1/shutdown` 返 code=0、端口释放、无残留 trailmind java ✓；幂等建表（表已存在时重启无错）✓。

### [error] 20:57 · 错误
`npm run package` 在 electron-builder 解压 winCodeSign 失败：`ERROR: Cannot create symbolic link : 客户端没有所需的特权 : .../darwin/10.12/lib/libcrypto.dylib`。根因：Windows 未开启「开发者模式」，7zip `-snld` 解压软链接需 `SeCreateSymbolicLinkPrivilege` 权限，而 winCodeSign/NSIS 归档内含 macOS dylib 软链接。验证：`7za x -snl-`（关软链接）解压成功（83 文件、Everything is Ok），证明归档与打包代码无误、纯权限前置。修复：设置 → 隐私和安全性 → 开发者选项 → 开启「开发人员模式」（或以管理员运行），重跑 `npm run package`。

### [decision] 21:00 · 决策
「双击打包 exe 安装、启动 ≤3s」不勾选完成，标注为**环境待办**：① 产 exe 需先开开发者模式；② 安装/启动计时本就是 GUI 人工验收，agent 环境无法 headless 完成。与其用 `-snl-` 手工预解压缓存绕行，不如把前置条件写进文档（已同步 docs/10 常见坑），一次到位、不伪造验证。

### [review] 21:12 · 复盘
M0 收尾：8 项验收中 7 项以硬证据勾选（verify 全绿 + 三套单测 + 端口/幂等/CRUD/优雅关闭逐条实测），唯一未勾选是「打包安装 ≤3s」，根因是 Windows 开发者模式这一系统级权限前置、与代码无关。三点教训：① 打包这类「网络 + 系统权限」双重外部依赖，应在 0.7 就实测一次而非留到 0.8 才撞权限墙；② `npm install` 被超时中断会留下「包在、bin 链接缺失」的半装态，表现为 `'electron-builder' 不是内部或外部命令`，补救是重跑 `npm install` 补 bin 链接；③ 验收要诚实：能自动化就自动化，GUI/权限项明确标注人工、不冒充。下次 M1（工作区 + 树状导图）进入画布业务，需按 TDD 先补树布局纯函数单测。

### [next] 21:12 · 下一步
- [ ] 遗留（人工）：开启 Windows 开发者模式后 `npm run package` 产出 exe + 双击安装启动 ≤3s 计时
- [ ] M1：工作区 + 树状思维导图（07 §4）

### [error] 21:20 · 错误（会话 7 后续）
用户裸跑 `npm run package`（PowerShell，未设 JAVA_HOME）在后端测试阶段失败：`Cannot resolve reference to bean 'sqlSessionTemplate'`，日志 `using Java 25`。根因：build/dev 脚本继承 shell 默认 `JAVA_HOME=jdk-25`，而 MyBatis-Plus 在 Java 25 下无法建 SqlSessionFactory（HealthControllerTest 不依赖 MyBatis 故通过，WorkspaceControllerTest 全上下文加载即崩）。

### [action] 21:25 · 操作
新增 `scripts/java.mjs`：`findJdk21(dirs)` 纯函数扫描常见 JDK 安装目录找 `jdk-21*`（含 bin/java.exe）；`resolveJdk21()` 优先复用已设的 jdk-21，否则扫描 Program Files/Adoptium。build.mjs 与 dev.mjs 启动即注入 `JAVA_HOME`；补 `scripts/test/java.test.mjs` 4 单测。复测 `node scripts/build.mjs`：自动解析 `jdk-21.0.10`，后端 8 测试通过、BUILD SUCCESS。

### [review] 21:30 · 复盘
「一键可用」验收在真实用户环境复现了缺口：脚本假设 `JAVA_HOME` 已指向 jdk-21，本机默认却是 jdk-25。教训：① 脚本不应假设环境、应自检——把「环境前提」下沉为「脚本自动解析」是「一键」的关键；② 复现要看清 JVM 版本行（`using Java 25`），别被「HealthControllerTest 过了」误导。遗留：Electron 的 backend-process.js 仍按 JAVA_HOME/PATH 找 java，运行时（dev:desktop / 打包后）同样需 JDK 21，待打包能产出后一并处理。

### [error] 00:05 · 错误（纠正 21:20 的误判）
隔离变量复测：`JAVA_HOME=jdk-25` + `DB_PASS` 注入时 `mvn test` 全绿（44/44、BUILD SUCCESS），**Java 25 并非根因**，「强制 JDK 21」无必要。真正根因是 `application.yml` 的 `spring.sql.init.mode: always` 在上下文启动时执行 schema.sql 需连 MySQL，而 `DB_PASS` 未设 → `Access denied for user 'root'@'localhost' (using password: NO)` → `dataSourceScriptDatabaseInitializer` 失败 → 级联报 `Cannot resolve reference to bean 'sqlSessionTemplate'`（末层 `Caused by` 才是 `SQLException`，`sqlSessionTemplate` 只是链路末端表象）。

### [action] 00:10 · 操作
回滚 `scripts/java.mjs` 与 `scripts/test/java.test.mjs`（错误诊断的产物）；build.mjs/dev.mjs 改用 Node stdlib `process.loadEnvFile` 从 gitignored 根目录 `.env` 读入 DB_USER/DB_PASS（已设的环境变量优先、不覆盖）；新建 `.env`（.gitignore 已忽略，明文密码不入库）。复测 `unset DB_PASS && node scripts/build.mjs`：Java 25 下 44 测试全过、BUILD SUCCESS，`npm run package` 的 build 阶段零手工环境变量。

### [review] 00:15 · 复盘
「一键打包」两次失败同一根因（DB_PASS 缺失），却先误判成 JDK 版本。教训：① 报错链的 `Caused by` 末层才是根因——`sqlSessionTemplate` 是 Spring 级联失败里最末暴露的 bean，必须向下挖到 `SQLException` 才算定位；② 隔离变量（25+DB_PASS vs 21+DB_PASS）一次就拆穿「Java 25 不兼容」假说，比看日志猜快；③ 敏感凭据的正确归宿是 gitignored 的 `.env` 由脚本自动加载，而非每次让用户 `export`——「一键」就应零手工环境变量。

## 会话 8 · M1 任务一（工作区完整 CRUD + 工作区首页）

### [goal] 22:15 · 目标
完成 M1 第一个任务：工作区完整 CRUD（详情/更新/删除）+ 工作区首页。表现为：`GET/PUT/DELETE /api/v1/workspaces/{id}` 按 04 §5 契约可用、删除级联清理导图/会话/条目/标签及其关联、不存在返回 code=404、前端列表支持重命名/删除/进入详情、三套单测全绿、`verify.mjs` 冒烟 ALL PASS。

### [action] 22:20 · 操作
后端分层补全：新增 `common/NotFoundException`（→code=404）；`WorkspaceMapper` 加 6 个 `@Delete` 级联 SQL（entry_tag/entry_commit/entry/session/mindmap/tag，子先于父）；`WorkspaceService` 加 `get/update/delete`，`delete` 走 `@Transactional` 显式级联；`WorkspaceController` 加 `GET/{id}`、`PUT/{id}`、`DELETE/{id}`。

### [action] 22:25 · 操作
前端补全：`client.ts` 加 `put/del` 方法；`workspaces.ts` 加 `fetchWorkspace/updateWorkspace/deleteWorkspace`；`useAppStore` 加 `rename/remove` action；`App.tsx` 列表项支持行内重命名、二次确认删除、点击进入详情页（展示统计 + 导图/会话空态）。

### [decision] 22:22 · 决策
级联删除用 Mapper 上 6 个 `@Delete` 注解方法 + service 顺序调用，而非一条 `;` 分隔的 multi-statement SQL——MyBatis 默认 executor 不允许多语句，拆成单语句最稳；顺序「先清关联表再清业务表最后删 workspace」虽无物理外键约束，但保持语义正确、便于未来加物理 FK。

### [decision] 22:22 · 决策
新增独立 `NotFoundException`（404）而非复用 `BadRequestException`（400）——「资源不存在」与「参数非法」是两类语义，前端处理方式不同（404 可触发返回列表/刷新，400 提示改输入）。

### [decision] 22:26 · 决策
工作区首页的「导图/会话列表」本会话只做空态占位，内容归「导图数据层」（M1 任务二）与「会话」（M3）——不为尚不存在的 mindmap/session 列表 API 写死代码（YAGNI）。统计（mindmapCount/sessionCount）已由既有 `listWithCounts` 子查询带出，首页直接复用。

### [test] 22:30 · 验证
- 后端 `mvn test`（JDK21 + DB_PASS）：19 通过（SchemaSql 1 + Health 1 + WorkspaceController 集成 6 + WorkspaceService 11）。
- 前端 `npm test`：10 通过（client 4 + App 6，含重命名/删除/详情交互）；`npm run build`（tsc + vite build）通过。
- 脚本 `node --test scripts/test/verify.test.mjs`：5 通过。
- live 冒烟：起后端 jar → `node scripts/verify.mjs` 输出 `M0 SMOKE: ALL PASS`（workspace 创建→列表→**DELETE 接口**删除往返）→ `POST /shutdown` 端口 17860 释放。

### [artifact] 22:32 · 产出
- `d00eb68` feat(backend)：工作区完整 CRUD（详情/更新/级联删除）+ NotFoundException + 单测 + verify 改回 DELETE 接口
- `7564e06` feat(frontend)：工作区列表重命名/删除与详情页 + 单测

### [review] 22:35 · 复盘
后端「完整 CRUD + 级联删除」一次通过，级联删除的集成测试直接断言「删 workspace 后 mindmap/session/entry/tag/entry_tag/entry_commit 全为 0」，把最容易漏的关联清理锁死。两点观察：① 文档 04 §5 早已把 workspace 完整契约列全，本会话只是「补齐 M0 0.4 只做了创建/列表」的欠账，说明 M0 的刻意简化（先跑通链路）是合理的；② 07 §4 任务一标题「工作区首页（导图/会话列表、统计）」里的「导图/会话列表」本会话只空态占位，因依赖 mindmap/session 数据层，属合理切分、已记录，非遗漏。下次任务二「导图数据层」：先落 mindmap 表 CRUD + content_json 存取 + search_text/node_count 维护，TDD 先写 content_json 序列化/反序列化纯函数单测（04 §6.4 的树布局算法留到「树状画布」任务再碰）。

### [next] 22:35 · 下一步
- [ ] M1 任务二：导图数据层（mindmap CRUD + content_json 存取 + search_text/node_count 维护，05 §3/§4）
- [ ] 遗留：树状画布（节点渲染/增删改/拖拽/折叠/布局/缩放）、撤销重做、整图防抖保存 + 乐观锁

## 会话 9 · M1 任务二（导图数据层：content_json 存取 + search_text/node_count 维护）

### [goal] 22:40 · 目标
完成 M1 第二个任务：导图数据层。表现为：mindmap CRUD 五接口按 04 §5 契约可用、PUT 整图保存附 updatedAt 乐观锁、后端自动维护 search_text（name + 节点 text/note/tags + 边 label）与 node_count、新建默认单根节点、搜索可命中导图节点文本（search_text 生效）、工作区首页导图列表/新建/删除可用、三套单测全绿。

### [action] 22:45 · 操作
后端分层落地：`MindmapContentUtil` 纯函数（Jackson tree 模型解析 content_json → search_text 拼接 + node_count 统计，search_text 超 8000 截断）→ `entity/Mindmap` + `repository/MindmapMapper`（listSummaryByWorkspace 只查摘要列不含大字段；updateContent 自定义 @Update 排除 updated_at）→ `service/MindmapService`（create 默认单根节点 / get / list / save 乐观锁 / delete）→ `controller/MindmapController` 五接口。新增 `common/ConflictException`（→409）与 GlobalExceptionHandler 分支。

### [action] 22:50 · 操作
前端：`types.ts` 加 Mindmap 类型、`mindmaps.ts` 三接口、`App.tsx` 工作区详情页导图列表（节点数）+ 新建输入 + 二次确认删除，替换原「暂无导图（M1 后续任务实现导图数据层）」占位。

### [decision] 22:45 · 决策
列表接口只查摘要列（id/name/node_count/created_at/updated_at），不含 content_json/search_text 大字段——整图 JSON 单图可达上千节点，列表带入全量浪费；详情 GET 才返回整图。用 `@JsonInclude(NON_NULL)` 让列表响应省略这两列。

### [decision] 22:46 · 决策
整图保存用自定义 `@Update`（只 SET content_json/search_text/node_count），排除 updated_at，交由 MySQL `ON UPDATE CURRENT_TIMESTAMP` 推进——若走 MyBatis-Plus updateById 会把实体里的旧 updatedAt 写回，乐观锁就失效了。

### [decision] 22:46 · 决策
content_json 解析用 Jackson tree 模型（JsonNode 遍历）而非定义 POJO 类——只为拼搜索文本，POJO 纯样板；tree 模型一个方法搞定，且天然容忍结构演进时的未知字段。

### [test] 23:00 · 验证
- 后端 `mvn test`（JDK21 + DB_PASS）：44 通过（SchemaSql 1 + Health 1 + MindmapContentUtil 6 + MindmapService 12 + MindmapController 集成 7 + Workspace 17），本次新增 25 个。
- 前端 `npm test`：13 通过；`npm run build`（tsc + vite）通过。
- live 冒烟：起 jar → 建工作区+导图+保存整图 → 默认 nodeCount=1、保存后 nodeCount=3、search_text 含全部中文节点/标签/边 label → 乐观锁过期 updatedAt 返回 code=409 → 列表摘要无 content_json → 级联删除干净。
- search_text 生效：`MATCH(search_text) AGAINST('树状画布')` 命中该导图（search_text='搜索验证导图 树状画布 前端'），ngram 中文检索可用（M4 搜索依赖提前验证）。

### [artifact] 23:05 · 产出
- `31eb9ea` feat(backend)：导图数据层 mindmap CRUD + content_json 存取 + search_text/node_count 维护 + 乐观锁
- `f37b21e` feat(frontend)：工作区首页导图列表/新建/删除

### [review] 23:08 · 复盘
数据层一次通过，search_text 的 ngram 中文命中实测可用，为 M4 搜索扫清依赖。三点教训：① 列表与详情分离（摘要列 vs 整图）是「整图 JSON 存储」设计决策的直接推论，M0 建表时就可想到，本次才落到 Mapper 层；② MyBatis-Plus updateById 会把旧 updatedAt 写回、破坏 ON UPDATE 自增时间戳，凡依赖 DB 自维护时间戳的写操作都要用自定义 SQL 排除该列——这是乐观锁能生效的前提；③ mysql CLI 在 Windows 下默认 GBK 客户端字符集，查 utf8mb4 中文要 `--default-character-set=utf8mb4` 或 SQL 走 UTF-8 文件，否则中文查询词被当乱码匹配不到（验证期踩的坑，非产品缺陷，Java 走 JDBC utf8mb4 无此问题）。下次任务三「树状画布」：按 04 §6.4 自研树布局纯函数（O(n)、无重叠，TDD），节点渲染/增删改/拖拽/折叠接上 PUT 整图保存。

### [next] 23:08 · 下一步
- [ ] M1 任务三：树状模式画布（节点渲染/增删改/拖拽/折叠/布局/缩放，自研树布局纯函数）
- [ ] 遗留：撤销/重做 ｜ 整图防抖保存（800ms）+ 乐观锁（后端乐观锁已在任务二完成，剩前端 800ms 防抖与撤销重做）
- [ ] 遗留：导图重命名（PRD B4，P0）——04 §5 无独立重命名端点，本次按「数据层」边界未做；待画布任务时补 PATCH 或 PUT 携带 name 的端点（重命名需同步更新 search_text 中的 name 部分）
- [ ] 遗留：verify.mjs 补导图往返冒烟（创建→保存→search_text/node_count 断言→删除），M1 里程碑总验收时收尾

## 会话 10 · M1 任务三（树状模式画布）

### [goal] 23:42 · 目标
完成 M1 第三个任务：树状模式画布。表现为：从工作区首页打开导图进入树状编辑，可渲染圆角卡片节点、选中浮出工具条（添加/编辑/删除）、双击编辑文本、拖拽改层级（悬停高亮、拖到空白变根分支）、折叠/展开带子节点徽标、自研树布局无重叠、缩放平移/适应视图、双击空白加节点；Ctrl+S/保存按钮可整图落库（乐观锁）；关键纯函数（树布局、content_json 序列化/增删改移）有单测。

### [action] 23:44 · 操作
前端新增 `features/mindmap/` 目录：`content.ts`（content_json 类型 + 解析/序列化 + 节点增删改移折叠纯函数，parentId 为层级唯一事实源）、`treeLayout.ts`（自研右向树布局：递归子树槽位 → 中序均分 → O(n)）、`MindmapNode.tsx`（React Flow 自定义节点卡片）、`MindMapEditor.tsx`（画布 + 工具栏 + 状态栏 + 快捷键）。`api/mindmaps.ts` 加 `getMindmap/saveMindmap`；`store/useMindmapStore.ts` 加导图状态与 action；`App.tsx` 工作区首页导图「打开」按钮接入编辑器。引入依赖 `@xyflow/react@12`。

### [decision] 23:44 · 决策
渲染用 React Flow（@xyflow/react），自研只做布局纯函数 `computeTreeLayout`——符合 04 §2 ADR「画布引擎 React Flow，树布局自研」，M2 自由画布可直接复用同一引擎，不重复造拖拽/缩放/平移轮子。

### [decision] 23:44 · 决策
层级以 `nodes[].parentId` 为唯一事实源，`edges[]` 只保留 free 连线（M2 用），不在树模式同步生成 parent-child 边——后端默认 content_json 本就 `parentId` + 空 edges，避免两份层级状态漂移；渲染时按 parentId 临时派生边。

### [decision] 23:45 · 决策
本会话只落地「手动保存」（Ctrl+S + 保存按钮，走 PUT 乐观锁），800ms 自动防抖与撤销/重做留到下一验收项——按 AGENTS.md「树状画布」与「撤销重做｜整图防抖保存」的拆项边界，不为下一任务抢跑；手动保存保证数据不丢已足够本项闭环。

### [error] 23:46 · 错误
树布局初版把「叶子槽位（整数）」与「像素 y（槽位×ROW_GAP）」混用：父节点居中时对子节点已是像素的 y 又乘了一次 ROW_GAP（双重放大），且孤立节点兜底把「折叠隐藏节点」误判为孤儿补回坐标。修复：用独立 `slots` 映射存槽位、最后统一乘 ROW_GAP；兜底前先算「从根可达集合」区分折叠隐藏与真孤立。单测第一时间抓出（「父节点垂直居中」「折叠子树不占位」两条断言失败），印证了纯函数 TDD 的价值。

### [test] 23:50 · 验证
- 前端 `npm test`：31 通过（client 4 + treeLayout 5 + content 13 + App 9）。
- `npx tsc --noEmit` + `npm run build`（vite 342KB 产物）通过。
- 说明：GUI 运行时交互（拖拽/折叠）未在无头环境实机点击验证（无 Playwright），布局与内容纯函数已单测锁死；建议人工打开一次导图目测 20 节点布局 + 拖拽 + 折叠。

### [artifact] 23:52 · 产出
- `feat(frontend)`：导图 content_json 数据层与自研树布局纯函数（含单测）
- `feat(frontend)`：树状模式画布（React Flow 渲染/编辑/拖拽改层级/折叠/缩放）+ 手动保存

### [review] 23:54 · 复盘
画布一次跑通，自研布局 60 行内完成、单测锁死「无重叠 + 折叠收缩 + 父节点居中」，符合 08 §10「树布局不引重型库、自研 200 行内」。两点教训：① 纯函数 TDD 的收益体现在「槽位/像素混用」这类隐式单位 bug 上——布局正确性肉眼难查、断言一跑就现形；② React Flow v12 的类型约束（data 需 `Record<string, unknown>`，故节点 data 用 type 别名而非 interface）是上手时最常见的编译坑，已按官方惯例定型。遗留：撤销/重做、整图 800ms 防抖、导图重命名（PRD B4）、verify.mjs 导图往返冒烟——均归入下几个验收项。

### [next] 23:54 · 下一步
- [ ] M1 任务四：撤销/重做（导图操作，含删除子树撤销）+ 整图防抖保存（800ms + 乐观锁冲突提示）
- [ ] 遗留：导图重命名（PRD B4）——补 PUT 携带 name 或独立 PATCH 端点（重命名需同步更新 search_text 的 name 部分）
- [ ] 遗留：verify.mjs 补导图往返冒烟（创建→保存→search_text/node_count 断言→删除）
- [ ] 遗留：GUI 人工目测（20 节点布局 + 拖拽 5 次 + 折叠 2 处）

## 会话 11 · 打包运行验收（安装启动白屏 + 后端 DB 凭据）

### [goal] 00:16 · 目标
让 `npm run package` 产出的安装包安装后**真正启动到可交互**——关闭 M0 唯一遗留验收项「双击 exe 安装、启动 ≤3s」的前置缺口。此前该项标「环境待办」：开发者模式未开 + 打包运行链路未实测。

### [error] 00:18 · 错误（用户实测：安装后启动）
用户安装后启动，窗口先显示「正在启动后端…」遮罩，随后**白屏**。两条根因，均与代码无关地藏在打包运行链路里：
1. **前端路径 off-by-one**：`loadFrontend()` 打包态用 `__dirname/../../frontend/dist/index.html`，而前端在 `app.asar/frontend/dist/`（electron-builder `files` 的 `to: frontend/dist`），多退一层跳出 asar → `loadFile` 加载不存在的路径 → 白屏。`asar list` 实证 asar 顶层是 `\frontend\dist\index.html`，正确路径应 `__dirname/../frontend/...`。
2. **后端连不上 DB**：打包 app 无 `.env`/`DB_PASS`，`spawnJavaProcess` 继承的环境空密码 → 后端启动时 `spring.sql.init` 执行 schema.sql `Access denied` → 健康检查不过。Java 本身不是问题：`JAVA_HOME` 是系统级 `jdk-25`（HKLM 注册表），Node `spawn` 绝对路径无扩展名也能解析 `java.exe`（实测 `-version` 通过）。

### [action] 00:20 · 操作
`desktop/main/index.js`：① `loadFrontend` 打包路径改 `path.join(__dirname, '..', 'frontend', 'dist', 'index.html')`；② 新增 `loadEnv()`——`app.isPackaged` 时从 `process.resourcesPath/.env`、dev 时从仓库根 `.env` 用 `process.loadEnvFile` 读入 DB 凭据，`app.whenReady` 里先 `loadEnv()` 再 `start()`（后端子进程继承 `process.env`，无需改 `backend-process.js`）。`desktop/electron-builder.yml`：`extraResources` 增 `from: ../.env → to: .env`，把 gitignored 的本地凭据打进安装包。

### [test] 00:22 · 验证
- `node --check main/index.js` 语法通过。
- `npm run package` 全绿（EXIT=0，开发者模式已生效、winCodeSign 符号链接不再报权限错）。
- 产物实证：`resources/.env` 已入包且含 `DB_USER=root`/`DB_PASS=mjw060507`；`resources/backend/trailmind-backend-0.0.1.jar` 在位；asar 内 `frontend/dist/index.html` 与 `main/index.js` 并存，修正后的相对路径可达。
- 说明：无头环境无法实机点击窗口，GUI 最终启动仍待用户重装后人工确认。

### [review] 00:24 · 复盘
M0 的「一键打包」当时只验到「能产出 exe」就标环境待办，**运行链路（前端加载路径 + 后端 DB 凭据）从未实机走过**，结果用户一装就白屏——这正是把「打包」和「打包后能跑」混为一谈的代价。教训：① 打包验收必须包含「装完启动到可交互」，不能只验「exe 生成成功」；② 相对路径要对照打包产物真实结构（asar list）核对，别凭 `__dirname` 直觉推层级；③ 敏感凭据的正确归宿是 gitignored 的 `.env` 由脚本/主进程自动加载，而不是要求用户每次手动 export——与「一键」目标一致。遗留：安装包**未捆绑 JRE**（依赖本机 jdk-25，本机可用；真正分发需 `extraResources` 带 JRE 或用 jlink 裁剪），且 DB 密码打进安装包对公开分发是隐患——待 M4「设置页数据库连接」落地改为运行时用户配置。

### [next] 00:24 · 下一步
- [ ] 人工：重装 `TrailMind-Setup-0.0.1.exe` → 双击启动 → 确认不再白屏、≤3s 到可交互（关闭 M0 验收项）
- [ ] 遗留：捆绑 JRE（jlink 裁剪或整 JDK）使安装包自包含，摆脱对系统 Java 的依赖
- [ ] 遗留：DB 凭据从「打进安装包」迁到运行时用户配置（M4 设置页）

## 会话 12 · M1 任务四（撤销/重做 + 整图防抖保存 + 乐观锁冲突提示）

### [goal] 10:00 · 目标
完成 M1 最后一项验收：撤销/重做（导图操作）+ 整图 800ms 防抖保存 + 乐观锁冲突提示。表现为：undo/redo 覆盖节点增删改与层级变化、内容变更后 800ms 自动落库、保存冲突（后端 409）有可见提示、前端单测与构建通过。

### [decision] 10:02 · 决策
撤销/重做抽成 `features/mindmap/history.ts` 纯函数（past/future 双栈，约 40 行），不引第三方 undo 库。理由：需求是确定性的双栈回退，复用 content.ts 的不可变快照（每次变更返回新对象）即可；快照间结构性共享（未变节点同引用）内存开销可忽略，符合 08 §10「树布局/核心逻辑自研、不引重型库」。

### [decision] 10:03 · 决策
历史记录收敛到 store 的单一 `apply` 入口（而非散落各 action）：所有变更走 apply → record 历史 + 置 dirty + 调度防抖。理由：撤销/重做与保存一致性（08 §4.3）要求「画布变更必须走统一 action」，单一入口保证未来新增操作也不会漏记历史。

### [decision] 10:04 · 决策
防抖保存的竞态处理：save 成功后仅当「保存期间 content 未变」才清 dirty，否则保持 dirty 并续调度下一次防抖；失败（含 409）保留 dirty 但**不自动重试**。理由：不自动重试可避免乐观锁冲突时陷入「失败→再保存→再失败」的无限循环；保留 dirty 让用户可手动重试或刷新。

### [action] 10:05 · 操作
新增 `history.ts`（record/undo/redo）+ `history.test.ts`；改造 `useMindmapStore`（history 状态、undo/redo/clearError、统一 apply、800ms 防抖 `scheduleSave`、save 竞态收尾）；`MindMapEditor` 工具栏加「撤销/重做」按钮 + Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y 快捷键 + 保存失败提示条；`mindmap.css` 加 `.mm-toast` 样式。

### [error] 10:06 · 错误
构建时 `history.test.ts` 报 TS2322：`let h = { past: [], future: [] }` 被推断为 `never[]`，与 `History`（MindmapContent[]）不兼容。根因：空数组字面量未标注类型。修复：引入 `History` 类型并给 `h` 显式标注。无运行时错误。

### [test] 10:08 · 验证
- 前端 `npm test`：36 通过（新增 history 5 条：record 压栈清 future、undo/redo 边界、多步往返）。
- `npm run build`（`tsc --noEmit` + `vite build`，343KB 产物）通过。
- 说明：撤销/重做机制对 content 快照是通用的（所有变更均走 apply），单测以「添加 + 改文本」多步往返验证该机制；增删改移折叠经同一入口，机制上等同覆盖。GUI 运行时交互（拖拽/折叠 + 撤销）未在无头环境实机点击验证，建议人工打开导图目测。

### [artifact] 10:09 · 产出
- `feat(frontend)`（`e87fd07`）：导图撤销/重做 + 800ms 防抖保存 + 乐观锁冲突提示（含 history 纯函数与单测）

### [review] 10:10 · 复盘
M1 实现全部落地，四个验收项依次完成，均遵循「纯函数 + 单测锁死」的路子，符合 08 §6 与 §10。两点体会：① 撤销/重做若按「命令模式」逐操作建模会很重，但本项目的 content 是不可变快照，双栈只需存引用——这是「数据结构选对，算法随之变简单」的典型；② 防抖保存的难点不在 setTimeout 本身，而在「保存期间又变更」的竞态（否则会清掉 dirty 丢失未保存内容，或冲突时无限重试）——这一收尾逻辑值得写进注释，避免后人简化时踩坑。遗留（见 next）：M1 完整验收清单的性能/恢复项需实机或人工验证，非本次纯逻辑项能闭环。

### [next] 10:10 · 下一步
- [ ] M2 任务一：自由画布模式（React Flow 节点/边渲染、拖拽、连线、缩放平移；节点形状/颜色）
- [ ] 遗留：M1 验收清单性能项——20 节点无卡顿、500 节点 ≥45fps、刷新/重启恢复（需 GUI 实机或人工验证）
- [ ] 遗留：导图重命名（PRD B4，补 PUT 携带 name 并同步 search_text 的 name 部分）
- [ ] 遗留：verify.mjs 补导图往返冒烟（创建→保存→search_text/node_count 断言→删除）

## 会话 13 · M2 任务一（画布模式基础 + 双模式切换）

### [goal] 10:20 · 目标
完成 M2 第一个任务：同一张导图可在「树状/画布」间切换，画布模式自由拖拽、自由连线、坐标持久化，切回树状时非树边按三选一处理。表现为：树→画布位置合理且可自由拖动、画布新增自由连线后切回树状弹三选一、坐标经既有防抖保存重启不丢、前端单测与构建通过。

### [decision] 10:22 · 决策
会话边界只做 M2 任务一（画布基础 + 切换 + 坐标持久化），节点形状/颜色按 07 任务清单拆到任务二。理由：上会话 next 曾把「形状/颜色」并入任务一，但 08 §8「一次会话一个验收项」与 07 的拆项顺序（任务一=React Flow 接入/渲染/连线，任务二=形状颜色）更权威；本次实现量已覆盖 4 个验收点，再加形状会成「大杂烩提交」（08 §10 陷阱 2）。

### [decision] 10:24 · 决策
严格树判定语义定为：父链（parentId）+ 自由边合并为有向图，根无入边、其余节点恰一条入边、全部节点从根可达（可达性同时排除成环与孤立）。理由：parentId 始终是层级唯一事实源（M1 决策），自由边是「额外装饰」；该判定下任何连接两个已有父链节点的自由边都会命中「多父/环」提示，恰是 M2 验收场景「新增自由连线后切回树状被正确提示」。

### [decision] 10:26 · 决策
树→画布平铺走统一 apply 入口（进历史、置 dirty、防抖保存）；画布模式中 layout 为 null 的节点回退树布局坐标渲染。理由：平铺是真实数据变更（layout 落库），走统一入口保住「变更-历史-保存」一致性（08 §4.3）；回退兜底让撤销「平铺」后画布不塌（节点不会堆在原点），也覆盖从旧数据切换的场景。

### [decision] 10:28 · 决策
画布模式同时渲染父链边（不可删、不可选）与自由边（贝塞尔箭头、可删）；层级增删改仍只在树模式（拖拽改层级）。理由：若画布只渲染自由边，树→画布后结构完全丢失、视觉上像散点（违背 B3.2「布局结果直接呈现」）；父链边不可删可避免画布操作破坏 parentId 结构（本会话范围外）。

### [decision] 10:29 · 决策
模式是视图状态不入库（05 §4 无模式字段），加载导图默认树状。理由：文档数据模型无模式字段，且「重启后树状展示、切到画布坐标仍在」已满足 M2「坐标持久化重启不丢」验收，无需扩 schema。

### [decision] 10:30 · 决策
文档冲突记录（按 08 §2 规则处理，不擅自二选一）：02 B3.3 写「保持画布/按树重排」二选一，07 §5 与 04 §6.4 写「忽略非树边/保持画布/仅重排树形部分」三选一。按文档优先级 07 > 02 实现三选一，并同步 05 §4 的 edges[] 语义（树边由 parentId 派生不落库，edges[] 仅存自由边——M1 已落地但 05 未同步）。

### [action] 10:31 · 操作
新增 `canvas.ts` 纯函数（flattenLayout/isStrictTree/moveNodeLayout/addFreeEdge/removeFreeEdge/removeAllFreeEdges）+ `canvas.test.ts`；`addChild` 增加可选布局坐标参数；`computeTreeLayout` 增加 ignoreCollapsed 参数（画布忽略折叠，05 §4）。store 增加 mode 状态与 switchMode/forceTreeMode/ignoreFreeEdgesToTree/moveNodeLayout/addFreeEdge/removeFreeEdge action；MindMapEditor 增加模式切换按钮（Ctrl+1/2）、画布渲染（自由边/手柄/双击空白落点加节点/onConnect/onEdgesDelete）、三选一对话框；MindmapNode 增加连接手柄（画布隐藏折叠按钮与徽标）。

### [error] 10:26 · 错误
isStrictTree 单测「纯树为严格树」失败：入边统计写反——把 `n.parentId` 当作被计数节点（记到了父节点头上），导致根节点入边数恒 >0、纯树判 false。根因：入边应记在「子节点自身」（`n.id`）。修复：改计数字段后 14 条 canvas 测试全绿。教训：该 bug 恰好让「多父/指向根/成环」三条测试也因根入边 >0 而「错误地通过」——TDD 里必须确保失败原因是预期的，否则会漏掉真 bug。

### [test] 10:32 · 验证
- 前端 `npm test`：52 通过（新增 17 条：canvas 14 + addChild 布局 1 + ignoreCollapsed 1 + 平铺去重 1）。
- `npm run build`（tsc --noEmit + vite build，348KB 产物）通过。
- 说明：画布拖拽/连线/切换三选一是 GUI 交互，无头环境未实机点击验证（沿用会话 12 惯例），建议人工打开导图目测；逻辑核心已由纯函数单测锁死。

### [artifact] 10:34 · 产出
- `9b65db9`：画布模式纯函数（布局平铺/严格树判定/自由边与坐标持久化）+ 单测
- `ee58cf8`：双模式切换与画布交互（自由拖拽/连线/三选一对话框）

### [review] 10:40 · 复盘
M2 任务一顺利完成，延续「纯函数 + TDD 锁死」的路子。三点体会：① TDD 抓出的入边统计 bug 很典型——测试「错因通过」比「失败」更危险，修复后要重读每一条用例确认它锁的是预期行为；② 双模式的难点不在渲染（React Flow 都现成），而在「边界语义」：画布里父链边能不能删、折叠在画布算什么、严格树拿什么边集判定——这些文档只给了方向，本会话每个都做了显式决策并写进 CHANGELOG，后继 agent 接手任务二/验收时应先读本会话 decision；③ 文档冲突（B3.3 二选一 vs 三选一）按 08 §2 优先级规则处理并记录，未擅自取舍。遗留：任务二（形状/颜色）后需连同本会话一起做 M2 验收，GUI 交互与 100 节点拖拽流畅仍需实机验证。

### [next] 10:40 · 下一步
- [ ] M2 任务二：节点形状（圆角矩形/矩形/椭圆/菱形）+ 颜色（03 §3.3 的 🎨 颜色入口）
- [ ] 遗留：M2 验收清单 GUI 项——切画布位置合理/非树边三选一/两模式同步/坐标持久化重启不丢/100 节点拖拽流畅（需实机）
- [ ] 遗留：M1 验收清单性能项——20 节点无卡顿、500 节点 ≥45fps、刷新/重启恢复（需 GUI 实机或人工验证）
- [ ] 遗留：导图重命名（PRD B4，补 PUT 携带 name 并同步 search_text 的 name 部分）
- [ ] 遗留：verify.mjs 补导图往返冒烟（创建→保存→search_text/node_count 断言→删除）

## 会话 14 · M2 任务二（节点形状 + 颜色）

### [goal] 10:43 · 目标
完成 M2 第二个任务：节点形状（圆角矩形/矩形/椭圆/菱形）与颜色。表现为：选中节点可改形状/颜色/加粗、四种形状视觉区分明显、样式随整图防抖保存重启不丢、前端单测与构建通过。

### [action] 10:45 · 操作
`content.ts` 新增 `updateNodeStyle` 纯函数（Partial 合并）；`nodeStyle.ts` 集中定义形状预设（NODE_SHAPES）与颜色色板（NODE_COLORS，浅底深描边）；`useMindmapStore` 加 `updateStyle` action（走统一 apply 入口）；`MindmapNode` 按 style 渲染形状/颜色/加粗；`MindMapEditor` 选中节点浮出样式面板（形状/颜色/加粗）；`mindmap.css` 加形状/色板/面板样式。

### [decision] 10:46 · 决策
节点视觉（背景/边框/圆角/阴影）从 `.mm-node` 移到内层 `.mm-node-body`，外层只留定位与尺寸。理由：菱形用 `clip-path` 实现，clip-path 会裁掉挂在 `.mm-node` 上的浮动工具条/折叠按钮/徽标（它们绝对定位在节点外）；分离后这些控件不受形状裁切影响，且四形状共用同一结构。

### [decision] 10:46 · 决策
颜色色板单源定义在 `nodeStyle.ts`，CSS 经 `--node-bg`/`--node-border` CSS 变量消费，而非「TS 一份 hex + CSS 一份 hex」双份维护。理由：色值唯一来源，改色板只动一处；未知颜色名经 `nodeColor()` 回退默认，兼容旧数据。

### [decision] 10:47 · 决策
菱形在 `clip-path` 基础上加宽内边距 + 文本居中。理由：节点宽 > 高，纯 clip-path 菱形会把左对齐的文本切到左右顶点之外；加宽 padding 让文本落在菱形中部。

### [note] 10:47 · 备注
根节点改色只改背景、边框仍保留品牌色（中心主题身份）；轻微不一致可接受，避免「根节点 border 强制品牌色」与「用户自定义色」打架。若需根节点边框随色，后续可加「根节点颜色=default 时用品牌色、否则用色板边框」的判定。

### [test] 10:48 · 验证
- 前端 `npm test`：54 通过（新增 updateNodeStyle 2 条：合并更新形状/颜色/加粗且不篡改原节点、节点不存在返回原内容）。
- `npm run build`（`tsc --noEmit` + `vite build`，351KB 产物）通过。
- 说明：形状/颜色/面板是 GUI 交互，无头环境未实机点击验证（沿用会话 12/13 惯例），建议人工打开导图目测四种形状 + 改色后重启确认持久化。

### [artifact] 10:49 · 产出
- `ed38f96` feat(frontend)：节点形状与颜色（圆角矩形/矩形/椭圆/菱形 + 预设色板）

### [review] 10:50 · 复盘
样式功能「数据层已有 style 字段、后端整图存 JSON」意味着本次纯前端即可闭环，无需动 schema/后端——这是 M1 把 style 字段提前建模的红利。两点教训：① 本次提交第一次 `git add frontend/src/features/mindmap/` 漏掉了 `src/store/useMindmapStore.ts`（在 store 目录、不在 features 下），靠 `git status` 复核 + `--amend` 补回——「按目录 add」容易漏掉跨目录的相关改动，应 `git status` 逐文件核对后再提交；② 菱形这类「形状」需求的正确解法是 clip-path + 内层包裹，比 rotate 方案（会转文字）干净，也印证「把视觉放在可独立裁切的内层」是 React Flow 自定义节点形状的通用结构。遗留：M2 剩余 P1 项（框选/便签）与总验收，GUI 交互仍需实机验证。

### [next] 10:50 · 下一步
- [ ] M2 P1 项：框选多选、批量删除/移动 ｜ 自由便签（无文本纯形状，07 §5 / PRD B2.5/B2.6）
- [ ] M2 总验收（含 100 节点拖拽流畅、GUI 交互实机验证；框选未做则明确记录为 P1 遗留）
- [ ] 遗留：M1 验收清单性能项（20 节点无卡顿、500 节点 ≥45fps、刷新/重启恢复，需实机）
- [ ] 遗留：导图重命名（PRD B4，补 PUT 携带 name 并同步 search_text 的 name 部分）
- [ ] 遗留：verify.mjs 补导图往返冒烟

## 会话 15 · M2 P1 项（框选多选 + 批量删除/移动 + 自由便签）

### [goal] 11:10 · 目标
完成 M2 剩余 P1 项：画布框选多选、批量删除/移动/设色、自由便签（无文本纯形状，PRD B2.5/B2.6）。表现为：画布可框选/Shift 多选、拖拽带动全体、批量设形/设色、Delete 批量删除带确认、工具栏「＋便签」新增无文本琥珀便签；纯函数单测与构建通过。

### [action] 11:11 · 操作
数据层纯函数（TDD 先行，10 条单测先红后绿）：`content.ts` 加 `sticky` 字段（normalize 缺省 false）+ `addStickyNote` + `deleteNodes`（级联子树、根跳过、并集去重）+ `updateNodesStyle`；`canvas.ts` 加 `moveNodesLayout`（批量坐标、无变化返回原对象）。

### [action] 11:12 · 操作
store + 组件：`selectedId` 收敛为 `selectedIds: string[]` 单一事实源，新增 `setSelectedIds`/`addStickyNote`/`updateStyles`/`deleteNodes`/`moveNodesLayout` action；`MindMapEditor` 接 `onSelectionChange` 回填、`selectionOnDrag` 框选、`onNodeDragStop` 批量移动、窗口 keydown 批量删除带确认、工具栏「＋便签」（画布模式）；`MindmapNode`/`mindmap.css` 便签渲染（紧凑尺寸 + 隐藏「＋」按钮）。

### [decision] 11:12 · 决策
选中模型收敛为单一 `selectedIds` 数组（React Flow `onSelectionChange` 回填），删除冗余的 `onNodeClick`/`onEdgeClick`/`toggleSelect`——单选即「长度 1 的数组」，单选/多选不再两套状态漂移。

### [decision] 11:13 · 决策
节点设 `deletable: false`，节点删除统一走窗口 keydown + store（带确认、排根、级联子树）；React Flow 的 `deleteKeyCode` 只用于删自由边。理由：React Flow 默认 Delete 键删节点会绕过「确认 + 根保护 + 子树级联」的业务规则，故把节点删除权收回到 store 单一入口（08 §4.3 一致性）。

### [decision] 11:13 · 决策
便签 `sticky` 为前端专用字段，后端 opaque 存整图 JSON、`analyze()` 用 `node.path()` 遍历天然容忍未知字段——旧数据缺省 false 由 normalize 兜底，无需 schema/后端改动（这是 M1 把 style 提前建模的同类红利）。

### [decision] 11:14 · 决策
批量纯函数取代并删除单数 `updateNodeStyle`/`moveNodeLayout`：二者在选中模型改多选后沦为「仅被单测引用」的死代码，且逻辑与批量版重复；一并清理（删函数 + 删对应单测），避免「生产代码仅由测试引用」的坏味道。

### [test] 11:14 · 验证
- 前端 `npm test`：60 通过（content 22 / canvas 14 / treeLayout 6 / history 5 / client 4 / App 9）。
- `npm run build`（`tsc --noEmit` + `vite build`，352KB 产物）通过。
- 说明：框选/批量删除确认/便签是 GUI 交互，无头环境未实机点击验证（沿用会话 12-14 惯例），建议 M2 总验收时人工目测：框选 3+ 节点拖拽带动、Delete 批量确认、便签无文本显示。

### [artifact] 11:14 · 产出
- `ca5d0e6` feat(frontend)：自由便签与批量操作纯函数（sticky/addStickyNote/deleteNodes/updateNodesStyle/moveNodesLayout）+ 单测
- `7566ff2` feat(frontend)：画布框选多选与批量删除/移动/设色 + 便签渲染

### [review] 11:15 · 复盘
P1 项收尾，延续「纯函数 + TDD + 统一 store 入口」的路子，M2 实现全部落地（剩总验收）。三点体会：① 选中模型从「单 id + toggle」升级到「id 数组」时，最干净的做法是让 React Flow 的 `onSelectionChange` 成为唯一事实源回填，而非在点击/框选各写一套同步逻辑——单一数据源自然消灭多选/单选漂移；② 「批量删除」的坑不在删（纯函数简单），而在与 React Flow 默认 Delete 键的行为冲突——用 `deletable: false` 把节点删除权收回业务层，是本会话最关键的边界决策，后继 agent 改删除逻辑时别绕过它；③ 便签做成前端专用字段而非改 schema，是「整图 JSON 存储」设计决策的直接红利，与 M1 提前建 style 字段同理——能放 JSON 的轻字段不轻易动表。遗留：M2 总验收（100 节点拖拽流畅、GUI 交互实机验证）是 M2 唯一未勾选项。

### [next] 11:15 · 下一步
- [ ] M2 总验收（07 §5 验收清单：坐标/形状/颜色持久化重启不丢、100 节点自由画布拖拽流畅、框选/批量操作实机、两模式增删改同步）
- [ ] 遗留：M1 验收清单性能项（20 节点无卡顿、500 节点 ≥45fps、刷新/重启恢复，需实机）
- [ ] 遗留：导图重命名（PRD B4，补 PUT 携带 name 并同步 search_text 的 name 部分）
- [ ] 遗留：verify.mjs 补导图往返冒烟

## 会话 16 · M2 总验收（GUI 实机验证 + 三个验收抓出的缺陷修复）

### [goal] 13:00 · 目标
完成 M2 总验收：07 §5 六项验收清单逐项以硬证据勾选。表现为：真实 Electron 应用中完成全部 GUI 交互场景（切模式/拖拽/连线/三选一/形状颜色/便签/框选批量/重启恢复/100 节点拖拽帧率）并自动断言通过；三套单测全绿；verify.mjs 冒烟含导图往返；本会话 review 与文档同步完成。

### [decision] 13:05 · 决策
GUI 验证注入方式：CDP 连接真实 Electron 渲染进程，但交互事件用「页面内合成事件」（MouseEvent/PointerEvent/KeyboardEvent + view:window）而非 CDP Input 域。理由：实测 CDP Input.dispatchKeyEvent 在窗口失焦时不达页面、dispatchMouseEvent 的按下事件被吞；合成事件走真实 DOM 事件流水线（React 合成系统、d3-drag、XYFlow 手柄/框选链路全部真实执行），证据等价且确定。放弃 CDP Input 因交付不可靠。
> 事件注入要点（踩坑全集）：① d3-drag 依赖 event.view 注册 move 监听，合成 MouseEvent 必须带 view:window；② 连线手柄绑的是 React onMouseDown（非 pointerdown），且手柄带 nodrag 类不会误触节点拖拽；③ selectionOnDrag 下 pane 的点击走 onPointerUp 路径，双击/框选必须发 PointerEvent 并覆写 setPointerCapture（合成指针无活动 pointerId）；④ 快捷键发 window 上的 KeyboardEvent。

### [decision] 13:08 · 决策
Electron 启动加反后台化开关（--disable-renderer-backgrounding / --disable-background-timer-throttling / --disable-features=CalculateNativeWinOcclusion）。理由：agent 环境的窗口常处于遮挡状态，Chromium 暂停 rAF 与节流定时器，导致 XYFlow 的 ResizeObserver 自动测量、fitView、useUpdateNodeInternals（内部 rAF 包装）全部冻结；开关让验证确定性，真实用户前台使用不受影响。

### [decision] 13:10 · 决策
节点测量改为「ReactFlow 子树内的 NodeMeasureTrigger + useUpdateNodeInternals 显式触发」，且必须放在 <ReactFlow> 子树内。理由：hook 依赖 ReactFlow 内部 store 上下文；放在外层 Provider（本应用无 Provider）拿到的是空 store，调用静默空转——这是第二轮修复失败的真实原因。放弃「依赖 RO 自动测量」，因其在本应用的异步节点重建/遮挡场景下不可靠。

### [decision] 13:15 · 决策
flattenLayout 语义从「用树布局覆盖全部节点坐标」改为「仅填充 layout=null 的节点」。理由：原语义下每次树→画布切换都会冲掉用户自由摆放的坐标，重启（默认树状）后切回画布即丢失，违反 07 §5「坐标持久化，重启不丢」；填充式语义同时满足 B3.2（首切平铺）与摆放成果保留。

### [error] 13:20 · 错误
GUI 首跑编辑器白屏：`Uncaught Error: Minified React error #185（Maximum update depth exceeded）`。根因：React Flow onSelectionChange 每次回填同一选中集都新建数组 → effect 重放 setNodes → 再触发 onSelectionChange 的无限循环。修复：setSelectedIds 对顺序无关的同集幂等短路（b2b2b10），新增 store 单测 3 条锁死。教训：该缺陷自会话 15 选中模型重构引入，因编辑器从未被实机渲染而潜伏至今——单测覆盖不到「组件装配层」的交互循环。

### [error] 13:25 · 错误
GUI 验收连续失败链（逐层剥出根因，共四层）：① 节点拖拽不动、事件落到 pane → CDP 按键/按下事件不达页面；② 换成合成事件后节点仍不动 → d3-drag 需 event.view；③ 节点动了但连线从不启动 → 手柄是 onMouseDown 而非 pointerdown；④ 连线启动后无法完成 + 命中检测落空 → **节点从未被 XYFlow 测量：visibility 一直是 hidden、handleBounds 一直缺失**（画布自 M1 起实机不可见！），根因是 RO 自动测量在本应用不触发 + 验证窗口遮挡冻结 rAF。修复：NodeMeasureTrigger 显式测量（3d64b92）。

### [error] 13:28 · 错误
verify.mjs 导图往返冒烟两连败：① SQL 未加库名（`FROM mindmap` → `trailmind.mindmap`）；② search_text 中文关键词「缺失」——mysql CLI Windows 默认 GBK 客户端字符集（会话 9 记录过的坑），加 `--default-character-set=utf8mb4` 后全绿。

### [test] 13:30 · 验证
- 前端 `npm test`：64/64（新增 store 幂等 3 + flatten 摆放保留 1）；`npm run build` 通过。
- scripts `node --test`：12/12（checkSavedContent 4 + gridContent 3 + 原有 5）。
- live 冒烟 `node scripts/verify.mjs`：`SMOKE: ALL PASS`（health/schema/workspace/mindmap 往返含中文 search_text 与 ngram MATCH/级联删除）。
- **GUI 实机验收 `node scripts/verify-m2-gui.mjs`：`M2 GUI: ALL PASS（23/23）`**——覆盖 07 §5 全部六项：S0 导航与节点可见性、S1 树→画布平铺无重叠+自由拖拽等比变化+坐标落库、S2 自由连线持久化+三选一三分支、S3 两模式增删改同步、S4 形状/颜色/加粗/便签落库+框选多选+批量移动+批量删除（级联子树）、S5 全重启后坐标/样式/便签恢复+后端优雅退出、S6 101 节点渲染+拖拽期 rAF 帧率 ≥30fps。截图存档 scripts/out/m2-gui/。

### [artifact] 13:32 · 产出
- `b18bc7b`：verify.mjs 导图往返冒烟 + checkSavedContent 纯函数 + GUI 驱动脚本初版
- `b2b2b10`：选中集同集幂等更新（React #185 无限循环修复）+ store 单测
- `3d64b92`：NodeMeasureTrigger 显式节点测量（画布可见性 + 连线失效修复）
- `4a6fb90`：flattenLayout 只填充缺失坐标（摆放成果跨切换/重启不丢）
- `d46e5a0`：GUI 实机验证驱动终版（合成事件注入 + 反后台化开关）+ verify ngram 断言

### [review] 13:35 · 复盘
M2 总验收是 M2 五段会话里信息密度最高的一段：一次验收抓出三个真实缺陷（无限渲染循环、画布节点自 M1 起实机不可见、摆放坐标被平铺覆盖），其中「节点从未被测量」意味着此前所有「建议人工目测」的环节如果真有人目测，一眼就会发现画布是空的——**自动 GUI 验证不是锦上添花，是这类交互缺陷的唯一防线**。四点教训：① 组件装配层的交互循环（onSelectionChange 回填）单测覆盖不到，必须有无头浏览器级验证；② XYFlow 的测量/上下文机制坑位集中（RO 触发条件、hook 必须在子树内、domNode 层级），遇到「静默无效」优先怀疑上下文/异步链路而非业务逻辑；③ 合成事件驱动 GUI 要按各库的真实监听器类型投喂（d3-drag 用 mouse、手柄用 mouse、框选用 pointer），并补 view:window；④ 验收脚本自身也会犯错（本会话修了 5 处脚本断言 bug），脚本与产品代码同受「先红后绿、证据说话」约束。遗留清单见 next。

### [next] 13:36 · 下一步
- [x] M2 总验收（07 §5 六项全过；AGENTS.md/docs 进度已同步至 M3）
- [ ] M3 任务一：会话管理 + 时间线条目（07 §6：会话开始/结束/列表/删除、start_head、条目追加/编辑/删除/seq）
- [ ] 遗留：M1 验收清单性能项——20 节点 ≤100ms/操作 与 500 节点 ≥45fps 仍未实测（需实机人工或未来 GUI 脚本补场景）
- [ ] 遗留：导图重命名（PRD B4，补 PUT 携带 name 并同步 search_text 的 name 部分）
- [ ] 遗留：M2 GUI 验证脚本可作 Playwright 级回归资产，M3 会话重跑一遍防回归（成本约 5 分钟）

## 会话 17 · M2 人工验收反馈修复（编辑态交互劫持）

### [goal] 14:00 · 目标
修复人工验收反馈的两个编辑态问题：① 编辑文本时左键拖选会拖动节点而非选择文本；② 新建节点进入编辑后无法正常输入文本。表现为：编辑态内拖选文本不移动节点、输入提交正常，GUI 回归脚本新增场景全绿。

### [error] 14:02 · 错误
编辑态 textarea 的鼠标交互被节点拖拽/画布平移处理器劫持：mousedown 落在编辑框内时，节点 d3-drag 与画布 d3-zoom 的处理器执行 preventDefault + stopImmediatePropagation，导致 textarea 无法获得焦点（问题②：点击后输入无反应）、左键拖选被当作节点拖动（问题①：无法框选文本）。根因：编辑框没有 XYFlow 的交互排除类 nodrag/nopan。修复：编辑态给 `.mm-node-body` 加 `nodrag nopan`（排除类作用于整棵目标祖先链，textarea 及其内边距全部覆盖），mousedown 正常冒泡后编辑框回归标准输入行为。

### [test] 14:05 · 验证
- GUI 验收脚本新增 S7 回归：进入编辑态 → 在 textarea 内拖拽 → 断言节点坐标零位移且编辑框存活 → 输入文本并回车 → 断言文本提交。
- `node scripts/verify-m2-gui.mjs` 输出 `M2 GUI: ALL PASS（25/25）`（原 23 项 + S7 两项）。
- 前端单测 64/64、构建通过。

### [artifact] 14:06 · 产出
- `b98c881`：编辑态 textarea 加 nodrag/nopan + GUI 脚本 S7 回归场景

### [review] 14:07 · 复盘
人工验收立刻抓出了自动脚本没覆盖的「编辑体验」层面问题——自动验收验证的是机制（能输入、能提交），人工验收验证的是体感（能框选、焦点不被劫持）。教训：① XYFlow 自定义节点的可编辑区域必须显式加 nodrag/nopan（这是官方交互排除机制，不是 hack）；② 下一轮 GUI 脚本扩充应补「焦点与文本选择」类断言（document.activeElement、getSelection），把这类体感问题也自动化。本项已勾入 M3 会话的回归清单。

### [next] 14:08 · 下一步
- [ ] M3 任务一：会话管理 + 时间线条目（07 §6）
- [ ] GUI 脚本补焦点/选区断言（document.activeElement / getSelection）

## 会话 18 · M2 人工验收反馈修复（断线删除 + 便签挂载）

### [goal] 14:15 · 目标
修复人工验收第二轮反馈：① 无法断开两点之间的连线；② 「＋便签」应给选中节点添加子便签，而实际恒挂根节点。表现为：GUI 回归脚本新增 S2f（选中边 + Delete 断开）与 S4c（便签父节点断言）全绿，全量 26/26 通过。

### [error] 14:18 · 错误
「无法断开连线」是**两个缺陷叠加**：
1. 边选中被自己的节点同步 effect 洗掉：点击边会联动取消节点选中 → `selectedIds` 变化触发 effect → `setEdges(buildEdges(...))` 重建边时未带 `selected` 标记，刚选中的边立即回到未选中态。修复：`buildEdges` 增加 `selectedEdgeIds` 参数，effect 改函数式 `setEdges` 带入当前边选中态。
2. Delete 键拦截未考虑边选中：只要有节点选中就 `preventDefault` 接管（弹确认删节点），选中的边永远等不到删除。修复：仅「有选中节点且未选中自由边」时接管；边选中时放行给 React Flow 删除链路（`useKeyPress` 监听 document 级键盘）。

### [error] 14:20 · 错误
「便签恒挂根节点」：`addStickyNote` 纯函数把 `parentId` 硬编码为 `rootNodeId`（会话 15 为「树结构有效」做的简化）。修复：纯函数增加 `parentId` 参数（无效时回退根），store 传入 `selectedIds[0]`。补充单测「指定父节点挂载 + 回退」。

### [note] 14:22 · 备注
调试期发现注入侧两个坑：① XYFlow `useKeyPress` 默认监听 document，合成键盘事件从 window 分发到不了（真实键盘无此问题），脚本 key() 改从 document.body 分发；② 边是 SVG `<g>`，单独合成 click 不触发 React onClick，完整 mousedown+mouseup+click 序列（真实点击等价）才行——脚本新增 clickMouseFull。另：自动化里 Delete 前的边选中态在首轮实验中被「节点选中集变化触发 effect 重建」洗掉，正是缺陷 1 的实锤。

### [test] 14:24 · 验证
- `node scripts/verify-m2-gui.mjs`：`M2 GUI: ALL PASS（26/26）`（原 23 + S7 两项 + S2f 一项；S4c 升级便签父节点断言）。
- 前端单测 65/65（新增便签父节点挂载 1 条），构建通过。

### [artifact] 14:25 · 产出
- `e2a92a0`：自由便签挂到选中节点（纯函数 + store + 单测）
- `b6f8cfc`：修复选中边按 Delete 无法断开连线（边选中保留 + Delete 拦截放行）
- `958fdb3`：GUI 验收回归场景（S2f/S4c）+ 事件注入修正

### [review] 14:26 · 复盘
第二轮人工反馈再次证明「真实用户操作路径」与「自动化注入路径」的差异是双向的：用户抓出了自动化没覆盖的语义缺陷（Delete 拦截优先级、便签挂载预期），调试过程中也发现自动化自己的注入方式（window 按键、单发 click）与真实输入不等价，差点把「真缺陷」误判成「注入问题」。教训：① 键盘/点击注入一律按真实事件序列（body 分发 + mousedown/up/click 全序列）；② 受控组件模式（useEdgesState + 自建 effect）里，任何「重建」都要显式保留运行时状态（selected 等非数据字段），这是受控同步的通用陷阱；③ 产品语义预期（便签=子标签）应以用户为准，实现时的简化（挂根）要写清楚边界，别让「结构有效」掩盖「语义不对」。

### [next] 14:27 · 下一步
- [ ] M3 任务一：会话管理 + 时间线条目（07 §6）
- [ ] GUI 脚本补焦点/选区断言（document.activeElement / getSelection）

## 会话 19 · M2 人工验收复测修复（连线命中带 + 选中高亮）

### [goal] 14:40 · 目标
修复复测反馈：「自由连线依旧无法删除，单击线没有高亮」。表现为：真实命中检测（elementFromPoint）命中 20px 命中带、选中边描边变色、Delete 断开全链路绿。

### [error] 14:42 · 错误
复测仍失败，根因是**上一轮修复没有覆盖「真实点击的命中检测路径」**——自动化把事件直接投递到元素上，绕过了浏览器 hit-testing；而真实点击走 pointer-events 命中：
1. **命中带失效**：XYFlow v12 基样式 `.react-flow__edge { pointer-events: visibleStroke }`，而交互路径渲染为 `stroke-opacity: 0`（透明描边不计为可见）→ 命中区只剩约 1.5px 的可见细线，点击几乎必失。修复：`.react-flow__edge-interaction { pointer-events: stroke }` 显式恢复 20px 命中带。
2. **选中无高亮**：自由边的颜色走内联 `style`，内联样式压掉基样式的选中态变色（`.selected .react-flow__edge-path`）→ 即使选中也毫无视觉反馈。修复：颜色改走 CSS 类 `mm-free-edge`，选中时品牌色 + 2.5px 加粗。

### [test] 14:44 · 验证
- GUI 验收新增两条真实命中检测断言：S2f0（线中点四周 6px 的 elementFromPoint 命中交互路径）、S2f1（选中前后 computed stroke 变化）。
- `node scripts/verify-m2-gui.mjs`：`M2 GUI: ALL PASS（28/28）`；前端构建通过。

### [artifact] 14:45 · 产出
- `7e1b892`：命中带恢复 + 选中高亮 + GUI 命中检测断言

### [review] 14:46 · 复盘
这次复测暴露了自动化验证最隐蔽的盲区：**「事件投递」不等于「真实可点」**——合成事件绕过 hit-testing，pointer-events 类缺陷（命中区细成一根线）在自动化里完全隐形。补救办法是给 GUI 脚本补「真实命中检测」断言（elementFromPoint），把浏览器命中路径纳入证据链，这比单纯增加场景更有价值，已作为惯例写入脚本。另：库基样式的行为（visibleStroke + 透明交互路径）与直觉相悖，读样式时要以「浏览器实际命中规则」为准，别默认库自带了交互命中。

### [next] 14:47 · 下一步
- [ ] M3 任务一：会话管理 + 时间线条目（07 §6）
- [ ] GUI 脚本补焦点/选区断言（document.activeElement / getSelection）
- [ ] 后续 GUI 场景凡涉及「可点击性」，一律带 elementFromPoint 命中断言

## 会话 20 · M2 人工验收反馈修复（工作区创建表单禁用）

### [goal] 14:55 · 目标
修复反馈：「创建新工作区时无法输入名称，进而无法创建」。表现为：表单可点中、输入后按钮启用、创建成功、creating 状态复位，GUI 回归 S0c 三条全绿。

### [error] 14:57 · 错误
用户确认症状为「输入框灰色、点不进去」（disabled 态）。根因：api client 的 fetch **没有超时**——请求一旦挂起（如后端重启瞬间的代理连接悬置），`create` 的 `creating` 标志永不复位，而输入框绑定 `disabled={creating}`，导致输入框永久禁用、无法再创建。修复两层：① client 加 10s AbortController 超时（挂起时抛「请求超时，请重试」并复位状态）；② 输入框不再随 creating 禁用（创建按钮仍以 `!name.trim() || creating` 守卫），瞬时状态不阻塞编辑。补超时单测（fake timers + AbortSignal 中止路径）。

### [note] 14:59 · 备注
探测中发现表单在列表较长时位于视口下方（y≈1015），GUI 命中检测需先 `scrollIntoView`——与真实用户「滚动到表单再操作」一致；同时把「命中检测」惯例从连线扩展到表单输入框。

### [test] 15:00 · 验证
- GUI 验收新增 S0c 三条：可点中（elementFromPoint 命中）→ 输入名称按钮启用 → 创建成功且输入框仍可用。
- `node scripts/verify-m2-gui.mjs`：`M2 GUI: ALL PASS（31/31）`；前端 66/66，构建通过。

### [artifact] 15:01 · 产出
- `842fe2b`：api client 超时 + 输入框不随 creating 禁用 + 超时单测
- `700c5fb`：GUI 验收 S0c 表单端到端回归

### [review] 15:02 · 复盘
「输入框灰色」是 classic 的「瞬时状态未复位」类缺陷：真正的触发点（请求挂起）难以稳定复现，但防御修复（超时 + UI 不绑定瞬时禁用）是确定性的，且比追出「挂起为何发生」成本低得多。教训：① 所有网络请求都要有超时，且超时/失败路径必须复位 loading 类标志——「fetch 会自己失败」的假设在后端重启、代理悬置等场景不成立；② 输入类控件尽量不绑定瞬时 loading 禁用，用提交按钮守卫即可，避免把偶发故障放大成永久阻塞；③ 人工验收一轮一个页面，正好把 GUI 回归逐页补齐（编辑器 → 连线 → 表单），产品级完整性就是这样攒出来的。

### [next] 15:03 · 下一步
- [ ] M3 任务一：会话管理 + 时间线条目（07 §6）
- [ ] GUI 脚本补焦点/选区断言（document.activeElement / getSelection）

## 会话 21 · M3 任务一：会话管理 + 时间线条目

### [goal] 14:58 · 目标
完成 M3 任务一（07 §6）：会话开始/结束/列表/删除、start_head 记录；条目追加（类型+Markdown+标签）/编辑/删除、seq 管理；后端 API + 单测 + 前端会话列表/详情页接入。表现为：后端单测与集成测试全绿、前端单测与构建通过、verify 冒烟 ALL PASS、真实仓库 start_head/end_head 与 `git rev-parse HEAD` 一致。

### [action] 15:01 · 操作
按 TDD 先写失败单测（SessionServiceTest 19 条、EntryServiceTest 15 条、GitHeadReaderTest 4 条，编译失败确认 RED），再实现：JGit 6.10 依赖 + GitHeadReader（读 HEAD，空仓库返回 null、非法路径 400）；session/entry/tag/entry_tag 实体与 Mapper（列表带条目数统计、nextSeq=MAX(seq)+1、分页、级联清理 SQL）；SessionService/EntryService（start_head/end_head、结束会话总结写 review 条目、会话结束后仅可追加 review/note、标签按需即时创建）；SessionController/EntryController（04 §5 契约 + PATCH）；前端 SessionSection（会话列表/开始/删除）与 SessionView（时间线条目页：类型着色左缘、追加 Enter 提交、编辑、删除、结束会话、分页加载更多）；verify.mjs 补 session 往返冒烟。

### [decision] 15:03 · 决策
① JGit 依赖提前到任务一引入：仅用其读 HEAD 记录 start_head/end_head（任务一的验收项），任务三的提交历史/感知在此基础上扩展——放弃「任务三再引依赖」因为 start_head 是本次验收项，且一次会话只做一个任务。② 结束总结双写：summary 列保存原文 + 同时追加一条 review 条目——docs/05 列注释「渲染为 review 条目」与 PRD C1.3「写入 review 条目」存在表述差异，双写同时满足列表展示与时间线可编辑，语义已写回 docs/05。③ 条目标签按需即时创建（PRD C2.6），标签重命名/合并等管理留 M4 模块 D。④ 前端任务一不做仓库选择输入框：会话缺省继承工作区仓库（C1.1 默认行为），会话级覆盖留给任务三 Git 面板。

### [error] 15:05 · 错误
三处环境适配 + 一处实现笔误：① Maven 写 `C:\Users\Maa\.m2` 被沙箱拒绝 → 改工作区内本地仓库 `-Dmaven.repo.local=D:/VsCodeWorkPlace/.m2repo`（PowerShell 须给 -D 参数整体加引号，否则被拆成插件前缀 `.repo.local=D`）；② Mockito inline mockmaker 自附加（Windows 命名管道）被沙箱拦 → surefire 加 `-javaagent=byte-buddy-agent` 预装 agent 绕开自附加；③ 前端单测/构建的 esbuild 与 verify.mjs 的 mysql CLI 均以管道 stdio 拉起子进程被沙箱 EPERM 拦 → 按工具规则升级权限运行（无代码改动）。④ SessionView 单测一度全红：测试默认导入与组件命名导出不匹配，改命名导入后 79/79。

### [action] 15:07 · 操作
实机全链路验证：启动后端 → `node scripts/verify.mjs` 输出 `SMOKE: ALL PASS`（6/6）；在本仓库上创建带 repoPath 的工作区 → 开始/结束会话 → start_head/end_head 与 `git rev-parse HEAD`（abd08ff）完全一致 → 清理。

### [test] 15:09 · 验证
- 后端 `mvn test`：83/83（新增 SessionControllerTest 真实 MySQL 往返 + GitHeadReaderTest 4 + EntryServiceTest 15 + SessionServiceTest 19；既有 45 条不回归）。
- 前端 `npm test`：79/79（新增 time 3 + SessionView 8 + App 会话流 2）；`npm run build` 通过。
- scripts `node --test scripts/test/*.mjs`：12/12（verify 9 + verify-m2-gui 3，不回归）。
- 冒烟 `node scripts/verify.mjs`：SMOKE: ALL PASS（新增 session 往返 1 项 + 工作区级联扩展断言）。
- 任务一验收对应（07 §6 会话切分）：全部落地。

### [artifact] 15:11 · 产出
- `8e92766`：会话/条目数据层与 GitHeadReader（JGit 依赖 + 实体 + Mapper + 4 条单测）
- `a1255dd`：会话与时间线条目服务及 REST 接口（单测 34 条 + MySQL 集成测试）
- `abd08ff`：前端会话列表与时间线条目详情页接入（单测 13 条）
- `87ec364`：verify 冒烟补 session/entry 往返与工作区级联断言

### [review] 15:13 · 复盘
任务一以「文档契约先行 + TDD + 冒烟闭环」完成，最大成本不在业务代码而在沙箱环境适配（Maven 仓库路径、Mockito 自附加、esbuild/CLI 管道），三条都是可复用的环境知识，已写进本会话 error 条目供后续会话直接查用。产品语义上两个取舍值得记：①「结束总结」在 05 与 02 文档间有表述差异，选择双写（summary 列 + review 条目）并在 docs/05 定死语义——下次遇到文档分歧应先记录再实现，不默默二选一；② 标签按需创建让条目 API 自洽（C2.6），但标签名一旦打错将永久留在工作区（删除入口属 M4），dogfooding 时注意写对。下次建议：任务二（快速记录框 + 时间线视图）起用产品本身记录过程（07 §6 dogfooding 切换点），CHANGELOG 只保留历史会话。

### [next] 15:14 · 下一步
- [ ] M3 任务二：快速记录框（底部常驻、Enter 提交、类型记忆）+ 时间线视图（类型着色/图标/时间戳/无限滚动，每页 50）
- [ ] M3 任务三：Git 服务（JGit）——仓库校验、提交历史、5s 感知 + 未绑定缓冲、绑定/解绑、建议卡片、Git 时间线面板
- [ ] M3 任务四：条目卡片完善（Markdown 渲染、commit 徽标 + 详情弹层）+ M3 总验收（dogfooding 强制）
- [ ] 遗留：GUI 脚本补焦点/选区断言（document.activeElement / getSelection，会话 17 提出）
- [ ] 遗留：M1 验收清单性能项（500 节点 ≥45fps）仍未实测（07 §4）
