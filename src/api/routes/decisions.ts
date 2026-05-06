/**
 * 决策执行路由
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getDatabase } from '../../models/database';
import { RuleModel } from '../../models/rule-model';
import { DecisionModel } from '../../models/decision-model';
import { DecisionOrchestrator } from '../../core/decision-api/orchestrator';
import { AuditTrail } from '../../core/decision-api/audit-trail';
import { validateBody } from '../middleware/validate';

const router = Router();

const executeSchema = z.object({
  input: z.record(z.unknown()),
  strategy: z.enum(['rule-first', 'llm-first', 'parallel', 'sequential']).optional(),
  rules: z.array(z.string()).optional(),
  options: z.record(z.unknown()).optional(),
});

const batchSchema = z.object({
  items: z.array(z.object({
    input: z.record(z.unknown()),
    strategy: z.enum(['rule-first', 'llm-first', 'parallel', 'sequential']).optional(),
  })).min(1).max(100),
});

function getOrchestrator(): DecisionOrchestrator {
  const db = getDatabase();
  return new DecisionOrchestrator(new RuleModel(db), new DecisionModel(db));
}

/**
 * POST /api/decisions/execute - 执行决策
 */
router.post('/execute', validateBody(executeSchema), async (req: Request, res: Response) => {
  const orchestrator = getOrchestrator();
  const result = await orchestrator.execute(req.body);
  res.json({ success: true, data: result });
});

/**
 * POST /api/decisions/batch - 批量决策
 */
router.post('/batch', validateBody(batchSchema), async (req: Request, res: Response) => {
  const orchestrator = getOrchestrator();
  const results = [];
  for (const item of req.body.items) {
    try {
      const result = await orchestrator.execute(item);
      results.push({ success: true, data: result });
    } catch (err: any) {
      results.push({ success: false, error: err.message });
    }
  }
  res.json({ success: true, data: results });
});

/**
 * GET /api/decisions/:id - 决策详情
 */
router.get('/:id', (req: Request, res: Response) => {
  const db = getDatabase();
  const model = new DecisionModel(db);
  const decision = model.getById(req.params.id);
  res.json({ success: true, data: decision });
});

/**
 * GET /api/decisions/:id/explain - 决策解释
 */
router.get('/:id/explain', (req: Request, res: Response) => {
  const db = getDatabase();
  const decisionModel = new DecisionModel(db);
  const ruleModel = new RuleModel(db);
  const auditTrail = new AuditTrail(decisionModel);
  const explanation = auditTrail.generateExplanation(req.params.id);
  res.json({ success: true, data: { explanation } });
});

export default router;
