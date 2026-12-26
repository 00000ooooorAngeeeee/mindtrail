package com.trailmind.backend.service;

import com.trailmind.backend.common.BadRequestException;
import com.trailmind.backend.common.NotFoundException;
import com.trailmind.backend.entity.Entry;
import com.trailmind.backend.entity.Mindmap;
import com.trailmind.backend.entity.Session;
import com.trailmind.backend.entity.Workspace;
import com.trailmind.backend.git.GitHeadReader;
import com.trailmind.backend.repository.WorkspaceMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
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

    public AgentService(WorkspaceMapper workspaceMapper, MindmapService mindmapService,
                        SessionService sessionService, EntryService entryService,
                        NodeEntryService nodeEntryService, GitHeadReader gitHeadReader) {
        this.workspaceMapper = workspaceMapper;
        this.mindmapService = mindmapService;
        this.sessionService = sessionService;
        this.entryService = entryService;
        this.nodeEntryService = nodeEntryService;
        this.gitHeadReader = gitHeadReader;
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
        if (req.nodeId() != null && !req.nodeId().isBlank()) {
            String targetNodeId = req.nodeId().trim();
            Mindmap mm = resolveMindmap(ws.getId(), req.mindmapId(), true);
            linkedMindmapId = mm.getId();
            linkedNodeId = targetNodeId;

            Map<String, List<Long>> allLinks = nodeEntryService.mindmapLinks(mm.getId());
            LinkedHashSet<Long> nextIds = new LinkedHashSet<>(allLinks.getOrDefault(targetNodeId, List.of()));
            nextIds.add(entry.getId());
            nodeEntryService.replaceNodeLinks(mm.getId(), targetNodeId, List.copyOf(nextIds));

            if (req.updateNodeNote() != null && !req.updateNodeNote().isBlank()) {
                String updatedJson = MindmapSproutUtil.updateNodeNote(
                        mm.getContentJson(), targetNodeId, req.updateNodeNote());
                mindmapService.save(mm.getId(), updatedJson, null);
                noteUpdated = true;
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
                commitBound,
                commitNote);
    }

    /** 受控长新枝（转调 MindmapSproutUtil + MindmapService.save 自动触发 SSE 推送）。 */
    @Transactional
    public SproutNodeResult sproutNode(Long mindmapId, SproutNodeRequest req) {
        if (req == null) {
            throw new BadRequestException("请求体不能为空");
        }
        Mindmap mm = mindmapService.get(mindmapId);
        MindmapSproutUtil.SproutResult result = MindmapSproutUtil.sproutNode(
                mm.getContentJson(), req.parentId(), req.title(), req.note(), req.tags());
        mindmapService.save(mindmapId, result.contentJson(), null);
        return new SproutNodeResult(
                mindmapId, result.nodeId(), req.title().trim(), result.depth(), result.siblingCount(), true);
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
            2. 不要每轮对话都记流水账！仅在 4 类转折点调用 `trailmind_log_milestone`：拍板取舍（decision）、真踩坑与根因（pitfall）、阶段功能完成（progress，可带 commitHash="HEAD"）、遗留待办（todo）。
            3. 优先将记录挂到现有节点下（传 nodeId，可选用 updateNodeNote 刷新一句话状态）。单条 summary ≤40 字、detail ≤260 字。
            4. 只有出现现有节点完全装不下的新模块时，才调用 `trailmind_sprout_node` 长出草稿新枝（深度 ≤4 层、单轮最多新增 1–2 个）。严禁把单文件、报错或小修小补建成新节点。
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
                                        String updateNodeNote, String commitHash, List<String> tags) {
    }

    public record AgentMilestoneResult(Long workspaceId, Long sessionId, Long entryId, Integer seq, String type,
                                       Long mindmapId, String nodeId, boolean noteUpdated, boolean commitBound,
                                       String commitNote) {
    }

    public record SproutNodeRequest(String parentId, String title, String note, List<String> tags) {
    }

    public record SproutNodeResult(Long mindmapId, String nodeId, String title, int depth, int siblingCount,
                                   boolean draft) {
    }

    public record AgentSetupInfo(String serverName, String nodeCommand, String scriptPath, String apiUrl,
                                 String ruleTemplate) {
    }
}
