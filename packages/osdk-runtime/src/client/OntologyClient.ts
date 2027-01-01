import type {
  ExplainPlan,
  QueryResult,
  QuerySpec,
} from '../types/wire.js';
import type {
  ObjectProperties,
  OntologyActionType,
  OntologyLinkType,
  OntologyMetricType,
  OntologyObjectType,
  OntologySchema,
  UnitConversionResult,
  ValueTypeInfo,
} from '../types/index.js';
import { RuntimeActionInvoker } from '../action/RuntimeActionInvoker.js';
import { RuntimeMetricInvoker } from '../metric/RuntimeMetricInvoker.js';
import { RuntimeRepository } from '../object/RuntimeRepository.js';
import {
  executeQuerySpec,
  explainQuerySpec,
} from '../query/executeQuerySpec.js';
import {
  SchemaCatalog,
  type SchemaCatalogOptions,
} from '../schema/SchemaCatalog.js';
import {
  computeSchemaFingerprintFromRaw,
  type SchemaVerificationResult,
} from '../schema/fingerprint.js';
import {
  RuntimeDecisionClient,
  RuntimeEventsClient,
  RuntimeFunctionClient,
  RuntimeMediaClient,
  RuntimePermissionsClient,
  RuntimeReasoningClient,
  RuntimeTimeSeriesClient,
  RuntimeViewsClient,
  RuntimeWorkflowClient,
  runtimeExportQuery,
  type FacetQueryRequest,
  type FacetQueryResult,
  type RuntimeExportQueryResult,
} from '../modules/UniversalModules.js';
import {
  runtimeRequestJson,
  type RetryConfig,
  type RuntimeCallOptions,
  type RuntimeHttpRequestConfig,
  type RuntimeObserver,
} from '../utils/http.js';
import { createServicePrincipalTokenProvider } from '../utils/auth.js';
import { OntologyRuntimeError } from '../utils/errors.js';

export interface OntologyClientConfig {
  baseUrl: string;
  authToken?: string | (() => string | Promise<string>);
  /** 工作空间 ID（自动注入 X-Workspace-Id Header）。 */
  workspaceId?: string;
  /** 租户 ID（自动注入 X-Tenant-Id Header，多租户直连场景使用）。 */
  tenantId?: string;
  /** 可选 TraceId 供给器（自动透传 X-Trace-Id 链路追踪头）。 */
  getTraceId?: () => string | undefined;
  /** 可选 W3C Trace Context 供给器（自动透传 `traceparent` 分布式追踪头）。 */
  getTraceparent?: () => string | undefined;
  headers?: Record<string, string>;
  /** 可选自定义 fetch 实现（测试或受控网络环境）。 */
  fetch?: typeof globalThis.fetch;
  /** 安全自动重试策略（仅对 GET / 只读查询 POST / 携带 Idempotency-Key 的请求生效）。 */
  retry?: RetryConfig;
  /** 可观测性钩子（onRequest / onResponse / onError）。 */
  observer?: RuntimeObserver;
  /** SchemaCatalog 配置（缓存 TTL、是否包含计算属性）。 */
  schema?: SchemaCatalogOptions;
}

export class OntologyClient {
  private readonly requestConfig: RuntimeHttpRequestConfig;
  private readonly registry: OntologySchema = {
    objectTypes: new Map(),
    linkTypes: new Map(),
    actionTypes: new Map(),
    metricTypes: new Map(),
  };

  private readonly actionInvoker: RuntimeActionInvoker;
  private readonly metricInvoker: RuntimeMetricInvoker;
  private readonly repositories = new Map<string, RuntimeRepository<any>>();
  private readonly catalog: SchemaCatalog;
  private readonly timeSeriesClient: RuntimeTimeSeriesClient;
  private readonly functionClient: RuntimeFunctionClient;
  private readonly decisionClient: RuntimeDecisionClient;
  private readonly reasoningClient: RuntimeReasoningClient;
  private readonly workflowClient: RuntimeWorkflowClient;
  private readonly mediaClient: RuntimeMediaClient;
  private readonly viewsClient: RuntimeViewsClient;
  private readonly permissionsClient: RuntimePermissionsClient;
  private readonly eventsClient: RuntimeEventsClient;

