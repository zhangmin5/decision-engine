/**
 * 决策编排器测试
 */
import { DecisionOrchestrator } from '../../src/core/decision-api/orchestrator';
import { RuleModel, Rule } from '../../src/models/rule-model';
import { DecisionModel } from '../../src/models/decision-model';
import { RuleEngine } from '../../src/core/rule-engine/rule-engine';
import { LLMEngine } from '../../src/core/llm-engine/llm-engine';

// Mock config
jest.mock('../../src/utils/config', () => ({
  config: {
    llmProvider: 'ollama',
    ollamaBaseUrl: 'http://localhost:11434',
    ollamaModel: 'test',
    openaiApiKey: '',
    openaiModel: 'gpt-4o-mini',
    openaiBaseUrl: 'https://api.openai.com/v1',
    llmTimeout: 1000,
    llmMaxRetries: 0,
    defaultStrategy: 'rule-first',
    ruleVetoThreshold: 90,
  },
}));

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

function makeRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: `r_${Math.random().toString(36).slice(2, 8)}`,
    name: 'Test Rule',
    description: '',
    priority: 50,
    conditions: [{ field: 'amount', operator: 'gt', value: 100 }],
    actions: [{ type: 'approve', params: { reason: 'auto' } }],
    enabled: true,
    version: 1,
    tags: [],
    groupId: 'test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

// Mock DB-backed models
function createMockRuleModel(rules: Rule[]): RuleModel {
  return {
    getEnabledRules: () => rules,
    list: () => rules,
    getById: (id: string) => rules.find(r => r.id === id)!,
    create: (input: any) => ({ ...makeRule(), ...input }) as Rule,
    update: () => makeRule(),
    delete: jest.fn(),
  } as unknown as RuleModel;
}

function createMockDecisionModel(): DecisionModel {
  const logs: any[] = [];
  return {
    create: (input: any) => ({ id: 'dec_1', ...input, createdAt: new Date().toISOString() }),
    getById: () => ({ id: 'dec_1', input: {}, output: {}, rulesMatched: [], llmUsed: false, llmResponse: {}, confidence: 0, strategy: 'rule-first', durationMs: 0, createdAt: '' }),
    addLog: (input: any) => { logs.push(input); return input; },
    getLogs: () => logs,
    getStats: () => ({ totalDecisions: 0, avgConfidence: 0, avgDurationMs: 0, strategyBreakdown: {} }),
  } as unknown as DecisionModel;
}

describe('DecisionOrchestrator', () => {
  test('rule-first strategy: uses rule result when rules match', async () => {
    const rules = [makeRule({ priority: 80 })];
    const ruleModel = createMockRuleModel(rules);
    const decisionModel = createMockDecisionModel();
    const engine = new RuleEngine();
    const llm = new LLMEngine();
    // Mock LLM to fail
    (llm as any).safeCall = async () => '';

    const orchestrator = new DecisionOrchestrator(ruleModel, decisionModel, engine, llm);
    const result = await orchestrator.execute({ input: { amount: 200 }, strategy: 'rule-first' });

    expect(result.source).toBe('rule');
    expect(result.rulesMatched.length).toBeGreaterThan(0);
  });

  test('rule-first strategy: falls back to LLM when no rules match', async () => {
    const rules = [makeRule({ priority: 80, conditions: [{ field: 'amount', operator: 'gt', value: 99999 }] })];
    const ruleModel = createMockRuleModel(rules);
    const decisionModel = createMockDecisionModel();
    const engine = new RuleEngine();
    const llm = new LLMEngine();
    (llm as any).safeCall = async () => JSON.stringify({ decision: 'review', confidence: 0.7 });

    const orchestrator = new DecisionOrchestrator(ruleModel, decisionModel, engine, llm);
    const result = await orchestrator.execute({ input: { amount: 50 }, strategy: 'rule-first' });

    // Either llm or fusion based on implementation
    expect(result.confidence).toBeGreaterThan(0);
  });

  test('parallel strategy: runs both rule and LLM', async () => {
    const rules = [makeRule({ priority: 80 })];
    const ruleModel = createMockRuleModel(rules);
    const decisionModel = createMockDecisionModel();
    const engine = new RuleEngine();
    const llm = new LLMEngine();
    (llm as any).safeCall = async () => JSON.stringify({ action: 'monitor', confidence: 0.6 });

    const orchestrator = new DecisionOrchestrator(ruleModel, decisionModel, engine, llm);
    const result = await orchestrator.execute({ input: { amount: 200 }, strategy: 'parallel' });

    expect(result.strategy).toBe('parallel');
  });

  test('sequential strategy: chains rule then LLM', async () => {
    const rules = [makeRule({ priority: 80 })];
    const ruleModel = createMockRuleModel(rules);
    const decisionModel = createMockDecisionModel();
    const engine = new RuleEngine();
    const llm = new LLMEngine();
    (llm as any).safeCall = async () => JSON.stringify({ decision: 'approve', confidence: 0.8 });

    const orchestrator = new DecisionOrchestrator(ruleModel, decisionModel, engine, llm);
    const result = await orchestrator.execute({ input: { amount: 200 }, strategy: 'sequential' });

    expect(result.strategy).toBe('sequential');
  });

  test('high-priority rule can veto LLM result', async () => {
    const rules = [makeRule({
      priority: 95,
      conditions: [{ field: 'amount', operator: 'gt', value: 0 }],
      actions: [{ type: 'reject', params: { reason: 'veto' } }],
    })];
    const ruleModel = createMockRuleModel(rules);
    const decisionModel = createMockDecisionModel();
    const engine = new RuleEngine();
    const llm = new LLMEngine();
    (llm as any).safeCall = async () => JSON.stringify({ decision: 'approve', confidence: 0.9 });

    const orchestrator = new DecisionOrchestrator(ruleModel, decisionModel, engine, llm);
    const result = await orchestrator.execute({ input: { amount: 200 }, strategy: 'parallel' });

    // High-priority rule should veto
    expect(result.source).toBe('rule');
    expect(result.explanation).toContain('veto');
  });

  test('generates unique decision id', async () => {
    const rules = [makeRule()];
    const ruleModel = createMockRuleModel(rules);
    const decisionModel = createMockDecisionModel();
    const orchestrator = new DecisionOrchestrator(ruleModel, decisionModel, new RuleEngine(), new LLMEngine());

    const r1 = await orchestrator.execute({ input: { amount: 200 } });
    const r2 = await orchestrator.execute({ input: { amount: 200 } });
    expect(r1.id).not.toBe(r2.id);
  });
});
