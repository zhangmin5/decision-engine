/**
 * 环境变量配置
 * 集中管理所有配置项
 */
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
import { logger } from './logger';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const configSchema = z.object({
  port: z.coerce.number().default(3000),
  nodeEnv: z.string().default('development'),
  logLevel: z.string().default('info'),

  // Database
  dbPath: z.string().default('./data/decision.db'),

  // LLM
  llmProvider: z.enum(['ollama', 'openai']).default('ollama'),
  ollamaBaseUrl: z.string().default('http://localhost:11434'),
  ollamaModel: z.string().default('qwen2.5:7b'),
  openaiApiKey: z.string().default(''),
  openaiModel: z.string().default('gpt-4o-mini'),
  openaiBaseUrl: z.string().default('https://api.openai.com/v1'),
  llmTimeout: z.coerce.number().default(5000),
  llmMaxRetries: z.coerce.number().default(1),

  // Decision
  defaultStrategy: z.enum(['rule-first', 'llm-first', 'parallel', 'sequential']).default('rule-first'),
  ruleVetoThreshold: z.coerce.number().default(90),
});

export type Config = z.infer<typeof configSchema>;

/** 解析并导出配置 */
function loadConfig(): Config {
  const raw = {
    port: process.env.PORT,
    nodeEnv: process.env.NODE_ENV,
    logLevel: process.env.LOG_LEVEL,
    dbPath: process.env.DB_PATH,
    llmProvider: process.env.LLM_PROVIDER,
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL,
    ollamaModel: process.env.OLLAMA_MODEL,
    openaiApiKey: process.env.OPENAI_API_KEY,
    openaiModel: process.env.OPENAI_MODEL,
    openaiBaseUrl: process.env.OPENAI_BASE_URL,
    llmTimeout: process.env.LLM_TIMEOUT,
    llmMaxRetries: process.env.LLM_MAX_RETRIES,
    defaultStrategy: process.env.DEFAULT_STRATEGY,
    ruleVetoThreshold: process.env.RULE_VETO_THRESHOLD,
  };

  const result = configSchema.safeParse(raw);
  if (!result.success) {
    logger.warn('Config validation warning, using defaults', { errors: result.error.flatten() });
    return configSchema.parse({});
  }
  return result.data;
}

export const config = loadConfig();
