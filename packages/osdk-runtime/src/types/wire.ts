/**
 * Zero-dependency public wire contract types for LoamBase Foundry Runtime REST APIs.
 * Kept aligned with the backend OpenAPI contract and Python/Java/Go OSDK runtimes.
 */

export type CoreFilterOperatorName =
  | 'EQUALS'
  | 'NOT_EQUALS'
  | 'GREATER_THAN'
  | 'GREATER_OR_EQUALS'
  | 'LESS_THAN'
  | 'LESS_OR_EQUALS'
  | 'IN'
  | 'NOT_IN'
  | 'CONTAINS'
  | 'STARTS_WITH'
  | 'ENDS_WITH'
  | 'IS_NULL'
  | 'IS_NOT_NULL'
  | 'LIKE'
  | 'ILIKE'
  | 'IS_EMPTY'
  | 'IS_NOT_EMPTY';

export type BackendFilterOperatorName =
  | CoreFilterOperatorName
  | 'GEO_WITHIN_DISTANCE'
  | 'GEO_BBOX'
  | 'GEO_CONTAINS_POINT'
  | 'GEO_INTERSECTS'
  | 'TS_AGG_COMPARE'
  | 'TS_LATEST_EQ'
  | 'TS_ANY_MATCH'
  | 'TS_MATCH_COUNT'
  | 'TS_HAS_DATA'
  | 'TS_NO_DATA';

export interface ConditionSpec {
  propertyApiName?: string;
  operator?: CoreFilterOperatorName;
  value?: unknown;
}

export interface FilterSpec {
  logicOperator?: 'AND' | 'OR' | 'NOT';
  conditions?: Array<ConditionSpec | FilterSpec>;
}

export interface SortSpec {
  propertyApiName?: string;
  direction?: 'ASC' | 'DESC';
  propertyId?: string;
}

export interface PageSpec {
  current?: number;
  size?: number;
  countTotal?: boolean;
  includeGroupTotal?: boolean;
  cursor?: string;
}

export interface TimeRangeSpec {
  preset?: string;
  relative?: string;
  start?: string;
  end?: string;
  anchor?: string;
  span?: string;
  offset?: string;
  targetPropertyApiName?: string;
}

export interface ProjectionSpec {
  all?: boolean;
  propertyApiNames?: string[];
  propertyIds?: string[];
}

export interface JoinSpec {
  linkName?: string;
  targetObjectName?: string;
  alias?: string;
  projection?: ProjectionSpec;
  filters?: FilterSpec;
  sorts?: SortSpec[];
  page?: PageSpec;
}

export interface GroupByItem {
  propertyApiName?: string;
  timeGranularity?: 'HOUR' | 'SHIFT' | 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR';
  alias?: string;
  fillGaps?: boolean;
  buckets?: Array<Record<string, unknown>>;
}

export type AggregateOperatorName =
  | 'SUM'
  | 'COUNT'
  | 'AVG'
  | 'MIN'
  | 'MAX'
  | 'COUNT_DISTINCT'
  | 'P50'
  | 'P90'
  | 'P95'
  | 'STDDEV';

export interface AggregateSpec {
  propertyApiName?: string;
  metricApiName?: string;
  operator?: AggregateOperatorName;
  alias?: string;
  distinct?: boolean;
  windowType?: 'SHARE_OF_TOTAL' | 'RUNNING_SUM' | 'RANK';
  windowAlias?: string;
  filter?: FilterSpec;
}

