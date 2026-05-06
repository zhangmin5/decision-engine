/**
 * LLM引擎测试 - Mock所有外部调用
 */
import { LLMEngine } from '../../src/core/llm-engine/llm-engine';
import { OllamaClient } from '../../src/core/llm-engine/ollama-client';
import { OpenAIClient } from '../../src/core/llm-engine/openai-client';

// Mock the config module
jest.mock('../../src/utils/config', () => ({
  config: {
    llmProvider: 'ollama',
    ollamaBaseUrl: 'http://localhost:11434',
    ollamaModel: 'test-model',
    openaiApiKey: 'test-key',
    openaiModel: 'gpt-4o-mini',
    openaiBaseUrl: 'https://api.openai.com/v1',
    llmTimeout: 5000,
    llmMaxRetries: 0,
  },
}));

// Mock logger
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

// Helper to create engine with mocked client
function createEngineWithMock(chatFn: (messages: any[]) => Promise<string>): LLMEngine {
  const engine = new LLMEngine();
  // Override getClient to return mock
  (engine as any).getClient = () => ({ chat: chatFn });
  return engine;
}

describe('LLMEngine', () => {
  test('classify returns parsed result', async () => {
    const mockResponse = JSON.stringify({
      category: 'fraud',
      confidence: 0.92,
      reasoning: 'Pattern matches known fraud signatures',
    });
    const engine = createEngineWithMock(async () => mockResponse);
    const result = await engine.classify({
      text: 'Suspicious transaction detected',
      categories: ['fraud', 'normal', 'review'],
    });
    expect(result.category).toBe('fraud');
    expect(result.confidence).toBeCloseTo(0.92);
  });

  test('assessRisk returns risk result', async () => {
    const mockResponse = JSON.stringify({
      riskLevel: 'high',
      score: 0.85,
      factors: [{ name: 'amount', impact: 'negative', weight: 0.7 }],
      reasoning: 'High amount transaction',
      confidence: 0.88,
    });
    const engine = createEngineWithMock(async () => mockResponse);
    const result = await engine.assessRisk({
      subject: 'Transaction',
      factors: { amount: 100000 },
    });
    expect(result.riskLevel).toBe('high');
    expect(result.confidence).toBeCloseTo(0.88);
  });

  test('returns fallback when LLM call fails', async () => {
    const engine = createEngineWithMock(async () => {
      throw new Error('Connection refused');
    });
    const result = await engine.classify({
      text: 'test',
      categories: ['a', 'b'],
    });
    expect(result.confidence).toBe(0);
    expect(result.category).toBe('');
  });

  test('extract returns structured result', async () => {
    const mockResponse = JSON.stringify({
      extracted: { name: 'John', age: 30 },
      confidence: 0.95,
      missing: [],
    });
    const engine = createEngineWithMock(async () => mockResponse);
    const result = await engine.extract({
      text: 'John is 30 years old',
      schema: { name: 'person name', age: 'age in years' },
    });
    expect(result.extracted.name).toBe('John');
    expect(result.missing).toHaveLength(0);
  });

  test('handles markdown-wrapped JSON responses', async () => {
    const mockResponse = '```json\n{"category": "normal", "confidence": 0.9, "reasoning": "ok"}\n```';
    const engine = createEngineWithMock(async () => mockResponse);
    const result = await engine.classify({
      text: 'test',
      categories: ['normal'],
    });
    expect(result.category).toBe('normal');
  });

  test('recommend returns scored options', async () => {
    const mockResponse = JSON.stringify({
      recommendation: 'option_b',
      scores: [
        { option: 'option_a', score: 0.6 },
        { option: 'option_b', score: 0.9 },
      ],
      reasoning: 'Option B scores higher',
      confidence: 0.85,
    });
    const engine = createEngineWithMock(async () => mockResponse);
    const result = await engine.recommend({
      subject: 'Best plan',
      options: ['option_a', 'option_b'],
      criteria: ['cost', 'speed'],
    });
    expect(result.recommendation).toBe('option_b');
    expect(result.scores).toHaveLength(2);
  });
});

describe('OllamaClient', () => {
  test('isAvailable returns false when server unreachable', async () => {
    const client = new OllamaClient('http://localhost:19999', 'test', 1000, 0);
    const available = await client.isAvailable();
    expect(available).toBe(false);
  });
});

describe('OpenAIClient', () => {
  test('isAvailable returns true when apiKey is set', async () => {
    const client = new OpenAIClient('sk-test', 'gpt-4o-mini', 'https://api.openai.com/v1', 1000, 0);
    expect(await client.isAvailable()).toBe(true);
  });

  test('isAvailable returns false when apiKey is empty', async () => {
    const client = new OpenAIClient('', 'gpt-4o-mini', 'https://api.openai.com/v1', 1000, 0);
    expect(await client.isAvailable()).toBe(false);
  });
});
