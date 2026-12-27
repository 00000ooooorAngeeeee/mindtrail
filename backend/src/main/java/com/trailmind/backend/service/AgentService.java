package com.trailmind.backend.service;

import com.trailmind.backend.common.BadRequestException;
import com.trailmind.backend.common.NotFoundException;
import com.trailmind.backend.entity.Entry;
import com.trailmind.backend.entity.Mindmap;
import com.trailmind.backend.entity.Session;
import com.trailmind.backend.entity.Workspace;
import com.trailmind.backend.git.GitHeadReader;
import com.trailmind.backend.git.GitRepoService;
import com.trailmind.backend.repository.WorkspaceMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 面向 MCP / AI Agent 的原子业务层：
 * - 按 workspaceId 或 repoPath 自动定位工作区（规范化路径 + 最长前缀匹配）
 * - 提供极简上下文快照（导图大纲 + 最近精华记录）
 * - 原子记账（硬卡 summary ≤40 字 / detail ≤260 字 + 自动建活跃会话 + 可选 HEAD 绑定 + 挂节点 + 刷新节点摘句）
 * - 受控生长新枝（转调 MindmapSproutUtil，硬卡 4 层深度与单父 8 子节点）
 * - 只读修剪建议与本机 MCP 接入信息
 */
@Service
public class AgentService {

    private static final int MAX_SUMMARY_LEN = 40;
    private static final int MAX_DETAIL_LEN = 260;
    private static final int MAX_TAGS = 5;
    private static final int DEFAULT_ENTRY_LIMIT = 15;
    private static final int MAX_ENTRY_LIMIT = 30;
    private static final Pattern FULL_HASH = Pattern.compile("[0-9a-f]{40}");

    private static final Map<String, String> KIND_MAP = Map.of(
            "decision", "decision",
            "pitfall", "error",
            "progress", "artifact",
            "todo", "next");

    private static final Set<String> STANDARD_TYPES = Set.of(
            "goal", "context", "prompt", "action", "artifact",
            "decision", "error", "test", "review", "next", "note");

    private final WorkspaceMapper workspaceMapper;
    private final MindmapService mindmapService;
    private final SessionService sessionService;
    private final EntryService entryService;
    private final NodeEntryService nodeEntryService;
    private final GitHeadReader gitHeadReader;
    private final GitRepoService gitRepoService;

    public AgentService(WorkspaceMapper workspaceMapper, MindmapService mindmapService,
                        SessionService sessionService, EntryService entryService,
                        NodeEntryService nodeEntryService, GitHeadReader gitHeadReader,
                        GitRepoService gitRepoService) {
        this.workspaceMapper = workspaceMapper;
        this.mindmapService = mindmapService;
        this.sessionService = sessionService;
        this.entryService = entryService;
        this.nodeEntryService = nodeEntryService;
        this.gitHeadReader = gitHeadReader;
        this.gitRepoService = gitRepoService;
    }

    /** 根据 workspaceId 或项目路径解析目标工作区（精确匹配优先，其次最长前缀匹配）。 */
    public Workspace resolveWorkspace(Long workspaceId, String repoPath) {
        if (workspaceId != null) {
            Workspace ws = workspaceMapper.selectById(workspaceId);
            if (ws == null) {
                throw new NotFoundException("工作区不存在：" + workspaceId);
            }
            return ws;
        }
        String normTarget = normalizePath(repoPath);
        if (normTarget.isEmpty()) {
            throw new BadRequestException("请提供 workspaceId 或 repoPath 以定位工作区");
        }
        List<Workspace> all = workspaceMapper.listWithCounts();
        Workspace best = null;
        int bestLen = -1;
        for (Workspace ws : all) {
            String wsPath = normalizePath(ws.getRepoPath());
            if (wsPath.isEmpty()) {
                continue;
            }
            boolean exact = normTarget.equals(wsPath);
            boolean prefix = normTarget.startsWith(wsPath + "/");
            if ((exact || prefix) && wsPath.length() > bestLen) {
                best = ws;
                bestLen = wsPath.length();
            }
        }
        if (best == null) {
            throw new NotFoundException("未找到与路径匹配的工作区：" + repoPath
                    + "。请先在思迹工作区中关联该仓库路径，或先调用 trailmind_list_workspaces 查看可用工作区。");
        }
        return best;
    }

