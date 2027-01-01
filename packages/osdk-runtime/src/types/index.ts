import type { RuntimeCallOptions } from '../utils/http.js';

export type PrimaryKey = string | number;

export type ObjectProperties = Record<string, unknown>;

export interface MutationOptions extends RuntimeCallOptions {
  /** 可选幂等键（通过 Idempotency-Key 请求头透传）。 */
  idempotencyKey?: string;
}

export interface DeleteOptions extends MutationOptions {
  /** 是否执行硬删除（默认由后端按软删除/配置决定）。 */
  hardDelete?: boolean;
}

export interface RuleDecisionItem {
  ruleName?: string;
  ruleVersion?: number;
  severity?: string;
  code?: string;
  message?: string;
}

export interface RuleDecisionSummary {
  /** 最终决策：PASS / WARN / BLOCK */
  decision?: string;
  matchedRules?: number;
  runId?: string;
  items?: RuleDecisionItem[];
}

export interface MutationResult<T = Record<string, unknown>> {
  affectedRows?: number;
  snapshot?: Partial<T> & Record<string, unknown>;
  ruleDecision?: RuleDecisionSummary;
  traceId?: string;
}

export type BatchWriteMode = 'CREATE' | 'UPSERT' | 'UPDATE' | 'DELETE';

export interface BatchWriteItem {
  primaryKeyValue?: string;
  propertiesByPropertyApiName?: Record<string, unknown>;
}

export interface BatchWriteRequest {
  mode: BatchWriteMode;
  atomic?: boolean;
  hardDelete?: boolean;
  items: BatchWriteItem[];
}

export interface BatchWriteOptions extends MutationOptions {
  /** 是否启用原子事务语义（默认 true；false 时逐条尽力写入并返回每条结果）。 */
  atomic?: boolean;
}

export interface BatchDeleteOptions extends BatchWriteOptions {
  /** DELETE 模式下是否硬删除。 */
  hardDelete?: boolean;
}

export interface BatchWriteItemResult<T = Record<string, unknown>> {
  index: number;
  primaryKey?: string;
  ok: boolean;
  affectedRows?: number;
  snapshot?: Partial<T> & Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}

export interface BatchWriteResult<T = Record<string, unknown>> {
  mode: BatchWriteMode | string;
  atomic: boolean;
  totalCount: number;
  succeededCount: number;
  failedCount: number;
  results: Array<BatchWriteItemResult<T>>;
  traceId?: string;
}

export interface ActionStagePlanResult {
  stageId?: string;
  planName?: string;
  status?: ActionRunStatus;
  actionCount?: number;
  runIds?: string[];
  runs?: Array<Record<string, unknown>>;
  combinedDiffPreview?: Array<Record<string, unknown>>;
  impactPreview?: Record<string, unknown>;
  warnings?: string[];
  traceId?: string;
  [key: string]: unknown;
}

export interface ValueTypeUnitSpec {
  dimension?: string;
  symbol?: string;
  canonicalUnit?: string;
  toCanonicalFactor?: number;
  toCanonicalOffset?: number;
  [key: string]: unknown;
}

