/**
 * LLM推理引擎
 * 支持Ollama本地模型和OpenAI API
 */
import { OllamaClient } from './ollama-client';
import { OpenAIClient } from './openai-client';
import {
  buildClassifyPrompt,
  buildRiskPrompt,
  buildExtractPrompt,
  buildRecommendPrompt,
  buildInferPrompt,
  buildStructuredPrompt,
  ClassifyInput,
  RiskInput,
  ExtractInput,
  RecommendInput,
} from './prompt-builder';
import { config } from '../../utils/config';
import { logger } from '../../utils/logger';
import { DecisionContext } from '../rule-engine/rule-engine';

/** 分类结果 */
export interface ClassifyResult {
  category: string;
  confidence: number;
  reasoning: string;
}

/** 风险评估结果 */
export interface RiskResult {
  riskLevel: string;
  score: number;
  factors: Array<{ name: string; impact: string; weight: number }>;
  reasoning: string;
  confidence: number;
}

/** 提取结果 */
export interface ExtractResult {
  extracted: Record<string, unknown>;
  confidence: number;
  missing: string[];
}

/** 推荐结果 */
export interface RecommendResult {
  recommendation: string;
  scores: Array<{ option: string; score: number }>;
  reasoning: string;
  confidence: number;
}

/** 通用推理结果 */
export interface InferResult {
  [key: string]: unknown;
  confidence: number;
}

/** 默认推理结果 */
const DEFAULT_RESULT: InferResult = { confidence: 0, error: 'LLM unavailable' };

/**
 * LLM推理引擎类
 */
export class LLMEngine {
  private ollamaClient: OllamaClient;
  private openaiClient: OpenAIClient;
  private provider: 'ollama' | 'openai';

  constructor() {
    this.provider = config.llmProvider;
    this.ollamaClient = new OllamaClient(
      config.ollamaBaseUrl,
      config.ollamaModel,
      config.llmTimeout,
      config.llmMaxRetries
    );
    this.openaiClient = new OpenAIClient(
      config.openaiApiKey,
      config.openaiModel,
      config.openaiBaseUrl,
      config.llmTimeout,
      config.llmMaxRetries
    );
  }

  /**
   * 获取聊天客户端
   */
  private getClient(): { chat: (messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>) => Promise<string> } {
    return this.provider === 'openai' ? this.openaiClient : this.ollamaClient;
  }

  /**
   * 安全调用LLM，失败时返回默认结果
   */
  private async safeCall(prompt: string): Promise<string> {
    try {
      const client = this.getClient();
      const content = await client.chat([
        { role: 'system', content: 'You are a decision engine. Always respond with valid JSON.' },
        { role: 'user', content: prompt },
      ]);
      return content;
    } catch (err) {
      logger.warn(`LLM call failed: ${err instanceof Error ? err.message : String(err)}`);
      return '';
    }
  }

  /**
   * 解析LLM JSON响应
   */
  private parseResponse<T>(content: string, fallback: T): T {
    if (!content) return fallback;
    try {
      // 尝试提取JSON（可能被markdown代码块包裹）
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      const jsonStr = jsonMatch ? jsonMatch[1] : content;
      return JSON.parse(jsonStr.trim()) as T;
    } catch {
      logger.warn('Failed to parse LLM JSON response');
      return fallback;
    }
  }

  /**
   * 分类推理
   */
  async classify(input: ClassifyInput): Promise<ClassifyResult> {
    const prompt = buildClassifyPrompt(input);
    const content = await this.safeCall(prompt);
    return this.parseResponse<ClassifyResult>(content, {
      category: '',
      confidence: 0,
      reasoning: 'LLM unavailable',
    });
  }

  /**
   * 风险评估
   */
  async assessRisk(input: RiskInput): Promise<RiskResult> {
    const prompt = buildRiskPrompt(input);
    const content = await this.safeCall(prompt);
    return this.parseResponse<RiskResult>(content, {
      riskLevel: 'unknown',
      score: 0,
      factors: [],
      reasoning: 'LLM unavailable',
      confidence: 0,
    });
  }

  /**
   * 信息提取
   */
  async extract(input: ExtractInput): Promise<ExtractResult> {
    const prompt = buildExtractPrompt(input);
    const content = await this.safeCall(prompt);
    return this.parseResponse<ExtractResult>(content, {
      extracted: {},
      confidence: 0,
      missing: Object.keys(input.schema),
    });
  }

  /**
   * 推荐
   */
  async recommend(input: RecommendInput): Promise<RecommendResult> {
    const prompt = buildRecommendPrompt(input);
    const content = await this.safeCall(prompt);
    return this.parseResponse<RecommendResult>(content, {
      recommendation: '',
      scores: [],
      reasoning: 'LLM unavailable',
      confidence: 0,
    });
  }

  /**
   * 通用推理
   */
  async infer(prompt: string, context: DecisionContext): Promise<InferResult> {
    const fullPrompt = buildInferPrompt(prompt, context);
    const content = await this.safeCall(fullPrompt);
    return this.parseResponse<InferResult>(content, DEFAULT_RESULT);
  }

  /**
   * 结构化输出
   */
  async structuredInfer<T>(prompt: string, schema: object): Promise<T> {
    const fullPrompt = buildStructuredPrompt<T>(prompt, schema);
    const content = await this.safeCall(fullPrompt);
    return this.parseResponse<T>(content, {} as T);
  }
}