    /** 获取极简上下文（导图大纲 + 最近精华记录），供新会话一秒交接。 */
    public AgentContext getContext(Long workspaceId, String repoPath, Long mindmapId, Integer entryLimit) {
        Workspace ws = resolveWorkspace(workspaceId, repoPath);
        int limit = entryLimit == null ? DEFAULT_ENTRY_LIMIT : Math.min(Math.max(entryLimit, 1), MAX_ENTRY_LIMIT);

        Mindmap targetMindmap = resolveMindmap(ws.getId(), mindmapId, false);
        List<MindmapSproutUtil.OutlineNode> outline = List.of();
        int draftCount = 0;
        if (targetMindmap != null) {
            Map<String, List<Long>> links = nodeEntryService.mindmapLinks(targetMindmap.getId());
            outline = MindmapSproutUtil.buildOutline(targetMindmap.getContentJson(), links);
            for (MindmapSproutUtil.OutlineNode n : outline) {
                if (n.draft()) {
                    draftCount++;
                }
            }
        }

        List<Session> sessions = sessionService.list(ws.getId());
        Session targetSession = sessions.isEmpty() ? null : sessions.get(0); // listByWorkspace 已按 active 在前 + 最新排序
        List<EntrySnippet> recentEntries = List.of();
        if (targetSession != null) {
            EntryService.EntryPage full = entryService.page(targetSession.getId(), 1, 200);
            List<Entry> list = full.entries();
            int start = Math.max(0, list.size() - limit);
            List<EntrySnippet> out = new ArrayList<>();
            for (int i = start; i < list.size(); i++) {
                Entry e = list.get(i);
                out.add(new EntrySnippet(e.getId(), e.getSeq(), e.getType(), e.getContentMd(),
                        e.getCreatedAt() == null ? null : e.getCreatedAt().toString(),
                        e.getCommits() == null ? List.of() : e.getCommits()));
            }
            recentEntries = out;
        }

        return new AgentContext(
                ws.getId(),
                ws.getName(),
                ws.getRepoPath(),
                targetMindmap == null ? null : targetMindmap.getId(),
                targetMindmap == null ? null : targetMindmap.getName(),
                draftCount,
                outline,
                targetSession == null ? null : targetSession.getId(),
                targetSession == null ? null : targetSession.getTitle(),
                recentEntries);
    }

    /** 原子记账：强校验字数 → 找/建活跃会话 → 写条目 → 可选绑 commit → 可选挂节点与刷新摘句。 */
    @Transactional
    public AgentMilestoneResult logMilestone(AgentMilestoneRequest req) {
        if (req == null) {
            throw new BadRequestException("请求体不能为空");
        }
        String summary = validateSummary(req.summary());
        String detail = validateDetail(req.detail());
        String entryType = mapKindToType(req.kind());
        List<String> tags = normalizeTags(req.tags());

        Workspace ws = resolveWorkspace(req.workspaceId(), req.repoPath());
        Session session = resolveActiveSession(ws, req.sessionId());

        String contentMd = detail.isEmpty() ? "**" + summary + "**" : "**" + summary + "**\n\n" + detail;

        List<String> hashesToBind = new ArrayList<>();
        String commitNote = null;
        if (req.commitHash() != null && !req.commitHash().isBlank()) {
            String rawHash = req.commitHash().trim();
            if ("HEAD".equalsIgnoreCase(rawHash)) {
                String sessionRepo = session.getRepoPath();
                if (sessionRepo == null || sessionRepo.isBlank()) {
                    commitNote = "会话未关联仓库，已跳过 HEAD 绑定";
                } else {
                    try {
                        String head = gitHeadReader.readHead(sessionRepo);
                        if (head != null && FULL_HASH.matcher(head.toLowerCase(Locale.ROOT)).matches()) {
                            hashesToBind.add(head.toLowerCase(Locale.ROOT));
                        } else {
                            commitNote = "仓库暂无提交，已跳过 HEAD 绑定";
                        }
                    } catch (BadRequestException e) {
                        commitNote = "无法读取 Git HEAD，已跳过绑定";
                    }
                }
            } else {
                hashesToBind.add(rawHash);
            }
        }

        Entry entry = entryService.add(session.getId(), entryType, contentMd, tags, hashesToBind);
        boolean commitBound = entry.getCommits() != null && !entry.getCommits().isEmpty();

        Long linkedMindmapId = null;
        String linkedNodeId = null;
        boolean noteUpdated = false;
        int nodeLinkCount = 0;
        boolean nodeCommitUpdated = false;
        if (req.nodeId() != null && !req.nodeId().isBlank()) {
            String targetNodeId = req.nodeId().trim();
            Mindmap mm = resolveMindmap(ws.getId(), req.mindmapId(), true);
            linkedMindmapId = mm.getId();
            linkedNodeId = targetNodeId;

            Map<String, List<Long>> allLinks = nodeEntryService.mindmapLinks(mm.getId());
            LinkedHashSet<Long> nextIds = new LinkedHashSet<>(allLinks.getOrDefault(targetNodeId, List.of()));
            nextIds.add(entry.getId());
            nodeLinkCount = nextIds.size();
            nodeEntryService.replaceNodeLinks(mm.getId(), targetNodeId, List.copyOf(nextIds));

            String updatedJson = mm.getContentJson();
            boolean contentDirty = false;
            if (req.updateNodeNote() != null && !req.updateNodeNote().isBlank()) {
                updatedJson = MindmapSproutUtil.updateNodeNote(updatedJson, targetNodeId, req.updateNodeNote());
                noteUpdated = true;
                contentDirty = true;
            }
            MindmapSproutUtil.NodeCommit nodeCommit = resolveNodeCommit(
                    session.getRepoPath(), req.commitHash(), req.commitMessage(), req.commitTime());
            if (nodeCommit != null) {
                updatedJson = MindmapSproutUtil.updateNodeCommit(updatedJson, targetNodeId, nodeCommit);
                nodeCommitUpdated = true;
                contentDirty = true;
            }
            if (contentDirty) {
                mindmapService.save(mm.getId(), updatedJson, null);
            }
        }

        return new AgentMilestoneResult(
                ws.getId(),
                session.getId(),
                entry.getId(),
                entry.getSeq(),
                entry.getType(),
                linkedMindmapId,
                linkedNodeId,
                noteUpdated,
                nodeLinkCount,
                nodeCommitUpdated,
                commitBound,
                commitNote);
    }

