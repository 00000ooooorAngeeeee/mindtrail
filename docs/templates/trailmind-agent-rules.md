# 思迹（TrailMind）Agent 协作规则模板

> 复制下方内容到 **Antigravity / DeepSeek Harness / Workbuddy** 的项目规则或 `AGENTS.md` 中即可生效。

```markdown
## 思迹（TrailMind）自动记录纪律
1. 新会话开始且项目已接入 `trailmind` MCP 时，先调用 `trailmind_get_context`（传当前仓库绝对路径）了解导图骨架与历史坑点。
2. 不要每轮对话都记流水账！仅在 4 类转折点调用 `trailmind_log_milestone`：
   - 拍板取舍（`decision`）
   - 真踩坑与根因（`pitfall`）
   - 阶段功能完成（`progress`，可带 `commitHash="HEAD"`）
   - 遗留待办（`todo`）
3. 优先将记录挂到现有节点下（传 `nodeId`，可选用 `updateNodeNote` 刷新一句话状态）。单条 `summary` ≤40 字、`detail` ≤260 字。
4. 只有出现现有节点完全装不下的新模块时，才调用 `trailmind_sprout_node` 长出草稿新枝（深度 ≤4 层、单轮最多新增 1–2 个）。严禁把单文件、报错或小修小补建成新节点。
```
