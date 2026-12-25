package com.trailmind.backend.config;

import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * SQLite 幂等建表与 FTS5 初始化器：
 * 启动时读取 classpath:db/schema.sql，经 {@link SqliteSqlSplitter} 安全切分执行（兼容触发器内分号）；
 * 若某 FTS5 虚表为首次创建且主表已有存量行，则自动执行 rebuild 自愈索引。
 */
@Component
public class SqliteSchemaInitializer {

    private final DataSource dataSource;

    public SqliteSchemaInitializer(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @PostConstruct
    public void init() {
        String sql = readSchema();
        List<String> statements = SqliteSqlSplitter.splitStatements(sql);
        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {
            Set<String> existingFts = queryExistingFtsTables(stmt);
            for (String s : statements) {
                stmt.execute(s);
            }
            rebuildIfNewlyCreated(stmt, existingFts, "mindmap_fts", "mindmap");
            rebuildIfNewlyCreated(stmt, existingFts, "entry_fts", "entry");
        } catch (SQLException e) {
            throw new IllegalStateException("初始化 SQLite schema 失败", e);
        }
    }

    private Set<String> queryExistingFtsTables(Statement stmt) throws SQLException {
        Set<String> found = new HashSet<>();
        try (ResultSet rs = stmt.executeQuery(
                "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('mindmap_fts','entry_fts')")) {
            while (rs.next()) {
                found.add(rs.getString(1));
            }
        }
        return found;
    }

    private void rebuildIfNewlyCreated(Statement stmt, Set<String> existingFts,
                                       String ftsTable, String baseTable) throws SQLException {
        if (existingFts.contains(ftsTable)) {
            return;
        }
        long count = 0L;
        try (ResultSet rs = stmt.executeQuery("SELECT COUNT(*) FROM " + baseTable)) {
            if (rs.next()) {
                count = rs.getLong(1);
            }
        }
        if (count > 0) {
            stmt.execute("INSERT INTO " + ftsTable + "(" + ftsTable + ") VALUES('rebuild')");
        }
    }

    private String readSchema() {
        ClassPathResource res = new ClassPathResource("db/schema.sql");
        try (InputStream in = res.getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("读取 db/schema.sql 失败", e);
        }
    }
}
