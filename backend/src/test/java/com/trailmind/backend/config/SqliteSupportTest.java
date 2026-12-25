package com.trailmind.backend.config;

import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** SQLite 基础设施纯函数单测：脚本切分器、JDBC 路径解析、LocalDateTime 文本解析。 */
class SqliteSupportTest {

    @Test
    void splitter_handles_plain_statements_and_comments() {
        List<String> stmts = SqliteSqlSplitter.splitStatements(
                "-- 注释; 不应切分\nCREATE TABLE a (x INT);\n\nCREATE INDEX i ON a (x);  -- 行尾注释\n");
        assertEquals(List.of("CREATE TABLE a (x INT)", "CREATE INDEX i ON a (x)"), stmts);
    }

    @Test
    void splitter_keeps_semicolons_inside_quotes() {
        List<String> stmts = SqliteSqlSplitter.splitStatements(
                "INSERT INTO t VALUES ('a;b', 'it''s; ok');SELECT \"x;y\" FROM t;");
        assertEquals(2, stmts.size());
        assertEquals("INSERT INTO t VALUES ('a;b', 'it''s; ok')", stmts.get(0));
    }

    @Test
    void splitter_keeps_trigger_body_intact() {
        String sql = "CREATE TRIGGER IF NOT EXISTS trg AFTER UPDATE OF c ON t BEGIN\n"
                + "  INSERT INTO f(f, rowid, c) VALUES ('delete', old.id, old.c);\n"
                + "  INSERT INTO f(rowid, c) VALUES (new.id, new.c);\n"
                + "END;\nCREATE TABLE z (begin_at TEXT, ended INT);";
        List<String> stmts = SqliteSqlSplitter.splitStatements(sql);
        assertEquals(2, stmts.size());
        assertTrue(stmts.get(0).startsWith("CREATE TRIGGER") && stmts.get(0).endsWith("END"));
        assertEquals("CREATE TABLE z (begin_at TEXT, ended INT)", stmts.get(1));
    }

    @Test
    void extractDbFilePath_parses_file_and_ignores_memory() {
        assertEquals("C:/Users/x/TrailMind/trailmind.db",
                SqliteDataSourceConfig.extractDbFilePath("jdbc:sqlite:C:/Users/x/TrailMind/trailmind.db?foo=1"));
        assertNull(SqliteDataSourceConfig.extractDbFilePath("jdbc:sqlite::memory:"));
        assertNull(SqliteDataSourceConfig.extractDbFilePath("jdbc:mysql://127.0.0.1/x"));
        assertNull(SqliteDataSourceConfig.extractDbFilePath(null));
    }

    @Test
    void typeHandler_parses_space_t_millis_and_blank() {
        LocalDateTime expected = LocalDateTime.of(2026, 12, 25, 20, 45, 1);
        assertEquals(expected, SqliteLocalDateTimeTypeHandler.parse("2026-12-25 20:45:01"));
        assertEquals(expected, SqliteLocalDateTimeTypeHandler.parse("2026-12-25T20:45:01"));
        assertEquals(expected.withNano(123_000_000), SqliteLocalDateTimeTypeHandler.parse("2026-12-25 20:45:01.123"));
        assertNull(SqliteLocalDateTimeTypeHandler.parse("  "));
        assertNull(SqliteLocalDateTimeTypeHandler.parse(null));
        assertTrue(SqliteLocalDateTimeTypeHandler.parse("1798200000000").getYear() >= 2026);
    }
}
