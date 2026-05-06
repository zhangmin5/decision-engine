/**
 * 规则CRUD路由
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getDatabase } from '../../models/database';
import { RuleModel, CreateRuleInput } from '../../models/rule-model';
import { RuleEngine } from '../../core/rule-engine/rule-engine';
import { validateRuleData } from '../../core/rule-engine/rule-serializer';
import { validateBody } from '../middleware/validate';

const router = Router();

function getRuleModel(): RuleModel {
  return new RuleModel(getDatabase());
}

/** 创建规则Schema */
const createRuleSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  priority: z.number().min(0).max(100).optional(),
  conditions: z.array(z.object({
    field: z.string().min(1),
    operator: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in', 'contains', 'regex', 'between']),
    value: z.unknown(),
  })).min(1),
  actions: z.array(z.object({
    type: z.enum(['set_value', 'send_alert', 'call_api', 'route_to_human', 'approve', 'reject', 'flag']),
    params: z.record(z.unknown()),
  })).min(1),
  enabled: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  groupId: z.string().optional(),
});

/** 更新规则Schema */
const updateRuleSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  priority: z.number().min(0).max(100).optional(),
  conditions: z.array(z.object({
    field: z.string().min(1),
    operator: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in', 'contains', 'regex', 'between']),
    value: z.unknown(),
  })).min(1).optional(),
  actions: z.array(z.object({
    type: z.enum(['set_value', 'send_alert', 'call_api', 'route_to_human', 'approve', 'reject', 'flag']),
    params: z.record(z.unknown()),
  })).min(1).optional(),
  enabled: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  groupId: z.string().optional(),
});

/**
 * POST /api/rules - 创建规则
 */
router.post('/', validateBody(createRuleSchema), (req: Request, res: Response) => {
  const model = getRuleModel();
  const rule = model.create(req.body as CreateRuleInput);
  res.status(201).json({ success: true, data: rule });
});

/**
 * GET /api/rules - 列表
 */
router.get('/', (req: Request, res: Response) => {
  const model = getRuleModel();
  const { enabled, groupId, tag } = req.query;
  const rules = model.list({
    enabled: enabled === 'true' ? true : enabled === 'false' ? false : undefined,
    groupId: groupId as string | undefined,
    tag: tag as string | undefined,
  });
  res.json({ success: true, data: rules, total: rules.length });
});

/**
 * GET /api/rules/:id - 详情
 */
router.get('/:id', (req: Request, res: Response) => {
  const model = getRuleModel();
  const rule = model.getById(req.params.id);
  res.json({ success: true, data: rule });
});

/**
 * PUT /api/rules/:id - 更新
 */
router.put('/:id', validateBody(updateRuleSchema), (req: Request, res: Response) => {
  const model = getRuleModel();
  const rule = model.update(req.params.id, req.body);
  res.json({ success: true, data: rule });
});

/**
 * DELETE /api/rules/:id - 删除
 */
router.delete('/:id', (req: Request, res: Response) => {
  const model = getRuleModel();
  model.delete(req.params.id);
  res.json({ success: true, message: 'Rule deleted' });
});

/**
 * POST /api/rules/test - 测试规则（dry run）
 */
router.post('/test', (req: Request, res: Response) => {
  const { rule, context } = req.body;
  if (!rule || !context) {
    res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: 'rule and context are required' } });
    return;
  }
  const engine = new RuleEngine();
  engine.loadRules([rule]);
  const result = engine.evaluate(context);
  res.json({ success: true, data: result });
});

/**
 * POST /api/rules/import - 导入JSON规则
 */
router.post('/import', (req: Request, res: Response) => {
  const { rules } = req.body;
  if (!Array.isArray(rules)) {
    res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: 'rules array is required' } });
    return;
  }
  const model = getRuleModel();
  const results: Array<{ index: number; success: boolean; rule?: any; error?: string }> = [];
  for (let i = 0; i < rules.length; i++) {
    const errors = validateRuleData(rules[i]);
    if (errors.length > 0) {
      results.push({ index: i, success: false, error: errors.join('; ') });
    } else {
      try {
        const created = model.create(rules[i] as CreateRuleInput);
        results.push({ index: i, success: true, rule: created });
      } catch (err: any) {
        results.push({ index: i, success: false, error: err.message });
      }
    }
  }
  const imported = results.filter(r => r.success).length;
  res.status(201).json({ success: true, data: { results, imported, total: rules.length } });
});

/**
 * POST /api/admin/rules/conflicts - 检测冲突
 */
router.post('/conflicts', (req: Request, res: Response) => {
  const model = getRuleModel();
  const rules = model.list();
  const engine = new RuleEngine();
  const conflicts = engine.detectConflicts(rules);
  res.json({ success: true, data: conflicts, total: conflicts.length });
});

export default router;
