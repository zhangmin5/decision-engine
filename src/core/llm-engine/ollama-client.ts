/**
 * Ollama API客户端
 */
import { logger } from '../../utils/logger';
import { retry } from '../../utils/helpers';

/** Ollama聊天消息 */
interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Ollama响应 */
interface OllamaResponse {
  message?: { content: string };
  error?: string;
}

/**
 * Ollama API客户端类
 */
export class OllamaClient {
  private baseUrl: string;
  private model: string;
  private timeout: number;
  private maxRetries: number;

  constructor(baseUrl: string, model: string, timeout: number = 5000, maxRetries: number = 1) {
    this.baseUrl = baseUrl;
    this.model = model;
    this.timeout = timeout;
    this.maxRetries = maxRetries;
  }

  /**
   * 发送聊天请求
   * @param messages - 消息列表
   * @returns 模型回复内容
   */
  async chat(messages: OllamaMessage[]): Promise<string> {
    return retry(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);

      try {
        const response = await fetch(`${this.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this.model,
            messages,
            stream: false,
            options: { temperature: 0.1 },
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Ollama API error: ${response.status}`);
        }

        const data = await response.json() as OllamaResponse;
        if (data.error) {
          throw new Error(`Ollama error: ${data.error}`);
        }

        return data.message?.content || '';
      } finally {
        clearTimeout(timer);
      }
    }, this.maxRetries, 200);
  }

  /**
   * 检查Ollama服务是否可用
   */
  async isAvailable(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const response = await fetch(`${this.baseUrl}/api/tags`, { signal: controller.signal });
        return response.ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return false;
    }
  }
}