    /** 按独立子任务生长 AI 草稿新枝（可选一步带入首条记录与节点「已提交」标记）。 */
    @Transactional
    public SproutNodeResult sproutNode(Long mindmapId, SproutNodeRequest req) {
        if (req == null) {
            throw new BadRequestException("请求体不能为空");
        }
        Mindmap mm = mindmapService.get(mindmapId);
        Workspace ws = workspaceMapper.selectById(mm.getWorkspaceId());
        String repoPath = ws == null ? null : ws.getRepoPath();
        MindmapSproutUtil.NodeCommit commit = resolveNodeCommit(
                repoPath, req.commitHash(), req.commitMessage(), req.commitTime());
        List<String> tags = normalizeTags(req.tags());
        MindmapSproutUtil.SproutResult result = MindmapSproutUtil.sproutNode(
                mm.getContentJson(), req.parentId(), req.title(), req.note(), tags, commit);
        mindmapService.save(mindmapId, result.contentJson(), null);

        Long entryId = null;
        Integer entrySeq = null;
        if (ws != null && req.initialSummary() != null && !req.initialSummary().isBlank()) {
            String summary = validateSummary(req.initialSummary());
            String detail = validateDetail(req.initialDetail());
            String entryType = mapKindToType(req.initialKind());
            String contentMd = detail.isEmpty() ? "**" + summary + "**" : "**" + summary + "**\n\n" + detail;
            Session session = resolveActiveSession(ws, null);
            Entry entry = entryService.add(session.getId(), entryType, contentMd, tags, List.of());
            nodeEntryService.replaceNodeLinks(mindmapId, result.nodeId(), List.of(entry.getId()));
            entryId = entry.getId();
            entrySeq = entry.getSeq();
        }

        boolean committed = commit != null && commit.message() != null && !commit.message().isBlank();
        return new SproutNodeResult(
                mindmapId, result.nodeId(), req.title().trim(), result.depth(), result.siblingCount(),
                true, committed, entryId, entrySeq);
    }

