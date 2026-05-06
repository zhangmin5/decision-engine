/**
 * 规则序列化/反序列化
 */
import { Rule, Condition, Action } from '../../models/rule-model';

/** 序列化后的规则格式 */
export interface SerializedRule {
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
}

/**
 * 将Rule对象序列化为可存储/传输的格式
 */
export function serializeRule(rule: Rule): SerializedRule {
  return {
    id: rule.id,
    name: rule.name,
    description: rule.description,
    priority: rule.priority,
    conditions: rule.conditions,
    actions: rule.actions,
    enabled: rule.enabled,
    version: rule.version,
    tags: rule.tags,
    groupId: rule.groupId,
  };
}

/**
 * 从序列化格式反序列化为兼容格式
 */
export function deserializeRule(data: Partial<SerializedRule>): Partial<Rule> {
  return {
    id: data.id,
    name: data.name,
    description: data.description,
    priority: data.priority,
    conditions: data.conditions,
    actions: data.actions,
    enabled: data.enabled,
    version: data.version,
    tags: data.tags,
    groupId: data.groupId,
  };
}

/**
 * 批量序列化规则
 */
export function serializeRules(rules: Rule[]): SerializedRule[] {
  return rules.map(serializeRule);
}

/**
 * 验证规则数据的完整性
 */
export function validateRuleData(data: Partial<SerializedRule>): string[] {
  const errors: string[] = [];
  if (!data.name || data.name.trim().length === 0) errors.push('name is required');
  if (!data.conditions || !Array.isArray(data.conditions) || data.conditions.length === 0) {
    errors.push('at least one condition is required');
  }
  if (data.conditions) {
    for (let i = 0; i < data.conditions.length; i++) {
      const c = data.conditions[i];
      if (!c.field) errors.push(`condition[${i}].field is required`);
      if (!c.operator) errors.push(`condition[${i}].operator is required`);
      if (c.value === undefined) errors.push(`condition[${i}].value is required`);
    }
  }
  return errors;
}