  constructor(config: OntologyClientConfig) {
    this.requestConfig = {
      baseUrl: config.baseUrl,
      authToken: config.authToken,
      workspaceId: config.workspaceId,
      tenantId: config.tenantId,
      getTraceId: config.getTraceId,
      getTraceparent: config.getTraceparent,
      headers: config.headers,
      fetch: config.fetch,
      retry: config.retry,
      observer: config.observer,
    };

    this.actionInvoker = new RuntimeActionInvoker(this);
    this.metricInvoker = new RuntimeMetricInvoker(this);
    this.catalog = new SchemaCatalog(this, config.schema);
    const getReqConfig = () => this.requestConfig;
    this.timeSeriesClient = new RuntimeTimeSeriesClient(getReqConfig);
    this.functionClient = new RuntimeFunctionClient(getReqConfig);
    this.decisionClient = new RuntimeDecisionClient(getReqConfig);
    this.reasoningClient = new RuntimeReasoningClient(getReqConfig);
    this.workflowClient = new RuntimeWorkflowClient(getReqConfig);
    this.mediaClient = new RuntimeMediaClient(getReqConfig);
    this.viewsClient = new RuntimeViewsClient(getReqConfig);
    this.permissionsClient = new RuntimePermissionsClient(getReqConfig);
    this.eventsClient = new RuntimeEventsClient(getReqConfig);
  }

  /** 返回底层鉴权 HTTP 配置，供同构 Transport / 扩展模块复用。 */
  getRequestConfig(): RuntimeHttpRequestConfig {
    return this.requestConfig;
  }

  /** 本体 Schema 目录（惰性加载，60s 缓存）。 */
  get schema(): SchemaCatalog {
    return this.catalog;
  }

  /** 批量加载 schema 并注册对象/关系，返回自身便于链式调用。 */
  async loadSchema(options?: { force?: boolean }): Promise<this> {
    await this.catalog.load(options);
    return this;
  }

  /** 执行统一 QuerySpec（透传聚合、分组、HAVING 等完整能力）。 */
  querySpec(spec: QuerySpec): Promise<QueryResult> {
    return executeQuerySpec(this, spec);
  }

  /** 解释 QuerySpec，不执行真实查询。 */
  explainSpec(spec: QuerySpec): Promise<ExplainPlan> {
    return explainQuerySpec(this, spec);
  }

  registerObjectType(type: OntologyObjectType): this {
    this.registry.objectTypes.set(type.objectTypeName, type);
    return this;
  }

  registerLinkType(link: OntologyLinkType): this {
    this.registry.linkTypes.set(link.linkName, link);
    return this;
  }

  registerActionType(action: OntologyActionType): this {
    this.registry.actionTypes.set(action.actionApiName, action);
    return this;
  }

  registerMetricType(metric: OntologyMetricType): this {
    this.registry.metricTypes.set(metric.metricApiName, metric);
    return this;
  }

  getObjectType(objectTypeName: string): OntologyObjectType | undefined {
    return this.registry.objectTypes.get(objectTypeName);
  }

  getLinkType(linkName: string): OntologyLinkType | undefined {
    return this.registry.linkTypes.get(linkName);
  }

  getActionType(actionApiName: string): OntologyActionType | undefined {
    return this.registry.actionTypes.get(actionApiName);
  }

  getMetricType(metricApiName: string): OntologyMetricType | undefined {
    return this.registry.metricTypes.get(metricApiName);
  }

  repository<T extends object = ObjectProperties>(
    objectTypeName: string,
  ): RuntimeRepository<T> {
    if (!this.repositories.has(objectTypeName)) {
      this.repositories.set(
        objectTypeName,
        new RuntimeRepository<T>(this, objectTypeName),
      );
    }
    return this.repositories.get(objectTypeName)!;
  }

  object<T extends object = ObjectProperties>(
    objectTypeName: string,
  ): RuntimeRepository<T> {
    return this.repository<T>(objectTypeName);
  }

