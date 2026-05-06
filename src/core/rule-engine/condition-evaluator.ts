/**
 * 条件评估器 - 实现所有操作符的评估逻辑
 */
import { Condition } from '../../models/rule-model';
import { deepGet } from '../../utils/helpers';
import { logger } from '../../utils/logger';

/**
 * 从上下文中获取条件字段的值
 * @param context - 决策上下文
 * @param field - 字段路径
 * @returns 字段值
 */
function getFieldValue(context: Record<string, unknown>, field: string): unknown {
  return deepGet(context, field, undefined);
}

/**
 * 评估单个条件
 * @param condition - 条件定义
 * @param context - 决策上下文
 * @returns 条件是否满足
 */
export function evaluateCondition(condition: Condition, context: Record<string, unknown>): boolean {
  const fieldValue = getFieldValue(context, condition.field);

  switch (condition.operator) {
    case 'eq':
      return fieldValue === condition.value;

    case 'neq':
      return fieldValue !== condition.value;

    case 'gt':
      return typeof fieldValue === 'number' && typeof condition.value === 'number' && fieldValue > condition.value;

    case 'gte':
      return typeof fieldValue === 'number' && typeof condition.value === 'number' && fieldValue >= condition.value;

    case 'lt':
      return typeof fieldValue === 'number' && typeof condition.value === 'number' && fieldValue < condition.value;

    case 'lte':
      return typeof fieldValue === 'number' && typeof condition.value === 'number' && fieldValue <= condition.value;

    case 'in':
      return Array.isArray(condition.value) && condition.value.includes(fieldValue as string | number);

    case 'not_in':
      return Array.isArray(condition.value) && !condition.value.includes(fieldValue as string | number);

    case 'contains':
      if (typeof fieldValue === 'string' && typeof condition.value === 'string') {
        return fieldValue.includes(condition.value);
      }
      if (Array.isArray(fieldValue)) {
        return fieldValue.includes(condition.value);
      }
      return false;

    case 'regex':
      if (typeof fieldValue !== 'string') return false;
      try {
        return new RegExp(condition.value as string).test(fieldValue);
      } catch {
        logger.warn(`Invalid regex pattern: ${condition.value}`);
        return false;
      }

    case 'between': {
      if (typeof fieldValue !== 'number') return false;
      const [min, max] = condition.value as [number, number];
      return fieldValue >= min && fieldValue <= max;
    }

    default:
      logger.warn(`Unknown operator: ${condition.operator}`);
      return false;
  }
}

/**
 * 评估条件组（AND关系）
 * @param conditions - 条件数组
 * @param context - 决策上下文
 * @returns 所有条件是否都满足
 */
export function evaluateConditions(conditions: Condition[], context: Record<string, unknown>): boolean {
  if (!conditions || conditions.length === 0) return false;
  return conditions.every(cond => evaluateCondition(cond, context));
}
