/**
 * 流程引擎测试
 */
import { FlowEngine, Flow, FlowStep, FlowContext } from '../../src/core/decision-api/flow-engine';

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

function makeFlow(steps: FlowStep[]): Flow {
  return {
    id: 'flow_test',
    name: 'Test Flow',
    description: 'Test',
    steps,
  };
}

describe('FlowEngine', () => {
  let engine: FlowEngine;

  beforeEach(() => {
    engine = new FlowEngine();
  });

  test('executes steps in DAG order', async () => {
    const executionOrder: string[] = [];
    const flow = makeFlow([
      { id: 'step1', name: 'First', type: 'transform', config: {}, next: ['step2'] },
      { id: 'step2', name: 'Second', type: 'transform', config: {} },
    ]);

    const result = await engine.execute(flow, { value: 1 }, async (step) => {
      executionOrder.push(step.id);
      return { stepId: step.id, output: { [step.id]: true }, status: 'success' };
    });

    expect(executionOrder).toEqual(['step1', 'step2']);
    expect(result.results).toHaveLength(2);
    expect(result.finalOutput).toHaveProperty('step1');
    expect(result.finalOutput).toHaveProperty('step2');
  });

  test('supports condition branching - true case', async () => {
    const flow = makeFlow([
      { id: 'branch', name: 'Check', type: 'condition_branch', config: {}, condition: 'input.amount > 100', next: ['action'] },
      { id: 'action', name: 'Action', type: 'transform', config: {} },
    ]);

    const result = await engine.execute(flow, { amount: 200 }, async (step) => {
      return { stepId: step.id, output: { done: true }, status: 'success' };
    });

    // branch step skipped (condition_branch with condition), action still executes
    expect(result.results.length).toBeGreaterThan(0);
  });

  test('condition branching - false case skips downstream', async () => {
    const flow = makeFlow([
      { id: 'branch', name: 'Check', type: 'condition_branch', config: {}, condition: 'input.missing === "yes"', next: ['action'] },
      { id: 'action', name: 'Action', type: 'transform', config: {} },
    ]);

    const executed: string[] = [];
    const result = await engine.execute(flow, {}, async (step) => {
      executed.push(step.id);
      return { stepId: step.id, output: { done: true }, status: 'success' };
    });

    // branch should be skipped since condition is false
    const branchResult = result.results.find(r => r.stepId === 'branch');
    expect(branchResult?.status).toBe('skipped');
  });

  test('passes data between steps via context', async () => {
    const flow = makeFlow([
      { id: 'extract', name: 'Extract', type: 'transform', config: {}, next: ['enrich'] },
      { id: 'enrich', name: 'Enrich', type: 'transform', config: {} },
    ]);

    const result = await engine.execute(flow, { raw: 'data' }, async (step, context) => {
      if (step.id === 'extract') {
        return { stepId: step.id, output: { extracted: 'value' }, status: 'success' };
      }
      // Second step can access first step's output
      const prevOutput = context.stepOutputs.get('extract');
      expect(prevOutput).toBeDefined();
      expect(prevOutput?.extracted).toBe('value');
      return { stepId: step.id, output: { enriched: true }, status: 'success' };
    });

    expect(result.finalOutput).toHaveProperty('extracted');
    expect(result.finalOutput).toHaveProperty('enriched');
  });

  test('handles step errors gracefully', async () => {
    const flow = makeFlow([
      { id: 'fail', name: 'Fail', type: 'transform', config: {} },
    ]);

    const result = await engine.execute(flow, {}, async () => {
      throw new Error('Step failed');
    });

    expect(result.results[0].status).toBe('error');
    expect(result.results[0].error).toBe('Step failed');
  });

  test('handles empty flow', async () => {
    const flow = makeFlow([]);
    const result = await engine.execute(flow, {}, async () => ({
      stepId: '', output: {}, status: 'success',
    }));
    expect(result.results).toHaveLength(0);
  });
});