  get action(): RuntimeActionInvoker {
    return this.actionInvoker;
  }

  get metric(): RuntimeMetricInvoker {
    return this.metricInvoker;
  }

  /** 平台级 Time-Series Property (TSP) 点列与统计查询客户端。 */
  get timeseries(): RuntimeTimeSeriesClient {
    return this.timeSeriesClient;
  }

  /** 本体函数（同步 / 异步 / 轮询+SSE 等待 / 历史查询）客户端。 */
  get functions(): RuntimeFunctionClient {
    return this.functionClient;
  }

  /** DMN 决策模型评估客户端。 */
  get decision(): RuntimeDecisionClient {
    return this.decisionClient;
  }

  /** 统一因果归因、L0 下钻、趋势、影响分析与领域推演客户端。 */
  get reasoning(): RuntimeReasoningClient {
    return this.reasoningClient;
  }

  /** 工作流发起、查询与人工待办办理客户端。 */
  get workflow(): RuntimeWorkflowClient {
    return this.workflowClient;
  }

  /** 非结构化媒体列表与受控流地址客户端。 */
  get media(): RuntimeMediaClient {
    return this.mediaClient;
  }

  /** 树 / 甘特 / 地理聚类 / 时间轴专用视图原语客户端。 */
  get views(): RuntimeViewsClient {
    return this.viewsClient;
  }

  /** 当前登录用户 RBAC / 对象动作权限探测客户端。 */
  get permissions(): RuntimePermissionsClient {
    return this.permissionsClient;
  }

  /** 租户 + 工作空间隔离 SSE 数据变更事件订阅客户端。 */
  get events(): RuntimeEventsClient {
    return this.eventsClient;
  }

  /** 批量并发查询多个 QuerySpec。 */
  async batchQuery(
    queries: Record<string, Record<string, unknown>>,
    options?: { failFast?: boolean } & RuntimeCallOptions,
  ): Promise<{ executedAt?: string; results: Record<string, { ok: boolean; result?: unknown; errorCode?: number; errorMessage?: string }>; traceId?: string }> {
    const { data, traceId } = await runtimeRequestJson<{
      executedAt?: string;
      results?: Record<string, { ok: boolean; result?: unknown; errorCode?: number; errorMessage?: string }>;
    }>(
      this.requestConfig,
      'POST',
      '/api/v1/ontology/query:batch',
      { queries, failFast: options?.failFast === true },
      options,
    );
    return { executedAt: data?.executedAt, results: data?.results ?? {}, traceId };
  }

  /** 多维分面计数查询（Facets）。 */
  async facets(
    objectName: string,
    body: FacetQueryRequest,
    options?: RuntimeCallOptions,
  ): Promise<FacetQueryResult> {
    const payload: Record<string, unknown> = { objectName, ...body };
    if (Array.isArray(payload.facets)) {
      payload.facets = (payload.facets as unknown[]).map((f) =>
        typeof f === 'string' ? { propertyApiName: f } : f,
      );
    } else if (Array.isArray(payload.fields)) {
      payload.facets = (payload.fields as unknown[]).map((f) =>
        typeof f === 'string' ? { propertyApiName: f } : f,
      );
      delete payload.fields;
    }
    const { data, traceId } = await runtimeRequestJson<FacetQueryResult>(
      this.requestConfig,
      'POST',
      '/api/v1/ontology/query:facets',
      payload,
      options,
    );
    return { ...(data ?? {}), traceId };
  }

  /** 受治理明细导出（CSV / XLSX）。 */
  exportQuery(
    spec: Record<string, unknown>,
    options?: { format?: 'CSV' | 'XLSX'; fileName?: string; columns?: string[]; maxRows?: number } & RuntimeCallOptions,
  ): Promise<RuntimeExportQueryResult> {
    return runtimeExportQuery(this.requestConfig, spec, options);
  }

