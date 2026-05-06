/**
 * 决策流程引擎
 * DAG工作流执行，步骤间数据传递
 */
import { generateId } from '../../utils/helpers';
import { logger } from '../../utils/logger';

/** 流程步骤类型 */
export type StepType = 'rule_eval' | 'llm_infer' | 'condition_branch' | 'parallel' | 'fusion' | 'transform';

/** 流程步骤定义 */
export interface FlowStep {
  id: string;
  name: string;
  type: StepType;
  config: Record<string, unknown>;
  next?: string[];       // 下一步骤ID列表
  condition?: string;    // 条件分支表达式
}

/** 流程定义 */
export interface Flow {
  id: string;
  name: string;
  description: string;
  steps: FlowStep[];
}

/** 步骤执行结果 */
export interface StepResult {
  stepId: string;
  output: Record<string, unknown>;
  status: 'success' | 'error' | 'skipped';
  error?: string;
}

/** 流程执行上下文 - 步骤间传递数据 */
export interface FlowContext {
  input: Record<string, unknown>;
  stepOutputs: Map<string, Record<string, unknown>>;
}

/**
 * 决策流程引擎
 * 执行DAG工作流
 */
export class FlowEngine {
  /**
   * 执行流程
   * @param flow - 流程定义
   * @param input - 输入数据
   * @param stepExecutor - 步骤执行函数
   * @returns 最终输出
   */
  async execute(
    flow: Flow,
    input: Record<string, unknown>,
    stepExecutor: (step: FlowStep, context: FlowContext) => Promise<StepResult>
  ): Promise<{ results: StepResult[]; finalOutput: Record<string, unknown> }> {
    const context: FlowContext = {
      input,
      stepOutputs: new Map(),
    };

    const results: StepResult[] = [];
    const executed = new Set<string>();

    // 构建步骤映射
    const stepMap = new Map<string, FlowStep>();
    for (const step of flow.steps) {
      stepMap.set(step.id, step);
    }

    // 找到起始步骤（没有其他步骤的next指向它）
    const targetedSteps = new Set<string>();
    for (const step of flow.steps) {
      if (step.next) {
        for (const nextId of step.next) {
          targetedSteps.add(nextId);
        }
      }
    }
    const startSteps = flow.steps.filter(s => !targetedSteps.has(s.id));

    // BFS执行
    const queue: string[] = startSteps.length > 0 ? startSteps.map(s => s.id) : (flow.steps.length > 0 ? [flow.steps[0].id] : []);

    while (queue.length > 0) {
      const stepId = queue.shift()!;
      if (executed.has(stepId)) continue;
      executed.add(stepId);

      const step = stepMap.get(stepId);
      if (!step) continue;

      // 条件分支检查
      if (step.type === 'condition_branch' && step.condition) {
        const shouldExecute = this.evaluateBranchCondition(step.condition, context);
        if (!shouldExecute) {
          results.push({ stepId, output: {}, status: 'skipped' });
          continue;
        }
      }

      try {
        const result = await stepExecutor(step, context);
        results.push(result);
        context.stepOutputs.set(stepId, result.output);

        // 添加后续步骤到队列
        if (step.next) {
          for (const nextId of step.next) {
            if (!executed.has(nextId)) {
              queue.push(nextId);
            }
          }
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        results.push({ stepId, output: {}, status: 'error', error: errorMsg });
        logger.error(`Flow step ${stepId} failed: ${errorMsg}`);
      }
    }

    // 合并所有步骤输出
    const finalOutput: Record<string, unknown> = {};
    for (const [, output] of context.stepOutputs) {
      Object.assign(finalOutput, output);
    }

    return { results, finalOutput };
  }

  /**
   * 评估分支条件（简单表达式评估）
   */
  private evaluateBranchCondition(condition: string, context: FlowContext): boolean {
    try {
      // 支持 "lastOutput.field === value" 格式
      const match = condition.match(/(\w+)\.(\w+)\s*(===|==|!==|!=|>|>=|<|<=)\s*(.+)/);
      if (!match) return true;

      const [, source, field, operator, value] = match;
      let sourceData: Record<string, unknown> | undefined;

      if (source === 'input') {
        sourceData = context.input;
      } else {
        sourceData = context.stepOutputs.get(source);
      }

      if (!sourceData) return false;
      const fieldValue = sourceData[field];
      const compareValue = value.trim().replace(/^['"]|['"]$/g, '');

      switch (operator) {
        case '===': case '==': return String(fieldValue) === compareValue;
        case '!==': case '!=': return String(fieldValue) !== compareValue;
        case '>': return Number(fieldValue) > Number(compareValue);
        case '>=': return Number(fieldValue) >= Number(compareValue);
        case '<': return Number(fieldValue) < Number(compareValue);
        case '<=': return Number(fieldValue) <= Number(compareValue);
        default: return true;
      }
    } catch {
      return true;
    }
  }
}
