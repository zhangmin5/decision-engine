/**
 * 统计路由
 */
import { Router, Request, Response } from 'express';
import { getDatabase } from '../../models/database';
import { RuleModel } from '../../models/rule-model';
import { DecisionModel } from '../../models/decision-model';

const router = Router();

/**
 * GET /api/stats/overview - 总览
 */
router.get('/overview', (_req: Request, res: Response) => {
  const db = getDatabase();
  const ruleModel = new RuleModel(db);
  const decisionModel = new DecisionModel(db);

  const allRules = ruleModel.list();
  const enabledRules = allRules.filter(r => r.enabled);
  const decisionStats = decisionModel.getStats();

  res.json({
    success: true,
    data: {
      rules: {
        total: allRules.length,
        enabled: enabledRules.length,
        disabled: allRules.length - enabledRules.length,
      },
      decisions: decisionStats,
    },
  });
});

export default router;
