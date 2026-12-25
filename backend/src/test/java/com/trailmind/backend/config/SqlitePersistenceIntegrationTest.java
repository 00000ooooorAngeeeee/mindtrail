package com.trailmind.backend.config;

import com.trailmind.backend.entity.Entry;
import com.trailmind.backend.entity.Mindmap;
import com.trailmind.backend.entity.Session;
import com.trailmind.backend.entity.Workspace;
import com.trailmind.backend.repository.EntryMapper;
import com.trailmind.backend.service.BackupExportService;
import com.trailmind.backend.service.BackupRestoreService;
import com.trailmind.backend.service.EntryService;
import com.trailmind.backend.service.MindmapService;
import com.trailmind.backend.service.SearchService;
import com.trailmind.backend.service.SessionService;
import com.trailmind.backend.service.WorkspaceService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 真实 SQLite 持久化集成测试（C 档位）：FTS5/触发器就位、时间文本格式、shiftSeq 重排、
 * 乐观锁 updated_at 推进、备份导出 → 全量恢复后 FTS5 仍命中且自增 id 继续递增不碰撞。
 */
@SpringBootTest
class SqlitePersistenceIntegrationTest {

    @Autowired private JdbcTemplate jdbc;
    @Autowired private WorkspaceService workspaceService;
    @Autowired private MindmapService mindmapService;
    @Autowired private SessionService sessionService;
    @Autowired private EntryService entryService;
    @Autowired private EntryMapper entryMapper;
    @Autowired private SearchService searchService;
    @Autowired private BackupExportService backupExportService;
    @Autowired private BackupRestoreService backupRestoreService;

    @Test
    void schema_objects_exist_and_wal_enabled() {
        List<String> names = jdbc.queryForList(
                "SELECT name FROM sqlite_master WHERE name IN ('mindmap_fts','entry_fts','trg_entry_ai','trg_mindmap_au')",
                String.class);
        assertThat(names).contains("mindmap_fts", "entry_fts", "trg_entry_ai", "trg_mindmap_au");
        assertThat(jdbc.queryForObject("PRAGMA journal_mode", String.class)).isEqualToIgnoringCase("wal");
    }

    @Test
    void timestamps_seq_shift_optimistic_lock_and_backup_roundtrip() throws Exception {
        String uniq = "持久化验证" + System.nanoTime();
        Workspace ws = workspaceService.create("sqlite-it-" + System.nanoTime(), null, null);
        Session session = sessionService.create(ws.getId(), "集成会话", null);

        // 时间列为 "yyyy-MM-dd HH:mm:ss" 本地时间文本
        String createdRaw = jdbc.queryForObject("SELECT created_at FROM workspace WHERE id = ?", String.class, ws.getId());
        assertThat(createdRaw).matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}");
        LocalDateTime created = workspaceService.get(ws.getId()).getCreatedAt();
        assertThat(created).isBetween(LocalDateTime.now().minusMinutes(2), LocalDateTime.now().plusMinutes(2));

        // shiftSeq：插入到 seq=1 之后，原 seq=2 后移为 3
        Entry e1 = entryService.add(session.getId(), "note", "第一条 " + uniq, List.of(), List.of());
        Entry e2 = entryService.add(session.getId(), "note", "第二条", List.of(), List.of());
        Entry mid = entryService.add(session.getId(), "note", "插入条", List.of(), List.of(), 1, null);
        assertThat(mid.getSeq()).isEqualTo(2);
        assertThat(entryMapper.selectById(e2.getId()).getSeq()).isEqualTo(3);
        assertThat(entryMapper.selectById(e1.getId()).getSeq()).isEqualTo(1);

        // 乐观锁：带旧 updatedAt 保存成功后 updated_at 推进为非空本地时间
        Mindmap mm = mindmapService.create(ws.getId(), "集成导图", null);
        Mindmap loaded = mindmapService.get(mm.getId());
        String content = "{\"version\":1,\"rootNodeId\":\"n1\",\"nodes\":{\"n1\":{\"id\":\"n1\",\"text\":\"" + uniq + "\"}},\"edges\":[]}";
        Mindmap saved = mindmapService.save(mm.getId(), content, loaded.getUpdatedAt());
        assertThat(saved.getUpdatedAt()).isNotNull();
        assertThat(saved.getSearchText()).contains(uniq);

        // 备份导出 → 全量恢复（触发器经 DELETE/INSERT 重建 FTS5）→ 搜索仍命中
        String backup = backupExportService.export().content();
        backupRestoreService.restore(backup);
        SearchService.SearchResult hit = searchService.search(uniq, "all", ws.getId());
        assertThat(hit.mindmaps()).extracting(SearchService.MindmapHit::id).containsExactly(mm.getId());
        assertThat(hit.entries()).extracting(SearchService.EntryHit::id).containsExactly(e1.getId());

        // 恢复后新建工作区：自增 id 继续递增，不与回填 id 碰撞
        Long maxId = jdbc.queryForObject("SELECT MAX(id) FROM workspace", Long.class);
        Workspace next = workspaceService.create("sqlite-it-next-" + System.nanoTime(), null, null);
        assertThat(next.getId()).isGreaterThan(maxId);

        workspaceService.delete(next.getId());
        workspaceService.delete(ws.getId());
        SearchService.SearchResult gone = searchService.search(uniq + " ", "entry", null);
        assertThat(gone.entries()).isEmpty();
    }
}
