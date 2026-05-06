/**
 * 规则数据模型 - CRUD与版本管理
 */
import Database from 'better-sqlite3';
import { generateId, safeJsonParse } from '../utils/helpers';
import { NotFoundError, ValidationError } from '../utils/errors';
import { logger } from '../utils/logger';

/** 条件定义 */
export interface Condition {
  field: string;
  operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'not_in' | 'contains' | 'regex' | 'between';
  value: unknown;
}

/** 动作定义 */
export interface Action {
  type: 'set_value' | 'send_alert' | 'call_api' | 'route_to_human' | 'approve' | 'reject' | 'flag';
  params: Record<string, unknown>;
}

/** 规则定义 */
export interface Rule {
  id: string;
  name: string;
  description: string;
  priority: number;
  conditions: Condition[];
  actions: Action[];
  enabled: boolean;
  version: number;
  tags: string[];
  groupId: string;
  createdAt: string;
  updatedAt: string;
}

/** 规则版本记录 */
export interface RuleVersion {
  id: string;
  ruleId: string;
  version: number;
  conditions: Condition[];
  actions: Action[];
  createdAt: string;
}

/** 创建规则输入 */
export interface CreateRuleInput {
  name: string;
  description?: string;
  priority?: number;
  conditions: Condition[];
  actions: Action[];
  enabled?: boolean;
  tags?: string[];
  groupId?: string;
}

/** 更新规则输入 */
export interface UpdateRuleInput {
  name?: string;
  description?: string;
  priority?: number;
  conditions?: Condition[];
  actions?: Action[];
  enabled?: boolean;
  tags?: string[];
  groupId?: string;
}

/**
 * 数据库行转Rule对象
 */
function rowToRule(row: Record<string, unknown>): Rule {
  return {
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string) || '',
    priority: row.priority as number,
    conditions: safeJsonParse<Condition[]>(row.conditions as string, []),
    actions: safeJsonParse<Action[]>(row.actions as string, []),
    enabled: Boolean(row.enabled),
    version: row.version as number,
    tags: safeJsonParse<string[]>(row.tags as string, []),
    groupId: (row.group_id as string) || '',
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

/**
 * 规则数据访问对象
 */
export class RuleModel {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  /**
   * 创建规则
   */
  create(input: CreateRuleInput): Rule {
    if (!input.name || input.name.trim().length === 0) {
      throw new ValidationError('Rule name is required');
    }
    if (!input.conditions || input.conditions.length === 0) {
      throw new ValidationError('At least one condition is required');
    }

    const id = generateId();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO rules (id, name, description, priority, conditions, actions, enabled, version, tags, group_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(
      id,
      input.name.trim(),
      input.description || '',
      input.priority ?? 50,
      JSON.stringify(input.conditions),
      JSON.stringify(input.actions),
      input.enabled !== false ? 1 : 0,
      JSON.stringify(input.tags || []),
      input.groupId || '',
      now,
      now
    );

    logger.info(`Rule created: ${id} - ${input.name}`);
    return this.getById(id);
  }

  /**
   * 根据ID获取规则
   */
  getById(id: string): Rule {
    const row = this.db.prepare('SELECT * FROM rules WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError('Rule', id);
    return rowToRule(row);
  }

  /**
   * 获取规则列表
   */
  list(options?: { enabled?: boolean; groupId?: string; tag?: string }): Rule[] {
    let sql = 'SELECT * FROM rules WHERE 1=1';
    const params: unknown[] = [];

    if (options?.enabled !== undefined) {
      sql += ' AND enabled = ?';
      params.push(options.enabled ? 1 : 0);
    }
    if (options?.groupId) {
      sql += ' AND group_id = ?';
      params.push(options.groupId);
    }

    sql += ' ORDER BY priority DESC, created_at DESC';

    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    let rules = rows.map(rowToRule);

    if (options?.tag) {
      rules = rules.filter(r => r.tags.includes(options.tag!));
    }

    return rules;
  }

  /**
   * 更新规则
   */
  update(id: string, input: UpdateRuleInput): Rule {
    const existing = this.getById(id);

    // 保存版本历史
    this.saveVersion(existing);

    const updates: string[] = [];
    const params: unknown[] = [];

    if (input.name !== undefined) { updates.push('name = ?'); params.push(input.name.trim()); }
    if (input.description !== undefined) { updates.push('description = ?'); params.push(input.description); }
    if (input.priority !== undefined) { updates.push('priority = ?'); params.push(input.priority); }
    if (input.conditions !== undefined) { updates.push('conditions = ?'); params.push(JSON.stringify(input.conditions)); }
    if (input.actions !== undefined) { updates.push('actions = ?'); params.push(JSON.stringify(input.actions)); }
    if (input.enabled !== undefined) { updates.push('enabled = ?'); params.push(input.enabled ? 1 : 0); }
    if (input.tags !== undefined) { updates.push('tags = ?'); params.push(JSON.stringify(input.tags)); }
    if (input.groupId !== undefined) { updates.push('group_id = ?'); params.push(input.groupId); }

    if (updates.length === 0) return existing;

    updates.push('version = version + 1');
    updates.push("updated_at = datetime('now')");
    params.push(id);

    this.db.prepare(`UPDATE rules SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    logger.info(`Rule updated: ${id}`);
    return this.getById(id);
  }

  /**
   * 删除规则
   */
  delete(id: string): void {
    const result = this.db.prepare('DELETE FROM rules WHERE id = ?').run(id);
    if (result.changes === 0) throw new NotFoundError('Rule', id);
    logger.info(`Rule deleted: ${id}`);
  }

  /**
   * 保存规则版本
   */
  private saveVersion(rule: Rule): void {
    const versionId = generateId();
    this.db.prepare(`
      INSERT INTO rule_versions (id, rule_id, version, conditions, actions, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run(versionId, rule.id, rule.version, JSON.stringify(rule.conditions), JSON.stringify(rule.actions));
  }

  /**
   * 获取规则版本历史
   */
  getVersions(ruleId: string): RuleVersion[] {
    const rows = this.db.prepare(
      'SELECT * FROM rule_versions WHERE rule_id = ? ORDER BY version DESC'
    ).all(ruleId) as Record<string, unknown>[];

    return rows.map(row => ({
      id: row.id as string,
      ruleId: row.rule_id as string,
      version: row.version as number,
      conditions: safeJsonParse<Condition[]>(row.conditions as string, []),
      actions: safeJsonParse<Action[]>(row.actions as string, []),
      createdAt: row.created_at as string,
    }));
  }

  /**
   * 获取所有启用的规则（按优先级排序）
   */
  getEnabledRules(): Rule[] {
    return this.list({ enabled: true });
  }
}