export interface ValueTypeInfo {
  apiName: string;
  name?: string;
  version?: string;
  displayName?: string;
  description?: string;
  category?: string;
  scopeType?: string;
  baseType?: string;
  unit?: ValueTypeUnitSpec | string;
  /** Convenience normalized unit symbol extracted from `unit` (string or `unit.symbol`). */
  unitSymbol?: string;
  /** Convenience normalized physical dimension extracted from `unit.dimension`. */
  dimension?: string;
  /** Convenience normalized polarity extracted from `semantics.polarity`. */
  polarity?: string;
  validation?: {
    min?: number;
    max?: number;
    minLength?: number;
    maxLength?: number;
    precision?: number;
    regex?: string;
    errorMessage?: string;
    [key: string]: unknown;
  };
  allowedValues?: Array<{
    key: string;
    displayName?: string;
    tone?: string;
    description?: string;
  }>;
  ui?: Record<string, unknown>;
  security?: {
    pii?: boolean;
    classification?: string;
    defaultMaskingRule?: string;
    maskPattern?: string;
    maskChar?: string;
    allowPropertyDowngrade?: boolean;
    [key: string]: unknown;
  };
  semantics?: {
    semanticType?: string;
    polarity?: string;
    llmHint?: string;
    causeFamily?: string;
    dictMapping?: Record<string, string>;
    [key: string]: unknown;
  };
  osdk?: {
    tsBrandName?: string;
    pythonAliasName?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface UnitConversionResult {
  fromValueType: string;
  toValueType: string;
  dimension?: string;
  sourceValue?: number;
  sourceSymbol?: string;
  convertedValue: number;
  targetSymbol?: string;
  traceId?: string;
  [key: string]: unknown;
}

export interface OntologyObjectType {
  objectTypeName: string;
  apiName: string;
  displayName?: string;
  primaryKeyPropertyApiName?: string;
}

export interface OntologyLinkType {
  linkName: string;
  apiName: string;
  sourceObjectName: string;
  targetObjectName: string;
}

export interface OntologyActionType {
  actionApiName: string;
  apiName: string;
  objectTypeName: string;
  actionId?: string;
  bindingType?: string;
  type?: string;
}

export interface OntologyMetricType {
  metricApiName: string;
  apiName: string;
  objectTypeName?: string;
  propertyApiName?: string;
  operator?: string;
  metricType?: string;
  expression?: string;
}

export interface OntologySchema {
  objectTypes: Map<string, OntologyObjectType>;
  linkTypes: Map<string, OntologyLinkType>;
  actionTypes: Map<string, OntologyActionType>;
  metricTypes: Map<string, OntologyMetricType>;
}

export type FilterOperator =
  | 'eq'
  | 'ne'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'nin'
  | 'contains'
  | 'startsWith'
  | 'endsWith'
  | 'isNull'
  | 'isNotNull'
  | 'like'
  | 'ilike'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'geoWithinDistance'
  | 'geoBbox'
  | 'geoContainsPoint'
  | 'geoIntersects'
  | 'tsAggCompare'
  | 'tsLatestEq'
  | 'tsAnyMatch'
  | 'tsMatchCount'
  | 'tsHasData'
  | 'tsNoData';

export type QueryOperator = FilterOperator;

export interface GeoWithinDistanceFilter {
  centerLat: number;
  centerLon: number;
  radiusMeters: number;
}

export type GeoBboxFilter =
  | [number, number, number, number]
  | { bbox: [number, number, number, number] };

export type GeoContainsPointFilter =
  | [number, number]
  | { pointLat: number; pointLon: number };

export type GeoIntersectsFilter =
  | { type: string; coordinates: unknown }
  | { geometry: { type: string; coordinates: unknown } };

export interface TsFilterWindow {
  startTime?: string;
  endTime?: string;
  last?: string;
}

export interface TsAggCompareFilter {
  agg: 'AVG' | 'MAX' | 'MIN' | 'SUM' | 'COUNT' | 'P95' | 'P50' | 'STDDEV' | 'LATEST';
  op: 'EQ' | 'NE' | 'GT' | 'GTE' | 'LT' | 'LTE';
  threshold: number;
  window?: TsFilterWindow;
}

export interface TsMatchFilter {
  value?: unknown;
  values?: unknown[];
  minCount?: number;
  window?: TsFilterWindow;
}

export type SortDirection = 'asc' | 'desc';

export interface FilterConditionLeaf {
  field: string;
  operator: FilterOperator;
  value?: unknown;
}

export interface FilterConditionGroup {
  logicOperator: 'AND' | 'OR' | 'NOT';
  conditions: FilterCondition[];
}

export type FilterCondition = FilterConditionLeaf | FilterConditionGroup;

export interface SortClause {
  field: string;
  direction: SortDirection;
}

export interface QueryOptions {
  filters?: FilterCondition[];
  sort?: SortClause[];
  select?: string[];
  limit?: number;
  offset?: number;
}

export interface PageResult<T> {
  data: T[];
  /**
   * 匹配总数（向后兼容）：当精确总数已知时为服务端精确 `total`；
   * 当服务端跳过 count 且无法推导精确总数（`total === null` 或 `< 0`）时回退为 `data.length`（永不返回 `-1`）。
   */
  total: number;
  /** 服务端返回的精确匹配总数；当 `hasExactTotal === false` 时为 `null`。 */
  exactTotal?: number | null;
  /** `exactTotal` 是否为精确非负总数；未知时为 `false`。 */
  hasExactTotal?: boolean;
  /** 是否还有下一页；常规分页、单主键点查、尾页与游标分页为 `boolean`，非游标满页免 count 时为 `null`。 */
  hasMore?: boolean | null;
  /** Keyset 游标分页下一页令牌；末页或非游标模式为 `null`。 */
  nextCursor?: string | null;
  pageSize: number;
  pageOffset: number;
  /** CLS 列级脱敏标记（propertyApiName -> 脱敏策略/掩码说明）。 */
  maskedProperties?: Record<string, string>;
  /** 后端查询告警列表。 */
  warnings?: string[];
  /** 查询结果完整性语义。 */
  semantics?: 'COMPLETE' | 'EMPTY' | 'PARTIAL';
}

export interface ActionParameter {
  name: string;
  value: unknown;
}

export interface ActionExecuteOptions {
  /** 单实例绑定（SINGLE_INSTANCE）。 */
  onObject?: { objectTypeName: string; primaryKey: PrimaryKey };
  /** 批量多实例绑定（MULTI_INSTANCE）。 */
  onObjects?: { objectTypeName: string; primaryKeys: PrimaryKey[] };
  /** 全局动作或显式指定对象类型（GLOBAL）。 */
  objectTypeName?: string;
  /** 可选幂等键（省略时自动生成 UUID）。 */
  idempotencyKey?: string;
  executionMode?: string;
  stageId?: string;
  parentRunId?: string;
  actorId?: string;
  actorType?: string;
  purpose?: string;
  scenario?: string;
  decisionId?: string;
  traceId?: string;
  riskLevel?: string;
}

export type ActionRunStatus =
  | 'DRY_RUN'
  | 'PENDING'
  | 'RUNNING'
  | 'SUCCESS'
  | 'COMPLETED'
  | 'FAILED'
  | 'STAGED'
  | 'COMMITTED'
  | 'ROLLED_BACK'
  | 'CANCELLED'
  | (string & {});

export interface ActionResult<TData = unknown> {
  /** 执行/预演/提交是否完成成功（STAGED/PENDING 为待审批，请同时检查 staged 与 status）。 */
  success: boolean;
  /** 后端原始状态（DRY_RUN / STAGED / COMMITTED / SUCCESS / PENDING / ROLLED_BACK / FAILED 等）。 */
  status?: ActionRunStatus;
  /** 是否进入暂存审批态（STAGED 或 PENDING）。 */
  staged?: boolean;
  runId?: string;
  stageId?: string;
  dryRun?: boolean;
  /** 预演或暂存时的字段级变更预览（dry_run_result）。 */
  diffPreview?: unknown;
  data?: TData;
  error?: unknown;
  warnings?: string[];
  traceId?: string;
}

export interface MetricResult {
  /** 标量结果（无 groupBy 时取首行指标值；有 groupBy 时同样保留首行兼容，完整分组请读取 rows）。 */
  value: unknown;
  /** 完整聚合结果行（支持多分组 groupBy 场景）。 */
  rows?: Array<Record<string, unknown>>;
  maskedProperties?: Record<string, string>;
  warnings?: string[];
  aggregatedAt?: string;
}

export interface LinkNavigationOptions {
  filters?: FilterCondition[];
  select?: string[];
  limit?: number;
  offset?: number;
}
