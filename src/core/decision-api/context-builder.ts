/**
 * 决策上下文构建器
 * 从输入数据构建标准化决策上下文
 */

/** 决策请求 */
export interface DecisionRequest {
  input: Record<string, unknown>;
  strategy?: 'rule-first' | 'llm-first' | 'parallel' | 'sequential';
  rules?: string[];
  options?: Record<string, unknown>;
}

/** 决策上下文 */
export interface DecisionContext {
  input: Record<string, unknown>;
  metadata: {
    requestId: string;
    timestamp: string;
    strategy: string;
  };
  enriched: Record<string, unknown>;
}

/**
 * 构建标准化决策上下文
 * @param request - 决策请求
 * @returns 标准化的决策上下文
 */
export function buildContext(request: DecisionRequest): DecisionContext {
  return {
    input: request.input,
    metadata: {
      requestId: generateRequestId(),
      timestamp: new Date().toISOString(),
      strategy: request.strategy || 'rule-first',
    },
    enriched: {},
  };
}

/**
 * 生成请求ID
 */
function generateRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

/**
 * 增强上下文 - 添加派生字段
 * @param context - 原始上下文
 * @returns 增强后的上下文
 */
export function enrichContext(context: DecisionContext): DecisionContext {
  const input = context.input;
  const enriched: Record<string, unknown> = {};

  // 自动添加时间相关字段
  if (input.timestamp || input.date) {
    const date = new Date((input.timestamp || input.date) as string);
    enriched.hourOfDay = date.getHours();
    enriched.dayOfWeek = date.getDay();
    enriched.isWeekend = date.getDay() === 0 || date.getDay() === 6;
  }

  return { ...context, enriched: { ...context.enriched, ...enriched } };
}
