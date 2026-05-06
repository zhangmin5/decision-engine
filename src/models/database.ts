/**
 * SQLite数据库初始化与连接管理
 * 使用better-sqlite3同步API
 */
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { logger } from '../utils/logger';

let db: Database.Database | null = null;

/**
 * 获取数据库连接（单例）
 * @param dbPath - 数据库文件路径
 * @returns Database实例
 */
export function getDatabase(dbPath?: string): Database.Database {
  if (db) return db;

  const resolvedPath = dbPath || path.resolve(process.cwd(), 'data', 'decision.db');
  const dir = path.dirname(resolvedPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  logger.info(`Database initialized at ${resolvedPath}`);
  initializeTables(db);
  return db;
}

/**
 * 关闭数据库连接
 */
export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
    logger.info('Database connection closed');
  }
}

/**
 * 初始化数据表
 * @param database - Database实例
 */
function initializeTables(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      priority INTEGER DEFAULT 50,
      conditions TEXT NOT NULL DEFAULT '[]',
      actions TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER DEFAULT 1,
      version INTEGER DEFAULT 1,
      tags TEXT DEFAULT '[]',
      group_id TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rule_versions (
      id TEXT PRIMARY KEY,
      rule_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      conditions TEXT NOT NULL DEFAULT '[]',
      actions TEXT NOT NULL DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (rule_id) REFERENCES rules(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      input TEXT NOT NULL DEFAULT '{}',
      output TEXT NOT NULL DEFAULT '{}',
      rules_matched TEXT DEFAULT '[]',
      llm_used INTEGER DEFAULT 0,
      llm_response TEXT DEFAULT '{}',
      confidence REAL DEFAULT 0,
      strategy TEXT DEFAULT 'rule-first',
      duration_ms INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS decision_logs (
      id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL,
      step INTEGER DEFAULT 0,
      type TEXT NOT NULL,
      detail TEXT DEFAULT '{}',
      timestamp TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS flows (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      steps TEXT NOT NULL DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_rules_enabled ON rules(enabled);
    CREATE INDEX IF NOT EXISTS idx_rules_priority ON rules(priority DESC);
    CREATE INDEX IF NOT EXISTS idx_rules_group ON rules(group_id);
    CREATE INDEX IF NOT EXISTS idx_decisions_created ON decisions(created_at);
    CREATE INDEX IF NOT EXISTS idx_decision_logs_decision ON decision_logs(decision_id);
    CREATE INDEX IF NOT EXISTS idx_rule_versions_rule ON rule_versions(rule_id);
  `);

  logger.info('Database tables initialized');
}

/**
 * 重置数据库（仅用于测试）
 */
export function resetDatabase(dbPath?: string): Database.Database {
  closeDatabase();
  return getDatabase(dbPath);
}
