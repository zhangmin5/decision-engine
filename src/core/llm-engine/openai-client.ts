/**
 * OpenAI API客户端
 */
import { logger } from '../../utils/logger';
import { retry } from '../../utils/helpers';

/** OpenAI聊天消息 */
interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** OpenAI响应格式 */
interface OpenAIResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message: string };
}

/**
 * OpenAI API客户端类
 */
export class OpenAIClient {
  private apiKey: string;
  private model: string;
  private baseUrl: string;
  private timeout: number;
  private maxRetries: number;

  constructor(apiKey: string, model: string, baseUrl: string, timeout: number = 5000, maxRetries: number = 1) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl;
    this.timeout = timeout;
    this.maxRetries = maxRetries;
  }

  /**
   * 发送聊天请求
   * @param messages - 消息列表
   * @returns 模型回复内容
   */
  async chat(messages: OpenAIMessage[]): Promise<string> {
    return retry(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);

      try {
        const response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            messages,
            temperature: 0.1,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`OpenAI API error: ${response.status}`);
        }

        const data = await response.json() as OpenAIResponse;
        if (data.error) {
          throw new Error(`OpenAI error: ${data.error.message}`);
        }

        return data.choices?.[0]?.message?.content || '';
      } finally {
        clearTimeout(timer);
      }
    }, this.maxRetries, 200);
  }

  /**
   * 检查OpenAI服务是否可用
   */
  async isAvailable(): Promise<boolean> {
    return this.apiKey.length > 0;
  }
}
