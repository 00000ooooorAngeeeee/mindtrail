package com.trailmind.backend.config;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * SQLite DDL 脚本切分器（纯函数）：
 * 正确跳过行注释（--）与单/双引号字面量，并追踪触发器 BEGIN ... END 块深度，
 * 避免触发器体内部的分号被 Spring ScriptUtils 误切分。
 */
public final class SqliteSqlSplitter {

    private SqliteSqlSplitter() {
    }

    public static List<String> splitStatements(String sql) {
        List<String> statements = new ArrayList<>();
        if (sql == null || sql.isEmpty()) {
            return statements;
        }

        StringBuilder current = new StringBuilder();
        int len = sql.length();
        boolean inSingle = false;
        boolean inDouble = false;
        int beginDepth = 0;

        for (int i = 0; i < len; i++) {
            char c = sql.charAt(i);
            char next = i + 1 < len ? sql.charAt(i + 1) : '\0';

            if (!inSingle && !inDouble && c == '-' && next == '-') {
                while (i < len && sql.charAt(i) != '\n') {
                    i++;
                }
                if (i < len) {
                    current.append('\n');
                }
                continue;
            }

            if (c == '\'' && !inDouble) {
                current.append(c);
                if (inSingle && next == '\'') {
                    current.append(next);
                    i++;
                } else {
                    inSingle = !inSingle;
                }
                continue;
            }

            if (c == '"' && !inSingle) {
                current.append(c);
                if (inDouble && next == '"') {
                    current.append(next);
                    i++;
                } else {
                    inDouble = !inDouble;
                }
                continue;
            }

            if (!inSingle && !inDouble) {
                if (isIdentStart(c)) {
                    int start = i;
                    while (i < len && isIdentPart(sql.charAt(i))) {
                        i++;
                    }
                    String word = sql.substring(start, i);
                    current.append(word);
                    String upper = word.toUpperCase(Locale.ROOT);
                    if ("BEGIN".equals(upper)) {
                        beginDepth++;
                    } else if ("END".equals(upper) && beginDepth > 0) {
                        beginDepth--;
                    }
                    i--; // 外层 for 会自增
                    continue;
                }

                if (c == ';' && beginDepth == 0) {
                    String stmt = current.toString().trim();
                    if (!stmt.isEmpty()) {
                        statements.add(stmt);
                    }
                    current.setLength(0);
                    continue;
                }
            }

            current.append(c);
        }

        String tail = current.toString().trim();
        if (!tail.isEmpty()) {
            statements.add(tail);
        }
        return statements;
    }

    private static boolean isIdentStart(char c) {
        return Character.isLetter(c) || c == '_';
    }

    private static boolean isIdentPart(char c) {
        return Character.isLetterOrDigit(c) || c == '_';
    }
}
