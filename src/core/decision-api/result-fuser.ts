/**
 * 结果融合器
 * 支持加权投票、置信度合并、规则否决权
 */
import { Rule, Action } from '../../models/rule-model';
import { logger } from '../../utils/logger';

/** 规则评估结果 */
export interface RuleEvaluationResult {
  matched: boolean;
  matchedRules: Rule[];
  actions: Action[];
  confidence: number;
}

/** LLM推理结果 */
export interface LLMEvaluationResult {
  result: Record<string, unknown>;
  confidence: number;
  reasoning: string;
}

/** 最终决策结果 */
export interface FusedResult {
  output: Record<string, unknown>;
  confidence: number;
  source: 'rule' | 'llm' | 'fusion';
  ruleActions: Action[];
  llmResult: Record<string, unknown>;
  explanation: string;
}

/**
 * 融合规则和LLM结果
 * @param ruleResult - 规则评估结果
 * @param llmResult - LLM推理结果
 * @param strategy - 融合策略
 * @param vetoThreshold - 规则否决阈值（优先级>=此值可否决LLM）
 */
export function fuseResults(
  ruleResult: RuleEvaluationResult | null,
  llmResult: LLMEvaluationResult | null,
  strategy: string,
  vetoThreshold: number = 90
): FusedResult {
  // 如果只有规则结果
  if (ruleResult && !llmResult) {
    return {
      output: actionsToOutput(ruleResult.actions),
      confidence: ruleResult.confidence,
      source: 'rule',
      ruleActions: ruleResult.actions,
      llmResult: {},
      explanation: `Decision based on ${ruleResult.matchedRules.length} rule(s): ${ruleResult.matchedRules.map(r => r.name).join(', ')}`,
    };
  }

  // 如果只有LLM结果
  if (!ruleResult && llmResult) {
    return {
      output: llmResult.result,
      confidence: llmResult.confidence,
      source: 'llm',
      ruleActions: [],
      llmResult: llmResult.result,
      explanation: `Decision based on LLM reasoning: ${llmResult.reasoning}`,
    };
  }

  // 两者都有 - 融合
  if (ruleResult && llmResult) {
    // 检查规则否决权
    const hasVeto = ruleResult.matchedRules.some(r => r.priority >= vetoThreshold);
    if (hasVeto && ruleResult.matched) {
      logger.info('High-priority rule veto applied');
      return {
        output: actionsToOutput(ruleResult.actions),
        confidence: ruleResult.confidence,
        source: 'rule',
        ruleActions: ruleResult.actions,
        llmResult: llmResult.result,
        explanation: `High-priority rule veto overrode LLM result. Rule(s): ${ruleResult.matchedRules.filter(r => r.priority >= vetoThreshold).map(r => r.name).join(', ')}`,
      };
    }

    // 加权融合
    const ruleWeight = 0.6;
    const llmWeight = 0.4;
    const fusedConfidence = ruleResult.confidence * ruleWeight + llmResult.confidence * llmWeight;
    const fusedOutput = { ...llmResult.result, ...actionsToOutput(ruleResult.actions) };

    return {
      output: fusedOutput,
      confidence: Math.round(fusedConfidence * 100) / 100,
      source: 'fusion',
      ruleActions: ruleResult.actions,
      llmResult: llmResult.result,
      explanation: `Fused decision (rule confidence: ${ruleResult.confidence}, LLM confidence: ${llmResult.confidence}). ${llmResult.reasoning}`,
    };
  }

  // 都没有
  return {
    output: { decision: 'unknown', action: 'no_action' },
    confidence: 0,
    source: 'fusion',
    ruleActions: [],
    llmResult: {},
    explanation: 'No rule matched and LLM was unavailable',
  };
}

/**
 * 将动作列表转为输出对象
 */
function actionsToOutput(actions: Action[]): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const action of actions) {
    output[action.type] = action.params;
  }
  return output;
}
