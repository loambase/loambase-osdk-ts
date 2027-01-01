export interface LoambaseErrorLike extends Error {
  status?: number;
  code?: number | string;
  traceId?: string;
  details?: unknown;
  retryable?: boolean;
  fixHint?: string;
  suggestedCommand?: string;
}

export class LoambaseTransportError extends Error implements LoambaseErrorLike {
  readonly status?: number;
  readonly code: number | string;
  readonly traceId?: string;
  readonly details?: unknown;
  readonly retryable: boolean;
  readonly fixHint?: string;
  readonly suggestedCommand?: string;

  constructor(
    code: number | string,
    message: string,
    traceId?: string,
    details?: unknown,
    extra?: { status?: number; retryable?: boolean; fixHint?: string; suggestedCommand?: string },
  ) {
    super(message);
    this.name = 'LoambaseTransportError';
    this.code = code;
    this.status = extra?.status ?? (typeof code === 'number' && code >= 400 && code < 600 ? code : undefined);
    this.traceId = traceId;
    this.details = details;
    this.retryable =
      extra?.retryable ??
      (this.status === 429 || this.status === 502 || this.status === 503 || this.status === 504);
    this.fixHint = extra?.fixHint;
    this.suggestedCommand = extra?.suggestedCommand;
  }
}

export interface HostContext {
  protocolVersion: string;
  appName: string;
  workspaceId: string;
  serverUrl?: string;
  tenantId?: string;
  demoScenario?: string;
  theme: 'light' | 'dark';
  themeMode: 'inherit' | 'self';
  density: 'comfortable' | 'compact';
  locale: string;
  embed: boolean;
  definitionRef: 'published' | 'draft';
  user?: {
    userId?: string;
    displayName?: string;
    email?: string;
    demoGuest?: boolean;
  };
  launchParams?: Record<string, unknown>;
  caseId?: string;
  shadowMode?: boolean;
  capabilities?: string[];
  urlState?: Record<string, string>;
}

export interface DataInvalidatedEvent {
  eventType: string;
  objectNames: string[];
  resourceId?: string;
  occurredAt: string;
  metadata?: Record<string, unknown>;
}

