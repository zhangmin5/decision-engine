/**
 * API集成测试
 */
import request from 'supertest';
import { app } from '../../src/index';
import { getDatabase, closeDatabase } from '../../src/models/database';
import fs from 'fs';
import path from 'path';

// Mock config to avoid env dependency
jest.mock('../../src/utils/config', () => ({
  config: {
    port: 0, // Don't actually listen
    nodeEnv: 'test',
    logLevel: 'error',
    dbPath: ':memory:',
    llmProvider: 'ollama',
    ollamaBaseUrl: 'http://localhost:11434',
    ollamaModel: 'test',
    openaiApiKey: '',
    openaiModel: 'gpt-4o-mini',
    openaiBaseUrl: 'https://api.openai.com/v1',
    llmTimeout: 1000,
    llmMaxRetries: 0,
    defaultStrategy: 'rule-first',
    ruleVetoThreshold: 90,
  },
}));

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

// Mock the server.listen to prevent actual binding
jest.mock('../../src/index', () => {
  const original = jest.requireActual('../../src/index');
  return { app: original.app, server: null };
});

describe('Rules API', () => {
  let createdRuleId: string;

  test('POST /api/rules - creates a rule', async () => {
    const res = await request(app)
      .post('/api/rules')
      .send({
        name: 'Test Rule',
        description: 'API test',
        priority: 50,
        conditions: [{ field: 'amount', operator: 'gt', value: 100 }],
        actions: [{ type: 'approve', params: { reason: 'test' } }],
        enabled: true,
        tags: ['test'],
        groupId: 'api-test',
      });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Test Rule');
    createdRuleId = res.body.data.id;
  });

  test('GET /api/rules - lists rules', async () => {
    const res = await request(app).get('/api/rules');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.total).toBeGreaterThan(0);
  });

  test('GET /api/rules/:id - gets rule detail', async () => {
    const res = await request(app).get(`/api/rules/${createdRuleId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(createdRuleId);
  });

  test('PUT /api/rules/:id - updates rule', async () => {
    const res = await request(app)
      .put(`/api/rules/${createdRuleId}`)
      .send({ name: 'Updated Rule', priority: 75 });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Updated Rule');
    expect(res.body.data.priority).toBe(75);
  });

  test('DELETE /api/rules/:id - deletes rule', async () => {
    const res = await request(app).delete(`/api/rules/${createdRuleId}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('GET /api/rules/:id - returns 404 for missing', async () => {
    const res = await request(app).get('/api/rules/nonexistent');
    expect(res.status).toBe(404);
  });

  test('POST /api/rules/test - tests a rule', async () => {
    const res = await request(app)
      .post('/api/rules/test')
      .send({
        rule: {
          id: 'test', name: 'Test', description: '', priority: 50,
          conditions: [{ field: 'amount', operator: 'gt', value: 100 }],
          actions: [{ type: 'approve', params: {} }],
          enabled: true, version: 1, tags: [], groupId: '', createdAt: '', updatedAt: '',
        },
        context: { amount: 200 },
      });
    expect(res.status).toBe(200);
    expect(res.body.data.matched.length).toBe(1);
  });

  test('POST /api/rules/import - imports rules', async () => {
    const res = await request(app)
      .post('/api/rules/import')
      .send({
        rules: [
          {
            name: 'Imported Rule 1',
            conditions: [{ field: 'x', operator: 'gt', value: 0 }],
            actions: [{ type: 'flag', params: {} }],
          },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.imported).toBe(1);
  });

  test('POST /api/admin/rules/conflicts - detects conflicts', async () => {
    const res = await request(app).post('/api/admin/rules/conflicts');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});

describe('Stats API', () => {
  test('GET /api/stats/overview - returns stats', async () => {
    const res = await request(app).get('/api/stats/overview');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('rules');
    expect(res.body.data).toHaveProperty('decisions');
  });
});

describe('Error handling', () => {
  test('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/unknown');
    expect(res.status).toBe(404);
  });

  test('POST /api/rules - validates input', async () => {
    const res = await request(app)
      .post('/api/rules')
      .send({ name: '' }); // Missing required fields
    expect(res.status).toBe(400);
  });
});
