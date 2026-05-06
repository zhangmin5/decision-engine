# CLAUDE.md - 业务决策引擎 (Decision Engine)

## 项目概述
结合规则引擎和LLM的混合业务决策引擎。规则引擎处理确定性逻辑（风控规则、合规检查、业务流程），LLM处理模糊推理（语义理解、风险评估、异常检测）。两者协同工作，实现智能决策。

## 系统架构
```
┌──────────────────────────────────────────────────┐
│                 API Gateway (Express)             │
├──────────────────────────────────────────────────┤
│              决策编排器 (Decision Orchestrator)     │
│  ┌────────────┐  ┌────────────┐  ┌─────────────┐│
│  │ 规则引擎    │  │ LLM推理引擎 │  │ 混合决策器   ││
│  │ Rule Engine │  │ LLM Engine │  │ Hybrid Dec. ││
│  └────────────┘  └────────────┘  └─────────────┘│
├──────────────────────────────────────────────────┤
│  ┌────────────┐  ┌────────────┐  ┌─────────────┐│
│  │ 规则存储    │  │ 决策上下文  │  │ 执行记录     ││
│  │ Rule Store │  │ Context    │  │ Audit Trail ││
│  └────────────┘  └────────────┘  └─────────────┘│
└──────────────────────────────────────────────────┘
```

## 核心设计

### 决策流程
```
输入请求 → 上下文构建 → 规则预筛 → LLM推理 → 决策融合 → 输出结果
                                                        ↓
                                                    审计日志
```

### 规则引擎 (Rule Engine)
- 支持条件规则（IF-THEN）
- 支持决策表（Decision Table）
- 支持规则组（Rule Group）和优先级
- 规则冲突检测
- 支持的自然语言规则定义（通过LLM解析）
- 规则版本管理

规则格式:
```typescript
interface Rule {
  id: string;
  name: string;
  description: string;
  priority: number; // 1-100, 越高越优先
  conditions: Condition[]; // AND关系
  actions: Action[];
  enabled: boolean;
  version: number;
  tags: string[];
}

interface Condition {
  field: string;        // 如 "customer.age", "order.amount"
  operator: 'eq'|'neq'|'gt'|'gte'|'lt'|'lte'|'in'|'not_in'|'contains'|'regex'|'between';
  value: any;
}

interface Action {
  type: 'set_value'|'send_alert'|'call_api'|'route_to_human'|'approve'|'reject'|'flag';
  params: Record<string, any>;
}
```

### LLM推理引擎 (LLM Engine)
- 调用Ollama本地Qwen模型或OpenAI API
- 支持多种推理模式：
  - 分类（风险等级、客户类型）
  - 评估（信用评分、风险概率）
  - 提取（从文本提取结构化信息）
  - 推荐（产品推荐、方案选择）
- 结构化输出（JSON Schema约束）
- 置信度评分
- 多模型fallback

### 决策编排 (Decision Orchestrator)
- 决策流程定义（DAG工作流）
- 规则引擎→LLM的协同策略：
  1. 规则优先：规则命中→直接返回；未命中→LLM推理
  2. LLM优先：LLM推理→规则验证
  3. 并行：规则+LLM同时执行→融合结果
  4. 串联：规则筛选→LLM在子集上深度推理
- 决策结果融合算法（加权投票、置信度合并）
- 超时和降级策略

### 审计追踪 (Audit Trail)
- 每次决策完整记录
- 规则命中路径
- LLM推理过程
- 决策耗时
- 支持决策回放和解释

## 技术栈
- TypeScript + Express
- SQLite (better-sqlite3)
- Ollama (Qwen本地模型) / OpenAI API
- Jest测试

## API设计
```
# 规则管理
POST   /api/rules                  # 创建规则
GET    /api/rules                  # 规则列表
GET    /api/rules/:id              # 规则详情
PUT    /api/rules/:id              # 更新规则
DELETE /api/rules/:id              # 删除规则
POST   /api/rules/test            # 测试规则（dry run）
POST   /api/rules/import          # 导入规则（JSON/自然语言）

# 决策执行
POST   /api/decisions/execute      # 执行决策
POST   /api/decisions/batch        # 批量决策
GET    /api/decisions/:id          # 决策详情（含审计）
GET    /api/decisions/:id/explain  # 决策解释

# 决策流程
POST   /api/flows                  # 创建决策流程
GET    /api/flows                  # 流程列表
POST   /api/flows/:id/execute      # 执行流程

# 统计分析
GET    /api/stats/overview         # 总览统计
GET    /api/stats/rules            # 规则命中率
GET    /api/stats/performance      # 性能指标

# 管理API
POST   /api/admin/rules/validate   # 验证规则集一致性
POST   /api/admin/rules/conflicts  # 检测规则冲突
```

## 数据库模型
- rules: 规则定义
- rule_versions: 规则版本历史
- decisions: 决策记录
- decision_logs: 决策审计日志
- flows: 决策流程定义

## 编码规范
- TDD, Zod验证, AppError统一错误, winston日志
- 禁止any, 每个函数JSDoc注释
- 规则引擎必须高性能（支持1000+规则，<10ms评估）
- LLM调用必须有超时和fallback
