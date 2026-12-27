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
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AgentServiceTest {

    @Mock
    private WorkspaceMapper workspaceMapper;
    @Mock
    private MindmapService mindmapService;
    @Mock
    private SessionService sessionService;
    @Mock
    private EntryService entryService;
    @Mock
    private NodeEntryService nodeEntryService;
    @Mock
    private GitHeadReader gitHeadReader;
    @Mock
    private GitRepoService gitRepoService;

    @InjectMocks
    private AgentService service;

    private Workspace ws(Long id, String name, String repo) {
        Workspace w = new Workspace();
        w.setId(id);
        w.setName(name);
        w.setRepoPath(repo);
        return w;
    }

    @Test
    void resolveWorkspace_matches_normalized_windows_path_and_longest_prefix() {
        Workspace parent = ws(1L, "根", "E:\\Projects");
        Workspace exact = ws(2L, "思迹", "E:\\Projects\\mindtrail\\");
        when(workspaceMapper.listWithCounts()).thenReturn(List.of(parent, exact));

        Workspace hit = service.resolveWorkspace(null, "e:/projects/mindtrail/frontend");
        assertEquals(2L, hit.getId());

        assertThrows(NotFoundException.class, () -> service.resolveWorkspace(null, "D:/unrelated"));
    }

    @Test
    void logMilestone_rejects_oversized_summary_or_detail() {
        assertThrows(BadRequestException.class, () -> service.logMilestone(
                new AgentService.AgentMilestoneRequest(1L, null, null, "decision", "a".repeat(41), "", null, null, null, null, null, null, List.of())));
        assertThrows(BadRequestException.class, () -> service.logMilestone(
                new AgentService.AgentMilestoneRequest(1L, null, null, "decision", "短结论", "b".repeat(261), null, null, null, null, null, null, List.of())));
    }

    @Test
    void logMilestone_auto_creates_session_degrades_head_and_links_node_with_note() {
        Workspace w = ws(10L, "思迹", "E:/repo");
        Session created = new Session();
        created.setId(20L);
        created.setWorkspaceId(10L);
        created.setStatus("active");
        created.setRepoPath("E:/repo");

        Entry savedEntry = new Entry();
        savedEntry.setId(30L);
        savedEntry.setSeq(1);
        savedEntry.setType("error");
        savedEntry.setCommits(List.of());

        Mindmap mm = new Mindmap();
        mm.setId(40L);
        mm.setWorkspaceId(10L);
        mm.setName("主图");
        mm.setContentJson(MindmapContentUtil.defaultContentJson());

        when(workspaceMapper.selectById(10L)).thenReturn(w);
        when(sessionService.list(10L)).thenReturn(List.of());
        when(sessionService.create(eq(10L), anyString(), eq("E:/repo"))).thenReturn(created);
        when(gitHeadReader.readHead("E:/repo")).thenReturn(null);
        when(entryService.add(eq(20L), eq("error"), eq("**修复空指针**\n\n检查父节点为空"), eq(List.of("坑")), eq(List.of())))
                .thenReturn(savedEntry);
        when(mindmapService.list(10L)).thenReturn(List.of(mm));
        when(mindmapService.get(40L)).thenReturn(mm);
        when(nodeEntryService.mindmapLinks(40L)).thenReturn(Map.of("n1", List.of(9L)));

        AgentService.AgentMilestoneResult result = service.logMilestone(
                new AgentService.AgentMilestoneRequest(
                        10L, null, null, "pitfall", "修复空指针", "检查父节点为空", "n1", null, "已修复空指针", "HEAD", null, null, List.of("坑")));

        assertEquals(20L, result.sessionId());
        assertEquals("error", result.type());
        assertFalse(result.commitBound());
        assertTrue(result.noteUpdated());
        assertEquals(2, result.nodeLinkCount());
        assertFalse(result.nodeCommitUpdated());
        verify(nodeEntryService).replaceNodeLinks(40L, "n1", List.of(9L, 30L));
        verify(mindmapService).save(eq(40L), anyString(), isNull());
    }

    @Test
    void sproutNode_creates_committed_node_with_initial_entry() {
        Workspace w = ws(10L, "思迹", "E:/repo");
        Session active = new Session();
        active.setId(20L);
        active.setWorkspaceId(10L);
        active.setStatus("active");
        active.setRepoPath("E:/repo");

        Entry saved = new Entry();
        saved.setId(55L);
        saved.setSeq(4);
        saved.setType("artifact");

        Mindmap mm = new Mindmap();
        mm.setId(40L);
        mm.setWorkspaceId(10L);
        mm.setContentJson(MindmapContentUtil.defaultContentJson());

        when(mindmapService.get(40L)).thenReturn(mm);
        when(workspaceMapper.selectById(10L)).thenReturn(w);
        when(sessionService.list(10L)).thenReturn(List.of(active));
        when(entryService.add(eq(20L), eq("artifact"), eq("**完成托盘**"), eq(List.of()), eq(List.of()))).thenReturn(saved);

        AgentService.SproutNodeResult r = service.sproutNode(40L, new AgentService.SproutNodeRequest(
                "n1", "系统托盘", "托盘常驻", List.of(), null,
                "feat(desktop): 新增系统托盘\n\n详情", "2026-12-26T14:49:00",
                "progress", "完成托盘", ""));

        assertTrue(r.committed());
        assertEquals(55L, r.entryId());
        assertEquals(4, r.entrySeq());
        verify(mindmapService).save(eq(40L), anyString(), isNull());
        verify(nodeEntryService).replaceNodeLinks(40L, r.nodeId(), List.of(55L));
    }

    @Test
    void logMilestone_maps_all_four_kinds() {
        assertEquals("decision", AgentService.mapKindToType("decision"));
        assertEquals("error", AgentService.mapKindToType("pitfall"));
        assertEquals("artifact", AgentService.mapKindToType("progress"));
        assertEquals("next", AgentService.mapKindToType("todo"));
        assertThrows(BadRequestException.class, () -> AgentService.mapKindToType("invalid_kind"));
    }

    @Test
    void resolveMcpScriptPath_prefers_app_dir_when_present(@TempDir Path tempDir) throws IOException {
        Path mcpScript = tempDir.resolve("mcp").resolve("index.mjs");
        Files.createDirectories(mcpScript.getParent());
        Files.writeString(mcpScript, "// stub");

        String got = AgentService.resolveMcpScriptPath(tempDir.toString());
        assertEquals(mcpScript.toAbsolutePath().normalize().toString().replace('\\', '/'), got);
    }
}
