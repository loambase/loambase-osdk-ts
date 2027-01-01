import { OntologyRuntimeError } from '../utils/errors.js';
import type { PrimaryKey } from '../types/index.js';
import {
  openWorkspaceEventStream,
  runtimeRequestBinary,
  runtimeRequestJson,
  type RuntimeCallOptions,
  type RuntimeHttpRequestConfig,
  type WorkspaceEventPayload,
} from '../utils/http.js';

export interface TimeSeriesQueryOptions extends RuntimeCallOptions {
  primaryKeys?: string[];
  startTime?: string;
  endTime?: string;
  filters?: Record<string, unknown>;
  includeExtraColumns?: boolean;
  maxPoints?: number;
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

export interface TimeSeriesQueryResult {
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

export interface FunctionRunHandle {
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

export interface FunctionAsyncWaitOptions extends RuntimeCallOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
  useSse?: boolean;
  onStatus?: (run: FunctionRunHandle) => void;
}

export interface MyPermissionsData {
  workspaceId?: string;
  permissions: Record<string, Record<string, string[]>>;
  globalRoles: string[];
  traceId?: string;
}

export interface RuntimeExportQueryResult {
  buffer: ArrayBuffer;
  fileName: string;
  mimeType: string;
  rowCount: number;
  truncated: boolean;
  traceId?: string;
}

export interface WorkflowStartRequest<TContext extends object = Record<string, unknown>> {
  definitionId?: string;
  workflowName?: string;
  businessKey?: string;
  context?: TContext;
  input?: TContext;
  version?: number;
  timeoutSeconds?: number;
}

export interface WorkflowInstance {
  id?: string;
  instanceId?: string;
  definitionId?: string;
  workflowName?: string;
  businessKey?: string;
  status?: string;
  activeNode?: string;
  activeNodes?: Array<Record<string, unknown>>;
  nodeInstances?: Array<Record<string, unknown>>;
  context?: Record<string, unknown>;
  durationMs?: number;
  traceId?: string;
  [key: string]: unknown;
}

export interface WorkflowTask {
  id?: string;
  taskId?: string;
  instanceId?: string;
  nodeInstId?: string;
  nodeDefId?: string;
  status?: string;
  title?: string;
  assignee?: string;
  candidateUsers?: string[];
  candidateGroups?: string[];
  dueDate?: string;
  actionPayload?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WorkflowTaskCompletion {
  id?: string;
  taskId?: string;
  status?: string;
  outcome?: string;
  ok?: boolean;
  [key: string]: unknown;
}

export interface DecisionEvaluateRequest {
  version?: number;
  useDraft?: boolean;
  objectId?: string;
  sourceObject?: Record<string, unknown>;
  evidenceOverrides?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  thresholds?: Record<string, unknown>;
  dimensions?: Record<string, unknown>;
  missingBindingPolicy?: 'AUTO_RESOLVE' | 'ALLOW_NULL' | 'STRICT' | string;
  includeDrillDown?: boolean;
  maxDepth?: number;
  /** Legacy alias automatically mapped to `evidenceOverrides` when `evidenceOverrides` is omitted. */
  input?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DecisionGateHit {
  id?: string;
  label?: string;
  whenExpression?: string;
  output?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DecisionRuleHit {
  ruleId?: string;
  label?: string;
  category?: string;
  weight?: number;
  effectiveWeight?: number;
  score?: number;
  severity?: string;
  suppressedBy?: string[];
  output?: Record<string, unknown>;
  annotation?: string;
  whenExpression?: string;
  [key: string]: unknown;
}

export interface DecisionVerdict {
  modelApiName?: string;
  modelVersion?: number;
  mode?: string;
  targetObject?: string;
  objectId?: string;
  status?: 'DECIDED' | 'GATE_SHORT_CIRCUIT' | 'NO_MATCH' | 'INCONCLUSIVE' | string;
  gateTriggered?: DecisionGateHit | null;
  primary?: DecisionRuleHit | null;
  hits?: DecisionRuleHit[];
  inconclusiveRules?: Array<Record<string, unknown>>;
  totalScore?: number | null;
  grade?: string | null;
  gradeLabel?: string | null;
  aggregateValue?: unknown;
  drillDowns?: Array<Record<string, unknown>>;
  recommendedActions?: Array<Record<string, unknown>>;
  reasoningHandoffs?: Array<Record<string, unknown>>;
  resolvedRefs?: Record<string, { value?: unknown; source?: string }>;
  durationMs?: number;
  /** Optional compatibility summary fields derived when omitted by the server. */
  verdict?: unknown;
  reason?: string;
  traceId?: string;
  [key: string]: unknown;
}

export interface DecisionBatchItemRequest {
  itemKey?: string;
  objectId?: string;
  sourceObject?: Record<string, unknown>;
  evidenceOverrides?: Record<string, unknown>;
  dimensions?: Record<string, unknown>;
  /** Legacy alias automatically mapped to `evidenceOverrides` when `evidenceOverrides` is omitted. */
  input?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DecisionBatchEvaluateRequest {
  version?: number;
  useDraft?: boolean;
  parameters?: Record<string, unknown>;
  thresholds?: Record<string, unknown>;
  missingBindingPolicy?: string;
  includeDrillDown?: boolean;
  maxDepth?: number;
  items?: DecisionBatchItemRequest[];
  [key: string]: unknown;
}

export interface DecisionBatchEvaluateResult {
  modelApiName?: string;
  total?: number;
  totalCount?: number;
  succeeded?: number;
  failed?: number;
  prefetchedMetricSlots?: number;
  results?: Array<Record<string, unknown>>;
  traceId?: string;
  [key: string]: unknown;
}

export interface MediaAssetInfo {
  assetId: string;
  bindingId?: string;
  objectName?: string;
  objectPk?: string;
  propertyApiName?: string;
  fileName?: string;
  mimeType?: string;
  modality?: string;
  sizeBytes?: number;
  pageCount?: number;
  durationMs?: number;
  ingestionStatus?: string;
  processorProvider?: string;
  embeddingModelId?: string;
  chunkCount?: number;
  errorMessage?: string;
  caption?: string;
  sourceChannel?: string;
  createTime?: string;
  updateTime?: string;
  deduplicated?: boolean;
  [key: string]: unknown;
}

export interface MediaUploadPrepareRequest {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentSha256?: string;
  objectName: string;
  objectPk: string;
  propertyApiName: string;
  caption?: string;
  sourceChannel?: string;
}

export interface MediaUploadPrepareResponse {
  assetId: string;
  bindingId?: string;
  deduplicated: boolean;
  uploadUrl?: string;
  storageKey?: string;
  requiredHeaders?: Record<string, string>;
  expiresInSeconds?: number;
  modality?: string;
  ingestionStatus?: string;
  traceId?: string;
  [key: string]: unknown;
}

export interface MediaCommitRequest {
  objectName: string;
  objectPk: string;
  propertyApiName: string;
  caption?: string;
  sourceChannel?: string;
  syncIndex?: boolean;
}

export type MediaUploadOptions = RuntimeCallOptions & {
  objectName: string;
  propertyApiName: string;
  fileName: string;
  mimeType: string;
  content: Uint8Array | ArrayBuffer | Blob | string;
  contentSha256?: string;
  caption?: string;
  sourceChannel?: string;
  syncIndex?: boolean;
} & (
  | { primaryKey: PrimaryKey; objectPk?: string }
  | { objectPk: string; primaryKey?: PrimaryKey }
);

export interface ReasoningFactor {
  dimension?: string;
  value?: string;
  deltaPct?: number;
  [key: string]: unknown;
}

export interface ReasoningWindow {
  from: string;
  to: string;
}

export interface ReasoningBaseline {
  kind?: string;
  window: ReasoningWindow;
  controlScope?: Record<string, string>;
}

export interface ReasoningAttributionRequest {
  target?: string;
  window?: ReasoningWindow;
  baseline?: ReasoningBaseline;
  options?: Record<string, unknown>;
  scope?: Record<string, string>;
  scenario?: string;
  dimensions?: string[];
  includeGraph?: boolean;
  includeDraft?: boolean;
  [key: string]: unknown;
}

export interface ReasoningCause {
  var?: string;
  score?: number;
  contribution?: number;
  path?: string[];
  evidence?: Array<{ type?: string; value?: number; detail?: string }>;
  role?: string;
  directContribution?: number | null;
  rootContribution?: number | null;
  [key: string]: unknown;
}

export interface ReasoningMeta {
  graphVersion?: string;
  dataAsOf?: string;
  truncated?: boolean;
  reasons?: string[];
  confidence?: number;
  usage?: Record<string, unknown>;
  targetMissing?: boolean;
  warnings?: string[];
  scopeMode?: string;
  matchedInstances?: number;
  controlGrowthRatio?: number;
  [key: string]: unknown;
}

export interface ReasoningAttributionResult {
  causes?: ReasoningCause[];
  meta?: ReasoningMeta;
  graph?: Record<string, unknown> | null;
  metricApiName?: string;
  topFactors?: ReasoningFactor[];
  traceId?: string;
  [key: string]: unknown;
}

export interface ReasoningImpactRequest {
  source?: string;
  options?: Record<string, unknown>;
  scenario?: string;
  scope?: Record<string, string>;
  window?: ReasoningWindow;
  baseline?: ReasoningBaseline;
  shock?: { var: string; mode: string; amount: number };
  [key: string]: unknown;
}

export interface ReasoningReachableNode {
  var?: string;
  path?: string[];
  depth?: number;
  pathWeight?: number;
  before?: number | null;
  after?: number | null;
  change?: number | null;
  changeRatio?: number | null;
  objectType?: string;
  objectId?: string;
  [key: string]: unknown;
}

export interface ReasoningImpactEdge {
  from?: string;
  to?: string;
  kind?: string;
  direction?: string;
  weight?: number;
  lagSeconds?: number;
  linkName?: string;
  linkLabel?: string;
  [key: string]: unknown;
}

export interface ReasoningAffectedObject {
  objectType?: string;
  instanceCount?: number;
  instanceIds?: string[];
  variables?: string[];
  minDepth?: number;
  [key: string]: unknown;
}

export interface ReasoningImpactResult {
  reachable?: ReasoningReachableNode[];
  edges?: ReasoningImpactEdge[];
  affectedObjects?: ReasoningAffectedObject[];
  converged?: boolean;
  meta?: ReasoningMeta;
  traceId?: string;
  [key: string]: unknown;
}

export interface GeoViewBbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface GeoViewQueryRequest {
  objectName?: string;
  geoField?: string;
  latField?: string;
  lngField?: string;
  enableClustering?: boolean;
  timeSlice?: Record<string, unknown>;
  filters?: Array<Record<string, unknown>>;
  tooltipField?: string;
  /** Supports real `GeoQueryDTO.BboxDTO` object OR 4-element tuple `[minLng, minLat, maxLng, maxLat]`. */
  bbox?: GeoViewBbox | [number, number, number, number];
  limit?: number;
  layers?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface GeoViewFeature {
  id?: string;
  type?: string;
  geometry?: {
    type?: string;
    coordinates?: unknown;
    [key: string]: unknown;
  };
  properties?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface GeoViewResult {
  features?: GeoViewFeature[];
  total?: number;
  bbox?: GeoViewBbox;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FacetBucket {
  value: unknown;
  count: number;
  label?: string;
  [key: string]: unknown;
}

export interface FacetFieldSpec {
  propertyApiName: string;
  limit?: number;
  excludeSelfFilter?: boolean;
}

export interface FacetQueryRequest {
  facets?: Array<FacetFieldSpec | string>;
  /** Legacy alias automatically mapped to `facets: fields.map(f => ({ propertyApiName: f }))`. */
  fields?: string[];
  filters?: Record<string, unknown>;
  timeRange?: Record<string, unknown>;
  keyword?: string;
  [key: string]: unknown;
}

export interface FacetFieldResult {
  propertyApiName?: string;
  masked?: boolean;
  totalDistinct?: number;
  buckets: FacetBucket[];
  [key: string]: unknown;
}

export type FacetFieldEntry = FacetFieldResult | FacetBucket[];

export interface FacetQueryResult {
  objectName?: string;
  executedAt?: string;
  facets?: Record<string, FacetFieldEntry>;
  traceId?: string;
  [key: string]: unknown;
}

export class RuntimeTimeSeriesClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async query(
    objectName: string,
    propertyApiName: string,
    options: TimeSeriesQueryOptions = {},
  ): Promise<TimeSeriesQueryResult> {
    const { signal, headers, ...body } = options;
    const { data, traceId } = await runtimeRequestJson<TimeSeriesQueryResult>(
      this.getConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/timeseries/${encodeURIComponent(propertyApiName)}:query`,
      body,
      { signal, headers },
    );
    return { ...data, traceId };
  }
}

export interface FunctionExecuteResult<TOutput = unknown> {
  result: TOutput;
  /** Alias for `result`, exposed consistently for both wrapped and raw direct server outputs. */
  output: TOutput;
  traceId?: string;
  runId?: string;
  status: string;
}

function unwrapFunctionExecutionResult<TOutput>(
  data: unknown,
  traceId?: string,
): FunctionExecuteResult<TOutput> {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const rec = data as Record<string, unknown>;
    const hasEnvelopeMarker = 'status' in rec || 'runId' in rec || 'id' in rec;
    const hasOutputField = rec.output !== undefined || rec.resultJson !== undefined;
    if (hasEnvelopeMarker && hasOutputField) {
      const unwrapped = (
        rec.output !== undefined && rec.output !== null
          ? rec.output
          : rec.resultJson !== undefined
            ? rec.resultJson
            : rec.output
      ) as TOutput;
      const runId =
        typeof rec.runId === 'string'
          ? rec.runId
          : typeof rec.id === 'string'
            ? rec.id
            : undefined;
      const status = typeof rec.status === 'string' ? rec.status : 'SUCCEEDED';
      return {
        result: unwrapped,
        output: unwrapped,
        traceId,
        ...(runId !== undefined ? { runId } : {}),
        status,
      };
    }
  }
  const direct = data as TOutput;
  return { result: direct, output: direct, traceId, status: 'SUCCEEDED' };
}

export class RuntimeFunctionClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async execute<TOutput = unknown, TInput extends object = object>(
    apiName: string,
    input: TInput = {} as TInput,
    options?: RuntimeCallOptions,
  ): Promise<FunctionExecuteResult<TOutput>> {
    const { data, traceId } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'POST',
      `/api/v1/functions/${encodeURIComponent(apiName)}/execute`,
      input,
      options,
    );
    return unwrapFunctionExecutionResult<TOutput>(data, traceId);
  }

  /**
   * Executes a function and returns the raw server payload without unwrapping `{ status, runId, output/resultJson }`.
   */
  async executeRaw<TRaw = unknown, TInput extends object = object>(
    apiName: string,
    input: TInput = {} as TInput,
    options?: RuntimeCallOptions,
  ): Promise<{ result: TRaw; traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<TRaw>(
      this.getConfig(),
      'POST',
      `/api/v1/functions/${encodeURIComponent(apiName)}/execute`,
      input,
      options,
    );
    return { result: data, traceId };
  }

  /**
   * Executes an `OBJECT`-scoped Ontology Function bound to a specific object instance.
   */
  async executeOnObject<TOutput = unknown, TParams extends object = object>(
    objectName: string,
    primaryKey: PrimaryKey,
    apiName: string,
    params: TParams = {} as TParams,
    options?: RuntimeCallOptions,
  ): Promise<FunctionExecuteResult<TOutput>> {
    const { data, traceId } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/instances/${encodeURIComponent(String(primaryKey))}/functions/${encodeURIComponent(apiName)}:execute`,
      params,
      options,
    );
    return unwrapFunctionExecutionResult<TOutput>(data, traceId);
  }

  /** Alias for `executeOnObject`. */
  async executeObjectFunction<TOutput = unknown, TParams extends object = object>(
    objectName: string,
    primaryKey: PrimaryKey,
    apiName: string,
    params: TParams = {} as TParams,
    options?: RuntimeCallOptions,
  ): Promise<FunctionExecuteResult<TOutput>> {
    return this.executeOnObject<TOutput, TParams>(objectName, primaryKey, apiName, params, options);
  }

  /**
   * Submits an asynchronous execution of an `OBJECT`-scoped Ontology Function bound to a specific object instance.
   */
  async executeOnObjectAsync<TParams extends object = object>(
    objectName: string,
    primaryKey: PrimaryKey,
    apiName: string,
    params: TParams = {} as TParams,
    options?: RuntimeCallOptions,
  ): Promise<FunctionRunHandle> {
    const { data, traceId } = await runtimeRequestJson<FunctionRunHandle>(
      this.getConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/instances/${encodeURIComponent(String(primaryKey))}/functions/${encodeURIComponent(apiName)}:execute-async`,
      params,
      options,
    );
    return { ...data, traceId };
  }

  async executeAsync<TInput extends object = object>(
    apiName: string,
    input: TInput = {} as TInput,
    options?: RuntimeCallOptions,
  ): Promise<FunctionRunHandle> {
    const { data, traceId } = await runtimeRequestJson<FunctionRunHandle>(
      this.getConfig(),
      'POST',
      `/api/v1/functions/${encodeURIComponent(apiName)}:execute-async`,
      input,
      options,
    );
    return { ...data, traceId };
  }

  async simulate<T = Record<string, unknown>>(
    apiName: string,
    payload: {
      params?: object;
      bindingConfig?: Record<string, string>;
      fieldBindingConfig?: Record<string, string>;
      evaluateCounterfactualDmn?: boolean;
      decisionModelApiName?: string;
      asOf?: string;
    } = {},
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      `/api/v1/functions/${encodeURIComponent(apiName)}:simulate`,
      payload,
      options,
    );
    return { ...data, traceId };
  }

  async diagnose<T = Record<string, unknown>>(
    apiName: string,
    payload: {
      params?: object;
      bindingConfig?: Record<string, string>;
      fieldBindingConfig?: Record<string, string>;
      asOf?: string;
    } = {},
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      `/api/v1/functions/${encodeURIComponent(apiName)}:diagnose`,
      payload,
      options,
    );
    return { ...data, traceId };
  }

  async getRun(runId: string, options?: RuntimeCallOptions): Promise<FunctionRunHandle> {
    const { data, traceId } = await runtimeRequestJson<FunctionRunHandle>(
      this.getConfig(),
      'GET',
      `/api/v1/ontology/functions/runs/${encodeURIComponent(runId)}`,
      undefined,
      options,
    );
    return { ...data, traceId };
  }

  async list(
    params?: { keyword?: string; current?: number; size?: number },
    options?: RuntimeCallOptions,
  ): Promise<{ records: Array<Record<string, unknown>>; total: number }> {
    const qs = new URLSearchParams();
    if (params?.keyword) qs.set('keyword', params.keyword);
    if (params?.current) qs.set('current', String(params.current));
    if (params?.size) qs.set('size', String(params.size));
    const { data } = await runtimeRequestJson<{ records?: Array<Record<string, unknown>>; total?: number }>(
      this.getConfig(),
      'GET',
      `/api/v1/ontology/functions${qs.toString() ? `?${qs.toString()}` : ''}`,
      undefined,
      options,
    );
    return { records: Array.isArray(data?.records) ? data.records : [], total: data?.total ?? 0 };
  }

  async listRuns(
    params?: { functionId?: string; apiName?: string; current?: number; size?: number },
    options?: RuntimeCallOptions,
  ): Promise<{ records: FunctionRunHandle[]; total: number }> {
    const qs = new URLSearchParams();
    if (params?.functionId) qs.set('functionId', params.functionId);
    if (params?.apiName) qs.set('apiName', params.apiName);
    if (params?.current) qs.set('current', String(params.current));
    if (params?.size) qs.set('size', String(params.size));
    const { data } = await runtimeRequestJson<{ records?: FunctionRunHandle[]; total?: number }>(
      this.getConfig(),
      'GET',
      `/api/v1/ontology/functions/runs${qs.toString() ? `?${qs.toString()}` : ''}`,
      undefined,
      options,
    );
    return { records: Array.isArray(data?.records) ? data.records : [], total: data?.total ?? 0 };
  }

  /**
   * Submit an async function execution and await terminal completion (`SUCCEEDED` / `FAILED` / `TIMEOUT`),
   * combining fast SSE push notification (when enabled) with deterministic polling fallback.
   */
  async executeAndWait<TOutput = unknown, TInput extends object = object>(
    apiName: string,
    input: TInput = {} as TInput,
    options: FunctionAsyncWaitOptions = {},
  ): Promise<{ run: FunctionRunHandle; result: TOutput; traceId?: string }> {
    const extractRunResult = (run: FunctionRunHandle): TOutput => {
      const rec = run as unknown as Record<string, unknown>;
      if (run.resultJson !== undefined && run.resultJson !== null) {
        return run.resultJson as TOutput;
      }
      if (rec.output !== undefined) {
        return rec.output as TOutput;
      }
      return run.resultJson as TOutput;
    };

    const initial = await this.executeAsync(apiName, input, options);
    const runId = initial.id || String((initial as unknown as Record<string, unknown>).runId ?? '');
    options.onStatus?.(initial);

    if (initial.status === 'SUCCEEDED') {
      return { run: initial, result: extractRunResult(initial), traceId: initial.traceId };
    }
    if (initial.status === 'FAILED' || initial.status === 'TIMEOUT') {
      throw new OntologyRuntimeError(
        initial.errorMessage || `Function ${apiName} ${initial.status.toLowerCase()}`,
        initial,
        500,
        initial.status,
      );
    }

    const pollIntervalMs = Math.max(150, options.pollIntervalMs ?? 800);
    const timeoutMs = Math.max(1000, options.timeoutMs ?? 120_000);
    const deadline = Date.now() + timeoutMs;

    let sseTriggered = false;
    let wakePoll: (() => void) | null = null;
    const unsubscribeSse =
      options.useSse === true
        ? openWorkspaceEventStream(
            this.getConfig(),
            (evt) => {
              if (
                (evt.eventType === 'FUNCTION_RUN_COMPLETED' || evt.eventType === 'FUNCTION_RUN_FAILED') &&
                evt.resourceId === runId
              ) {
                sseTriggered = true;
                wakePoll?.();
              }
            },
            { eventTypes: ['FUNCTION_RUN_COMPLETED', 'FUNCTION_RUN_FAILED'] },
          )
        : () => {};

    try {
      while (Date.now() < deadline) {
        if (options.signal?.aborted) {
          throw new OntologyRuntimeError('Async function wait aborted', undefined, 499, 'ABORTED');
        }
        if (!sseTriggered) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              wakePoll = null;
              resolve();
            }, pollIntervalMs);
            wakePoll = () => {
              clearTimeout(timer);
              wakePoll = null;
              resolve();
            };
          });
        }
        sseTriggered = false;
        const latest = await this.getRun(runId, options);
        options.onStatus?.(latest);
        if (latest.status === 'SUCCEEDED') {
          return { run: latest, result: extractRunResult(latest), traceId: latest.traceId };
        }
        if (latest.status === 'FAILED' || latest.status === 'TIMEOUT') {
          throw new OntologyRuntimeError(
            latest.errorMessage || `Function ${apiName} ${latest.status.toLowerCase()}`,
            latest,
            500,
            latest.status,
          );
        }
      }
      throw new OntologyRuntimeError(
        `Async function ${apiName} (runId=${runId}) timed out after ${timeoutMs}ms`,
        initial,
        504,
        'POLL_TIMEOUT',
      );
    } finally {
      unsubscribeSse();
    }
  }
}

function normalizeDecisionEvaluatePayload(body: DecisionEvaluateRequest): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...body };
  if (
    payload.evidenceOverrides === undefined &&
    payload.input !== undefined &&
    payload.input !== null &&
    typeof payload.input === 'object' &&
    !Array.isArray(payload.input)
  ) {
    payload.evidenceOverrides = payload.input;
    delete payload.input;
  }
  return payload;
}

function normalizeDecisionVerdict(raw: unknown, traceId?: string): Record<string, unknown> {
  const rec: Record<string, unknown> =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {};
  const status = typeof rec.status === 'string' ? rec.status.toUpperCase() : '';
  if (rec.verdict === undefined) {
    if (status === 'GATE_SHORT_CIRCUIT') {
      const gate = rec.gateTriggered as DecisionGateHit | undefined;
      rec.verdict = gate?.output?.verdict ?? 'BLOCK';
      if (rec.reason === undefined && typeof gate?.label === 'string') {
        rec.reason = gate.label;
      }
    } else if (status === 'DECIDED') {
      const primary = rec.primary as DecisionRuleHit | undefined;
      const out = primary?.output ?? (primary as Record<string, unknown> | undefined)?.outputs;
      rec.verdict =
        out && typeof out === 'object' && 'verdict' in (out as Record<string, unknown>)
          ? (out as Record<string, unknown>).verdict
          : out ?? 'PASS';
      if (rec.reason === undefined) {
        if (typeof primary?.annotation === 'string' && primary.annotation) {
          rec.reason = primary.annotation;
        } else if (typeof primary?.label === 'string' && primary.label) {
          rec.reason = primary.label;
        }
      }
    }
  }
  if (traceId !== undefined) {
    rec.traceId = traceId;
  }
  return rec;
}

export class RuntimeDecisionClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async evaluate<T = DecisionVerdict>(
    modelApiName: string,
    body: DecisionEvaluateRequest = {},
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'POST',
      `/api/v1/ontology/decision-models/${encodeURIComponent(modelApiName)}:evaluate`,
      normalizeDecisionEvaluatePayload(body),
      options,
    );
    return normalizeDecisionVerdict(data, traceId) as T & { traceId?: string };
  }

  async evaluateBatch<T = DecisionBatchEvaluateResult>(
    modelApiName: string,
    body: DecisionBatchEvaluateRequest,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const payload: Record<string, unknown> = { ...body };
    if (Array.isArray(payload.items)) {
      payload.items = (payload.items as Array<Record<string, unknown>>).map((item) => {
        if (!item || typeof item !== 'object') return item;
        const copy = { ...item };
        if (
          copy.evidenceOverrides === undefined &&
          copy.input !== undefined &&
          copy.input !== null &&
          typeof copy.input === 'object' &&
          !Array.isArray(copy.input)
        ) {
          copy.evidenceOverrides = copy.input;
          delete copy.input;
        }
        return copy;
      });
    }
    const { data, traceId } = await runtimeRequestJson<Record<string, unknown>>(
      this.getConfig(),
      'POST',
      `/api/v1/ontology/decision-models/${encodeURIComponent(modelApiName)}:evaluate-batch`,
      payload,
      options,
    );
    const rec: Record<string, unknown> =
      data && typeof data === 'object' ? { ...data } : {};
    const resultsLen = Array.isArray(rec.results) ? rec.results.length : 0;
    const resolvedTotal =
      typeof rec.total === 'number'
        ? rec.total
        : typeof rec.totalCount === 'number'
          ? rec.totalCount
          : resultsLen;
    if (rec.total === undefined) rec.total = resolvedTotal;
    if (rec.totalCount === undefined) rec.totalCount = resolvedTotal;
    return { ...rec, traceId } as T & { traceId?: string };
  }
}

export class RuntimeReasoningClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async attribute<T = ReasoningAttributionResult>(
    req: ReasoningAttributionRequest,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/attributions',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async breakdown<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/breakdowns',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async trend<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/trends',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async graph<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/graph',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async impact<T = ReasoningImpactResult>(
    req: ReasoningImpactRequest,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/impacts',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async simulate<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/simulations',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async simulateSlice<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/simulations/slice',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async simulateOperator<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/simulations/operator',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async simulateActionPlan<T = Record<string, unknown>>(
    req: Record<string, unknown>,
    options?: RuntimeCallOptions,
  ): Promise<T & { traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/reasoning/simulations/action-plan',
      req,
      options,
    );
    return { ...(data as Record<string, unknown>), traceId } as T & { traceId?: string };
  }

  async listOperators(options?: RuntimeCallOptions): Promise<Array<Record<string, unknown>>> {
    const { data } = await runtimeRequestJson<Array<Record<string, unknown>>>(
      this.getConfig(),
      'GET',
      '/api/v1/reasoning/operators',
      undefined,
      options,
    );
    return Array.isArray(data) ? data : [];
  }
}

function normalizeWorkflowInstance(
  raw: unknown,
  fallbackInstanceId?: string,
  traceId?: string,
): WorkflowInstance {
  if (typeof raw === 'string') {
    return {
      instanceId: raw,
      id: raw,
      status: 'RUNNING',
      ...(traceId ? { traceId } : {}),
    };
  }
  const rec: Record<string, unknown> =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {};
  const resolvedId =
    (typeof rec.instanceId === 'string' && rec.instanceId) ||
    (typeof rec.id === 'string' && rec.id) ||
    fallbackInstanceId;
  if (resolvedId !== undefined) {
    rec.instanceId = resolvedId;
    rec.id = resolvedId;
  }
  if (rec.workflowName === undefined && typeof rec.definitionId === 'string') {
    rec.workflowName = rec.definitionId;
  }
  if (Array.isArray(rec.activeNodes)) {
    const nodes = rec.activeNodes as Array<Record<string, unknown>>;
    rec.activeNodes = nodes;
    if (rec.activeNode === undefined && nodes.length > 0) {
      const first = nodes[0];
      const firstName =
        (typeof first?.nodeDefId === 'string' && first.nodeDefId) ||
        (typeof first?.nodeName === 'string' && first.nodeName) ||
        (typeof first?.id === 'string' && first.id) ||
        undefined;
      if (firstName !== undefined) {
        rec.activeNode = firstName;
      }
    }
  }
  if (traceId !== undefined && rec.traceId === undefined) {
    rec.traceId = traceId;
  }
  return rec as WorkflowInstance;
}

function normalizeWorkflowTask(raw: WorkflowTask): WorkflowTask {
  const rec = { ...raw };
  const resolvedId = rec.taskId ?? rec.id;
  if (resolvedId !== undefined) {
    rec.taskId = resolvedId;
    rec.id = resolvedId;
  }
  return rec;
}

export class RuntimeWorkflowClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async start<TContext extends object = Record<string, unknown>>(
    req: WorkflowStartRequest<TContext>,
    options?: RuntimeCallOptions,
  ): Promise<WorkflowInstance>;
  async start<TInput extends object = object>(
    workflowName: string,
    input?: TInput,
    options?: RuntimeCallOptions,
  ): Promise<WorkflowInstance>;
  async start<TInput extends object = object>(
    workflowOrReq: string | WorkflowStartRequest<TInput>,
    inputOrOptions?: TInput | RuntimeCallOptions,
    maybeOptions?: RuntimeCallOptions,
  ): Promise<WorkflowInstance> {
    let body: Record<string, unknown>;
    let callOptions: RuntimeCallOptions | undefined;

    if (typeof workflowOrReq === 'string') {
      body = {
        definitionId: workflowOrReq,
        context: (inputOrOptions as Record<string, unknown> | undefined) ?? {},
      };
      callOptions = maybeOptions;
    } else {
      const req = workflowOrReq ?? {};
      body = {
        definitionId: req.definitionId ?? req.workflowName,
        context: req.context ?? req.input ?? {},
        ...(req.businessKey !== undefined ? { businessKey: req.businessKey } : {}),
        ...(req.version !== undefined ? { version: req.version } : {}),
        ...(req.timeoutSeconds !== undefined ? { timeoutSeconds: req.timeoutSeconds } : {}),
      };
      callOptions = inputOrOptions as RuntimeCallOptions | undefined;
    }

    const { data, traceId } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'POST',
      '/api/v1/workflows/instances',
      body,
      callOptions,
    );
    return normalizeWorkflowInstance(data, undefined, traceId);
  }

  async getInstance(instanceId: string, options?: RuntimeCallOptions): Promise<WorkflowInstance> {
    const { data, traceId } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'GET',
      `/api/v1/workflows/instances/${encodeURIComponent(instanceId)}`,
      undefined,
      options,
    );
    return normalizeWorkflowInstance(data, instanceId, traceId);
  }

  async listTasks(
    filter: Record<string, unknown> = {},
    options?: RuntimeCallOptions,
  ): Promise<WorkflowTask[]> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(filter)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    const { data } = await runtimeRequestJson<
      { records?: WorkflowTask[] } | WorkflowTask[]
    >(
      this.getConfig(),
      'GET',
      `/api/v1/workflows/tasks${qs.toString() ? `?${qs.toString()}` : ''}`,
      undefined,
      options,
    );
    const rows = Array.isArray(data) ? data : Array.isArray(data?.records) ? data.records : [];
    return rows.map((t) => normalizeWorkflowTask(t));
  }

  async completeTask<TOutput extends object = object>(
    taskId: string,
    output: TOutput = {} as TOutput,
    options?: RuntimeCallOptions,
  ): Promise<WorkflowTaskCompletion> {
    const rawOut = (output ?? {}) as Record<string, unknown>;
    const hasCanonicalFields = 'outcome' in rawOut || 'variables' in rawOut;
    const wireBody: Record<string, unknown> = hasCanonicalFields
      ? {
          ...(rawOut.outcome !== undefined ? { outcome: rawOut.outcome } : {}),
          variables:
            rawOut.variables && typeof rawOut.variables === 'object'
              ? rawOut.variables
              : {},
        }
      : { variables: rawOut };
    const reqOutcome = typeof rawOut.outcome === 'string' ? rawOut.outcome : undefined;

    const { data } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'POST',
      `/api/v1/workflows/tasks/${encodeURIComponent(taskId)}/complete`,
      wireBody,
      options,
    );

    if (typeof data === 'boolean') {
      return {
        id: taskId,
        taskId,
        status: data ? 'COMPLETED' : 'FAILED',
        ...(reqOutcome !== undefined ? { outcome: reqOutcome } : {}),
        ok: data,
      };
    }
    const rec =
      data && typeof data === 'object' && !Array.isArray(data)
        ? { ...(data as Record<string, unknown>) }
        : {};
    const resolvedTaskId =
      (typeof rec.taskId === 'string' && rec.taskId) ||
      (typeof rec.id === 'string' && rec.id) ||
      taskId;
    return {
      ...rec,
      id: resolvedTaskId,
      taskId: resolvedTaskId,
      ...(rec.outcome === undefined && reqOutcome !== undefined ? { outcome: reqOutcome } : {}),
      ok: typeof rec.ok === 'boolean' ? rec.ok : true,
    } as WorkflowTaskCompletion;
  }
}

async function toUploadBytes(content: Uint8Array | ArrayBuffer | Blob | string): Promise<Uint8Array> {
  if (content instanceof Uint8Array) {
    return content;
  }
  if (content instanceof ArrayBuffer) {
    return new Uint8Array(content);
  }
  if (typeof content === 'string') {
    return new TextEncoder().encode(content);
  }
  if (typeof Blob !== 'undefined' && content instanceof Blob) {
    return new Uint8Array(await content.arrayBuffer());
  }
  throw new OntologyRuntimeError('Unsupported media upload content type');
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const nodeCryptoModule = 'node:crypto';
  const nodeCrypto = (await import(/* @vite-ignore */ nodeCryptoModule)) as {
    createHash: (alg: string) => {
      update: (data: Uint8Array) => { digest: (encoding: 'hex') => string };
    };
  };
  return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
}

export class RuntimeMediaClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async list(
    objectName: string,
    primaryKey: PrimaryKey,
    opts?: { propertyApiName?: string } & RuntimeCallOptions,
  ): Promise<MediaAssetInfo[]> {
    const qs = opts?.propertyApiName ? `?propertyApiName=${encodeURIComponent(opts.propertyApiName)}` : '';
    const { data } = await runtimeRequestJson<MediaAssetInfo[]>(
      this.getConfig(),
      'GET',
      `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/instances/${encodeURIComponent(String(primaryKey))}/media${qs}`,
      undefined,
      opts,
    );
    return Array.isArray(data) ? data : [];
  }

  async getStreamUrl(
    assetId: string,
    options?: RuntimeCallOptions,
  ): Promise<MediaAssetInfo & { url: string; traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<MediaAssetInfo & { url: string }>(
      this.getConfig(),
      'GET',
      `/api/v1/media/${encodeURIComponent(assetId)}/stream-url`,
      undefined,
      options,
    );
    return { ...data, traceId };
  }

  async prepareUpload(
    req: MediaUploadPrepareRequest,
    options?: RuntimeCallOptions,
  ): Promise<MediaUploadPrepareResponse> {
    const { data, traceId } = await runtimeRequestJson<MediaUploadPrepareResponse>(
      this.getConfig(),
      'POST',
      '/api/v1/media/upload:prepare',
      req,
      options,
    );
    return { ...(data ?? ({} as MediaUploadPrepareResponse)), traceId };
  }

  async commitUpload(
    assetId: string,
    req: MediaCommitRequest,
    options?: RuntimeCallOptions,
  ): Promise<MediaAssetInfo> {
    const { data, traceId } = await runtimeRequestJson<MediaAssetInfo>(
      this.getConfig(),
      'POST',
      `/api/v1/media/${encodeURIComponent(assetId)}:commit`,
      req,
      options,
    );
    return { ...(data ?? ({ assetId } as MediaAssetInfo)), ...(traceId ? { traceId } : {}) };
  }

  /**
   * 完整三段式媒体上传（SHA-256 计算 -> `upload:prepare` 预签名/秒传探测 -> 预签名 PUT -> `:commit` 绑定与建索引）。
   * 命中空间内 SHA-256 秒传去重时直接返回绑定信息，跳过重复上传与 commit。
   */
  async upload(options: MediaUploadOptions): Promise<MediaAssetInfo> {
    const bytes = await toUploadBytes(options.content);
    const contentSha256 = options.contentSha256 ?? (await computeSha256Hex(bytes));
    const objectPk =
      options.objectPk !== undefined ? options.objectPk : String(options.primaryKey);
    const callOptions: RuntimeCallOptions | undefined =
      options.signal || options.headers
        ? { signal: options.signal, headers: options.headers }
        : undefined;

    const prep = await this.prepareUpload(
      {
        fileName: options.fileName,
        mimeType: options.mimeType,
        sizeBytes: bytes.byteLength,
        contentSha256,
        objectName: options.objectName,
        objectPk,
        propertyApiName: options.propertyApiName,
        ...(options.caption !== undefined ? { caption: options.caption } : {}),
        ...(options.sourceChannel !== undefined ? { sourceChannel: options.sourceChannel } : {}),
      },
      callOptions,
    );

    if (prep.deduplicated) {
      return {
        assetId: prep.assetId,
        bindingId: prep.bindingId,
        objectName: options.objectName,
        objectPk,
        propertyApiName: options.propertyApiName,
        fileName: options.fileName,
        mimeType: options.mimeType,
        sizeBytes: bytes.byteLength,
        modality: prep.modality,
        ingestionStatus: prep.ingestionStatus,
        ...(options.caption !== undefined ? { caption: options.caption } : {}),
        ...(options.sourceChannel !== undefined ? { sourceChannel: options.sourceChannel } : {}),
        deduplicated: true,
        ...(prep.traceId ? { traceId: prep.traceId } : {}),
      };
    }

    if (!prep.uploadUrl) {
      throw new OntologyRuntimeError(
        `Media prepareUpload for ${options.fileName} did not return an uploadUrl`,
        prep,
      );
    }

    const fetchFn = this.getConfig().fetch ?? globalThis.fetch;
    if (!fetchFn) {
      throw new OntologyRuntimeError('Global fetch is unavailable in this environment');
    }

    const putHeaders: Record<string, string> = { ...(prep.requiredHeaders ?? {}) };
    if (!Object.keys(putHeaders).some((k) => k.toLowerCase() === 'content-type')) {
      putHeaders['Content-Type'] = options.mimeType;
    }

    const bodyCopy = new Uint8Array(bytes.byteLength);
    bodyCopy.set(bytes);

    const putRes = await fetchFn(prep.uploadUrl, {
      method: 'PUT',
      headers: putHeaders,
      body: bodyCopy,
      signal: options.signal,
    });
    if (!putRes.ok) {
      throw new OntologyRuntimeError(
        `Media binary PUT upload failed (HTTP ${putRes.status})`,
        undefined,
        putRes.status,
        putRes.status,
      );
    }

    return this.commitUpload(
      prep.assetId,
      {
        objectName: options.objectName,
        objectPk,
        propertyApiName: options.propertyApiName,
        ...(options.caption !== undefined ? { caption: options.caption } : {}),
        ...(options.sourceChannel !== undefined ? { sourceChannel: options.sourceChannel } : {}),
        ...(options.syncIndex !== undefined ? { syncIndex: options.syncIndex } : {}),
      },
      callOptions,
    );
  }

  async unbind(
    objectName: string,
    primaryKey: PrimaryKey,
    bindingId: string,
    options?: RuntimeCallOptions,
  ): Promise<void> {
    await runtimeRequestJson<null>(
      this.getConfig(),
      'DELETE',
      `/api/v1/ontology/objects/${encodeURIComponent(objectName)}/instances/${encodeURIComponent(String(primaryKey))}/media/${encodeURIComponent(bindingId)}`,
      undefined,
      options,
    );
  }
}

export class RuntimeViewsClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async tree<T = Record<string, unknown>>(params: Record<string, unknown>, options?: RuntimeCallOptions): Promise<T> {
    const { data } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/view-runtime/tree/query',
      params,
      options,
    );
    return (data ?? {}) as T;
  }

  async gantt<T = Record<string, unknown>>(params: Record<string, unknown>, options?: RuntimeCallOptions): Promise<T> {
    const { data } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/view-runtime/gantt/planning',
      params,
      options,
    );
    return (data ?? {}) as T;
  }

  async geo<T = GeoViewResult>(params: GeoViewQueryRequest, options?: RuntimeCallOptions): Promise<T> {
    const payload: Record<string, unknown> = { ...params };
    if (Array.isArray(payload.bbox) && payload.bbox.length === 4) {
      const [minLng, minLat, maxLng, maxLat] = payload.bbox as [number, number, number, number];
      payload.bbox = { minLng, minLat, maxLng, maxLat };
    }
    const { data } = await runtimeRequestJson<unknown>(
      this.getConfig(),
      'POST',
      '/api/v1/view-runtime/geo/query',
      payload,
      options,
    );
    const rec: Record<string, unknown> =
      data && typeof data === 'object' && !Array.isArray(data)
        ? { ...(data as Record<string, unknown>) }
        : {};
    const features = Array.isArray(rec.features) ? rec.features : [];
    const total = typeof rec.total === 'number' ? rec.total : features.length;
    return { ...rec, features, total } as T;
  }

  async timeline<T = Record<string, unknown>>(params: Record<string, unknown>, options?: RuntimeCallOptions): Promise<T> {
    const { data } = await runtimeRequestJson<T>(
      this.getConfig(),
      'POST',
      '/api/v1/view-runtime/timeline/assemble',
      params,
      options,
    );
    return (data ?? {}) as T;
  }
}

export class RuntimePermissionsClient {
  private cached: MyPermissionsData | null = null;
  private cachedAt = 0;

  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  async getMyPermissions(options?: { force?: boolean; ttlMs?: number } & RuntimeCallOptions): Promise<MyPermissionsData> {
    const ttlMs = options?.ttlMs ?? 60_000;
    if (!options?.force && this.cached && Date.now() - this.cachedAt < ttlMs) {
      return this.cached;
    }
    const { data, traceId } = await runtimeRequestJson<MyPermissionsData>(
      this.getConfig(),
      'GET',
      '/api/v1/access-control/my-permissions',
      undefined,
      options,
    );
    const normalized: MyPermissionsData = {
      workspaceId: data?.workspaceId,
      permissions: data?.permissions ?? {},
      globalRoles: Array.isArray(data?.globalRoles) ? data.globalRoles : [],
      traceId,
    };
    this.cached = normalized;
    this.cachedAt = Date.now();
    return normalized;
  }

  /**
   * Convenience helper to test whether the current principal holds a permission on a resource
   * (e.g. `can('OBJECT', 'Mfg_Order', 'READ')` or `can('ACTION', 'Mfg_Order.approve', 'EXECUTE')`).
   */
  async can(resourceType: string, resourceKey: string, permission: string): Promise<boolean> {
    const perms = await this.getMyPermissions();
    if (
      perms.globalRoles.some((r) => {
        const up = r.toUpperCase();
        return up === 'ADMIN' || up === 'WS_ADMIN' || up === 'PLATFORM_ADMIN' || up === '*';
      })
    ) {
      return true;
    }
    const bucket = perms.permissions[resourceType] ?? perms.permissions[resourceType.toUpperCase()];
    if (!bucket) return false;
    const grants = bucket[resourceKey] ?? bucket['*'];
    if (!Array.isArray(grants)) return false;
    const target = permission.toUpperCase();
    return grants.some((g) => g === '*' || g.toUpperCase() === target);
  }

  invalidate(): void {
    this.cached = null;
    this.cachedAt = 0;
  }
}

export class RuntimeEventsClient {
  constructor(private readonly getConfig: () => RuntimeHttpRequestConfig) {}

  subscribe(
    onEvent: (event: WorkspaceEventPayload) => void,
    options?: {
      eventTypes?: string[];
      objectNames?: string[];
      reconnectDelayMs?: number;
      onError?: (err: unknown) => void;
    },
  ): () => void {
    return openWorkspaceEventStream(this.getConfig(), onEvent, options);
  }
}

export async function runtimeExportQuery(
  config: RuntimeHttpRequestConfig,
  spec: Record<string, unknown>,
  options?: { format?: 'CSV' | 'XLSX'; fileName?: string; columns?: string[]; maxRows?: number } & RuntimeCallOptions,
): Promise<RuntimeExportQueryResult> {
  const format = options?.format ?? 'CSV';
  const { buffer, headers, traceId } = await runtimeRequestBinary(
    config,
    'POST',
    '/api/v1/ontology/query:export',
    {
      query: spec,
      format,
      fileName: options?.fileName,
      columns: options?.columns,
      maxRows: options?.maxRows,
    },
    options,
  );
  const objectName = typeof spec.objectName === 'string' ? spec.objectName : 'export';
  const cd = headers.get('content-disposition') || '';
  const match = cd.match(/filename="([^"]+)"/);
  return {
    buffer,
    fileName: match?.[1] || options?.fileName || `${objectName}.${format.toLowerCase()}`,
    mimeType: headers.get('content-type') || 'text/csv; charset=UTF-8',
    rowCount: Number(headers.get('x-export-row-count') || 0),
    truncated: headers.get('x-export-truncated') === 'true',
    traceId,
  };
}
