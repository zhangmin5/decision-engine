/**
 * Prompt构建器 - 根据推理类型构造不同prompt
 */

/** 分类输入 */
export interface ClassifyInput {
  text: string;
  categories: string[];
  context?: Record<string, unknown>;
}

/** 风险评估输入 */
export interface RiskInput {
  subject: string;
  factors: Record<string, unknown>;
  context?: Record<string, unknown>;
}

/** 信息提取输入 */
export interface ExtractInput {
  text: string;
  schema: Record<string, string>;
  context?: Record<string, unknown>;
}

/** 推荐输入 */
export interface RecommendInput {
  subject: string;
  options: string[];
  criteria: string[];
  context?: Record<string, unknown>;
}

/**
 * 构建分类prompt
 */
export function buildClassifyPrompt(input: ClassifyInput): string {
  return `You are a classification engine. Classify the following text into one of these categories: ${input.categories.join(', ')}.

Text: "${input.text}"
${input.context ? `Additional context: ${JSON.stringify(input.context)}` : ''}

Respond with a JSON object:
{
  "category": "<one of: ${input.categories.join(', ')}>",
  "confidence": <0.0-1.0>,
  "reasoning": "<brief explanation>"
}`;
}

/**
 * 构建风险评估prompt
 */
export function buildRiskPrompt(input: RiskInput): string {
  return `You are a risk assessment engine. Evaluate the risk level for the following subject.

Subject: "${input.subject}"
Risk factors: ${JSON.stringify(input.factors)}
${input.context ? `Additional context: ${JSON.stringify(input.context)}` : ''}

Respond with a JSON object:
{
  "riskLevel": "<low|medium|high|critical>",
  "score": <0.0-1.0>,
  "factors": [{"name": "<factor>", "impact": "<positive|negative|neutral>", "weight": <0.0-1.0>}],
  "reasoning": "<brief explanation>",
  "confidence": <0.0-1.0>
}`;
}

/**
 * 构建信息提取prompt
 */
export function buildExtractPrompt(input: ExtractInput): string {
  const schemaDesc = Object.entries(input.schema).map(([k, v]) => `  "${k}": "${v}"`).join(',\n');
  return `You are an information extraction engine. Extract structured information from the following text.

Text: "${input.text}"
Required fields:
{
${schemaDesc}
}
${input.context ? `Additional context: ${JSON.stringify(input.context)}` : ''}

Respond with a JSON object containing the extracted fields:
{
  "extracted": { <field values> },
  "confidence": <0.0-1.0>,
  "missing": ["<fields that could not be extracted>"]
}`;
}

/**
 * 构建推荐prompt
 */
export function buildRecommendPrompt(input: RecommendInput): string {
  return `You are a recommendation engine. Recommend the best option based on the given criteria.

Subject: "${input.subject}"
Options: ${input.options.join(', ')}
Criteria: ${input.criteria.join(', ')}
${input.context ? `Additional context: ${JSON.stringify(input.context)}` : ''}

Respond with a JSON object:
{
  "recommendation": "<best option>",
  "scores": [{"option": "<name>", "score": <0.0-1.0>}],
  "reasoning": "<brief explanation>",
  "confidence": <0.0-1.0>
}`;
}

/**
 * 构建通用推理prompt
 */
export function buildInferPrompt(prompt: string, context: Record<string, unknown>): string {
  return `${prompt}

Context: ${JSON.stringify(context)}

Respond with a JSON object containing your analysis and a "confidence" field (0.0-1.0).`;
}

/**
 * 构建结构化输出prompt
 */
export function buildStructuredPrompt<T>(prompt: string, schema: object): string {
  return `${prompt}

You must respond with valid JSON matching this schema:
${JSON.stringify(schema, null, 2)}

Respond ONLY with the JSON object, no markdown fences.`;
}
