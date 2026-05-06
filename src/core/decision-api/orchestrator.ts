/**
 * 决策编排器 - 核心协调组件
 * 支持4种策略：规则优先、LLM优先、并行、串联
 */
import { Rule, RuleModel } from '../../models/rule-model';
import { DecisionModel, CreateDecisionInput } from '../../models/decision-model';
import { RuleEngine, DecisionContext } from '../rule-engine/rule-engine';
import { LLMEngine } from '../llm-engine/llm-engine';
import { buildContext, DecisionRequest } from './context-builder';
import { fuseResults, RuleEvaluationResult, LLMEvaluationResult, FusedResult } from './result-fuser';
import { AuditTrail } from './audit-trail';
import { measureTime, generateId } from '../../utils/helpers';
import { config } from '../../utils/config';
import { logger } from '../../utils/logger';

/** 决策结果 */
export interface DecisionResult {
  id: string;
  output: Record<string, unknown>;
  confidence: number;
  source: 'rule' | 'llm' | 'fusion';
  rulesMatched: string[];
  llmUsed: boolean;
  strategy: string;
  durationMs: number;
  explanation: string;
}

/**
 * 决策编排器
 */
export class DecisionOrchestrator {
  private ruleEngine: RuleEngine;
  private llmEngine: LLMEngine;
  private ruleModel: RuleModel;
  private decisionModel: DecisionModel;
  private auditTrail: AuditTrail;

  constructor(
    ruleModel: RuleModel,
    decisionModel: DecisionModel,
    ruleEngine?: RuleEngine,
    llmEngine?: LLMEngine
  ) {
    this.ruleModel = ruleModel;
    this.decisionModel = decisionModel;
    this.ruleEngine = ruleEngine || new RuleEngine();
    this.llmEngine = llmEngine || new LLMEngine();
    this.auditTrail = new AuditTrail(decisionModel);
  }

  /**
   * 执行决策
   */
  async execute(request: DecisionRequest): Promise<DecisionResult> {
    const decisionId = generateId();
    const strategy = request.strategy || config.defaultStrategy;

    // 构建上下文
    const ctx = buildContext(request);
    const context: DecisionContext = { ...ctx.input, ...ctx.metadata, ...ctx.enriched };

    // 加载规则
    const rules = this.ruleModel.getEnabledRules();
    this.ruleEngine.loadRules(rules);

    const { result: fused, durationMs } = await measureTime(async () => {
      this.auditTrail.startDecision(decisionId);

      switch (strategy) {
        case 'rule-first':
          return await this.ruleFirstStrategy(context, rules);
        case 'llm-first':
          return await this.llmFirstStrategy(context);
        case 'parallel':
          return await this.parallelStrategy(context, rules);
        case 'sequential':
          return await this.sequentialStrategy(context, rules);
        default:
          return await this.ruleFirstStrategy(context, rules);
      }
    });

    // 记录决策
    this.decisionModel.create({
      input: request.input,
      output: fused.output,
      rulesMatched: fused.ruleActions ? [] : [],
      llmUsed: fused.source === 'llm' || fused.source === 'fusion',
      confidence: fused.confidence,
      strategy,
      durationMs,
    });

    logger.info(`Decision ${decisionId} completed in ${durationMs}ms via ${strategy} strategy`);

    return {
      id: decisionId,
      output: fused.output,
      confidence: fused.confidence,
      source: fused.source,
      rulesMatched: fused.ruleActions.map((_a, i) => rules.find((_r, ri) => ri === i)?.id || '').filter(Boolean),
      llmUsed: fused.source === 'llm' || fused.source === 'fusion',
      strategy,
      durationMs,
      explanation: fused.explanation,
    };
  }

  /**
   * 批量决策
   */
  async executeBatch(requests: DecisionRequest[]): Promise<DecisionResult[]> {
    const results: DecisionResult[] = [];
    for (const request of requests) {
      results.push(await this.execute(request));
    }
    return results;
  }

  /**
   * 规则优先策略：规则命中→直接返回；未命中→LLM推理
   */
  async ruleFirstStrategy(context: DecisionContext, rules: Rule[]): Promise<FusedResult> {
    const evalResult = this.ruleEngine.evaluate(context);

    this.auditTrail.logRuleEvaluation({
      matchedCount: evalResult.matched.length,
      matched: evalResult.matched.map(r => ({ id: r.id, name: r.name })),
    });

    if (evalResult.matched.length > 0) {
      const ruleResult: RuleEvaluationResult = {
        matched: true,
        matchedRules: evalResult.matched,
        actions: evalResult.actions.flatMap(a => a.actions),
        confidence: 0.9 + (evalResult.matched[0].priority / 1000),
      };
      return fuseResults(ruleResult, null, 'rule-first', config.ruleVetoThreshold);
    }

    // 未命中规则，转向LLM
    const llmResult = await this.getLLMResult(context);
    this.auditTrail.logLLMInference({ result: llmResult.result, confidence: llmResult.confidence });

    return fuseResults(null, llmResult, 'rule-first', config.ruleVetoThreshold);
  }

