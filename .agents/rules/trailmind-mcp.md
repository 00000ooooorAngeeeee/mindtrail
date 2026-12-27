---
trigger: always_on
---

## 思迹（TrailMind）自动记录纪律
1. 新会话开始且项目已接入 `trailmind` MCP 时，先调用 `trailmind_get_context`（传当前仓库绝对路径 `E:/AAAProject/mindtrail`）了解导图骨架与历史坑点。
2. 不要每轮对话都记流水账！仅在 4 类转折点调用 `trailmind_log_milestone`：
   - 拍板取舍（`decision`）
   - 真踩坑与根因（`pitfall`）
   - 阶段功能完成（`progress`，可带 `commitHash="HEAD"`）
   - 遗留待办（`todo`）
3. **按子任务自然长出子节点（严禁在单节点死堆记录）**：1 个子节点 = 1 件独立的事（一个功能点、一次独立重构、一个大坑），每个节点尽量只放 **1–2 条**同主题记录。切到新子任务或目标节点已有 ≥2 条记录时，优先调用 `trailmind_sprout_node` 长出子节点（可一步带入 `initialKind`/`initialSummary`/`initialDetail` 与 `commitHash="HEAD"` 标记「已提交」）。受深度 ≤5 层、单父 ≤12 子护栏限制，禁止把单文件改动、小报错或零碎小修单独建节点。
4. 仅在补充同主题进展/摘句时调用 `trailmind_log_milestone` 挂到已有节点（传 `nodeId`，可选用 `updateNodeNote` 刷新一句话状态，传 `commitHash="HEAD"` 或 `commitMessage` 点亮节点「已提交」）。单条 `summary` ≤40 字、`detail` ≤260 字。
