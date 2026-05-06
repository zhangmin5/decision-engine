/**
 * 认证中间件
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../utils/errors';

const API_KEY = process.env.API_KEY || '';

/**
 * API Key认证中间件
 */
export function authMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (!API_KEY) {
    // 未配置API Key时跳过认证
    return next();
  }

  const key = req.headers['x-api-key'] as string;
  if (key !== API_KEY) {
    throw new AppError('Unauthorized: Invalid API key', 401, 'UNAUTHORIZED');
  }
  next();
}