  /**
   * LLM优先策略：LLM推理→规则验证
   */
  async llmFirstStrategy(context: DecisionContext): Promise<FusedResult> {
    const llmResult = await this.getLLMResult(context);
    this.auditTrail.logLLMInference({ result: llmResult.result, confidence: llmResult.confidence });

    // 用规则验证LLM结果
    const rules = this.ruleModel.getEnabledRules();
    const evalResult = this.ruleEngine.evaluate(context);

    this.auditTrail.logRuleEvaluation({
      matchedCount: evalResult.matched.length,
      validation: evalResult.matched.length > 0 ? 'rules_validate' : 'no_rules',
    });

    if (evalResult.matched.length > 0) {
      const ruleResult: RuleEvaluationResult = {
        matched: true,
        matchedRules: evalResult.matched,
        actions: evalResult.actions.flatMap(a => a.actions),
        confidence: 0.9 + (evalResult.matched[0].priority / 1000),
      };
      return fuseResults(ruleResult, llmResult, 'llm-first', config.ruleVetoThreshold);
    }

    return fuseResults(null, llmResult, 'llm-first', config.ruleVetoThreshold);
  }

  /**
   * 并行策略：规则+LLM同时执行→融合结果
   */
  async parallelStrategy(context: DecisionContext, rules: Rule[]): Promise<FusedResult> {
    const [ruleEval, llmEval] = await Promise.allSettled([
      Promise.resolve(this.ruleEngine.evaluate(context)),
      this.getLLMResult(context),
    ]);

    const ruleResult = ruleEval.status === 'fulfilled' ? {
      matched: ruleEval.value.matched.length > 0,
      matchedRules: ruleEval.value.matched,
      actions: ruleEval.value.actions.flatMap(a => a.actions),
      confidence: ruleEval.value.matched.length > 0 ? 0.9 + (ruleEval.value.matched[0].priority / 1000) : 0,
    } : null;

    const llmResult = llmEval.status === 'fulfilled' ? llmEval.value : null;

    this.auditTrail.logRuleEvaluation({ matched: ruleResult?.matched });
    this.auditTrail.logLLMInference({ confidence: llmResult?.confidence });
    this.auditTrail.logFusion({ strategy: 'parallel' });

    return fuseResults(ruleResult, llmResult, 'parallel', config.ruleVetoThreshold);
  }

  /**
   * 串联策略：规则筛选→LLM在子集上深度推理
   */
  async sequentialStrategy(context: DecisionContext, rules: Rule[]): Promise<FusedResult> {
    // 第一阶段：规则快速筛选
    const evalResult = this.ruleEngine.evaluate(context);
    this.auditTrail.logRuleEvaluation({
      matchedCount: evalResult.matched.length,
      phase: 'screening',
    });

    const ruleResult: RuleEvaluationResult = {
      matched: evalResult.matched.length > 0,
      matchedRules: evalResult.matched,
      actions: evalResult.actions.flatMap(a => a.actions),
      confidence: evalResult.matched.length > 0 ? 0.9 + (evalResult.matched[0].priority / 1000) : 0,
    };

    // 第二阶段：LLM深度推理
    const llmResult = await this.getLLMResult({
      ...context,
      ruleScreeningResult: {
        matched: evalResult.matched.map(r => r.name),
        actionTypes: evalResult.actions.flatMap(a => a.actions.map(ac => ac.type)),
      },
    });

    this.auditTrail.logLLMInference({ phase: 'deep-reasoning', confidence: llmResult.confidence });
    this.auditTrail.logFusion({ strategy: 'sequential' });

    return fuseResults(ruleResult, llmResult, 'sequential', config.ruleVetoThreshold);
  }

  /**
   * 获取LLM推理结果
   */
  private async getLLMResult(context: DecisionContext): Promise<LLMEvaluationResult> {
    try {
      const result = await this.llmEngine.infer(
        'Analyze the following context and make a decision. Provide your reasoning and confidence level.',
        context
      );
      return {
        result,
        confidence: result.confidence || 0,
        reasoning: (result.reasoning as string) || 'LLM analysis completed',
      };
    } catch (err) {
      logger.warn(`LLM inference failed: ${err}`);
      return {
        result: { error: 'LLM unavailable' },
        confidence: 0,
        reasoning: 'LLM was unavailable',
      };
    }
  }

  /**
   * 获取决策解释
   */
  explainDecision(decisionId: string): string {
    return this.auditTrail.generateExplanation(decisionId);
  }
}
