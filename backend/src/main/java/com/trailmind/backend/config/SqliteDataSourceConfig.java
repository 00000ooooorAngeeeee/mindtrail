package com.trailmind.backend.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.sqlite.SQLiteConfig;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * 单文件 SQLite 数据源配置（C 档位彻底摆脱外部 MySQL）：
 * - 启动前自动创建数据库文件父目录（sqlite-jdbc 不会自动建目录）；
 * - 启用 WAL、NORMAL 同步、5s 忙等待与内存临时表；
 * - 配合 application.yml 的 maximum-pool-size=1 单写连接，避免桌面端并发写引发 SQLITE_BUSY。
 */
@Configuration
public class SqliteDataSourceConfig {

    private static final String SQLITE_PREFIX = "jdbc:sqlite:";

    @Bean
    @ConfigurationProperties("spring.datasource.hikari")
    public HikariDataSource dataSource(DataSourceProperties properties) {
        String url = properties.determineUrl();
        ensureParentDirectory(url);

        SQLiteConfig sqliteConfig = new SQLiteConfig();
        sqliteConfig.setJournalMode(SQLiteConfig.JournalMode.WAL);
        sqliteConfig.setSynchronous(SQLiteConfig.SynchronousMode.NORMAL);
        sqliteConfig.setBusyTimeout(5000);
        sqliteConfig.setTempStore(SQLiteConfig.TempStore.MEMORY);

        HikariDataSource ds = new HikariDataSource();
        ds.setJdbcUrl(url);
        ds.setDriverClassName(properties.getDriverClassName());
        ds.setDataSourceProperties(sqliteConfig.toProperties());
        return ds;
    }

    /** 解析 jdbc:sqlite:<path> 中的文件路径；内存库或非法前缀返回 null。 */
    public static String extractDbFilePath(String jdbcUrl) {
        if (jdbcUrl == null || !jdbcUrl.startsWith(SQLITE_PREFIX)) {
            return null;
        }
        String rest = jdbcUrl.substring(SQLITE_PREFIX.length());
        int q = rest.indexOf('?');
        if (q >= 0) {
            rest = rest.substring(0, q);
        }
        rest = rest.trim();
        if (rest.isEmpty() || ":memory:".equalsIgnoreCase(rest)) {
            return null;
        }
        return rest;
    }

    /** 若 URL 指向磁盘文件，确保父目录存在。 */
    public static void ensureParentDirectory(String jdbcUrl) {
        String filePath = extractDbFilePath(jdbcUrl);
        if (filePath == null) {
            return;
        }
        Path parent = Path.of(filePath).toAbsolutePath().normalize().getParent();
        if (parent != null) {
            try {
                Files.createDirectories(parent);
            } catch (IOException e) {
                throw new UncheckedIOException("创建 SQLite 数据目录失败: " + parent, e);
            }
        }
    }
}
