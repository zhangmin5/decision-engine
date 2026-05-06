/**
 * 审计追踪
 * 记录每步决策过程，支持回放和解释生成
 */
import { DecisionModel, CreateDecisionLogInput } from '../../models/decision-model';
import { logger } from '../../utils/logger';

/** 审计追踪器 */
export class AuditTrail {
  private decisionModel: DecisionModel;
  private currentDecisionId: string | null = null;
  private stepCounter: number = 0;

  constructor(decisionModel: DecisionModel) {
    this.decisionModel = decisionModel;
  }

  /**
   * 开始决策追踪
   */
  startDecision(decisionId: string): void {
    this.currentDecisionId = decisionId;
    this.stepCounter = 0;
  }

  /**
   * 记录规则评估步骤
   */
  logRuleEvaluation(detail: Record<string, unknown>): void {
    this.log({
      decisionId: this.currentDecisionId || '',
      step: this.nextStep(),
      type: 'rule',
      detail,
    });
  }

  /**
   * 记录LLM推理步骤
   */
  logLLMInference(detail: Record<string, unknown>): void {
    this.log({
      decisionId: this.currentDecisionId || '',
      step: this.nextStep(),
      type: 'llm',
      detail,
    });
  }

  /**
   * 记录融合步骤
   */
  logFusion(detail: Record<string, unknown>): void {
    this.log({
      decisionId: this.currentDecisionId || '',
      step: this.nextStep(),
      type: 'fusion',
      detail,
    });
  }

  /**
   * 记录自定义步骤
   */
  log(input: CreateDecisionLogInput): void {
    try {
      this.decisionModel.addLog(input);
      logger.debug(`Audit log: decision=${input.decisionId}, step=${input.step}, type=${input.type}`);
    } catch (err) {
      logger.warn(`Failed to write audit log: ${err}`);
    }
  }

  /**
   * 获取决策完整审计日志
   */
  getAuditLogs(decisionId: string): Array<{ step: number; type: string; detail: Record<string, unknown>; timestamp: string }> {
    return this.decisionModel.getLogs(decisionId);
  }

  /**
   * 生成决策解释
   */
  generateExplanation(decisionId: string): string {
    const logs = this.getAuditLogs(decisionId);
    if (logs.length === 0) return 'No audit logs available for this decision.';

    const parts: string[] = [`Decision ${decisionId} explanation:`];

    for (const log of logs) {
      switch (log.type) {
        case 'rule':
          parts.push(`Step ${log.step} [Rule]: Evaluated rules. Matched: ${JSON.stringify(log.detail.matched || [])}`);
          break;
        case 'llm':
          parts.push(`Step ${log.step} [LLM]: ${log.detail.reasoning || 'LLM inference performed'}. Confidence: ${log.detail.confidence || 'N/A'}`);
          break;
        case 'fusion':
          parts.push(`Step ${log.step} [Fusion]: ${log.detail.explanation || 'Results fused'}. Final confidence: ${log.detail.confidence || 'N/A'}`);
          break;
        default:
          parts.push(`Step ${log.step} [${log.type}]: ${JSON.stringify(log.detail)}`);
      }
    }

    return parts.join('\n');
  }

  /**
   * 步骤计数器递增
   */
  private nextStep(): number {
    return ++this.stepCounter;
  }
}
