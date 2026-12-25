package com.trailmind.backend.common;

import com.trailmind.backend.config.SqliteSqlSplitter;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * schema.sql 完整性冒烟：9 张业务表齐全、FTS5 trigram 虚表与 6 个同步触发器存在、无 MySQL 方言残留。
 */
class SchemaSqlTest {

    @Test
    void schema_contains_all_tables_fts5_and_triggers() throws IOException {
        String sql = readSchema();

        for (String table : List.of(
                "workspace", "mindmap", "session", "entry",
                "tag", "entry_tag", "entry_commit", "node_entry", "setting")) {
            assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS " + table + " "),
                    "schema.sql 缺少表: " + table);
        }
        assertTrue(sql.contains("CREATE VIRTUAL TABLE IF NOT EXISTS mindmap_fts USING fts5"));
        assertTrue(sql.contains("CREATE VIRTUAL TABLE IF NOT EXISTS entry_fts USING fts5"));
        assertTrue(sql.contains("tokenize='trigram'"));
        for (String trg : List.of("trg_mindmap_ai", "trg_mindmap_ad", "trg_mindmap_au",
                "trg_entry_ai", "trg_entry_ad", "trg_entry_au")) {
            assertTrue(sql.contains("CREATE TRIGGER IF NOT EXISTS " + trg), "缺少触发器: " + trg);
        }
        assertFalse(sql.contains("ENGINE=InnoDB"), "不应残留 MySQL 方言");
        assertFalse(sql.contains("WITH PARSER ngram"), "不应残留 MySQL ngram");
        assertFalse(sql.contains("CURRENT_TIMESTAMP"), "时间默认值应使用 datetime('now', 'localtime')");
    }

    @Test
    void schema_splits_into_expected_statement_count() throws IOException {
        List<String> stmts = SqliteSqlSplitter.splitStatements(readSchema());
        // 9 表 + 9 索引 + 2 FTS5 虚表 + 6 触发器
        assertEquals(26, stmts.size());
        assertTrue(stmts.stream().filter(s -> s.startsWith("CREATE TRIGGER")).allMatch(s -> s.endsWith("END")));
    }

    private String readSchema() throws IOException {
        try (InputStream in = getClass().getClassLoader().getResourceAsStream("db/schema.sql")) {
            assert in != null : "db/schema.sql 未找到";
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
