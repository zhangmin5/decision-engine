/**
 * 流程管理路由
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getDatabase } from '../../models/database';
import { RuleModel } from '../../models/rule-model';
import { DecisionModel } from '../../models/decision-model';
import { FlowEngine, Flow, FlowStep } from '../../core/decision-api/flow-engine';
import { DecisionOrchestrator } from '../../core/decision-api/orchestrator';
import { validateBody } from '../middleware/validate';

const router = Router();

const createFlowSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  steps: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: z.enum(['rule_eval', 'llm_infer', 'condition_branch', 'parallel', 'fusion', 'transform']),
    config: z.record(z.unknown()),
    next: z.array(z.string()).optional(),
    condition: z.string().optional(),
  })).min(1),
});

const executeFlowSchema = z.object({
  input: z.record(z.unknown()),
});

// 内存中存储流程定义（简单实现）
const flows: Map<string, Flow> = new Map();

/**
 * POST /api/flows - 创建流程
 */
router.post('/', validateBody(createFlowSchema), (req: Request, res: Response) => {
  const { name, description, steps } = req.body;
  const flowId = `flow_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const flow: Flow = {
    id: flowId,
    name,
    description: description || '',
    steps,
  };
  flows.set(flowId, flow);
  res.status(201).json({ success: true, data: flow });
});

/**
 * GET /api/flows - 列表
 */
router.get('/', (_req: Request, res: Response) => {
  const list = Array.from(flows.values());
  res.json({ success: true, data: list, total: list.length });
});

/**
 * POST /api/flows/:id/execute - 执行流程
 */
router.post('/:id/execute', validateBody(executeFlowSchema), async (req: Request, res: Response) => {
  const flow = flows.get(req.params.id);
  if (!flow) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `Flow '${req.params.id}' not found` } });
    return;
  }

  const db = getDatabase();
  const orchestrator = new DecisionOrchestrator(new RuleModel(db), new DecisionModel(db));
  const engine = new FlowEngine();

  const result = await engine.execute(flow, req.body.input, async (step, context) => {
    switch (step.type) {
      case 'rule_eval': {
        const decision = await orchestrator.execute({ input: context.input, strategy: 'rule-first' });
        return { stepId: step.id, output: decision.output, status: 'success' as const };
      }
      case 'llm_infer': {
        const decision = await orchestrator.execute({ input: context.input, strategy: 'llm-first' });
        return { stepId: step.id, output: decision.output, status: 'success' as const };
      }
      case 'transform': {
        const mapping = step.config.mapping as Record<string, string> || {};
        const output: Record<string, unknown> = {};
        for (const [key, path] of Object.entries(mapping)) {
          const val = context.input[path] ?? context.stepOutputs.get(path.split('.')[0]);
          output[key] = val;
        }
        return { stepId: step.id, output, status: 'success' as const };
      }
      default:
        return { stepId: step.id, output: {}, status: 'success' as const };
    }
  });

  res.json({ success: true, data: result });
});

export default router;
