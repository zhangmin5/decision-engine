/**
 * 决策数据模型 - CRUD与审计日志
 */
import Database from 'better-sqlite3';
import { generateId, safeJsonParse } from '../utils/helpers';
import { NotFoundError } from '../utils/errors';
import { logger } from '../utils/logger';

/** 决策记录 */
export interface Decision {
  id: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  rulesMatched: string[];
  llmUsed: boolean;
  llmResponse: Record<string, unknown>;
  confidence: number;
  strategy: string;
  durationMs: number;
  createdAt: string;
}

/** 决策日志条目 */
export interface DecisionLog {
  id: string;
  decisionId: string;
  step: number;
  type: string;
  detail: Record<string, unknown>;
  timestamp: string;
}

/** 创建决策记录输入 */
export interface CreateDecisionInput {
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  rulesMatched?: string[];
  llmUsed?: boolean;
  llmResponse?: Record<string, unknown>;
  confidence?: number;
  strategy?: string;
  durationMs?: number;
}

/** 创建决策日志输入 */
export interface CreateDecisionLogInput {
  decisionId: string;
  step: number;
  type: string;
  detail?: Record<string, unknown>;
}

function rowToDecision(row: Record<string, unknown>): Decision {
  return {
    id: row.id as string,
    input: safeJsonParse<Record<string, unknown>>(row.input as string, {}),
    output: safeJsonParse<Record<string, unknown>>(row.output as string, {}),
    rulesMatched: safeJsonParse<string[]>(row.rules_matched as string, []),
    llmUsed: Boolean(row.llm_used),
    llmResponse: safeJsonParse<Record<string, unknown>>(row.llm_response as string, {}),
    confidence: (row.confidence as number) || 0,
    strategy: (row.strategy as string) || 'rule-first',
    durationMs: (row.duration_ms as number) || 0,
    createdAt: row.created_at as string,
  };
}

function rowToDecisionLog(row: Record<string, unknown>): DecisionLog {
  return {
    id: row.id as string,
    decisionId: row.decision_id as string,
    step: row.step as number,
    type: row.type as string,
    detail: safeJsonParse<Record<string, unknown>>(row.detail as string, {}),
    timestamp: row.timestamp as string,
  };
}

/**
 * 决策数据访问对象
 */
export class DecisionModel {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  /**
   * 创建决策记录
   */
  create(input: CreateDecisionInput): Decision {
    const id = generateId();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO decisions (id, input, output, rules_matched, llm_used, llm_response, confidence, strategy, duration_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      JSON.stringify(input.input),
      JSON.stringify(input.output),
      JSON.stringify(input.rulesMatched || []),
      input.llmUsed ? 1 : 0,
      JSON.stringify(input.llmResponse || {}),
      input.confidence || 0,
      input.strategy || 'rule-first',
      input.durationMs || 0,
      now
    );

    logger.info(`Decision created: ${id}`);
    return this.getById(id);
  }

  /**
   * 根据ID获取决策记录
   */
  getById(id: string): Decision {
    const row = this.db.prepare('SELECT * FROM decisions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError('Decision', id);
    return rowToDecision(row);
  }

  /**
   * 获取决策列表
   */
  list(options?: { limit?: number; offset?: number; strategy?: string }): Decision[] {
    let sql = 'SELECT * FROM decisions WHERE 1=1';
    const params: unknown[] = [];

    if (options?.strategy) {
      sql += ' AND strategy = ?';
      params.push(options.strategy);
    }

    sql += ' ORDER BY created_at DESC';

    if (options?.limit) {
      sql += ' LIMIT ?';
      params.push(options.limit);
    }
    if (options?.offset) {
      sql += ' OFFSET ?';
      params.push(options.offset);
    }

    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map(rowToDecision);
  }

  /**
   * 添加审计日志
   */
  addLog(input: CreateDecisionLogInput): DecisionLog {
    const id = generateId();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO decision_logs (id, decision_id, step, type, detail, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, input.decisionId, input.step, input.type, JSON.stringify(input.detail || {}), now);

    return { id, decisionId: input.decisionId, step: input.step, type: input.type, detail: input.detail || {}, timestamp: now };
  }

  /**
   * 获取决策的审计日志
   */
  getLogs(decisionId: string): DecisionLog[] {
    const rows = this.db.prepare(
      'SELECT * FROM decision_logs WHERE decision_id = ? ORDER BY step ASC'
    ).all(decisionId) as Record<string, unknown>[];
    return rows.map(rowToDecisionLog);
  }

  /**
   * 获取统计数据
   */
  getStats(): { totalDecisions: number; avgConfidence: number; avgDurationMs: number; strategyBreakdown: Record<string, number> } {
    const total = this.db.prepare('SELECT COUNT(*) as count FROM decisions').get() as { count: number };
    const avgResult = this.db.prepare('SELECT AVG(confidence) as avg_conf, AVG(duration_ms) as avg_dur FROM decisions').get() as { avg_conf: number; avg_dur: number };
    const strategyRows = this.db.prepare('SELECT strategy, COUNT(*) as count FROM decisions GROUP BY strategy').all() as Array<{ strategy: string; count: number }>;

    const strategyBreakdown: Record<string, number> = {};
    for (const row of strategyRows) {
      strategyBreakdown[row.strategy] = row.count;
    }

    return {
      totalDecisions: total.count,
      avgConfidence: Math.round((avgResult.avg_conf || 0) * 100) / 100,
      avgDurationMs: Math.round(avgResult.avg_dur || 0),
      strategyBreakdown,
    };
  }
}
