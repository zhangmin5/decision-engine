/**
 * 通用工具函数
 */
import { v4 as uuidv4 } from 'uuid';

/**
 * 生成唯一ID
 * @returns UUID v4 字符串
 */
export function generateId(): string {
  return uuidv4();
}

/**
 * 安全获取嵌套对象属性值
 * @param obj - 目标对象
 * @param path - 属性路径，如 "customer.profile.age"
 * @param defaultValue - 找不到时的默认值
 * @returns 属性值或默认值
 */
export function deepGet(obj: Record<string, unknown>, path: string, defaultValue: unknown = undefined): unknown {
  if (!obj || typeof obj !== 'object') return defaultValue;
  const keys = path.split('.');
  let current: unknown = obj;
  for (const key of keys) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return defaultValue;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current !== undefined ? current : defaultValue;
}

/**
 * 安全设置嵌套对象属性值
 * @param obj - 目标对象
 * @param path - 属性路径
 * @param value - 要设置的值
 */
export function deepSet(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let current: Record<string, unknown> = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (!(key in current) || typeof current[key] !== 'object' || current[key] === null) {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  current[keys[keys.length - 1]] = value;
}

/**
 * 安全的JSON解析
 * @param str - JSON字符串
 * @param defaultValue - 解析失败时的默认值
 * @returns 解析结果或默认值
 */
export function safeJsonParse<T>(str: string, defaultValue: T): T {
  try {
    return JSON.parse(str) as T;
  } catch {
    return defaultValue;
  }
}

/**
 * 计时器工具 - 测量函数执行时间
 * @param fn - 要执行的异步函数
 * @returns 包含结果和耗时的对象
 */
export async function measureTime<T>(fn: () => Promise<T>): Promise<{ result: T; durationMs: number }> {
  const start = Date.now();
  const result = await fn();
  const durationMs = Date.now() - start;
  return { result, durationMs };
}

/**
 * 重试执行函数
 * @param fn - 要执行的异步函数
 * @param maxRetries - 最大重试次数
 * @param delayMs - 重试间隔(ms)
 * @returns 函数执行结果
 */
export async function retry<T>(fn: () => Promise<T>, maxRetries: number = 1, delayMs: number = 100): Promise<T> {
  let lastError: Error | undefined;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (i < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}
