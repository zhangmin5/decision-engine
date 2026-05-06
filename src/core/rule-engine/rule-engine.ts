/**
 * 核心规则引擎
 * 高性能规则评估，支持冲突检测
 */
import { Rule, Condition, Action } from '../../models/rule-model';
import { evaluateCondition, evaluateConditions } from './condition-evaluator';
import { logger } from '../../utils/logger';

/** 决策上下文类型 */
export type DecisionContext = Record<string, unknown>;

/** 评估结果 */
export interface EvaluateResult {
  matched: Rule[];
  actions: Array<{ rule: Rule; actions: Action[] }>;
  unmatched: Rule[];
}

/** 冲突检测结果 */
export interface ConflictResult {
  ruleA: string;
  ruleB: string;
  reason: string;
}

/**
 * 规则引擎核心类
 * 支持高性能规则评估、冲突检测
 */
export class RuleEngine {
  private rules: Rule[] = [];
  private indexed: boolean = false;

  /**
   * 加载规则到内存（按优先级排序）
   */
  loadRules(rules: Rule[]): void {
    this.rules = [...rules].sort((a, b) => b.priority - a.priority);
    this.indexed = false;
    logger.info(`Loaded ${this.rules.length} rules into engine`);
  }

  /**
   * 评估所有规则，返回命中的规则和动作
   */
  evaluate(context: DecisionContext): EvaluateResult {
    const matched: Rule[] = [];
    const actions: Array<{ rule: Rule; actions: Action[] }> = [];
    const unmatched: Rule[] = [];

    for (const rule of this.rules) {
      if (!rule.enabled) continue;

      if (this.evaluateRule(rule, context)) {
        matched.push(rule);
        actions.push({ rule, actions: rule.actions });
      } else {
        unmatched.push(rule);
      }
    }

    return { matched, actions, unmatched };
  }

  /**
   * 单条规则评估
   */
  evaluateRule(rule: Rule, context: DecisionContext): boolean {
    return evaluateConditions(rule.conditions, context);
  }

  /**
   * 条件评估（委托给condition-evaluator）
   */
  evaluateCondition(condition: Condition, context: DecisionContext): boolean {
    return evaluateCondition(condition, context);
  }

  /**
   * 检测规则冲突
   * 检测条件相似但动作不同的规则对
   */
  detectConflicts(rules: Rule[]): ConflictResult[] {
    const conflicts: ConflictResult[] = [];
    const enabledRules = rules.filter(r => r.enabled);

    for (let i = 0; i < enabledRules.length; i++) {
      for (let j = i + 1; j < enabledRules.length; j++) {
        const ruleA = enabledRules[i];
        const ruleB = enabledRules[j];

        // 检查条件重叠
        if (this.hasConditionOverlap(ruleA, ruleB)) {
          // 检查动作冲突
          if (this.hasActionConflict(ruleA, ruleB)) {
            conflicts.push({
              ruleA: ruleA.id,
              ruleB: ruleB.id,
              reason: `Rules '${ruleA.name}' and '${ruleB.name}' have overlapping conditions but conflicting actions`,
            });
          }
        }
      }
    }

    return conflicts;
  }

  /**
   * 导入自然语言规则（返回规则结构框架，需要LLM解析）
   * 实际解析由LLM完成，此方法仅提供骨架
   */
  async parseNaturalLanguageRule(text: string): Promise<Partial<Rule>> {
    // 骨架方法 - 实际解析通过LLM engine调用完成
    return {
      name: 'Parsed from natural language',
      description: text,
      conditions: [],
      actions: [],
      priority: 50,
      enabled: true,
      tags: ['nlp-imported'],
    };
  }

  /**
   * 检查两条规则的条件是否有重叠
   */
  private hasConditionOverlap(ruleA: Rule, ruleB: Rule): boolean {
    const fieldsA = new Set(ruleA.conditions.map(c => c.field));
    const fieldsB = new Set(ruleB.conditions.map(c => c.field));

    // 检查是否有相同的字段
    for (const field of fieldsA) {
      if (fieldsB.has(field)) {
        const condA = ruleA.conditions.find(c => c.field === field);
        const condB = ruleB.conditions.find(c => c.field === field);
        if (condA && condB && this.conditionsOverlap(condA, condB)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * 检查两个条件是否存在值域重叠
   */
  private conditionsOverlap(condA: Condition, condB: Condition): boolean {
    if (condA.field !== condB.field) return false;

    // 简单实现：相同字段+相同操作符+相同值 → 肯定重叠
    if (condA.operator === condB.operator && JSON.stringify(condA.value) === JSON.stringify(condB.value)) {
      return true;
    }

    // 范围操作符之间的重叠检查
    const rangeOps = new Set(['gt', 'gte', 'lt', 'lte', 'between']);
    if (rangeOps.has(condA.operator) && rangeOps.has(condB.operator)) {
      // 简化：假设范围操作可能重叠
      return true;
    }

    // eq和in的重叠
    if (condA.operator === 'eq' && condB.operator === 'in' && Array.isArray(condB.value)) {
      return condB.value.includes(condA.value);
    }
    if (condB.operator === 'eq' && condA.operator === 'in' && Array.isArray(condA.value)) {
      return condA.value.includes(condB.value);
    }

    return false;
  }

  /**
   * 检查两条规则的动作是否冲突
   */
  private hasActionConflict(ruleA: Rule, ruleB: Rule): boolean {
    const conflictingPairs = new Set([
      'approve|reject', 'reject|approve',
    ]);

    for (const actionA of ruleA.actions) {
      for (const actionB of ruleB.actions) {
        const key = `${actionA.type}|${actionB.type}`;
        if (conflictingPairs.has(key)) return true;
      }
    }
    return false;
  }

  /**
   * 获取已加载的规则数量
   */
  getRuleCount(): number {
    return this.rules.length;
  }

  /**
   * 清空已加载的规则
   */
  clear(): void {
    this.rules = [];
    this.indexed = false;
  }
}
