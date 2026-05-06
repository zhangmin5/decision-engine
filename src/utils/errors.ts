/**
 * 自定义错误类型定义
 * 提供统一的错误处理体系
 */

/** 应用基础错误 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode: number = 500, code: string = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

/** 资源未找到错误 */
export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    const message = id ? `${resource} with id '${id}' not found` : `${resource} not found`;
    super(message, 404, 'NOT_FOUND');
    this.name = 'NotFoundError';
    Object.setPrototypeOf(this, NotFoundError.prototype);
  }
}

/** 验证错误 */
export class ValidationError extends AppError {
  public readonly details: Record<string, string>;

  constructor(message: string, details: Record<string, string> = {}) {
    super(message, 400, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
    this.details = details;
    Object.setPrototypeOf(this, ValidationError.prototype);
  }
}

/** 决策错误 */
export class DecisionError extends AppError {
  public readonly decisionId?: string;

  constructor(message: string, decisionId?: string) {
    super(message, 500, 'DECISION_ERROR');
    this.name = 'DecisionError';
    this.decisionId = decisionId;
    Object.setPrototypeOf(this, DecisionError.prototype);
  }
}

/** 规则冲突错误 */
export class RuleConflictError extends AppError {
  public readonly conflicts: Array<{ ruleA: string; ruleB: string; reason: string }>;

  constructor(conflicts: Array<{ ruleA: string; ruleB: string; reason: string }>) {
    super(`Detected ${conflicts.length} rule conflict(s)`, 409, 'RULE_CONFLICT');
    this.name = 'RuleConflictError';
    this.conflicts = conflicts;
    Object.setPrototypeOf(this, RuleConflictError.prototype);
  }
}