    private MindmapSproutUtil.NodeCommit resolveNodeCommit(String repoPath, String commitHash,
                                                           String commitMessage, String commitTime) {
        if (commitMessage != null && !commitMessage.isBlank()) {
            String msg = firstLine(commitMessage);
            String time = (commitTime != null && !commitTime.isBlank())
                    ? commitTime.trim()
                    : LocalDateTime.now().withNano(0).toString();
            return new MindmapSproutUtil.NodeCommit(msg, time);
        }
        if (commitHash == null || commitHash.isBlank() || repoPath == null || repoPath.isBlank()) {
            return null;
        }
        try {
            String raw = commitHash.trim();
            String resolvedHash = "HEAD".equalsIgnoreCase(raw) ? gitHeadReader.readHead(repoPath) : raw;
            if (resolvedHash == null || resolvedHash.isBlank()) {
                return null;
            }
            GitRepoService.CommitInfo info = gitRepoService.commitDetail(repoPath, resolvedHash);
            if (info == null || info.message() == null || info.message().isBlank()) {
                return null;
            }
            String time = info.time() == null ? LocalDateTime.now().withNano(0).toString() : info.time().toString();
            return new MindmapSproutUtil.NodeCommit(firstLine(info.message()), time);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static String firstLine(String text) {
        if (text == null) {
            return "";
        }
        String[] lines = text.split("\\r?\\n");
        return lines.length == 0 ? "" : lines[0].trim();
    }

    /** 只读修剪分析报告。 */
    public MindmapSproutUtil.PruneReport suggestPrune(Long workspaceId, String repoPath, Long mindmapId) {
        Workspace ws = resolveWorkspace(workspaceId, repoPath);
        Mindmap mm = resolveMindmap(ws.getId(), mindmapId, true);
        Map<String, List<Long>> links = nodeEntryService.mindmapLinks(mm.getId());
        return MindmapSproutUtil.suggestPrune(mm.getContentJson(), links);
    }

    /** 本机 MCP 一键接入信息（供设置页生成 Antigravity / DeepSeek Harness / Workbuddy 配置）。 */
    public AgentSetupInfo getSetupInfo() {
        String scriptPath = resolveMcpScriptPath(System.getenv("TRAILMIND_APP_DIR"));
        return new AgentSetupInfo(
                "trailmind",
                "node",
                scriptPath,
                "http://127.0.0.1:17860/api/v1",
                DEFAULT_RULE_TEMPLATE);
    }

    static String resolveMcpScriptPath(String appDir) {
        Path appCandidate = (appDir != null && !appDir.isBlank())
                ? Path.of(appDir.trim(), "mcp", "index.mjs")
                : null;
        Path direct = Path.of("mcp", "index.mjs");
        Path parent = Path.of("..", "mcp", "index.mjs");
        Path resolved;
        if (appCandidate != null && Files.exists(appCandidate)) {
            resolved = appCandidate;
        } else if (Files.exists(direct)) {
            resolved = direct;
        } else if (Files.exists(parent)) {
            resolved = parent;
        } else if (appCandidate != null) {
            resolved = appCandidate;
        } else {
            resolved = direct;
        }
        return resolved.toAbsolutePath().normalize().toString().replace('\\', '/');
    }

    private Mindmap resolveMindmap(Long workspaceId, Long mindmapId, boolean required) {
        if (mindmapId != null) {
            Mindmap mm = mindmapService.get(mindmapId);
            if (!workspaceId.equals(mm.getWorkspaceId())) {
                throw new BadRequestException("导图不属于该工作区：" + mindmapId);
            }
            return mm;
        }
        List<Mindmap> list = mindmapService.list(workspaceId);
        if (list.isEmpty()) {
            if (required) {
                throw new NotFoundException("当前工作区还没有导图，请先新建一张导图");
            }
            return null;
        }
        return mindmapService.get(list.get(0).getId());
    }

    private Session resolveActiveSession(Workspace ws, Long sessionId) {
        if (sessionId != null) {
            Session s = sessionService.get(sessionId);
            if (!ws.getId().equals(s.getWorkspaceId())) {
                throw new BadRequestException("会话不属于该工作区：" + sessionId);
            }
            return s;
        }
        for (Session s : sessionService.list(ws.getId())) {
            if ("active".equals(s.getStatus())) {
                return s;
            }
        }
        return sessionService.create(ws.getId(), "AI 协作记录 · " + LocalDate.now(), ws.getRepoPath());
    }

    static String normalizePath(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String p = raw.trim().replace('\\', '/');
        while (p.length() > 1 && p.endsWith("/")) {
            p = p.substring(0, p.length() - 1);
        }
        return p.toLowerCase(Locale.ROOT);
    }

    static String mapKindToType(String kind) {
        if (kind == null || kind.isBlank()) {
            return "action";
        }
        String k = kind.trim().toLowerCase(Locale.ROOT);
        if (KIND_MAP.containsKey(k)) {
            return KIND_MAP.get(k);
        }
        if (STANDARD_TYPES.contains(k)) {
            return k;
        }
        throw new BadRequestException("无效的记录类型：" + kind + "（支持 decision / pitfall / progress / todo）");
    }

    private static String validateSummary(String summary) {
        if (summary == null || summary.isBlank()) {
            throw new BadRequestException("summary 不能为空");
        }
        String s = summary.trim();
        if (s.length() > MAX_SUMMARY_LEN) {
            throw new BadRequestException("summary 超过 " + MAX_SUMMARY_LEN + " 字，请压缩为一句话短结论后再提交");
        }
        return s;
    }

    private static String validateDetail(String detail) {
        if (detail == null) {
            return "";
        }
        String d = detail.trim();
        if (d.length() > MAX_DETAIL_LEN) {
            throw new BadRequestException("detail 超过 " + MAX_DETAIL_LEN + " 字，请精简至 3 条以内短要点后再提交");
        }
        return d;
    }

    private static List<String> normalizeTags(List<String> tags) {
        if (tags == null || tags.isEmpty()) {
            return List.of();
        }
        LinkedHashSet<String> set = new LinkedHashSet<>();
        for (String raw : tags) {
            if (raw == null) {
                continue;
            }
            String t = raw.trim();
            if (t.isEmpty()) {
                continue;
            }
            set.add(t);
            if (set.size() >= MAX_TAGS) {
                break;
            }
        }
        return List.copyOf(set);
    }

    private static final String DEFAULT_RULE_TEMPLATE = """
            ## 思迹（TrailMind）自动记录纪律
            1. 新会话开始且项目已接入 `trailmind` MCP 时，先调用 `trailmind_get_context`（传当前仓库绝对路径）了解导图骨架与历史坑点。
            2. 不要每轮对话都记流水账！仅在 4 类转折点记录：拍板取舍（decision）、真踩坑与根因（pitfall）、阶段功能完成（progress，可带 commitHash="HEAD"）、遗留待办（todo）。
            3. 按子任务自然长出子节点（1 个子节点 = 1 件独立的事，每个节点尽量只放 1–2 条同主题记录）；切到新子任务或目标节点已有 ≥2 条记录时，优先调用 `trailmind_sprout_node` 长出子节点（可一步带入 initialSummary 与 commitHash="HEAD" 标记「已提交」）。受深度 ≤5 层、单父 ≤12 子护栏限制。
            4. 仅补充同主题进展/摘句时调用 `trailmind_log_milestone` 挂到已有节点（传 nodeId，可选刷新 updateNodeNote 或 commitHash/commitMessage），禁止把单文件改动或零碎小修单独建节点。
            """;

    public record EntrySnippet(Long id, Integer seq, String type, String contentMd, String createdAt,
                               List<String> commits) {
    }

    public record AgentContext(Long workspaceId, String workspaceName, String repoPath, Long mindmapId,
                               String mindmapName, int draftCount, List<MindmapSproutUtil.OutlineNode> outline,
                               Long activeSessionId, String activeSessionTitle, List<EntrySnippet> recentEntries) {
    }

    public record AgentMilestoneRequest(Long workspaceId, String repoPath, Long sessionId, String kind,
                                        String summary, String detail, String nodeId, Long mindmapId,
                                        String updateNodeNote, String commitHash, String commitMessage,
                                        String commitTime, List<String> tags) {
    }

    public record AgentMilestoneResult(Long workspaceId, Long sessionId, Long entryId, Integer seq, String type,
                                       Long mindmapId, String nodeId, boolean noteUpdated, int nodeLinkCount,
                                       boolean nodeCommitUpdated, boolean commitBound, String commitNote) {
    }

    public record SproutNodeRequest(String parentId, String title, String note, List<String> tags,
                                    String commitHash, String commitMessage, String commitTime,
                                    String initialKind, String initialSummary, String initialDetail) {
    }

    public record SproutNodeResult(Long mindmapId, String nodeId, String title, int depth, int siblingCount,
                                   boolean draft, boolean committed, Long entryId, Integer entrySeq) {
    }

    public record AgentSetupInfo(String serverName, String nodeCommand, String scriptPath, String apiUrl,
                                 String ruleTemplate) {
    }
}