export interface ObjectRuntimeMeta {
  objectName: string;
  displayName?: string;
  primaryKeyProperty?: string;
  properties?: Array<{
    apiName: string;
    displayName?: string;
    dataType?: string;
    required?: boolean;
    masked?: boolean;
    [key: string]: unknown;
  }>;
  links?: Array<Record<string, unknown>>;
  metrics?: Array<Record<string, unknown>>;
  actions?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface AppStateItem<T = unknown> {
  key: string;
  scope?: 'USER' | 'WORKSPACE';
  value: T;
  version: number;
  updatedAt?: string;
}

export interface ActionRunListItem {
  id?: string;
  runId?: string;
  actionName?: string;
  objectName?: string;
  primaryKeyValue?: string;
  status?: string;
  stageId?: string;
  createdTime?: string;
  startTime?: string;
  endTime?: string;
  actorId?: string;
  purpose?: string;
  [key: string]: unknown;
}

export interface ListActionRunsOptions {
  objectName?: string;
  primaryKeyValue?: string;
  actionName?: string;
  stageId?: string;
  decisionId?: string;
  status?: string;
  current?: number;
  size?: number;
}

export interface ListActionRunsResponse {
  records: ActionRunListItem[];
  total: number;
  current?: number;
  size?: number;
}

export interface ExportQueryOptions {
  format?: 'CSV' | 'XLSX';
  fileName?: string;
  columns?: string[];
  maxRows?: number;
  download?: boolean;
}

export interface ExportQueryResult {
  buffer: ArrayBuffer;
  fileName: string;
  mimeType: string;
  rowCount: number;
  truncated: boolean;
}

export interface WorkflowApi {
  start(workflowName: string, input?: Record<string, unknown>): Promise<Record<string, unknown>>;
  getInstance(instanceId: string): Promise<Record<string, unknown>>;
  listTasks(filter?: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  completeTask(taskId: string, output?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface ViewFilterItem {
  field: string;
  operator: string;
  value?: unknown;
}

export interface ViewGeoLayerParams {
  layerId?: string;
  objectName: string;
  latField?: string;
  lngField?: string;
  tooltipField?: string;
  filters?: ViewFilterItem[];
  timeSlice?: Record<string, unknown>;
  limit?: number;
  style?: Record<string, unknown>;
}

export interface ViewGeoParams {
  objectName?: string;
  latField?: string;
  lngField?: string;
  tooltipField?: string;
  enableClustering?: boolean;
  bbox?: { minLng?: number; minLat?: number; maxLng?: number; maxLat?: number };
  filters?: ViewFilterItem[];
  timeSlice?: Record<string, unknown>;
  limit?: number;
  layers?: ViewGeoLayerParams[];
}

export interface ViewTreeParams {
  rootObjectName: string;
  rootInstanceId?: string;
  linkName?: string;
  depthLimit?: number;
  lazyChildrenLoading?: boolean;
  filters?: ViewFilterItem[];
  pageNo?: number;
  pageSize?: number;
}

export interface ViewGanttParams {
  taskObjectName: string;
  resourceObjectName?: string;
  dependencyLinkName?: string;
  scheduleWindow?: Record<string, unknown>;
  filters?: ViewFilterItem[];
  taskNameField?: string;
  startDateField?: string;
  endDateField?: string;
  durationField?: string;
  progressField?: string;
  dependencyField?: string;
  statusField?: string;
}

export interface ViewTimelineParams {
  subjectObjectName: string;
  subjectInstanceId: string;
  sources: Array<{
    objectName?: string;
    linkName: string;
    timestampField: string;
    label?: string;
    icon?: string;
    titleField?: string;
    descriptionField?: string;
    statusField?: string;
  }>;
  timeRange?: Record<string, unknown>;
}

export interface QueryOptions {
  where?: Record<string, unknown>;
  select?: string[];
  orderBy?: Array<{ field?: string; propertyApiName?: string; direction?: 'ASC' | 'DESC' | 'asc' | 'desc' }>;
  page?: number;
  pageSize?: number;
  countTotal?: boolean;
  includeGroupTotal?: boolean;
  cursor?: string;
  keyword?: string;
  timeRange?: Record<string, unknown>;
  semanticSearch?: {
    query: string;
    mode?: 'HYBRID' | 'LEXICAL' | 'VECTOR';
    scope?: 'ALL' | 'MEDIA_ONLY' | 'PROPERTIES_ONLY';
    modalities?: string[];
    targetProperties?: string[];
    topK?: number;
    snippetsPerObject?: number;
    minScore?: number;
    enableRerank?: boolean;
  };
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface QueryResult<T = Record<string, unknown>> {
  records: T[];
  /** Non-negative match count (exact total when known; falls back to `records.length` when unknown — never `-1`). */
  total: number;
  /** Exact total from server when known, or `null` when skipped/indeterminate (`hasExactTotal === false`). */
  exactTotal?: number | null;
  /** `true` iff `exactTotal` is an exact non-negative integer; `false` when unknown. */
  hasExactTotal?: boolean;
  /** Whether more records follow (`true`/`false`), or `null` when indeterminate on a non-cursor full page with `countTotal=false`. */
  hasMore?: boolean | null;
  page: number;
  pageSize: number;
  nextCursor?: string | null;
  dataAsOf?: string;
  maskedProperties: Record<string, string>;
  semantics?: string;
  warnings?: string[];
  traceId?: string;
}

export interface MetricOptions {
  where?: Record<string, unknown>;
  groupBy?: Array<string | { field?: string; propertyApiName?: string; timeGranularity?: string; alias?: string }>;
  having?: Record<string, unknown>;
  orderBy?: Array<{ field?: string; propertyApiName?: string; direction?: 'ASC' | 'DESC' | 'asc' | 'desc' }>;
  limit?: number;
  timeRange?: Record<string, unknown>;
  timeCompare?: Array<'YOY' | 'MOM' | 'WOW'>;
  metricType?: 'BASE' | 'DERIVED' | 'COMPOSITE' | 'CROSS_OBJECT' | 'RELATION';
  alias?: string;
  signal?: AbortSignal;
}

export interface MetricResult<T = Record<string, unknown>> {
  value: number | null;
  rows: T[];
  maskedProperties: Record<string, string>;
  warnings?: string[];
  traceId?: string;
}

export interface SimulationOptions {
  mode: 'causal' | 'slice' | 'operator' | 'action_plan';
  operatorId?: string;
  params?: Record<string, unknown>;
  bindingConfig?: Record<string, string>;
  fieldBindingConfig?: Record<string, string>;
  evaluateCounterfactualDmn?: boolean;
  decisionModelApiName?: string;
  decisionObjectId?: string;
  asOf?: string;
  scenario?: string;
  target?: string;
  dimension?: string;
  window?: { from: string; to: string };
  scope?: Record<string, string>;
  interventions?: Array<Record<string, unknown>>;
  options?: Record<string, unknown>;
  planName?: string;
  actions?: Array<{
    objectName: string;
    actionName: string;
    primaryKeyValue?: string;
    primaryKeyValues?: string[];
    input?: Record<string, unknown>;
    purpose?: string;
    riskLevel?: string;
  }>;
  goalSeek?: Record<string, unknown>;
}

export interface BusinessDiffKpi {
  key: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  deltaPercent?: number | null;
  unit?: string;
  polarity?: string;
}

export interface StagedActionDraft {
  planId?: string;
  objectName: string;
  actionName: string;
  displayLabel?: string;
  primaryKeyValue?: string;
  primaryKeyValues?: string[];
  input: Record<string, unknown>;
  purpose?: string;
  riskLevel?: string;
}

export interface BusinessDiffPlan {
  planId: string;
  planName: string;
  strategy: string;
  recommended: boolean;
  guardrailPassed: boolean;
  summary: string;
  kpiDiffs: BusinessDiffKpi[];
  actions: StagedActionDraft[];
}

export interface BusinessDiffResult {
  operatorId: string;
  domain: string;
  title: string;
  summary: string;
  recommendedPlanId: string;
  planComparisons: BusinessDiffPlan[];
  affectedObjects: Array<{
    objectName: string;
    primaryKey: string;
    displayLabel: string;
    impactType: string;
    planId: string;
    detail: Record<string, unknown>;
  }>;
  conflictItems: Array<{
    conflictType: string;
    severity: string;
    objectName: string;
    primaryKey: string;
    message: string;
    metrics: Record<string, unknown>;
  }>;
  counterfactualVerdict?: {
    decisionModelApiName: string;
    beforeStatus: string;
    afterStatus: string;
    guardrailPassed: boolean;
    summary: string;
    ruleComparisons: Array<Record<string, unknown>>;
  } | null;
  stagedActions: StagedActionDraft[];
  warnings?: string[];
  meta?: Record<string, unknown>;
  traceId?: string;
}

export interface DecisionOptions {
  objectId?: string;
  sourceObject?: Record<string, unknown>;
  evidenceOverrides?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  thresholds?: Record<string, unknown>;
  dimensions?: Record<string, unknown>;
  includeDrillDown?: boolean;
  useDraft?: boolean;
}

export interface DecisionVerdictResult {
  modelApiName?: string;
  status?: string;
  mode?: string;
  grade?: string;
  gradeLabel?: string;
  totalScore?: number;
  primary?: Record<string, unknown>;
  hits?: Array<Record<string, unknown>>;
  recommendedActions?: Array<Record<string, unknown>>;
  reasoningHandoffs?: Array<Record<string, unknown>>;
  traceId?: string;
  [key: string]: unknown;
}

export interface ActionOptions<TInput extends object = Record<string, unknown>> {
  primaryKeyValue?: string;
  primaryKeyValues?: string[];
  input?: TInput;
  idempotencyKey?: string;
  purpose?: string;
  scenario?: string;
  decisionId?: string;
  caseId?: string;
  shadowOnly?: boolean;
  riskLevel?: string;
  impactPreview?: Record<string, unknown>;
}

export interface ActionResponse {
  action_run_id?: string | null;
  status: string;
  stage_id?: string | null;
  dry_run?: boolean;
  affectedObjects?: string[];
  warnings?: string[];
  cancelled?: boolean;
  traceId?: string;
}

export interface StageActionPlanOptions {
  planName?: string;
  idempotencyKey?: string;
  purpose?: string;
  scenario?: string;
  decisionId?: string;
  caseId?: string;
  shadowOnly?: boolean;
  riskLevel?: string;
  impactPreview?: Record<string, unknown>;
  actions: Array<{
    objectName: string;
    actionName: string;
    primaryKeyValue?: string;
    primaryKeyValues?: string[];
    input?: object;
    purpose?: string;
    riskLevel?: string;
  }>;
}

export interface StageActionPlanResponse {
  stageId?: string;
  planName?: string;
  status: string;
  actionCount?: number;
  runIds?: string[];
  runs?: ActionResponse[];
  combinedDiffPreview?: Array<Record<string, unknown>>;
  impactPreview?: Record<string, unknown>;
  affectedObjects?: string[];
  warnings?: string[];
  cancelled?: boolean;
  traceId?: string;
}

export interface ExportChangeOrderOptions {
  actionRunIds?: string[];
  stageId?: string;
  format?: 'csv' | 'xlsx';
  columnMapping?: Record<string, string>;
}

export interface ExportChangeOrderResponse {
  filename: string;
  contentType: string;
  rowCount?: number;
  downloaded: boolean;
  traceId?: string;
}

export interface AggregateBucketSpec {
  min?: number;
  max?: number;
  label?: string;
}

export type WindowFunctionType = 'SHARE_OF_TOTAL' | 'RUNNING_SUM' | 'RANK';

export interface AggregateOptions {
  where?: Record<string, unknown>;
  groupBy?: Array<
    | string
    | {
        field?: string;
        propertyApiName?: string;
        timeGranularity?: string;
        alias?: string;
        fillGaps?: boolean;
        buckets?: AggregateBucketSpec[];
      }
  >;
  metrics: Array<{
    field?: string;
    propertyApiName?: string;
    metricApiName?: string;
    op?: string;
    operator?: string;
    alias?: string;
    windowType?: WindowFunctionType;
    windowAlias?: string;
  }>;
  having?: Record<string, unknown>;
  orderBy?: Array<{ field?: string; propertyApiName?: string; direction?: 'ASC' | 'DESC' | 'asc' | 'desc' }>;
  limit?: number;
  includeGroupTotal?: boolean;
  timeRange?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface AggregateResult<T = Record<string, unknown>> {
  records: T[];
  total?: number;
  exactTotal?: number | null;
  hasExactTotal?: boolean;
  hasMore?: boolean | null;
  dataAsOf?: string;
  maskedProperties: Record<string, string>;
  warnings?: string[];
  traceId?: string;
}

export interface TraverseOptions {
  primaryKey: string;
  linkName?: string;
  direction?: 'INBOUND' | 'OUTBOUND' | 'BOTH';
  maxDepth?: number;
  maxNodes?: number;
  maxEdges?: number;
  signal?: AbortSignal;
}

export interface TraverseResult<
  TNode = Record<string, unknown>,
  TEdge = Record<string, unknown>,
> {
  graph: {
    nodes: TNode[];
    edges: TEdge[];
    warnings?: string[];
  };
  maskedProperties: Record<string, string>;
  warnings?: string[];
  traceId?: string;
}

export interface BatchQueryEntry {
  objectName: string;
  kind?: 'query' | 'aggregate' | 'traverse';
  options?: QueryOptions | AggregateOptions | TraverseOptions;
}

export interface BatchQueryResult {
  executedAt?: string;
  results: Record<string, { ok: boolean; result?: unknown; errorCode?: number; errorMessage?: string }>;
  traceId?: string;
}

export interface FacetOptions {
  where?: Record<string, unknown>;
  timeRange?: Record<string, unknown>;
  keyword?: string;
  facets: Array<string | { propertyApiName: string; limit?: number; excludeSelfFilter?: boolean }>;
  signal?: AbortSignal;
}

export interface FacetResult {
  executedAt?: string;
  facets: Record<string, { propertyApiName: string; masked: boolean; totalDistinct: number; buckets: Array<{ value: unknown; count: number }> }>;
  traceId?: string;
}

export interface TimeSeriesOptions {
  primaryKeys?: string[];
  startTime?: string;
  endTime?: string;
  filters?: Record<string, unknown>;
  includeExtraColumns?: boolean;
  maxPoints?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface TimeSeriesPoint {
  timestamp: string;
  value: unknown;
  extra?: Record<string, unknown>;
}

export interface TimeSeriesSummary {
  count: number;
  min?: number | null;
  max?: number | null;
  avg?: number | null;
  p50?: number | null;
  p95?: number | null;
  stddev?: number | null;
  latestValue?: unknown;
  latestTimestamp?: string | null;
}

export interface TimeSeriesBucket {
  seriesKey: string;
  summary?: TimeSeriesSummary;
  points: TimeSeriesPoint[];
}

export interface TimeSeriesResult {
  objectName: string;
  propertyApiName: string;
  datasetName?: string;
  valueType?: string;
  unit?: string;
  defaultGranularity?: string;
  seriesKeyColumn?: string;
  timestampColumn?: string;
  valueColumn?: string;
  totalPoints: number;
  truncated: boolean;
  series: TimeSeriesBucket[];
  traceId?: string;
}

export interface FunctionRunResult {
  id: string;
  tenantId?: string;
  workspaceId?: string;
  functionId?: string;
  versionId?: string;
  apiName: string;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMEOUT' | string;
  requestJson?: Record<string, unknown>;
  resultJson?: unknown;
  errorMessage?: string | null;
  durationMs?: number | null;
  createdBy?: string;
  createdAt?: string;
  traceId?: string;
}

export interface ReasoningQueryOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  [key: string]: unknown;
}

export interface ReasoningApi {
  attribute<T = Record<string, unknown>>(params: ReasoningQueryOptions): Promise<T>;
  breakdown<T = Record<string, unknown>>(params: ReasoningQueryOptions): Promise<T>;
  trend<T = Record<string, unknown>>(params: ReasoningQueryOptions): Promise<T>;
  graph<T = Record<string, unknown>>(params: ReasoningQueryOptions): Promise<T>;
  impact<T = Record<string, unknown>>(params: ReasoningQueryOptions): Promise<T>;
}

export interface MyPermissionsResult {
  workspaceId?: string;
  permissions: Record<string, Record<string, string[]>>;
  globalRoles: string[];
  traceId?: string;
}

export interface LoambaseTransport {
  readonly mode: 'bridge' | 'http' | 'fixture';
  query<T = Record<string, unknown>>(objectName: string, options?: QueryOptions): Promise<QueryResult<T>>;
  queryBatch?(
    queries: Record<string, BatchQueryEntry>,
    options?: { failFast?: boolean; signal?: AbortSignal },
  ): Promise<BatchQueryResult>;
  facets?(objectName: string, options: FacetOptions): Promise<FacetResult>;
  aggregate?<T = Record<string, unknown>>(objectName: string, options: AggregateOptions): Promise<AggregateResult<T>>;
  traverse?(objectName: string, options: TraverseOptions): Promise<TraverseResult>;
  queryMetric<T = Record<string, unknown>>(
    objectName: string,
    metricApiName: string,
    options?: MetricOptions,
  ): Promise<MetricResult<T>>;
  queryTimeSeries?(
    objectName: string,
    propertyApiName: string,
    options?: TimeSeriesOptions,
  ): Promise<TimeSeriesResult>;
  getSchema?(objectName: string): Promise<ObjectRuntimeMeta>;
  getCapabilities?(): Promise<Record<string, unknown>>;
  getMyPermissions?(): Promise<MyPermissionsResult>;
  storage?: {
    get<T = unknown>(key: string, scope?: 'USER' | 'WORKSPACE'): Promise<AppStateItem<T> | null>;
    set<T = unknown>(key: string, value: T, options?: { scope?: 'USER' | 'WORKSPACE'; expectedVersion?: number }): Promise<AppStateItem<T>>;
    delete(key: string, scope?: 'USER' | 'WORKSPACE'): Promise<boolean>;
    list<T = unknown>(options?: { scope?: 'USER' | 'WORKSPACE'; prefix?: string }): Promise<Array<AppStateItem<T>>>;
  };
  media?: {
    list(objectName: string, primaryKey: string, options?: { propertyApiName?: string }): Promise<Array<Record<string, unknown>>>;
    fetchBlob(assetId: string): Promise<{ blob: Blob; objectUrl: string; mimeType: string; fileName: string; sizeBytes: number }>;
    openPreview(assetId: string): Promise<void>;
    upload?(objectName: string, primaryKey: string, propertyApiName: string): Promise<Record<string, unknown> | null>;
  };
  workflow?: WorkflowApi;
  dryRunAction?(objectName: string, actionName: string, options?: ActionOptions<any>): Promise<Record<string, unknown>>;
  getActionRun?(runId: string): Promise<ActionRunListItem>;
  listActionRuns?(options: ListActionRunsOptions): Promise<ListActionRunsResponse>;
  simulate<T = BusinessDiffResult>(options: SimulationOptions): Promise<T>;
  reasoning?: ReasoningApi;
  evaluateDecision(modelApiName: string, options?: DecisionOptions): Promise<DecisionVerdictResult>;
  runFunction(functionApiName: string, input?: Record<string, unknown>): Promise<{ result: unknown; traceId?: string }>;
  runFunctionAsync?(functionApiName: string, input?: Record<string, unknown>): Promise<FunctionRunResult>;
  getFunctionRun?(runId: string): Promise<FunctionRunResult>;
  simulateFunction?<T = BusinessDiffResult>(functionApiName: string, options?: Record<string, unknown>): Promise<T>;
  diagnoseFunction?<T = Record<string, unknown>>(functionApiName: string, options?: Record<string, unknown>): Promise<T>;
  runAction(objectName: string, actionName: string, options?: ActionOptions<any>): Promise<ActionResponse>;
  stageAction(objectName: string, actionName: string, options?: ActionOptions<any>): Promise<ActionResponse>;
  stageActionPlan(options: StageActionPlanOptions): Promise<StageActionPlanResponse>;
  exportChangeOrder(options: ExportChangeOrderOptions): Promise<ExportChangeOrderResponse>;
  getContext(): Promise<HostContext>;
  onContextChange(listener: (ctx: HostContext) => void): () => void;
  setUrlState?(params: Record<string, string | null>, options?: { replace?: boolean }): Promise<void>;
  onUrlStateChange?(listener: (params: Record<string, string>) => void): () => void;
  onDataInvalidated?(listener: (event: DataInvalidatedEvent) => void): () => void;
  exportQuery?(objectName: string, options?: QueryOptions & ExportQueryOptions): Promise<ExportQueryResult>;
  views?: {
    tree(params: ViewTreeParams): Promise<Record<string, unknown>>;
    gantt(params: ViewGanttParams): Promise<Record<string, unknown>>;
    geo(params: ViewGeoParams): Promise<Record<string, unknown>>;
    timeline(params: ViewTimelineParams): Promise<Record<string, unknown>>;
  };
  setActiveSelection?(selection: Record<string, unknown> | null): Promise<void>;
  openApp?(appName: string, params?: Record<string, string>): Promise<void>;
  askAi?(prompt: string, options?: { onChunk?: (chunk: unknown) => void; context?: Record<string, unknown> }): Promise<unknown>;
  openObject360(objectName: string, primaryKey: string): Promise<void>;
}

export interface BridgeLike {
  mode: 'host' | 'dev-proxy';
  query<T = Record<string, unknown>>(objectName: string, options?: QueryOptions): Promise<QueryResult<T>>;
  queryBatch?(
    queries: Record<string, BatchQueryEntry>,
    options?: { failFast?: boolean; signal?: AbortSignal },
  ): Promise<BatchQueryResult>;
  facets?(objectName: string, options: FacetOptions): Promise<FacetResult>;
  aggregate?<T = Record<string, unknown>>(objectName: string, options: AggregateOptions): Promise<AggregateResult<T>>;
  traverse?(objectName: string, options: TraverseOptions): Promise<TraverseResult>;
  queryMetric<T = Record<string, unknown>>(
    objectName: string,
    metricApiName: string,
    options?: MetricOptions,
  ): Promise<MetricResult<T>>;
  queryTimeSeries?(
    objectName: string,
    propertyApiName: string,
    options?: TimeSeriesOptions,
  ): Promise<TimeSeriesResult>;
  getSchema?(objectName: string): Promise<ObjectRuntimeMeta>;
  getCapabilities?(): Promise<Record<string, unknown>>;
  getMyPermissions?(): Promise<MyPermissionsResult>;
  storage?: LoambaseTransport['storage'];
  media?: LoambaseTransport['media'];
  workflow?: WorkflowApi;
  dryRunAction?(objectName: string, actionName: string, options?: ActionOptions<any>): Promise<Record<string, unknown>>;
  getActionRun?(runId: string): Promise<ActionRunListItem>;
  listActionRuns?(options: ListActionRunsOptions): Promise<ListActionRunsResponse>;
  simulate<T = BusinessDiffResult>(options: SimulationOptions): Promise<T>;
  reasoning?: ReasoningApi;
  evaluateDecision(modelApiName: string, options?: DecisionOptions): Promise<DecisionVerdictResult>;
  runFunction(functionApiName: string, options?: { input?: Record<string, unknown>; objectName?: string; primaryKeyValue?: string }): Promise<{ result: unknown; traceId?: string }>;
  runFunctionAsync?(functionApiName: string, options?: { input?: Record<string, unknown>; objectName?: string; primaryKeyValue?: string }): Promise<FunctionRunResult>;
  getFunctionRun?(runId: string): Promise<FunctionRunResult>;
  simulateFunction?<T = BusinessDiffResult>(functionApiName: string, options?: Record<string, unknown>): Promise<T>;
  diagnoseFunction?<T = Record<string, unknown>>(functionApiName: string, options?: Record<string, unknown>): Promise<T>;
  runAction(objectName: string, actionName: string, options?: ActionOptions<any>): Promise<ActionResponse>;
  stageAction(objectName: string, actionName: string, options?: ActionOptions<any>): Promise<ActionResponse>;
  stageActionPlan(options: StageActionPlanOptions): Promise<StageActionPlanResponse>;
  exportChangeOrder(options: ExportChangeOrderOptions): Promise<ExportChangeOrderResponse>;
  getContext(): Promise<HostContext>;
  onContextChange(listener: (ctx: HostContext) => void): () => void;
  setUrlState?(params: Record<string, string | null>, options?: { replace?: boolean }): Promise<void>;
  onUrlStateChange?(listener: (params: Record<string, string>) => void): () => void;
  onDataInvalidated?(listener: (event: DataInvalidatedEvent) => void): () => void;
  exportQuery?(objectName: string, options?: QueryOptions & ExportQueryOptions): Promise<ExportQueryResult>;
  views?: LoambaseTransport['views'];
  setActiveSelection?(selection: Record<string, unknown> | null): Promise<void>;
  openApp?(appName: string, params?: Record<string, string>): Promise<void>;
  askAi?(prompt: string, options?: { onChunk?: (chunk: unknown) => void; context?: Record<string, unknown> }): Promise<unknown>;
  openObject360(objectName: string, primaryKey: string): Promise<void>;
}

function getWindowBridge(): BridgeLike | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { loambase?: BridgeLike }).loambase;
}

function isRunningInHostedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = getWindowBridge();
  return bridge?.mode === 'host' || window.parent !== window;
}

function wrapBridgeError(err: unknown): LoambaseTransportError {
  if (err instanceof LoambaseTransportError) return err;
  const e = err as LoambaseErrorLike | undefined;
  return new LoambaseTransportError(
    e?.code ?? 500,
    e?.message || String(err),
    e?.traceId,
    e?.details,
  );
}

/**
 * 托管 iframe / `osdk app dev` 代理传输层：严格透传宿主报错与 traceId，禁止静默回退假数据。
 */
export function createBridgeTransport(explicitBridge?: BridgeLike): LoambaseTransport {
  const resolveBridge = (): BridgeLike => {
    const b = explicitBridge || getWindowBridge();
    if (!b) {
      throw new LoambaseTransportError(
        503,
        'window.loambase Bridge 未就绪（请确认在 Loambase 托管宿主或 osdk app dev 环境下运行）',
      );
    }
    return b;
  };

  return {
    mode: 'bridge',
    async query<T = Record<string, unknown>>(objectName: string, options?: QueryOptions) {
      try {
        return await resolveBridge().query<T>(objectName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async queryBatch(queries, options) {
      try {
        const b = resolveBridge();
        if (!b.queryBatch) throw new LoambaseTransportError(501, 'Bridge does not support queryBatch');
        return await b.queryBatch(queries, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async facets(objectName, options) {
      try {
        const b = resolveBridge();
        if (!b.facets) throw new LoambaseTransportError(501, 'Bridge does not support facets');
        return await b.facets(objectName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async aggregate<T = Record<string, unknown>>(objectName: string, options: AggregateOptions) {
      try {
        const b = resolveBridge();
        if (!b.aggregate) throw new LoambaseTransportError(501, 'Bridge does not support aggregate');
        return await b.aggregate<T>(objectName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async traverse(objectName: string, options: TraverseOptions) {
      try {
        const b = resolveBridge();
        if (!b.traverse) throw new LoambaseTransportError(501, 'Bridge does not support traverse');
        return await b.traverse(objectName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async getSchema(objectName: string) {
      const b = resolveBridge();
      if (!b.getSchema) throw new LoambaseTransportError(501, 'Bridge does not support getSchema');
      return b.getSchema(objectName);
    },
    async getCapabilities() {
      const b = resolveBridge();
      if (!b.getCapabilities) throw new LoambaseTransportError(501, 'Bridge does not support getCapabilities');
      return b.getCapabilities();
    },
    async getMyPermissions() {
      try {
        const b = resolveBridge();
        if (!b.getMyPermissions) throw new LoambaseTransportError(501, 'Bridge does not support getMyPermissions');
        return await b.getMyPermissions();
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    storage: {
      async get<T = unknown>(key: string, scope?: 'USER' | 'WORKSPACE') {
        const b = resolveBridge();
        if (!b.storage) throw new LoambaseTransportError(501, 'Bridge does not support storage');
        return b.storage.get<T>(key, scope);
      },
      async set<T = unknown>(key: string, value: T, options?: { scope?: 'USER' | 'WORKSPACE'; expectedVersion?: number }) {
        const b = resolveBridge();
        if (!b.storage) throw new LoambaseTransportError(501, 'Bridge does not support storage');
        return b.storage.set<T>(key, value, options);
      },
      async delete(key: string, scope?: 'USER' | 'WORKSPACE') {
        const b = resolveBridge();
        if (!b.storage) throw new LoambaseTransportError(501, 'Bridge does not support storage');
        return b.storage.delete(key, scope);
      },
      async list<T = unknown>(options?: { scope?: 'USER' | 'WORKSPACE'; prefix?: string }) {
        const b = resolveBridge();
        if (!b.storage) throw new LoambaseTransportError(501, 'Bridge does not support storage');
        return b.storage.list<T>(options);
      },
    },
    media: {
      async list(objectName: string, primaryKey: string, options?: { propertyApiName?: string }) {
        const b = resolveBridge();
        if (!b.media) throw new LoambaseTransportError(501, 'Bridge does not support media');
        return b.media.list(objectName, primaryKey, options);
      },
      async fetchBlob(assetId: string) {
        const b = resolveBridge();
        if (!b.media) throw new LoambaseTransportError(501, 'Bridge does not support media');
        return b.media.fetchBlob(assetId);
      },
      async openPreview(assetId: string) {
        const b = resolveBridge();
        if (!b.media) throw new LoambaseTransportError(501, 'Bridge does not support media');
        return b.media.openPreview(assetId);
      },
      async upload(objectName: string, primaryKey: string, propertyApiName: string) {
        const b = resolveBridge();
        if (!b.media?.upload) throw new LoambaseTransportError(501, 'Bridge does not support media.upload');
        return b.media.upload(objectName, primaryKey, propertyApiName);
      },
    },
    workflow: {
      async start(workflowName, input) {
        const b = resolveBridge();
        if (!b.workflow?.start) throw new LoambaseTransportError(501, 'Bridge does not support workflow.start');
        return b.workflow.start(workflowName, input);
      },
      async getInstance(instanceId) {
        const b = resolveBridge();
        if (!b.workflow?.getInstance) throw new LoambaseTransportError(501, 'Bridge does not support workflow.getInstance');
        return b.workflow.getInstance(instanceId);
      },
      async listTasks(filter) {
        const b = resolveBridge();
        if (!b.workflow?.listTasks) throw new LoambaseTransportError(501, 'Bridge does not support workflow.listTasks');
        return b.workflow.listTasks(filter);
      },
      async completeTask(taskId, output) {
        const b = resolveBridge();
        if (!b.workflow?.completeTask) throw new LoambaseTransportError(501, 'Bridge does not support workflow.completeTask');
        return b.workflow.completeTask(taskId, output);
      },
    },
    async dryRunAction(objectName: string, actionName: string, options?: ActionOptions) {
      const b = resolveBridge();
      if (!b.dryRunAction) throw new LoambaseTransportError(501, 'Bridge does not support dryRunAction');
      return b.dryRunAction(objectName, actionName, options);
    },
    async getActionRun(runId: string) {
      const b = resolveBridge();
      if (!b.getActionRun) throw new LoambaseTransportError(501, 'Bridge does not support getActionRun');
      return b.getActionRun(runId);
    },
    async listActionRuns(options: ListActionRunsOptions) {
      const b = resolveBridge();
      if (!b.listActionRuns) throw new LoambaseTransportError(501, 'Bridge does not support listActionRuns');
      return b.listActionRuns(options);
    },
    async setUrlState(params: Record<string, string | null>, options?: { replace?: boolean }) {
      const b = resolveBridge();
      if (b.setUrlState) await b.setUrlState(params, options);
    },
    onUrlStateChange(listener: (params: Record<string, string>) => void) {
      const b = explicitBridge || getWindowBridge();
      return b?.onUrlStateChange ? b.onUrlStateChange(listener) : () => {};
    },
    onDataInvalidated(listener) {
      const b = explicitBridge || getWindowBridge();
      return b?.onDataInvalidated ? b.onDataInvalidated(listener) : () => {};
    },
    async exportQuery(objectName, options) {
      const b = resolveBridge();
      if (!b.exportQuery) throw new LoambaseTransportError(501, 'Bridge does not support exportQuery');
      return b.exportQuery(objectName, options);
    },
    views: {
      async tree(params) {
        const b = resolveBridge();
        if (!b.views?.tree) throw new LoambaseTransportError(501, 'Bridge does not support views.tree');
        return b.views.tree(params);
      },
      async gantt(params) {
        const b = resolveBridge();
        if (!b.views?.gantt) throw new LoambaseTransportError(501, 'Bridge does not support views.gantt');
        return b.views.gantt(params);
      },
      async geo(params) {
        const b = resolveBridge();
        if (!b.views?.geo) throw new LoambaseTransportError(501, 'Bridge does not support views.geo');
        return b.views.geo(params);
      },
      async timeline(params) {
        const b = resolveBridge();
        if (!b.views?.timeline) throw new LoambaseTransportError(501, 'Bridge does not support views.timeline');
        return b.views.timeline(params);
      },
    },
    async setActiveSelection(selection) {
      const b = resolveBridge();
      if (b.setActiveSelection) await b.setActiveSelection(selection);
    },
    async openApp(appName, params) {
      const b = resolveBridge();
      if (b.openApp) await b.openApp(appName, params);
    },
    async askAi(prompt, options) {
      const b = resolveBridge();
      if (!b.askAi) throw new LoambaseTransportError(501, 'Bridge does not support askAi');
      return b.askAi(prompt, options);
    },
    async queryMetric<T = Record<string, unknown>>(
      objectName: string,
      metricApiName: string,
      options?: MetricOptions,
    ) {
      try {
        return await resolveBridge().queryMetric<T>(objectName, metricApiName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async queryTimeSeries(
      objectName: string,
      propertyApiName: string,
      options?: TimeSeriesOptions,
    ) {
      try {
        const b = resolveBridge();
        if (!b.queryTimeSeries) throw new LoambaseTransportError(501, 'Bridge does not support queryTimeSeries');
        return await b.queryTimeSeries(objectName, propertyApiName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async simulate<T = BusinessDiffResult>(options: SimulationOptions) {
      try {
        return await resolveBridge().simulate<T>(options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    reasoning: {
      async attribute<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        try {
          const b = resolveBridge();
          if (!b.reasoning?.attribute) throw new LoambaseTransportError(501, 'Bridge does not support reasoning.attribute');
          return await b.reasoning.attribute<T>(params);
        } catch (err) {
          throw wrapBridgeError(err);
        }
      },
      async breakdown<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        try {
          const b = resolveBridge();
          if (!b.reasoning?.breakdown) throw new LoambaseTransportError(501, 'Bridge does not support reasoning.breakdown');
          return await b.reasoning.breakdown<T>(params);
        } catch (err) {
          throw wrapBridgeError(err);
        }
      },
      async trend<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        try {
          const b = resolveBridge();
          if (!b.reasoning?.trend) throw new LoambaseTransportError(501, 'Bridge does not support reasoning.trend');
          return await b.reasoning.trend<T>(params);
        } catch (err) {
          throw wrapBridgeError(err);
        }
      },
      async graph<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        try {
          const b = resolveBridge();
          if (!b.reasoning?.graph) throw new LoambaseTransportError(501, 'Bridge does not support reasoning.graph');
          return await b.reasoning.graph<T>(params);
        } catch (err) {
          throw wrapBridgeError(err);
        }
      },
      async impact<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        try {
          const b = resolveBridge();
          if (!b.reasoning?.impact) throw new LoambaseTransportError(501, 'Bridge does not support reasoning.impact');
          return await b.reasoning.impact<T>(params);
        } catch (err) {
          throw wrapBridgeError(err);
        }
      },
    },
    async evaluateDecision(modelApiName: string, options?: DecisionOptions) {
      try {
        return await resolveBridge().evaluateDecision(modelApiName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async runFunction(functionApiName: string, input?: Record<string, unknown>) {
      try {
        return await resolveBridge().runFunction(functionApiName, { input });
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async runFunctionAsync(functionApiName: string, input?: Record<string, unknown>) {
      try {
        const b = resolveBridge();
        if (!b.runFunctionAsync) throw new LoambaseTransportError(501, 'Bridge does not support runFunctionAsync');
        return await b.runFunctionAsync(functionApiName, { input });
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async getFunctionRun(runId: string) {
      try {
        const b = resolveBridge();
        if (!b.getFunctionRun) throw new LoambaseTransportError(501, 'Bridge does not support getFunctionRun');
        return await b.getFunctionRun(runId);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async simulateFunction<T = BusinessDiffResult>(functionApiName: string, options: Record<string, unknown> = {}) {
      try {
        const b = resolveBridge();
        if (b.simulateFunction) return await b.simulateFunction<T>(functionApiName, options);
        return await b.simulate<T>({
          mode: 'operator',
          operatorId: functionApiName,
          params: (options.params as Record<string, unknown> | undefined) ?? {},
          ...options,
        } as SimulationOptions);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async diagnoseFunction<T = Record<string, unknown>>(functionApiName: string, options: Record<string, unknown> = {}) {
      try {
        const b = resolveBridge();
        if (!b.diagnoseFunction) throw new LoambaseTransportError(501, 'Bridge does not support diagnoseFunction');
        return await b.diagnoseFunction<T>(functionApiName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async runAction(objectName: string, actionName: string, options?: ActionOptions) {
      try {
        return await resolveBridge().runAction(objectName, actionName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async stageAction(objectName: string, actionName: string, options?: ActionOptions) {
      try {
        return await resolveBridge().stageAction(objectName, actionName, options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async stageActionPlan(options: StageActionPlanOptions) {
      try {
        return await resolveBridge().stageActionPlan(options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async exportChangeOrder(options: ExportChangeOrderOptions) {
      try {
        return await resolveBridge().exportChangeOrder(options);
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    async getContext() {
      try {
        return await resolveBridge().getContext();
      } catch (err) {
        throw wrapBridgeError(err);
      }
    },
    onContextChange(listener) {
      const b = explicitBridge || getWindowBridge();
      return b ? b.onContextChange(listener) : () => {};
    },
    async openObject360(objectName: string, primaryKey: string) {
      await resolveBridge().openObject360(objectName, primaryKey);
    },
  };
}

export interface OntologyClientLike {
  getRequestConfig(): {
    baseUrl: string;
    authToken?: string | (() => string | Promise<string>);
    workspaceId?: string;
    tenantId?: string;
    getTraceId?: () => string | undefined;
    headers?: Record<string, string>;
    fetch?: typeof fetch;
  };
}

export interface HttpTransportConfig {
  /** 可直接传入 @loambase/osdk-runtime 的 OntologyClient，实现托管与独立外部前端 100% 同构 */
  client?: OntologyClientLike;
  baseUrl?: string;
  authToken?: string | (() => string | undefined | Promise<string | undefined>);
  workspaceId?: string;
  tenantId?: string;
  getTraceId?: () => string | undefined;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
}

/**
 * 独立外部 React 站点 / 企业门户 HTTP 传输层（直连 Loambase Foundry REST API，与 BridgeTransport 能力 100% 齐平）。
 */
export function createHttpTransport(config: HttpTransportConfig): LoambaseTransport {
  const clientCfg = config.client?.getRequestConfig();
  const rawBaseUrl = config.baseUrl ?? clientCfg?.baseUrl ?? '';
  if (!rawBaseUrl) {
    throw new LoambaseTransportError(400, 'createHttpTransport requires either baseUrl or an OntologyClient instance');
  }
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const fetchFn = config.fetchImpl || clientCfg?.fetch || globalThis.fetch.bind(globalThis);
  const authTokenSource = config.authToken ?? clientCfg?.authToken;
  const workspaceId = config.workspaceId ?? clientCfg?.workspaceId;
  const tenantId = config.tenantId ?? clientCfg?.tenantId;
  const getTraceId = config.getTraceId ?? clientCfg?.getTraceId;
  const staticHeaders = { ...(clientCfg?.headers ?? {}), ...(config.headers ?? {}) };

  async function buildHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...staticHeaders,
      ...extra,
    };
    const token =
      typeof authTokenSource === 'function' ? await authTokenSource() : authTokenSource;
    if (token) headers['Authorization'] = /^bearer\s/i.test(token) ? token : `Bearer ${token}`;
    if (workspaceId) headers['X-Workspace-Id'] = workspaceId;
    if (tenantId) headers['X-Tenant-Id'] = tenantId;
    const tid = getTraceId?.();
    if (tid) headers['X-Trace-Id'] = tid;
    return headers;
  }

  async function postJson<T>(path: string, body: unknown): Promise<{ data: T; traceId?: string }> {
    const headers = await buildHeaders();
    const res = await fetchFn(`${baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const traceId = res.headers.get('x-trace-id') || headers['X-Trace-Id'];
    const json = (await res.json()) as { code?: number; message?: string; data?: T; traceId?: string };
    const effectiveTraceId = json.traceId || traceId;
    if (!res.ok || (typeof json.code === 'number' && json.code !== 0 && json.code !== 200)) {
      throw new LoambaseTransportError(
        json.code ?? res.status,
        json.message || `HTTP ${res.status}`,
        effectiveTraceId,
      );
    }
    return { data: (json.data !== undefined ? json.data : (json as unknown as T)), traceId: effectiveTraceId };
  }

  function compileWhere(where?: Record<string, unknown>): Record<string, unknown> | undefined {
    if (!where) return undefined;
    if ('logicOperator' in where) return where;
    const OP_MAP: Record<string, string> = {
      eq: 'EQUALS',
      $eq: 'EQUALS',
      equals: 'EQUALS',
      ne: 'NOT_EQUALS',
      $ne: 'NOT_EQUALS',
      neq: 'NOT_EQUALS',
      gt: 'GREATER_THAN',
      $gt: 'GREATER_THAN',
      gte: 'GREATER_OR_EQUALS',
      $gte: 'GREATER_OR_EQUALS',
      lt: 'LESS_THAN',
      $lt: 'LESS_THAN',
      lte: 'LESS_OR_EQUALS',
      $lte: 'LESS_OR_EQUALS',
      in: 'IN',
      $in: 'IN',
      nin: 'NOT_IN',
      notIn: 'NOT_IN',
      $notIn: 'NOT_IN',
      contains: 'CONTAINS',
      $contains: 'CONTAINS',
      startsWith: 'STARTS_WITH',
      $startsWith: 'STARTS_WITH',
      endsWith: 'ENDS_WITH',
      $endsWith: 'ENDS_WITH',
      like: 'LIKE',
      $like: 'LIKE',
      ilike: 'ILIKE',
      $ilike: 'ILIKE',
      isNull: 'IS_NULL',
      $isNull: 'IS_NULL',
      isNotNull: 'IS_NOT_NULL',
      $isNotNull: 'IS_NOT_NULL',
      isEmpty: 'IS_EMPTY',
      $isEmpty: 'IS_EMPTY',
      isNotEmpty: 'IS_NOT_EMPTY',
      $isNotEmpty: 'IS_NOT_EMPTY',
      $geoBbox: 'GEO_BBOX',
      $geoWithinDistance: 'GEO_WITHIN_DISTANCE',
      $geoIntersects: 'GEO_INTERSECTS',
      $geoContainsPoint: 'GEO_CONTAINS_POINT',
      $tsAggCompare: 'TS_AGG_COMPARE',
      $tsLatestEq: 'TS_LATEST_EQ',
      $tsMatch: 'TS_MATCH',
    };
    const conditions: Array<Record<string, unknown>> = [];
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === '$and' && Array.isArray(v)) {
        const sub = v
          .map((item) => compileWhere(item as Record<string, unknown>))
          .filter((item): item is Record<string, unknown> => Boolean(item));
        if (sub.length > 0) conditions.push({ logicOperator: 'AND', conditions: sub });
        continue;
      }
      if (k === '$or' && Array.isArray(v)) {
        const sub = v
          .map((item) => compileWhere(item as Record<string, unknown>))
          .filter((item): item is Record<string, unknown> => Boolean(item));
        if (sub.length > 0) conditions.push({ logicOperator: 'OR', conditions: sub });
        continue;
      }
      if (k === '$not' && v && typeof v === 'object' && !Array.isArray(v)) {
        const sub = compileWhere(v as Record<string, unknown>);
        if (sub) conditions.push({ logicOperator: 'NOT', conditions: [sub] });
        continue;
      }
      if (v === null) {
        conditions.push({ propertyApiName: k, operator: 'IS_NULL' });
      } else if (Array.isArray(v)) {
        conditions.push({ propertyApiName: k, operator: 'IN', value: v });
      } else if (typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        const valueRef = typeof obj.valueRef === 'string' && obj.valueRef.trim() ? obj.valueRef.trim() : undefined;
        for (const [opKey, opVal] of Object.entries(obj)) {
          if (opVal === undefined || opKey === 'valueRef') continue;
          const mapped = OP_MAP[opKey];
          if (!mapped) continue;
          if (valueRef) {
            conditions.push({ propertyApiName: k, operator: mapped, valueRef });
          } else if (mapped === 'IS_NULL' || mapped === 'IS_NOT_NULL') {
            conditions.push({
              propertyApiName: k,
              operator: opVal === false ? (mapped === 'IS_NULL' ? 'IS_NOT_NULL' : 'IS_NULL') : mapped,
            });
          } else if (mapped === 'IS_EMPTY' || mapped === 'IS_NOT_EMPTY') {
            conditions.push({
              propertyApiName: k,
              operator: opVal === false ? (mapped === 'IS_EMPTY' ? 'IS_NOT_EMPTY' : 'IS_EMPTY') : mapped,
            });
          } else {
            conditions.push({ propertyApiName: k, operator: mapped, value: opVal });
          }
        }
      } else {
        conditions.push({ propertyApiName: k, operator: 'EQUALS', value: v });
      }
    }
    return conditions.length > 0 ? { logicOperator: 'AND', conditions } : undefined;
  }

  function buildQuerySpecHttp(objectName: string, options: QueryOptions = {}): Record<string, unknown> {
    const page = options.page ?? 1;
    const pageSize = Math.min(Math.max(options.pageSize ?? 50, 1), 200);
    const spec: Record<string, unknown> = {
      objectName,
      page: {
        current: page,
        size: pageSize,
        countTotal: options.countTotal !== false,
        ...(options.cursor !== undefined ? { cursor: options.cursor } : {}),
        ...(options.includeGroupTotal !== undefined ? { includeGroupTotal: options.includeGroupTotal } : {}),
      },
    };
    const filters = compileWhere(options.where);
    if (filters) spec.filters = filters;
    if (options.select?.length) spec.projection = { propertyApiNames: options.select };
    if (options.orderBy?.length) {
      spec.sorts = options.orderBy.map((o) => ({
        propertyApiName: o.propertyApiName || o.field,
        direction: String(o.direction || 'ASC').toUpperCase(),
      }));
    }
    if (options.keyword) spec.keyword = options.keyword;
    if (options.timeRange) spec.timeRange = options.timeRange;
    if (options.semanticSearch) spec.semanticSearch = options.semanticSearch;
    return spec;
  }

  function buildAggregateSpecHttp(objectName: string, options: AggregateOptions): Record<string, unknown> {
    const aggregations = options.metrics.map((m) => {
      const agg: Record<string, unknown> = {};
      if (m.metricApiName) {
        agg.metricApiName = m.metricApiName;
        if (m.operator || m.op) agg.operator = String(m.operator || m.op).toUpperCase();
      } else {
        agg.operator = String(m.operator || m.op || 'SUM').toUpperCase();
        if (m.propertyApiName || m.field) agg.propertyApiName = m.propertyApiName || m.field;
      }
      if (m.alias) agg.alias = m.alias;
      if (m.windowType) agg.windowType = m.windowType;
      if (m.windowAlias) agg.windowAlias = m.windowAlias;
      return agg;
    });
    const groupBy = (options.groupBy || []).map((g) => {
      if (typeof g === 'string') return { propertyApiName: g };
      return {
        propertyApiName: g.propertyApiName || g.field,
        ...(g.timeGranularity ? { timeGranularity: g.timeGranularity } : {}),
        ...(g.alias ? { alias: g.alias } : {}),
        ...(g.fillGaps !== undefined ? { fillGaps: g.fillGaps } : {}),
        ...(g.buckets?.length ? { buckets: g.buckets } : {}),
      };
    });
    const spec: Record<string, unknown> = {
      objectName,
      aggregations,
      groupBy,
      page: {
        current: 1,
        size: options.limit ?? 200,
        countTotal: false,
        includeGroupTotal: options.includeGroupTotal === true,
      },
    };
    const filters = compileWhere(options.where);
    if (filters) spec.filters = filters;
    const having = compileWhere(options.having);
    if (having) spec.having = having;
    if (options.orderBy?.length) {
      spec.sorts = options.orderBy.map((o) => ({
        propertyApiName: o.propertyApiName || o.field,
        direction: String(o.direction || 'ASC').toUpperCase(),
      }));
    }
    if (options.timeRange) spec.timeRange = options.timeRange;
    return spec;
  }

  async function requestJson<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<{ data: T; traceId?: string; status: number }> {
    const headers = await buildHeaders();
    const res = await fetchFn(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
    const traceId = res.headers.get('x-trace-id') || headers['X-Trace-Id'];
    if (res.status === 404 && method === 'GET') {
      return { data: null as unknown as T, traceId, status: 404 };
    }
    const rawText = await res.text();
    let json: { code?: number; message?: string; data?: T; traceId?: string } | null = null;
    if (rawText) {
      try {
        json = JSON.parse(rawText) as { code?: number; message?: string; data?: T; traceId?: string };
      } catch {
        json = null;
      }
    }
    const effectiveTraceId = json?.traceId || traceId;
    if (!res.ok || (json && typeof json.code === 'number' && json.code !== 0 && json.code !== 200)) {
      throw new LoambaseTransportError(
        json?.code ?? res.status,
        json?.message || rawText || `HTTP ${res.status}`,
        effectiveTraceId,
      );
    }
    if (!json) {
      return { data: undefined as unknown as T, traceId: effectiveTraceId, status: res.status };
    }
    return { data: (json.data !== undefined ? json.data : (json as unknown as T)), traceId: effectiveTraceId, status: res.status };
  }

  return {
    mode: 'http',
    async query<T = Record<string, unknown>>(objectName: string, options: QueryOptions = {}) {
      const page = options.page ?? 1;
      const pageSize = Math.min(Math.max(options.pageSize ?? 50, 1), 200);
      const spec = buildQuerySpecHttp(objectName, options);
      const { data: raw, traceId } = await requestJson<Record<string, unknown>>('POST', '/api/v1/ontology/query', spec, options.signal);
      const records = (Array.isArray(raw.records) ? raw.records : []) as T[];
      const pageObj = (raw.page as Record<string, unknown> | undefined) || {};
      const rawTotal = typeof pageObj.total === 'number' ? pageObj.total : null;
      const hasExactTotal =
        pageObj.hasExactTotal === false
          ? false
          : rawTotal !== null && rawTotal >= 0;
      const exactTotal = hasExactTotal && rawTotal !== null && rawTotal >= 0 ? rawTotal : null;
      const total = exactTotal ?? records.length;
      const resolvedPage = typeof pageObj.current === 'number' ? pageObj.current : page;
      const resolvedPageSize = typeof pageObj.size === 'number' ? pageObj.size : pageSize;
      const nextCursor = pageObj.nextCursor !== undefined ? (pageObj.nextCursor as string | null) : undefined;
      const hasMore =
        typeof pageObj.hasMore === 'boolean'
          ? pageObj.hasMore
          : pageObj.hasMore === null
            ? null
            : nextCursor
              ? true
              : hasExactTotal
                ? (resolvedPage - 1) * resolvedPageSize + records.length < total
                : null;
      return {
        records,
        total,
        exactTotal,
        hasExactTotal,
        hasMore,
        page: resolvedPage,
        pageSize: resolvedPageSize,
        nextCursor,
        dataAsOf: typeof raw.dataAsOf === 'string' ? raw.dataAsOf : undefined,
        maskedProperties:
          raw.maskedProperties && typeof raw.maskedProperties === 'object'
            ? (raw.maskedProperties as Record<string, string>)
            : {},
        semantics: typeof raw.semantics === 'string' ? raw.semantics : undefined,
        warnings: Array.isArray(raw.warnings) ? (raw.warnings as string[]) : [],
        traceId,
      };
    },
    async queryBatch(queries, options) {
      const compiled: Record<string, Record<string, unknown>> = {};
      for (const [k, entry] of Object.entries(queries)) {
        if (entry.kind === 'aggregate') {
          compiled[k] = buildAggregateSpecHttp(entry.objectName, entry.options as AggregateOptions);
        } else if (entry.kind === 'traverse') {
          const t = entry.options as TraverseOptions;
          compiled[k] = {
            objectName: entry.objectName,
            primaryKeyValue: t.primaryKey,
            traversal: { linkName: t.linkName, direction: t.direction || 'BOTH', maxDepth: t.maxDepth ?? 2, maxNodes: t.maxNodes ?? 200, maxEdges: t.maxEdges ?? 400 },
          };
        } else {
          compiled[k] = buildQuerySpecHttp(entry.objectName, entry.options as QueryOptions | undefined);
        }
      }
      const { data: raw, traceId } = await requestJson<BatchQueryResult>(
        'POST',
        '/api/v1/ontology/query:batch',
        { queries: compiled, failFast: options?.failFast === true },
        options?.signal,
      );
      return { ...raw, traceId };
    },
    async facets(objectName, options) {
      const { data: raw, traceId } = await requestJson<FacetResult>(
        'POST',
        '/api/v1/ontology/query:facets',
        {
          objectName,
          filters: compileWhere(options.where),
          timeRange: options.timeRange,
          keyword: options.keyword,
          facets: options.facets.map((f) => (typeof f === 'string' ? { propertyApiName: f } : f)),
        },
        options.signal,
      );
      return { ...raw, traceId };
    },
    async aggregate<T = Record<string, unknown>>(objectName: string, options: AggregateOptions) {
      const { data: raw, traceId } = await requestJson<Record<string, unknown>>(
        'POST',
        '/api/v1/ontology/query',
        buildAggregateSpecHttp(objectName, options),
        options.signal,
      );
      const records = (Array.isArray(raw.records) ? raw.records : []) as T[];
      const pageObj = (raw.page as Record<string, unknown> | undefined) || {};
      const rawTotal = typeof pageObj.total === 'number' ? pageObj.total : null;
      const hasExactTotal =
        pageObj.hasExactTotal === false
          ? false
          : rawTotal !== null && rawTotal >= 0;
      const exactTotal = hasExactTotal && rawTotal !== null && rawTotal >= 0 ? rawTotal : null;
      const total = exactTotal ?? records.length;
      const hasMore =
        typeof pageObj.hasMore === 'boolean'
          ? pageObj.hasMore
          : pageObj.hasMore === null
            ? null
            : hasExactTotal
              ? records.length < total
              : null;
      return {
        records,
        total,
        exactTotal,
        hasExactTotal,
        hasMore,
        dataAsOf: typeof raw.dataAsOf === 'string' ? raw.dataAsOf : undefined,
        maskedProperties: (raw.maskedProperties as Record<string, string>) || {},
        warnings: Array.isArray(raw.warnings) ? (raw.warnings as string[]) : [],
        traceId,
      };
    },
    async traverse(objectName: string, options: TraverseOptions) {
      const { data: raw, traceId } = await requestJson<Record<string, unknown>>(
        'POST',
        '/api/v1/ontology/query',
        {
          objectName,
          primaryKeyValue: options.primaryKey,
          traversal: { linkName: options.linkName, direction: options.direction || 'BOTH', maxDepth: options.maxDepth ?? 2, maxNodes: options.maxNodes ?? 200, maxEdges: options.maxEdges ?? 400 },
        },
        options.signal,
      );
      const g = (raw.graph as TraverseResult['graph'] | undefined) || { nodes: [], edges: [] };
      return {
        graph: g,
        maskedProperties: (raw.maskedProperties as Record<string, string>) || {},
        warnings: Array.isArray(raw.warnings) ? (raw.warnings as string[]) : [],
        traceId,
      };
    },
    async getSchema(objectName: string) {
      const { data } = await requestJson<ObjectRuntimeMeta>('GET', `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/runtime-meta`);
      return data;
    },
    async getCapabilities() {
      return {};
    },
    storage: {
      async get<T = unknown>(key: string, scope: 'USER' | 'WORKSPACE' = 'USER') {
        const { data } = await requestJson<AppStateItem<T> | null>(
          'GET',
          `/api/v1/apps/external-portal/state/${encodeURIComponent(key)}?scope=${encodeURIComponent(scope)}`,
        );
        return data;
      },
      async set<T = unknown>(key: string, value: T, opts?: { scope?: 'USER' | 'WORKSPACE'; expectedVersion?: number }) {
        const { data } = await requestJson<AppStateItem<T>>(
          'PUT',
          `/api/v1/apps/external-portal/state/${encodeURIComponent(key)}`,
          { scope: opts?.scope || 'USER', value, expectedVersion: opts?.expectedVersion },
        );
        return data;
      },
      async delete(key: string, scope: 'USER' | 'WORKSPACE' = 'USER') {
        const { data } = await requestJson<boolean>(
          'DELETE',
          `/api/v1/apps/external-portal/state/${encodeURIComponent(key)}?scope=${encodeURIComponent(scope)}`,
        );
        return Boolean(data);
      },
      async list<T = unknown>(opts?: { scope?: 'USER' | 'WORKSPACE'; prefix?: string }) {
        const qs = new URLSearchParams({ scope: opts?.scope || 'USER' });
        if (opts?.prefix) qs.set('prefix', opts.prefix);
        const { data } = await requestJson<Array<AppStateItem<T>>>('GET', `/api/v1/apps/external-portal/state?${qs.toString()}`);
        return Array.isArray(data) ? data : [];
      },
    },
    async dryRunAction(objectName, actionName, options = {}) {
      const { data } = await requestJson<Record<string, unknown>>(
        'POST',
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/dry-run`,
        {
          primary_key_value: options.primaryKeyValue,
          primary_key_values: options.primaryKeyValues,
          input: options.input || {},
          idempotencyKey: options.idempotencyKey || `dry_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        },
      );
      return data;
    },
    async getActionRun(runId) {
      const { data } = await requestJson<ActionRunListItem>('GET', `/api/v1/actions/runs/${encodeURIComponent(runId)}`);
      return data;
    },
    async listActionRuns(options) {
      const qs = new URLSearchParams();
      if (options.objectName) qs.set('objectName', options.objectName);
      if (options.primaryKeyValue) qs.set('primaryKeyValue', options.primaryKeyValue);
      if (options.actionName) qs.set('actionName', options.actionName);
      if (options.stageId) qs.set('stageId', options.stageId);
      if (options.decisionId) qs.set('decisionId', options.decisionId);
      if (options.status) qs.set('status', options.status);
      qs.set('current', String(options.current ?? 1));
      qs.set('size', String(options.size ?? 20));
      const { data } = await requestJson<ListActionRunsResponse>('GET', `/api/v1/actions/runs?${qs.toString()}`);
      return data;
    },
    async exportQuery(objectName, options = {}) {
      const headers = await buildHeaders();
      const format = String(options.format || 'CSV').toUpperCase() === 'XLSX' ? 'XLSX' : 'CSV';
      const res = await fetchFn(`${baseUrl}/api/v1/ontology/query:export`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          query: buildQuerySpecHttp(objectName, options),
          format,
          fileName: options.fileName,
          columns: options.columns,
          maxRows: options.maxRows,
        }),
        signal: options.signal,
      });
      if (!res.ok) {
        throw new LoambaseTransportError(res.status, `Export failed (HTTP ${res.status})`);
      }
      const buffer = await res.arrayBuffer();
      const fileName = options.fileName || `${objectName}.${format.toLowerCase()}`;
      const mimeType = res.headers.get('content-type') || (format === 'XLSX' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=UTF-8');
      if (options.download && typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([buffer], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return {
        buffer,
        fileName,
        mimeType,
        rowCount: Number(res.headers.get('x-export-row-count') || '0'),
        truncated: res.headers.get('x-export-truncated') === 'true',
      };
    },
    views: {
      async tree(params) {
        const { data } = await requestJson<Record<string, unknown>>('POST', '/api/v1/view-runtime/tree/query', params);
        return data;
      },
      async gantt(params) {
        const { data } = await requestJson<Record<string, unknown>>('POST', '/api/v1/view-runtime/gantt/plan', params);
        return data;
      },
      async geo(params) {
        const { data } = await requestJson<Record<string, unknown>>('POST', '/api/v1/view-runtime/geo/query', params);
        return data;
      },
      async timeline(params) {
        const { data } = await requestJson<Record<string, unknown>>('POST', '/api/v1/view-runtime/timeline/assemble', params);
        return data;
      },
    },
    onDataInvalidated(listener) {
      if (typeof AbortController === 'undefined') return () => {};
      const ctrl = new AbortController();
      void (async () => {
        try {
          const headers = await buildHeaders({ Accept: 'text/event-stream' });
          const res = await fetchFn(`${baseUrl}/api/v1/events/stream`, { headers, signal: ctrl.signal });
          if (!res.ok || !res.body) return;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          while (!ctrl.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let idx = buf.indexOf('\n\n');
            while (idx >= 0) {
              const block = buf.slice(0, idx);
              buf = buf.slice(idx + 2);
              idx = buf.indexOf('\n\n');
              let evtName = '';
              const dataLines: string[] = [];
              for (const line of block.split(/\r?\n/)) {
                if (line.startsWith('event:')) evtName = line.slice(6).trim();
                else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
              }
              if (evtName === 'dataInvalidated' && dataLines.length > 0) {
                try {
                  listener(JSON.parse(dataLines.join('\n')) as DataInvalidatedEvent);
                } catch {
                  // ignore malformed frame
                }
              }
            }
          }
        } catch {
          // closed or unreachable
        }
      })();
      return () => ctrl.abort();
    },
    async queryMetric<T = Record<string, unknown>>(
      objectName: string,
      metricApiName: string,
      options: MetricOptions = {},
    ) {
      const alias = options.alias || metricApiName;
      const filters = compileWhere(options.where);
      const isAdvanced =
        options.metricType === 'DERIVED' ||
        options.metricType === 'COMPOSITE' ||
        options.metricType === 'CROSS_OBJECT' ||
        (Array.isArray(options.timeCompare) && options.timeCompare.length > 0);
      if (isAdvanced) {
        const filterList = Array.isArray((filters as { conditions?: unknown[] } | undefined)?.conditions)
          ? ((filters as { conditions: Array<Record<string, unknown>> }).conditions).map((c) => ({
              field: c.propertyApiName ?? c.field,
              operator: c.operator ?? 'EQUALS',
              ...(c.value !== undefined ? { value: c.value } : {}),
            }))
          : [];
        const { data: batch, traceId } = await postJson<Record<string, unknown>>(
          '/api/v1/view-runtime/dashboard/query',
          {
            metricQueries: {
              q1: {
                objectName,
                metricApiName,
                groupBy: (options.groupBy || []).map((g) => (typeof g === 'string' ? g : g.propertyApiName || g.field)).filter(Boolean),
                filters: filterList,
                timeRange: options.timeRange,
                timeCompare: options.timeCompare,
                limit: options.limit,
                sorts: options.orderBy?.map((o) => ({
                  field: o.propertyApiName || o.field,
                  order: String(o.direction || 'ASC').toUpperCase(),
                })),
              },
            },
          },
        );
        const errors = (batch.errors as Record<string, string> | undefined) || {};
        if (errors.q1) {
          throw new LoambaseTransportError(400, errors.q1, traceId);
        }
        const results = (batch.results as Record<string, Record<string, unknown>> | undefined) || {};
        const q1 = results.q1 || batch;
        const rows = (Array.isArray(q1.rows) ? q1.rows : Array.isArray(q1.records) ? q1.records : []) as T[];
        const firstRow = rows[0] as Record<string, unknown> | undefined;
        const candidateVal =
          q1.value ??
          firstRow?.[alias] ??
          firstRow?.[metricApiName] ??
          firstRow?.value;
        const numericVal =
          candidateVal !== null && candidateVal !== undefined && candidateVal !== ''
            ? Number(candidateVal)
            : NaN;
        const value = Number.isFinite(numericVal) ? numericVal : null;
        return {
          value,
          rows,
          maskedProperties:
            q1.maskedProperties && typeof q1.maskedProperties === 'object'
              ? (q1.maskedProperties as Record<string, string>)
              : {},
          warnings: Array.isArray(q1.warnings) ? (q1.warnings as string[]) : [],
          traceId,
        };
      }
      const spec: Record<string, unknown> = {
        objectName,
        aggregations: [{ metricApiName, alias }],
        groupBy: (options.groupBy || []).map((g) =>
          typeof g === 'string' ? { propertyApiName: g } : { propertyApiName: g.propertyApiName || g.field, timeGranularity: g.timeGranularity, alias: g.alias },
        ),
        page: { current: 1, size: options.limit ?? 200, countTotal: false },
      };
      if (filters) spec.filters = filters;
      if (options.timeRange) spec.timeRange = options.timeRange;
      const { data: raw, traceId } = await postJson<Record<string, unknown>>('/api/v1/ontology/query', spec);
      const rows = (Array.isArray(raw.records) ? raw.records : Array.isArray(raw.aggregations) ? raw.aggregations : []) as T[];
      const first = rows[0] as Record<string, unknown> | undefined;
      const rawVal = first ? first[alias] ?? first.value : null;
      const value = rawVal !== null && rawVal !== undefined && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : null;
      return {
        value,
        rows,
        maskedProperties:
          raw.maskedProperties && typeof raw.maskedProperties === 'object'
            ? (raw.maskedProperties as Record<string, string>)
            : {},
        warnings: Array.isArray(raw.warnings) ? (raw.warnings as string[]) : [],
        traceId,
      };
    },
    async queryTimeSeries(
      objectName: string,
      propertyApiName: string,
      options: TimeSeriesOptions = {},
    ) {
      const { signal, timeoutMs: _t, ...body } = options;
      const { data, traceId } = await requestJson<TimeSeriesResult>(
        'POST',
        `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/timeseries/${encodeURIComponent(propertyApiName)}:query`,
        body,
        signal,
      );
      return { ...data, traceId };
    },
    async getMyPermissions() {
      const { data, traceId } = await requestJson<MyPermissionsResult>(
        'GET',
        '/api/v1/access-control/my-permissions',
      );
      return {
        workspaceId: data?.workspaceId,
        permissions: data?.permissions ?? {},
        globalRoles: Array.isArray(data?.globalRoles) ? data.globalRoles : [],
        traceId,
      };
    },
    async simulate<T = BusinessDiffResult>(options: SimulationOptions) {
      const endpoint =
        options.mode === 'operator'
          ? '/api/v1/reasoning/simulations/operator'
          : options.mode === 'action_plan'
            ? '/api/v1/reasoning/simulations/action-plan'
            : options.mode === 'slice'
              ? '/api/v1/reasoning/simulations/slice'
              : '/api/v1/reasoning/simulations';
      const { data, traceId } = await postJson<Record<string, unknown>>(endpoint, options);
      return { ...data, traceId } as T;
    },
    reasoning: {
      async attribute<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        const { signal, timeoutMs: _t, ...body } = params;
        const { data, traceId } = await requestJson<Record<string, unknown>>('POST', '/api/v1/reasoning/attributions', body, signal);
        return { ...data, traceId } as T;
      },
      async breakdown<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        const { signal, timeoutMs: _t, ...body } = params;
        const { data, traceId } = await requestJson<Record<string, unknown>>('POST', '/api/v1/reasoning/breakdowns', body, signal);
        return { ...data, traceId } as T;
      },
      async trend<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        const { signal, timeoutMs: _t, ...body } = params;
        const { data, traceId } = await requestJson<Record<string, unknown>>('POST', '/api/v1/reasoning/trends', body, signal);
        return { ...data, traceId } as T;
      },
      async graph<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        const { signal, timeoutMs: _t, ...body } = params;
        const { data, traceId } = await requestJson<Record<string, unknown>>('POST', '/api/v1/reasoning/graph', body, signal);
        return { ...data, traceId } as T;
      },
      async impact<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        const { signal, timeoutMs: _t, ...body } = params;
        const { data, traceId } = await requestJson<Record<string, unknown>>('POST', '/api/v1/reasoning/impacts', body, signal);
        return { ...data, traceId } as T;
      },
    },
    async evaluateDecision(modelApiName: string, options: DecisionOptions = {}) {
      const { data, traceId } = await postJson<DecisionVerdictResult>(
        `/api/v1/ontology/decision-models/${encodeURIComponent(modelApiName)}:evaluate`,
        options,
      );
      return { ...data, traceId };
    },
    async runFunction(functionApiName: string, input: Record<string, unknown> = {}) {
      const { data, traceId } = await postJson<unknown>(
        `/api/v1/functions/${encodeURIComponent(functionApiName)}/execute`,
        input,
      );
      return { result: data, traceId };
    },
    async runFunctionAsync(functionApiName: string, input: Record<string, unknown> = {}) {
      const { data, traceId } = await postJson<FunctionRunResult>(
        `/api/v1/functions/${encodeURIComponent(functionApiName)}:execute-async`,
        input,
      );
      return { ...data, traceId };
    },
    async getFunctionRun(runId: string) {
      const { data, traceId } = await requestJson<FunctionRunResult>(
        'GET',
        `/api/v1/ontology/functions/runs/${encodeURIComponent(runId)}`,
      );
      return { ...data, traceId };
    },
    async simulateFunction<T = BusinessDiffResult>(functionApiName: string, options: Record<string, unknown> = {}) {
      const { data, traceId } = await postJson<Record<string, unknown>>(
        `/api/v1/functions/${encodeURIComponent(functionApiName)}:simulate`,
        options,
      );
      return { ...data, traceId } as T;
    },
    async diagnoseFunction<T = Record<string, unknown>>(functionApiName: string, options: Record<string, unknown> = {}) {
      const { data, traceId } = await postJson<Record<string, unknown>>(
        `/api/v1/functions/${encodeURIComponent(functionApiName)}:diagnose`,
        options,
      );
      return { ...data, traceId } as T;
    },
    async runAction(objectName: string, actionName: string, options: ActionOptions = {}) {
      const idempotencyKey =
        options.idempotencyKey || `http_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const { data, traceId } = await postJson<ActionResponse>(
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/run`,
        {
          primary_key_value: options.primaryKeyValue,
          primary_key_values: options.primaryKeyValues,
          input: options.input || {},
          idempotencyKey,
          purpose: options.purpose,
          scenario: options.scenario,
          decision_id: options.decisionId,
          risk_level: options.riskLevel,
        },
      );
      return { ...data, affectedObjects: [objectName], traceId };
    },
    async stageAction(objectName: string, actionName: string, options: ActionOptions = {}) {
      const idempotencyKey =
        options.idempotencyKey || `http_stage_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const { data, traceId } = await postJson<ActionResponse>(
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/stage`,
        {
          primary_key_value: options.primaryKeyValue,
          primary_key_values: options.primaryKeyValues,
          input: options.input || {},
          idempotencyKey,
          purpose: options.purpose,
          scenario: options.scenario,
          decision_id: options.decisionId,
          risk_level: options.riskLevel,
        },
      );
      return { ...data, affectedObjects: [objectName], traceId };
    },
    async stageActionPlan(options: StageActionPlanOptions) {
      const idempotencyKey =
        options.idempotencyKey || `http_plan_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const { data, traceId } = await postJson<StageActionPlanResponse>('/api/v1/actions/stage-plan', {
        ...options,
        idempotencyKey,
      });
      return { ...data, affectedObjects: Array.from(new Set(options.actions.map((a) => a.objectName))), traceId };
    },
    async exportChangeOrder(options: ExportChangeOrderOptions) {
      const headers = await buildHeaders();
      const res = await fetchFn(`${baseUrl}/api/v1/actions/runs:export`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...options, format: options.format || 'csv' }),
      });
      const traceId = res.headers.get('x-trace-id') || headers['X-Trace-Id'];
      if (!res.ok) {
        throw new LoambaseTransportError(res.status, `Export failed (HTTP ${res.status})`, traceId);
      }
      const blob = await res.blob();
      const filename = `loambase-change-order.${options.format || 'csv'}`;
      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return {
        filename,
        contentType: res.headers.get('content-type') || 'text/csv; charset=UTF-8',
        rowCount: Number(res.headers.get('x-change-order-rows') || '0') || undefined,
        downloaded: true,
        traceId,
      };
    },
    async getContext(): Promise<HostContext> {
      return {
        protocolVersion: '2.0',
        appName: 'external-portal',
        workspaceId: config.workspaceId || '',
        theme: 'light',
        themeMode: 'inherit',
        density: 'comfortable',
        locale: 'zh-CN',
        embed: false,
        definitionRef: 'published',
      };
    },
    onContextChange() {
      return () => {};
    },
    async openObject360(objectName: string, primaryKey: string) {
      if (typeof window !== 'undefined') {
        window.open(`${baseUrl}/explorer/${encodeURIComponent(objectName)}/${encodeURIComponent(primaryKey)}`, '_blank');
      }
    },
  };
}

export interface LoambaseFixtureSet {
  objects: Record<string, Array<Record<string, unknown>>>;
  maskedProperties?: Record<string, Record<string, string>>;
  metrics?: Record<string, MetricResult | ((opts?: MetricOptions) => MetricResult)>;
  timeSeries?: Record<string, TimeSeriesResult | ((opts?: TimeSeriesOptions) => TimeSeriesResult)>;
  simulations?: Record<string, BusinessDiffResult | ((opts: SimulationOptions) => BusinessDiffResult)>;
  reasoning?: Partial<{
    attribute: (params: ReasoningQueryOptions) => Record<string, unknown>;
    breakdown: (params: ReasoningQueryOptions) => Record<string, unknown>;
    trend: (params: ReasoningQueryOptions) => Record<string, unknown>;
    graph: (params: ReasoningQueryOptions) => Record<string, unknown>;
    impact: (params: ReasoningQueryOptions) => Record<string, unknown>;
  }>;
  decisions?: Record<string, DecisionVerdictResult | ((opts?: DecisionOptions) => DecisionVerdictResult)>;
  functions?: Record<string, (input?: Record<string, unknown>) => unknown>;
  permissions?: MyPermissionsResult;
  context?: Partial<HostContext>;
}

/**
 * 离线脱敏沙箱 / 免登录微沙盘传输层。
 * 默认 `forbidInHost: true`：严禁在托管宿主 iframe (`host`) 中静默回退到 Fixture 假数据！
 */
export function createFixtureTransport(
  fixtures: LoambaseFixtureSet,
  options: { forbidInHost?: boolean } = {},
): LoambaseTransport {
  if (options.forbidInHost !== false && isRunningInHostedIframe()) {
    throw new LoambaseTransportError(
      403,
      'FixtureTransport is strictly forbidden inside hosted Loambase runtime (no silent mock fallback).',
    );
  }

  const mutableObjects: Record<string, Array<Record<string, unknown>>> = {};
  for (const [k, v] of Object.entries(fixtures.objects || {})) {
    mutableObjects[k] = v.map((row) => ({ ...row }));
  }
  const storageMap = new Map<string, AppStateItem>();
  const actionRunsLog: ActionRunListItem[] = [];
  const urlListeners = new Set<(params: Record<string, string>) => void>();
  const invalidationListeners = new Set<(event: DataInvalidatedEvent) => void>();
  const currentUrlState: Record<string, string> = {};

  function emitInvalidation(objectNames: string[], eventType = 'ACTION_COMMITTED') {
    const evt: DataInvalidatedEvent = {
      eventType,
      objectNames,
      occurredAt: new Date().toISOString(),
    };
    for (const fn of invalidationListeners) fn(evt);
  }

  function filterRows(objectName: string, opts: { where?: Record<string, unknown>; keyword?: string } = {}) {
    let rows = [...(mutableObjects[objectName] || [])];
    if (opts.where && !('logicOperator' in opts.where)) {
      for (const [k, v] of Object.entries(opts.where)) {
        if (v === undefined) continue;
        rows = rows.filter((r) => {
          if (Array.isArray(v)) return v.includes(r[k]);
          if (v && typeof v === 'object') {
            const cond = v as Record<string, unknown>;
            const rv = r[k];
            if (cond.eq !== undefined && rv !== cond.eq) return false;
            if (cond.gt !== undefined && !(Number(rv) > Number(cond.gt))) return false;
            if (cond.gte !== undefined && !(Number(rv) >= Number(cond.gte))) return false;
            if (cond.lt !== undefined && !(Number(rv) < Number(cond.lt))) return false;
            if (cond.lte !== undefined && !(Number(rv) <= Number(cond.lte))) return false;
            if (cond.ilike !== undefined && !String(rv ?? '').toLowerCase().includes(String(cond.ilike).toLowerCase())) return false;
            if (cond.contains !== undefined && !String(rv ?? '').includes(String(cond.contains))) return false;
            if (Array.isArray(cond.in) && !cond.in.includes(rv)) return false;
            return true;
          }
          return r[k] === v;
        });
      }
    }
    if (opts.keyword) {
      const kw = opts.keyword.toLowerCase();
      rows = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(kw));
    }
    return rows;
  }

  function applySortRows(rows: Array<Record<string, unknown>>, orderBy?: QueryOptions['orderBy']) {
    if (!orderBy || orderBy.length === 0) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      for (const s of orderBy) {
        const key = s.propertyApiName || s.field || '';
        if (!key) continue;
        const dir = String(s.direction || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
        const av = a[key];
        const bv = b[key];
        if (av === bv) continue;
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
        return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
      }
      return 0;
    });
    return copy;
  }

  return {
    mode: 'fixture',
    async query<T = Record<string, unknown>>(objectName: string, opts: QueryOptions = {}) {
      const rows = applySortRows(filterRows(objectName, opts), opts.orderBy);
      const total = rows.length;
      const page = opts.page ?? 1;
      const pageSize = opts.pageSize ?? 50;
      const startIdx = opts.cursor && opts.cursor.startsWith('fix:') ? Number(opts.cursor.slice(4)) || 0 : (page - 1) * pageSize;
      const slice = rows.slice(startIdx, startIdx + pageSize);
      const nextCursor = startIdx + pageSize < total ? `fix:${startIdx + pageSize}` : null;
      return {
        records: slice as T[],
        total,
        exactTotal: total,
        hasExactTotal: true,
        hasMore: startIdx + pageSize < total,
        page,
        pageSize,
        nextCursor,
        dataAsOf: new Date().toISOString(),
        maskedProperties: fixtures.maskedProperties?.[objectName] || {},
        traceId: 'fixture-local',
      };
    },
    async queryBatch(queries) {
      const results: BatchQueryResult['results'] = {};
      for (const [k, entry] of Object.entries(queries)) {
        if (entry.kind === 'aggregate') {
          const aggRes = await this.aggregate!(entry.objectName, entry.options as AggregateOptions);
          results[k] = { ok: true, result: aggRes };
        } else if (entry.kind === 'traverse') {
          const trRes = await this.traverse!(entry.objectName, entry.options as TraverseOptions);
          results[k] = { ok: true, result: trRes };
        } else {
          const qRes = await this.query(entry.objectName, entry.options as QueryOptions | undefined);
          results[k] = { ok: true, result: qRes };
        }
      }
      return { executedAt: new Date().toISOString(), results, traceId: 'fixture-local' };
    },
    async facets(objectName, opts) {
      const facets: FacetResult['facets'] = {};
      const maskedMap = fixtures.maskedProperties?.[objectName] || {};
      for (const spec of opts.facets) {
        const prop = typeof spec === 'string' ? spec : spec.propertyApiName;
        const limit = typeof spec === 'string' ? 20 : spec.limit ?? 20;
        const excludeSelf = typeof spec === 'object' && spec.excludeSelfFilter === true;
        let effectiveWhere = opts.where;
        if (excludeSelf && opts.where && !('logicOperator' in opts.where) && prop in opts.where) {
          effectiveWhere = { ...opts.where };
          delete effectiveWhere[prop];
        }
        const rows = filterRows(objectName, { where: effectiveWhere, keyword: opts.keyword });
        if (maskedMap[prop]) {
          facets[prop] = { propertyApiName: prop, masked: true, totalDistinct: 0, buckets: [] };
          continue;
        }
        const counts = new Map<string, { value: unknown; count: number }>();
        for (const r of rows) {
          const val = r[prop];
          const k = val === null || val === undefined ? '__null__' : String(val);
          const prev = counts.get(k);
          if (prev) prev.count += 1;
          else counts.set(k, { value: val ?? null, count: 1 });
        }
        const sorted = Array.from(counts.values()).sort((a, b) => b.count - a.count);
        facets[prop] = { propertyApiName: prop, masked: false, totalDistinct: sorted.length, buckets: sorted.slice(0, limit) };
      }
      return { executedAt: new Date().toISOString(), facets, traceId: 'fixture-local' };
    },
    async aggregate<T = Record<string, unknown>>(objectName: string, opts: AggregateOptions) {
      const rows = filterRows(objectName, { where: opts.where });
      const groups = new Map<string, { dims: Record<string, unknown>; rows: Array<Record<string, unknown>> }>();
      const gbSpecs = opts.groupBy || [];
      for (const row of rows) {
        const dims: Record<string, unknown> = {};
        const keyParts: string[] = [];
        for (const gb of gbSpecs) {
          const field = typeof gb === 'string' ? gb : gb.propertyApiName || gb.field || '';
          const alias = typeof gb === 'string' ? field : gb.alias || field;
          let val: unknown = row[field];
          if (typeof gb === 'object' && gb.buckets?.length) {
            const num = Number(val);
            const hit = gb.buckets.find((b) => (b.min === undefined || num >= b.min) && (b.max === undefined || num < b.max));
            val = hit ? hit.label || `[${hit.min ?? '-inf'},${hit.max ?? '+inf'})` : 'OTHER';
          }
          dims[alias] = val;
          keyParts.push(`${alias}=${String(val ?? '')}`);
        }
        const gKey = keyParts.join('|') || '__all__';
        if (!groups.has(gKey)) groups.set(gKey, { dims, rows: [] });
        groups.get(gKey)!.rows.push(row);
      }
      const out: Array<Record<string, unknown>> = [];
      for (const g of groups.values()) {
        const rec: Record<string, unknown> = { ...g.dims };
        for (const m of opts.metrics) {
          const op = String(m.operator || m.op || 'SUM').toUpperCase();
          const field = m.propertyApiName || m.field || '';
          const alias = m.alias || `${op.toLowerCase()}_${field || 'all'}`;
          const nums = g.rows.map((r) => Number(r[field])).filter((n) => Number.isFinite(n));
          if (op === 'COUNT' || op === 'COUNT_DISTINCT') rec[alias] = op === 'COUNT_DISTINCT' ? new Set(g.rows.map((r) => r[field])).size : g.rows.length;
          else if (op === 'AVG') rec[alias] = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
          else if (op === 'MIN') rec[alias] = nums.length ? Math.min(...nums) : 0;
          else if (op === 'MAX') rec[alias] = nums.length ? Math.max(...nums) : 0;
          else rec[alias] = nums.reduce((a, b) => a + b, 0);
        }
        out.push(rec);
      }
      for (const m of opts.metrics) {
        if (!m.windowType) continue;
        const op = String(m.operator || m.op || 'SUM').toUpperCase();
        const field = m.propertyApiName || m.field || '';
        const alias = m.alias || `${op.toLowerCase()}_${field || 'all'}`;
        const wAlias = m.windowAlias || `${alias}_${m.windowType.toLowerCase()}`;
        const totalSum = out.reduce((s, r) => s + (Number(r[alias]) || 0), 0);
        let running = 0;
        const sortedForRank = [...out].map((r) => Number(r[alias]) || 0).sort((a, b) => b - a);
        for (const r of out) {
          const v = Number(r[alias]) || 0;
          if (m.windowType === 'SHARE_OF_TOTAL') r[wAlias] = totalSum === 0 ? 0 : Number((v / totalSum).toFixed(4));
          else if (m.windowType === 'RUNNING_SUM') { running += v; r[wAlias] = running; }
          else if (m.windowType === 'RANK') r[wAlias] = sortedForRank.indexOf(v) + 1;
        }
      }
      return {
        records: out.slice(0, opts.limit ?? 200) as T[],
        total: opts.includeGroupTotal ? out.length : -1,
        dataAsOf: new Date().toISOString(),
        maskedProperties: fixtures.maskedProperties?.[objectName] || {},
        traceId: 'fixture-local',
      };
    },
    async traverse(objectName, opts) {
      const rows = mutableObjects[objectName] || [];
      return {
        graph: {
          nodes: rows.slice(0, opts.maxNodes ?? 50).map((r, i) => ({ id: String(r.id ?? r.entity_id ?? i), objectName, properties: r })),
          edges: [],
        },
        maskedProperties: fixtures.maskedProperties?.[objectName] || {},
        traceId: 'fixture-local',
      };
    },
    async getSchema(objectName) {
      const sample = (mutableObjects[objectName] || [])[0] || {};
      const masked = fixtures.maskedProperties?.[objectName] || {};
      return {
        objectName,
        displayName: objectName,
        properties: Object.keys(sample).map((k) => ({
          apiName: k,
          displayName: k,
          dataType: typeof sample[k] === 'number' ? 'DOUBLE' : 'STRING',
          masked: Boolean(masked[k]),
        })),
        links: [],
        metrics: [],
        actions: [],
      };
    },
    async getCapabilities() {
      return { allowedObjects: Object.keys(mutableObjects), capabilities: ['storage', 'media'] };
    },
    async getMyPermissions() {
      return (
        fixtures.permissions ?? {
          workspaceId: fixtures.context?.workspaceId || 'sandbox',
          permissions: {},
          globalRoles: ['ADMIN'],
          traceId: 'fixture-local',
        }
      );
    },
    storage: {
      async get<T = unknown>(key: string, scope: 'USER' | 'WORKSPACE' = 'USER') {
        const hit = storageMap.get(`${scope}:${key}`);
        return hit ? (hit as AppStateItem<T>) : null;
      },
      async set<T = unknown>(key: string, value: T, opts?: { scope?: 'USER' | 'WORKSPACE'; expectedVersion?: number }) {
        const scope = opts?.scope || 'USER';
        const fullKey = `${scope}:${key}`;
        const existing = storageMap.get(fullKey);
        if (opts?.expectedVersion !== undefined && (existing?.version ?? 0) !== opts.expectedVersion) {
          throw new LoambaseTransportError(409, 'Version conflict on fixture storage key: ' + key, 'fixture-local');
        }
        const item: AppStateItem<T> = { key, scope, value, version: (existing?.version ?? 0) + 1, updatedAt: new Date().toISOString() };
        storageMap.set(fullKey, item as AppStateItem);
        return item;
      },
      async delete(key: string, scope: 'USER' | 'WORKSPACE' = 'USER') {
        return storageMap.delete(`${scope}:${key}`);
      },
      async list<T = unknown>(opts?: { scope?: 'USER' | 'WORKSPACE'; prefix?: string }) {
        const scope = opts?.scope || 'USER';
        const prefix = opts?.prefix || '';
        return Array.from(storageMap.values()).filter((item) => item.scope === scope && item.key.startsWith(prefix)) as Array<AppStateItem<T>>;
      },
    },
    media: {
      async list() { return []; },
      async fetchBlob() { throw new LoambaseTransportError(404, 'No fixture media blob', 'fixture-local'); },
      async openPreview() {},
      async upload() { return null; },
    },
    async dryRunAction(objectName, actionName, opts = {}) {
      return { status: 'DRY_RUN', objectName, actionName, input: opts.input || {}, affectedObjects: [objectName], dry_run: true };
    },
    async getActionRun(runId) {
      return actionRunsLog.find((r) => r.runId === runId || r.id === runId) || { runId, status: 'NOT_FOUND' };
    },
    async listActionRuns(opts) {
      const filtered = actionRunsLog.filter((r) => (!opts.objectName || r.objectName === opts.objectName) && (!opts.actionName || r.actionName === opts.actionName));
      return { records: filtered.slice(0, opts.size ?? 20), total: filtered.length, current: opts.current ?? 1, size: opts.size ?? 20 };
    },
    async exportQuery(objectName, opts = {}) {
      const rows = filterRows(objectName, opts);
      const cols = opts.columns?.length ? opts.columns : rows[0] ? Object.keys(rows[0]) : [];
      const csvLines = [cols.join(',')];
      for (const r of rows) {
        csvLines.push(cols.map((c) => JSON.stringify(r[c] ?? '')).join(','));
      }
      const enc = new TextEncoder().encode('\uFEFF' + csvLines.join('\n'));
      return {
        buffer: enc.buffer,
        fileName: opts.fileName || `${objectName}.${(opts.format || 'CSV').toLowerCase()}`,
        mimeType: 'text/csv; charset=UTF-8',
        rowCount: rows.length,
        truncated: false,
      };
    },
    views: {
      async tree(params) {
        const rows = mutableObjects[params.rootObjectName] || [];
        return { nodes: rows.slice(0, params.pageSize ?? 50).map((r, i) => ({ id: String(r.id ?? r.entity_id ?? i), label: String(r.entity_name ?? r.name ?? i), properties: r, hasChildren: false })), metadata: { fixtureMode: true } };
      },
      async gantt(params) {
        const rows = mutableObjects[params.taskObjectName] || [];
        return { tasks: rows.map((r, i) => ({ id: String(r.project_code ?? r.id ?? i), name: String(r[params.taskNameField || 'name'] ?? i), start: r[params.startDateField || 'start_date'], end: r[params.endDateField || 'plan_end_date'] })), metadata: { fixtureMode: true } };
      },
      async geo(params) {
        const layerSpecs: ViewGeoLayerParams[] =
          Array.isArray(params.layers) && params.layers.length > 0
            ? params.layers
            : params.objectName
              ? [{ layerId: params.objectName, objectName: params.objectName, latField: params.latField, lngField: params.lngField, tooltipField: params.tooltipField }]
              : [];
        const features: Array<Record<string, unknown>> = [];
        const layerMeta: Array<Record<string, unknown>> = [];
        for (const layer of layerSpecs) {
          const rows = mutableObjects[layer.objectName] || [];
          const latF = layer.latField || 'lat';
          const lngF = layer.lngField || 'lng';
          const layerId = layer.layerId || layer.objectName;
          const matched = rows
            .filter((r) => typeof r[latF] === 'number' && typeof r[lngF] === 'number')
            .filter((r) => {
              if (!params.bbox) return true;
              const lat = Number(r[latF]);
              const lng = Number(r[lngF]);
              return (
                (params.bbox.minLng === undefined || lng >= params.bbox.minLng) &&
                (params.bbox.maxLng === undefined || lng <= params.bbox.maxLng) &&
                (params.bbox.minLat === undefined || lat >= params.bbox.minLat) &&
                (params.bbox.maxLat === undefined || lat <= params.bbox.maxLat)
              );
            })
            .map((r) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [r[lngF], r[latF]] },
              properties: { ...r, objectName: layer.objectName, layerId, ...(layer.style ? { style: layer.style } : {}) },
            }));
          features.push(...matched);
          layerMeta.push({ layerId, objectName: layer.objectName, count: matched.length, total: matched.length });
        }
        return { features, metadata: { fixtureMode: true, total: features.length, ...(layerSpecs.length > 0 ? { layers: layerMeta } : {}) } };
      },
      async timeline(params) {
        const events: Array<Record<string, unknown>> = [];
        for (const src of params.sources || []) {
          const rows = src.objectName ? mutableObjects[src.objectName] || [] : [];
          for (const r of rows) {
            events.push({
              timestamp: r[src.timestampField] || '',
              label: src.label || src.objectName || '',
              title: r[src.titleField || 'title'] || r[src.label || ''] || src.linkName,
              description: src.descriptionField ? r[src.descriptionField] : '',
              status: r[src.statusField || 'status'] || '',
              data: r,
            });
          }
        }
        return { events, metadata: { fixtureMode: true } };
      },
    },
    async setUrlState(params) {
      for (const [k, v] of Object.entries(params)) {
        if (v === null) delete currentUrlState[k];
        else currentUrlState[k] = v;
      }
      for (const fn of urlListeners) fn({ ...currentUrlState });
    },
    onUrlStateChange(listener) {
      urlListeners.add(listener);
      return () => urlListeners.delete(listener);
    },
    onDataInvalidated(listener) {
      invalidationListeners.add(listener);
      return () => invalidationListeners.delete(listener);
    },
    async setActiveSelection() {},
    async openApp() {},
    async askAi(prompt, opts) {
      const text = `[离线沙箱] 已收到分析请求：「${prompt}」。请在托管环境中连接后端 Ask AI 获取真实多智能体回答。`;
      opts?.onChunk?.(text);
      return { text };
    },
    async queryMetric<T = Record<string, unknown>>(
      objectName: string,
      metricApiName: string,
      opts?: MetricOptions,
    ) {
      const key = `${objectName}.${metricApiName}`;
      const entry = fixtures.metrics?.[key] ?? fixtures.metrics?.[metricApiName];
      if (typeof entry === 'function') {
        return entry(opts) as MetricResult<T>;
      }
      if (entry) {
        return entry as MetricResult<T>;
      }
      return {
        value: 0,
        rows: [] as T[],
        maskedProperties: fixtures.maskedProperties?.[objectName] || {},
        traceId: 'fixture-local',
      };
    },
    async queryTimeSeries(objectName: string, propertyApiName: string, opts?: TimeSeriesOptions) {
      const key = `${objectName}.${propertyApiName}`;
      const entry = fixtures.timeSeries?.[key] ?? fixtures.timeSeries?.[propertyApiName];
      if (typeof entry === 'function') return entry(opts);
      if (entry) return entry;
      return {
        objectName,
        propertyApiName,
        totalPoints: 0,
        truncated: false,
        series: [],
        traceId: 'fixture-local',
      };
    },
    async simulate<T = BusinessDiffResult>(opts: SimulationOptions) {
      const key = opts.operatorId || opts.scenario || opts.mode;
      const entry = fixtures.simulations?.[key];
      if (typeof entry === 'function') {
        return entry(opts) as T;
      }
      if (entry) {
        return entry as T;
      }
      throw new LoambaseTransportError(404, `No fixture simulation registered for: ${key}`);
    },
    reasoning: {
      async attribute<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        return (fixtures.reasoning?.attribute ? fixtures.reasoning.attribute(params) : { causes: [], traceId: 'fixture-local' }) as T;
      },
      async breakdown<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        return (fixtures.reasoning?.breakdown ? fixtures.reasoning.breakdown(params) : { items: [], traceId: 'fixture-local' }) as T;
      },
      async trend<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        return (fixtures.reasoning?.trend ? fixtures.reasoning.trend(params) : { series: [], traceId: 'fixture-local' }) as T;
      },
      async graph<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        return (fixtures.reasoning?.graph ? fixtures.reasoning.graph(params) : { nodes: [], edges: [], traceId: 'fixture-local' }) as T;
      },
      async impact<T = Record<string, unknown>>(params: ReasoningQueryOptions) {
        return (fixtures.reasoning?.impact ? fixtures.reasoning.impact(params) : { impacts: [], traceId: 'fixture-local' }) as T;
      },
    },
    async evaluateDecision(modelApiName: string, opts?: DecisionOptions) {
      const entry = fixtures.decisions?.[modelApiName];
      if (typeof entry === 'function') return entry(opts);
      if (entry) return entry;
      return { modelApiName, status: 'DECIDED', hits: [], traceId: 'fixture-local' };
    },
    async runFunction(functionApiName: string, input?: Record<string, unknown>) {
      const fn = fixtures.functions?.[functionApiName];
      return { result: fn ? fn(input) : null, traceId: 'fixture-local' };
    },
    async runFunctionAsync(functionApiName: string, input?: Record<string, unknown>) {
      const fn = fixtures.functions?.[functionApiName];
      const resultJson = fn ? fn(input) : null;
      const runId = `fix_fn_${Date.now()}`;
      return {
        id: runId,
        apiName: functionApiName,
        status: 'SUCCEEDED',
        resultJson,
        durationMs: 1,
        createdAt: new Date().toISOString(),
        traceId: 'fixture-local',
      };
    },
    async getFunctionRun(runId: string) {
      return {
        id: runId,
        apiName: 'fixture',
        status: 'SUCCEEDED',
        resultJson: null,
        traceId: 'fixture-local',
      };
    },
    async runAction(objectName: string, actionName: string, opts: ActionOptions = {}) {
      if (opts.input) {
        const list = mutableObjects[objectName] || (mutableObjects[objectName] = []);
        list.unshift({ ...opts.input, _action: actionName });
      }
      const runId = `fix_run_${Date.now()}`;
      actionRunsLog.unshift({ runId, id: runId, objectName, actionName, primaryKeyValue: opts.primaryKeyValue, status: 'SUCCESS', createdTime: new Date().toISOString(), purpose: opts.purpose });
      emitInvalidation([objectName], 'ACTION_COMMITTED');
      return {
        action_run_id: runId,
        status: 'SUCCESS',
        affectedObjects: [objectName],
        traceId: 'fixture-local',
      };
    },
    async stageAction(objectName: string, _actionName: string) {
      return {
        action_run_id: `fix_stage_${Date.now()}`,
        stage_id: `plan:fixture_${Date.now()}`,
        status: 'STAGED',
        affectedObjects: [objectName],
        traceId: 'fixture-local',
      };
    },
    async stageActionPlan(opts: StageActionPlanOptions) {
      const stageId = `plan:fixture_${Date.now()}`;
      return {
        stageId,
        planName: opts.planName,
        status: 'STAGED',
        actionCount: opts.actions.length,
        runIds: opts.actions.map((_, i) => `fix_plan_${Date.now()}_${i}`),
        affectedObjects: Array.from(new Set(opts.actions.map((a) => a.objectName))),
        traceId: 'fixture-local',
      };
    },
    async exportChangeOrder(opts: ExportChangeOrderOptions) {
      const filename = `fixture-change-order.${opts.format || 'csv'}`;
      return { filename, contentType: 'text/csv; charset=UTF-8', rowCount: 1, downloaded: true, traceId: 'fixture-local' };
    },
    async getContext(): Promise<HostContext> {
      return {
        protocolVersion: '2.0',
        appName: fixtures.context?.appName || 'fixture-sandbox',
        workspaceId: fixtures.context?.workspaceId || 'sandbox',
        theme: fixtures.context?.theme || 'light',
        themeMode: fixtures.context?.themeMode || 'inherit',
        density: fixtures.context?.density || 'comfortable',
        locale: fixtures.context?.locale || 'zh-CN',
        embed: fixtures.context?.embed ?? false,
        definitionRef: 'draft',
      };
    },
    onContextChange() {
      return () => {};
    },
    async openObject360() {
      // no-op in offline fixture mode
    },
  };
}

/**
 * 自动选择传输层：在托管宿主或 `osdk app dev` 中永远优先使用 BridgeTransport（严禁静默回退到 Fixture）；
 * 仅在独立无 Bridge 环境下允许使用外部传入的脱敏 Fixture 沙箱。
 */
export function createAutoTransport(opts?: {
  bridge?: BridgeLike;
  fixtures?: LoambaseFixtureSet;
}): LoambaseTransport {
  const b = opts?.bridge || getWindowBridge();
  if (b || isRunningInHostedIframe()) {
    return createBridgeTransport(b);
  }
  if (opts?.fixtures) {
    return createFixtureTransport(opts.fixtures, { forbidInHost: true });
  }
  return createBridgeTransport();
}
