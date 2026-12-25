-- 思迹 TrailMind SQLite 数据库 schema（幂等，可重复执行；由 SqliteSchemaInitializer 切分执行）
-- 完整保留 9 张逻辑业务表与列名，保证 trailmind-backup v1 备份格式 100% 兼容。
-- 时间列统一使用 datetime('now', 'localtime')，与 Java LocalDateTime.now() 本地时间保持一致（避免 SQLite CURRENT_TIMESTAMP 的 UTC 偏移）。

CREATE TABLE IF NOT EXISTS workspace (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  description TEXT    NULL,
  repo_path   TEXT    NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_workspace_updated ON workspace (updated_at);

CREATE TABLE IF NOT EXISTS mindmap (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL,
  name         TEXT    NOT NULL,
  content_json TEXT    NOT NULL,
  search_text  TEXT    NOT NULL DEFAULT '',
  node_count   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_mindmap_workspace ON mindmap (workspace_id);

CREATE TABLE IF NOT EXISTS session (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL,
  title        TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  repo_path    TEXT    NULL,
  start_head   TEXT    NULL,
  end_head     TEXT    NULL,
  summary      TEXT    NULL,
  started_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  ended_at     TEXT    NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_session_workspace ON session (workspace_id);
CREATE INDEX IF NOT EXISTS idx_session_status ON session (status);

CREATE TABLE IF NOT EXISTS entry (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  seq        INTEGER NOT NULL,
  type       TEXT    NOT NULL,
  content_md TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_entry_session_seq ON entry (session_id, seq);

CREATE TABLE IF NOT EXISTS tag (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL,
  name         TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_tag_workspace_name ON tag (workspace_id, name);

CREATE TABLE IF NOT EXISTS entry_tag (
  entry_id INTEGER NOT NULL,
  tag_id   INTEGER NOT NULL,
  PRIMARY KEY (entry_id, tag_id)
);

CREATE TABLE IF NOT EXISTS entry_commit (
  entry_id    INTEGER NOT NULL,
  commit_hash TEXT    NOT NULL,
  repo_path   TEXT    NOT NULL,
  bound_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  PRIMARY KEY (entry_id, commit_hash)
);

CREATE INDEX IF NOT EXISTS idx_commit_repo ON entry_commit (repo_path, commit_hash);

CREATE TABLE IF NOT EXISTS node_entry (
  mindmap_id INTEGER NOT NULL,
  node_id    TEXT    NOT NULL,
  entry_id   INTEGER NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  PRIMARY KEY (mindmap_id, node_id, entry_id)
);

CREATE INDEX IF NOT EXISTS idx_node_entry_entry ON node_entry (entry_id);

CREATE TABLE IF NOT EXISTS setting (
  k          TEXT PRIMARY KEY,
  v          TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- FTS5 外部内容全文索引（trigram 分词器支持 ≥3 字符中英文子串检索；1-2 字符由 SearchQueryUtil 走 LIKE 兜底）

CREATE VIRTUAL TABLE IF NOT EXISTS mindmap_fts USING fts5(
  search_text,
  content='mindmap',
  content_rowid='id',
  tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS entry_fts USING fts5(
  content_md,
  content='entry',
  content_rowid='id',
  tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS trg_mindmap_ai AFTER INSERT ON mindmap BEGIN
  INSERT INTO mindmap_fts(rowid, search_text) VALUES (new.id, new.search_text);
END;

CREATE TRIGGER IF NOT EXISTS trg_mindmap_ad AFTER DELETE ON mindmap BEGIN
  INSERT INTO mindmap_fts(mindmap_fts, rowid, search_text) VALUES ('delete', old.id, old.search_text);
END;

CREATE TRIGGER IF NOT EXISTS trg_mindmap_au AFTER UPDATE OF search_text ON mindmap BEGIN
  INSERT INTO mindmap_fts(mindmap_fts, rowid, search_text) VALUES ('delete', old.id, old.search_text);
  INSERT INTO mindmap_fts(rowid, search_text) VALUES (new.id, new.search_text);
END;

CREATE TRIGGER IF NOT EXISTS trg_entry_ai AFTER INSERT ON entry BEGIN
  INSERT INTO entry_fts(rowid, content_md) VALUES (new.id, new.content_md);
END;

CREATE TRIGGER IF NOT EXISTS trg_entry_ad AFTER DELETE ON entry BEGIN
  INSERT INTO entry_fts(entry_fts, rowid, content_md) VALUES ('delete', old.id, old.content_md);
END;

CREATE TRIGGER IF NOT EXISTS trg_entry_au AFTER UPDATE OF content_md ON entry BEGIN
  INSERT INTO entry_fts(entry_fts, rowid, content_md) VALUES ('delete', old.id, old.content_md);
  INSERT INTO entry_fts(rowid, content_md) VALUES (new.id, new.content_md);
END;