export interface QuerySpec {
  objectName?: string;
  primaryKeyValue?: string;
  filters?: FilterSpec;
  sorts?: SortSpec[];
  page?: PageSpec;
  keyword?: string;
  semanticSearch?: Record<string, unknown>;
  timeRange?: TimeRangeSpec;
  projection?: ProjectionSpec;
  joins?: JoinSpec[];
  groupBy?: GroupByItem[];
  aggregations?: AggregateSpec[];
  having?: FilterSpec;
  traversal?: Record<string, unknown>;
  includeComputedProperties?: boolean;
  runtimeParams?: Record<string, unknown>;
  documentSearch?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface QueryPageMeta {
  current?: number;
  size?: number;
  total?: number;
  hasExactTotal?: boolean;
  hasMore?: boolean;
  nextCursor?: string;
  [key: string]: unknown;
}

export interface QueryResult {
  records?: Array<Record<string, unknown>>;
  aggregations?: Array<Record<string, unknown>>;
  page?: QueryPageMeta;
  maskedProperties?: Record<string, string>;
  warnings?: string[];
  semantics?: 'COMPLETE' | 'EMPTY' | 'PARTIAL';
  dataAsOf?: string;
  [key: string]: unknown;
}

export interface ExplainPlan {
  objectName?: string;
  engine?: string;
  sql?: string;
  pushdown?: Record<string, unknown>;
  maskedProperties?: Record<string, string>;
  warnings?: string[];
  [key: string]: unknown;
}

export interface FilterSpecDto {
  field?: string;
  operator?: BackendFilterOperatorName | string;
  value?: unknown;
  [key: string]: unknown;
}

export interface TimeRangeSpecDto {
  field?: string;
  start?: string;
  end?: string;
  [key: string]: unknown;
}

export interface MetricQueryDto {
  objectName?: string;
  metricApiName?: string;
  groupBy?: string[];
  filters?: FilterSpecDto[];
  timeRange?: TimeRangeSpecDto;
  [key: string]: unknown;
}

export interface DashboardBatchQueryRespVo {
  results?: Record<string, unknown>;
  errors?: Record<string, string>;
  [key: string]: unknown;
}

export interface PropertyEnumValue {
  key?: string;
  displayName?: string;
  [key: string]: unknown;
}

export interface PropertyMetaConfigJson {
  semantics?: {
    semanticType?: string;
    dictMapping?: Record<string, string>;
    [key: string]: unknown;
  };
  enumConfig?: {
    values?: PropertyEnumValue[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface PropertySchema {
  propertyApiName?: string;
  displayName?: string;
  description?: string;
  dataType?: string;
  isSearchable?: boolean;
  isSortable?: boolean;
  isGroupable?: boolean;
  isTitleProperty?: boolean;
  isPii?: boolean;
  propertyKind?: string;
  enumDictMapping?: Record<string, string>;
  metaConfigJson?: PropertyMetaConfigJson;
  computeConfigJson?: Record<string, unknown>;
  dependencySpecJson?: Record<string, unknown>;
  lineageSpecJson?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DimensionSchema {
  propertyApiName?: string;
  displayName?: string;
  description?: string;
  dataType?: string;
  dictMapping?: Record<string, string>;
  [key: string]: unknown;
}

export interface MetricSchema {
  metricApiName?: string;
  displayName?: string;
  description?: string;
  metricType?: string;
  defaultOperator?: string;
  basePropertyApiName?: string;
  expression?: string;
  relationPath?: string;
  unit?: string;
  format?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface LinkJoinConditionJson {
  hierarchical?: boolean;
  sourceRole?: string;
  targetRole?: string;
  [key: string]: unknown;
}

export interface LinkSchema {
  linkName?: string;
  displayName?: string;
  description?: string;
  targetObjectName?: string;
  relatedObjectName?: string;
  direction?: string;
  cardinality?: string;
  semanticType?: string;
  causeMeasures?: string[];
  effectMeasures?: string[];
  polarity?: string;
  graphLabel?: string;
  weight?: number;
  lag?: string;
  joinConditionJson?: LinkJoinConditionJson;
  [key: string]: unknown;
}

export interface BoundActionVo {
  actionId?: string;
  apiName?: string;
  displayName?: string;
  bindingType?: string;
  type?: string;
  [key: string]: unknown;
}

export interface QueryCapabilities {
  supportsFilter?: boolean;
  supportsSort?: boolean;
  supportsPagination?: boolean;
  supportsKeywordSearch?: boolean;
  supportsAggregation?: boolean;
  supportsJoin?: boolean;
  [key: string]: unknown;
}

export interface ObjectSchemaRespVo {
  id?: string;
  name?: string;
  displayName?: string;
  description?: string;
  primaryKeyProperty?: string;
  synonyms?: string[];
  properties?: PropertySchema[];
  dimensions?: DimensionSchema[];
  timeDimensions?: DimensionSchema[];
  metrics?: MetricSchema[];
  links?: LinkSchema[];
  actions?: BoundActionVo[];
  queryCapabilities?: QueryCapabilities;
  datasetBindingMode?: string;
  [key: string]: unknown;
}

export interface ActionRunByNameCommandReqDto {
  input?: Record<string, unknown>;
  idempotencyKey?: string;
  primaryKeyValue?: string;
  primaryKeyValues?: string[];
  dryRun?: boolean;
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
  [key: string]: unknown;
}

export interface OntologyCreateReqDto {
  objectName?: string;
  propertiesByPropertyApiName?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface OntologyUpdateByPkReqDto {
  objectName?: string;
  primaryKeyValue?: string;
  updatesByPropertyApiName?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface OntologyUpsertReqDto {
  objectName?: string;
  primaryKeyValue?: string;
  propertiesByPropertyApiName?: Record<string, unknown>;
  [key: string]: unknown;
}