  /** 列出平台内置与当前工作空间已发布的 ValueType 规格列表。 */
  async listValueTypes(options?: RuntimeCallOptions): Promise<ValueTypeInfo[]> {
    const { data } = await runtimeRequestJson<unknown>(
      this.requestConfig,
      'GET',
      '/api/v1/ontology/value-types',
      undefined,
      options,
    );
    const rawList = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { records?: unknown[] }).records)
        ? (data as { records: unknown[] }).records
        : [];
    return rawList
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        const vt = item as ValueTypeInfo;
        const apiName = (typeof vt.apiName === 'string' && vt.apiName) || (typeof vt.name === 'string' ? vt.name : '');
        const unitObj = vt.unit && typeof vt.unit === 'object' ? vt.unit : undefined;
        const unitSymbol =
          vt.unitSymbol ?? (typeof vt.unit === 'string' ? vt.unit : unitObj?.symbol);
        const dimension = vt.dimension ?? unitObj?.dimension;
        const polarity = vt.polarity ?? vt.semantics?.polarity;
        return {
          ...vt,
          apiName,
          ...(vt.name === undefined && apiName ? { name: apiName } : {}),
          ...(unitSymbol !== undefined ? { unitSymbol } : {}),
          ...(dimension !== undefined ? { dimension } : {}),
          ...(polarity !== undefined ? { polarity } : {}),
        };
      });
  }

  /**
   * Resolves an `OntologyClientConfig` from standard `LOAMBASE_*` environment variables,
   * automatically wiring OAuth2 `client_credentials` when `LOAMBASE_CLIENT_ID` & `LOAMBASE_CLIENT_SECRET` are present.
   */
  static resolveConfigFromEnv(
    overrides?: Partial<OntologyClientConfig>,
  ): OntologyClientConfig {
    const env: Record<string, string | undefined> =
      typeof process !== 'undefined' && process.env ? process.env : {};

    const baseUrl = (overrides?.baseUrl ?? env.LOAMBASE_BASE_URL ?? '').trim();
    if (!baseUrl) {
      throw new OntologyRuntimeError(
        'OntologyClient.fromEnv() requires LOAMBASE_BASE_URL environment variable or overrides.baseUrl',
      );
    }

    const workspaceId = overrides?.workspaceId ?? (env.LOAMBASE_WORKSPACE_ID?.trim() || undefined);
    const tenantId = overrides?.tenantId ?? (env.LOAMBASE_TENANT_ID?.trim() || undefined);

    let authToken = overrides?.authToken;
    if (authToken === undefined) {
      const clientId = env.LOAMBASE_CLIENT_ID?.trim();
      const clientSecret = env.LOAMBASE_CLIENT_SECRET?.trim();
      if (clientId && clientSecret) {
        const tokenUrl =
          env.LOAMBASE_TOKEN_URL?.trim() ||
          `${baseUrl.replace(/\/+$/, '')}/api/v1/iam/oauth/token`;
        authToken = createServicePrincipalTokenProvider({
          tokenUrl,
          clientId,
          clientSecret,
          scope: env.LOAMBASE_SCOPE?.trim() || undefined,
          audience: env.LOAMBASE_AUDIENCE?.trim() || undefined,
          tenantId,
          fetch: overrides?.fetch,
        });
      } else if (env.LOAMBASE_TOKEN?.trim()) {
        authToken = env.LOAMBASE_TOKEN.trim();
      }
    }

    return {
      ...overrides,
      baseUrl,
      ...(authToken !== undefined ? { authToken } : {}),
      ...(workspaceId !== undefined ? { workspaceId } : {}),
      ...(tenantId !== undefined ? { tenantId } : {}),
    };
  }

  /**
   * Creates an `OntologyClient` configured from `LOAMBASE_*` environment variables.
   */
  static fromEnv(overrides?: Partial<OntologyClientConfig>): OntologyClient {
    return new OntologyClient(OntologyClient.resolveConfigFromEnv(overrides));
  }

  /**
   * Verifies that the live workspace ontology schema matches the expected 12-char SHA-256 fingerprint
   * embedded at SDK generation time (`SCHEMA_FINGERPRINT`).
   */
  async verifySchema(
    expectedFingerprint: string,
    options?: RuntimeCallOptions,
  ): Promise<SchemaVerificationResult> {
    const filterActiveFunctions = (rawList: unknown[]): Array<Record<string, unknown>> =>
      rawList.filter((item): item is Record<string, unknown> => {
        if (!item || typeof item !== 'object') return false;
        const status = String((item as Record<string, unknown>).status ?? '').toUpperCase();
        return status !== 'DELETED' && status !== 'DISABLED';
      });

    let objectTypes: Array<Record<string, unknown>> | undefined;
    let functions: Array<Record<string, unknown>> | undefined;

    // 1. Prefer unified SDK schema endpoint (`GET /api/v1/ontology/sdk/schema`)
    try {
      const { data: sdkSchema } = await runtimeRequestJson<unknown>(
        this.requestConfig,
        'GET',
        '/api/v1/ontology/sdk/schema',
        undefined,
        options,
      );
      if (sdkSchema && typeof sdkSchema === 'object' && !Array.isArray(sdkSchema)) {
        const rec = sdkSchema as Record<string, unknown>;
        const rawObjects = Array.isArray(rec.objectTypes)
          ? rec.objectTypes
          : Array.isArray(rec.objects)
            ? rec.objects
            : undefined;
        if (rawObjects !== undefined) {
          objectTypes = rawObjects.filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
          );
          functions = Array.isArray(rec.functions)
            ? filterActiveFunctions(rec.functions)
            : [];
        }
      }
    } catch (err) {
      if (
        !(err instanceof OntologyRuntimeError) ||
        (err.status !== 404 && err.status !== 405 && err.status !== 501)
      ) {
        throw err;
      }
    }

    // 2. Fallback for older backends/mocks without `/api/v1/ontology/sdk/schema`
    if (objectTypes === undefined) {
      const { data: rawSchemas } = await runtimeRequestJson<unknown>(
        this.requestConfig,
        'GET',
        '/api/v1/ontology/object-types/schemas?includeComputed=true&includeActions=true',
        undefined,
        options,
      );

      objectTypes = [];
      if (Array.isArray(rawSchemas)) {
        objectTypes = rawSchemas.filter(
          (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
        );
      } else if (rawSchemas && typeof rawSchemas === 'object') {
        const rec = rawSchemas as Record<string, unknown>;
        const list = Array.isArray(rec.objectTypes)
          ? rec.objectTypes
          : Array.isArray(rec.objects)
            ? rec.objects
            : [];
        objectTypes = list.filter(
          (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
        );
        if (Array.isArray(rec.functions)) {
          functions = filterActiveFunctions(rec.functions);
        }
      }
    }

    if (functions === undefined) {
      try {
        const { data: rawFns } = await runtimeRequestJson<unknown>(
          this.requestConfig,
          'GET',
          '/api/v1/ontology/functions?current=1&size=200',
          undefined,
          options,
        );
        const fnList = Array.isArray(rawFns)
          ? rawFns
          : rawFns && typeof rawFns === 'object' && Array.isArray((rawFns as { records?: unknown[] }).records)
            ? (rawFns as { records: unknown[] }).records
            : [];
        functions = filterActiveFunctions(fnList);
      } catch {
        functions = [];
      }
    }

    const liveFingerprint = computeSchemaFingerprintFromRaw({
      objectTypes,
      functions,
    });

    return {
      matches: liveFingerprint === expectedFingerprint,
      expectedFingerprint,
      liveFingerprint,
      objectCount: objectTypes.length,
      functionCount: functions.length,
    };
  }

  /** 同量纲 ValueType 物理单位换算（跨量纲由服务端返回 400）。 */
  async convertUnit(
    fromValueType: string,
    toValueType: string,
    value: number,
    options?: RuntimeCallOptions,
  ): Promise<UnitConversionResult> {
    const { data, traceId } = await runtimeRequestJson<UnitConversionResult>(
      this.requestConfig,
      'POST',
      '/api/v1/ontology/value-types:convert-unit',
      { fromValueType, toValueType, value },
      options,
    );
    return { ...(data ?? ({} as UnitConversionResult)), traceId };
  }
}
