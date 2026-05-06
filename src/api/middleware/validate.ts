/**
 * Zod验证中间件
 */
import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { ValidationError } from '../../utils/errors';

/**
 * 创建请求体验证中间件
 */
export function validateBody(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const result = schema.safeParse(req.body);
      if (!result.success) {
        const details: Record<string, string> = {};
        for (const issue of result.error.issues) {
          const path = issue.path.join('.');
          details[path || 'root'] = issue.message;
        }
        throw new ValidationError('Validation failed', details);
      }
      req.body = result.data;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * 创建查询参数验证中间件
 */
export function validateQuery(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const result = schema.safeParse(req.query);
      if (!result.success) {
        const details: Record<string, string> = {};
        for (const issue of result.error.issues) {
          const path = issue.path.join('.');
          details[path || 'root'] = issue.message;
        }
        throw new ValidationError('Query validation failed', details);
      }
      req.query = result.data as any;
      next();
    } catch (err) {
      next(err);
    }
  };
}
