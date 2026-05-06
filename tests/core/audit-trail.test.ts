/**
 * 审计追踪测试
 */
import { AuditTrail } from '../../src/core/decision-api/audit-trail';
import { DecisionModel } from '../../src/models/decision-model';

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

function createMockDecisionModel(): DecisionModel {
  const logs: any[] = [];
  return {
    addLog: jest.fn((input: any) => {
      logs.push(input);
      return { ...input, id: 'log_1', timestamp: new Date().toISOString() };
    }),
    getLogs: jest.fn((decisionId: string) => logs.filter(l => l.decisionId === decisionId)),
  } as unknown as DecisionModel;
}

describe('AuditTrail', () => {
  let audit: AuditTrail;
  let decisionModel: DecisionModel;

  beforeEach(() => {
    decisionModel = createMockDecisionModel();
    audit = new AuditTrail(decisionModel);
  });

  test('startDecision resets step counter', () => {
    audit.startDecision('dec_1');
    audit.logRuleEvaluation({ matched: ['r1'] });
    expect(decisionModel.addLog).toHaveBeenCalledWith(
      expect.objectContaining({ decisionId: 'dec_1', step: 1, type: 'rule' })
    );
  });

  test('logRuleEvaluation records rule step', () => {
    audit.startDecision('dec_2');
    audit.logRuleEvaluation({ matched: ['rule_1', 'rule_2'], unmatched: ['rule_3'] });
    expect(decisionModel.addLog).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'rule', detail: { matched: ['rule_1', 'rule_2'], unmatched: ['rule_3'] } })
    );
  });

  test('logLLMInference records LLM step', () => {
    audit.startDecision('dec_3');
    audit.logLLMInference({ reasoning: 'high risk', confidence: 0.85 });
    expect(decisionModel.addLog).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'llm' })
    );
  });

  test('logFusion records fusion step', () => {
    audit.startDecision('dec_4');
    audit.logFusion({ explanation: 'Merged results', confidence: 0.9 });
    expect(decisionModel.addLog).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'fusion' })
    );
  });

  test('generateExplanation returns formatted explanation', () => {
    audit.startDecision('dec_5');
    audit.logRuleEvaluation({ matched: ['r1'] });
    audit.logLLMInference({ reasoning: 'test', confidence: 0.8 });
    audit.logFusion({ explanation: 'merged', confidence: 0.85 });

    const explanation = audit.generateExplanation('dec_5');
    expect(explanation).toContain('dec_5');
    expect(explanation).toContain('Rule');
    expect(explanation).toContain('LLM');
    expect(explanation).toContain('Fusion');
  });

  test('generateExplanation returns message for unknown decision', () => {
    const explanation = audit.generateExplanation('unknown');
    expect(explanation).toContain('No audit logs');
  });

  test('steps increment correctly', () => {
    audit.startDecision('dec_6');
    audit.logRuleEvaluation({});
    audit.logLLMInference({});
    audit.logFusion({});
    // Step counter should be 3
    expect(decisionModel.addLog).toHaveBeenCalledTimes(3);
    const calls = (decisionModel.addLog as jest.Mock).mock.calls;
    expect(calls[0][0].step).toBe(1);
    expect(calls[1][0].step).toBe(2);
    expect(calls[2][0].step).toBe(3);
  });
});
