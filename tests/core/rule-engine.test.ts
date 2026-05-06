/**
 * 规则引擎测试
 */
import { RuleEngine } from '../../src/core/rule-engine/rule-engine';
import { evaluateCondition, evaluateConditions } from '../../src/core/rule-engine/condition-evaluator';
import { Rule, Condition } from '../../src/models/rule-model';

function makeRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: `rule_${Math.random().toString(36).slice(2, 8)}`,
    name: 'Test Rule',
    description: 'Test',
    priority: 50,
    conditions: [{ field: 'amount', operator: 'gt', value: 100 }],
    actions: [{ type: 'approve', params: { reason: 'test' } }],
    enabled: true,
    version: 1,
    tags: [],
    groupId: 'test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('evaluateCondition', () => {
  const ctx = { amount: 200, name: 'Alice', tags: ['vip', 'gold'], score: 85, status: 'active' };

  test('eq operator', () => {
    expect(evaluateCondition({ field: 'status', operator: 'eq', value: 'active' }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'status', operator: 'eq', value: 'inactive' }, ctx)).toBe(false);
  });

  test('neq operator', () => {
    expect(evaluateCondition({ field: 'status', operator: 'neq', value: 'inactive' }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'status', operator: 'neq', value: 'active' }, ctx)).toBe(false);
  });

  test('gt operator', () => {
    expect(evaluateCondition({ field: 'amount', operator: 'gt', value: 100 }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'amount', operator: 'gt', value: 300 }, ctx)).toBe(false);
  });

  test('gte operator', () => {
    expect(evaluateCondition({ field: 'amount', operator: 'gte', value: 200 }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'amount', operator: 'gte', value: 201 }, ctx)).toBe(false);
  });

  test('lt operator', () => {
    expect(evaluateCondition({ field: 'score', operator: 'lt', value: 90 }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'score', operator: 'lt', value: 85 }, ctx)).toBe(false);
  });

  test('lte operator', () => {
    expect(evaluateCondition({ field: 'score', operator: 'lte', value: 85 }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'score', operator: 'lte', value: 84 }, ctx)).toBe(false);
  });

  test('in operator', () => {
    expect(evaluateCondition({ field: 'name', operator: 'in', value: ['Alice', 'Bob'] }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'in', value: ['Bob'] }, ctx)).toBe(false);
  });

  test('not_in operator', () => {
    expect(evaluateCondition({ field: 'name', operator: 'not_in', value: ['Bob'] }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'not_in', value: ['Alice'] }, ctx)).toBe(false);
  });

  test('contains operator', () => {
    expect(evaluateCondition({ field: 'name', operator: 'contains', value: 'li' }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'tags', operator: 'contains', value: 'vip' }, ctx)).toBe(true);
  });

  test('regex operator', () => {
    expect(evaluateCondition({ field: 'name', operator: 'regex', value: '^Ali' }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'name', operator: 'regex', value: '^Bob' }, ctx)).toBe(false);
  });

  test('between operator', () => {
    expect(evaluateCondition({ field: 'score', operator: 'between', value: [80, 90] }, ctx)).toBe(true);
    expect(evaluateCondition({ field: 'score', operator: 'between', value: [90, 100] }, ctx)).toBe(false);
  });
});

describe('evaluateConditions', () => {
  test('returns true when all conditions match', () => {
    const conditions: Condition[] = [
      { field: 'amount', operator: 'gt', value: 100 },
      { field: 'status', operator: 'eq', value: 'active' },
    ];
    expect(evaluateConditions(conditions, { amount: 200, status: 'active' })).toBe(true);
  });

  test('returns false when any condition fails', () => {
    const conditions: Condition[] = [
      { field: 'amount', operator: 'gt', value: 100 },
      { field: 'status', operator: 'eq', value: 'inactive' },
    ];
    expect(evaluateConditions(conditions, { amount: 200, status: 'active' })).toBe(false);
  });

  test('returns false for empty conditions', () => {
    expect(evaluateConditions([], {})).toBe(false);
  });
});

describe('RuleEngine', () => {
  let engine: RuleEngine;

  beforeEach(() => {
    engine = new RuleEngine();
  });

  test('sorts rules by priority (descending)', () => {
    const rules = [
      makeRule({ id: 'low', priority: 10, conditions: [{ field: 'x', operator: 'gt', value: 0 }] }),
      makeRule({ id: 'high', priority: 90, conditions: [{ field: 'x', operator: 'gt', value: 0 }] }),
    ];
    engine.loadRules(rules);
    const result = engine.evaluate({ x: 1 });
    expect(result.matched[0].id).toBe('high');
    expect(result.matched[1].id).toBe('low');
  });

  test('skips disabled rules', () => {
    const rules = [
      makeRule({ id: 'disabled', enabled: false, conditions: [{ field: 'x', operator: 'gt', value: 0 }] }),
      makeRule({ id: 'enabled', enabled: true, conditions: [{ field: 'x', operator: 'gt', value: 0 }] }),
    ];
    engine.loadRules(rules);
    const result = engine.evaluate({ x: 1 });
    expect(result.matched).toHaveLength(1);
    expect(result.matched[0].id).toBe('enabled');
  });

  test('detects conflicts between approve/reject rules', () => {
    const rules = [
      makeRule({
        id: 'approve-rule', name: 'Approve', priority: 50,
        conditions: [{ field: 'amount', operator: 'gt', value: 100 }],
        actions: [{ type: 'approve', params: {} }],
      }),
      makeRule({
        id: 'reject-rule', name: 'Reject', priority: 60,
        conditions: [{ field: 'amount', operator: 'gte', value: 50 }],
        actions: [{ type: 'reject', params: {} }],
      }),
    ];
    const conflicts = engine.detectConflicts(rules);
    expect(conflicts.length).toBeGreaterThan(0);
  });

  test('handles nested field access (customer.profile.age)', () => {
    const rules = [
      makeRule({
        conditions: [{ field: 'customer.profile.age', operator: 'gte', value: 18 }],
        actions: [{ type: 'approve', params: {} }],
      }),
    ];
    engine.loadRules(rules);
    const result = engine.evaluate({ customer: { profile: { age: 25 } } });
    expect(result.matched).toHaveLength(1);
  });

  test('performance: evaluates 100 rules in reasonable time', () => {
    const rules = Array.from({ length: 100 }, (_, i) =>
      makeRule({
        id: `rule_${i}`,
        priority: i,
        conditions: [{ field: 'amount', operator: 'gt', value: i * 10 }],
        actions: [{ type: 'flag', params: { index: i } }],
      })
    );
    engine.loadRules(rules);
    const start = Date.now();
    const result = engine.evaluate({ amount: 500 });
    const duration = Date.now() - start;
    expect(duration).toBeLessThan(100); // should be very fast
    expect(result.matched.length).toBeGreaterThan(0);
  });
});
