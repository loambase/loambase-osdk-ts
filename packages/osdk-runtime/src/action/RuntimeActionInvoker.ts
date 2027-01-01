import type { ActionRunByNameCommandReqDto } from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import type { ActionExecuteOptions, ActionResult, ActionStagePlanResult } from '../types/index.js';
import { ActionExecutionError, OntologyRuntimeError } from '../utils/errors.js';
import { runtimeRequestJson, type RuntimeCallOptions } from '../utils/http.js';

function generateIdempotencyKey(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    'randomUUID' in globalThis.crypto
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

interface RawActionRunPayload {
  action_run_id?: string;
  actionRunId?: string;
  runId?: string;
  run_id?: string;
  status?: string;
  dry_run?: boolean;
  dryRun?: boolean;
  dry_run_result?: unknown;
  dryRunResult?: unknown;
  result?: unknown;
  result_json?: unknown;
  resultJson?: unknown;
  error?: unknown;
  error_message?: string;
  errorMessage?: string;
  stage_id?: string;
  stageId?: string;
  warnings?: unknown;
  trace_id?: string;
  traceId?: string;
}

function normalizeWarnings(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .map((item) => (typeof item === 'string' ? item : String(item)))
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function toActionResult<TData = unknown>(
  payload: RawActionRunPayload | undefined,
  options: { fallbackRunId?: string; isValidate?: boolean } = {},
): ActionResult<TData> {
  const status = payload?.status;
  const success = options.isValidate
    ? status === 'PENDING' ||
      status === 'SUCCESS' ||
      status === 'COMPLETED' ||
      status === 'DRY_RUN'
    : status === 'SUCCESS' ||
      status === 'COMPLETED' ||
      status === 'COMMITTED' ||
      status === 'DRY_RUN';
  const staged = options.isValidate
    ? false
    : status === 'STAGED' || status === 'PENDING';

  const diffPreview = payload?.dry_run_result ?? payload?.dryRunResult;
  const data = (payload?.result_json ?? payload?.resultJson ?? payload?.result ?? diffPreview) as
    | TData
    | undefined;

  return {
    success,
    status,
    staged,
    runId: payload?.action_run_id ?? payload?.actionRunId ?? payload?.runId ?? payload?.run_id ?? options.fallbackRunId,
    stageId: payload?.stage_id ?? payload?.stageId,
    dryRun: payload?.dry_run ?? payload?.dryRun,
    diffPreview,
    data,
    error: payload?.error_message ?? payload?.errorMessage ?? payload?.error,
    warnings: normalizeWarnings(payload?.warnings),
    traceId: payload?.trace_id ?? payload?.traceId,
  };
}

export class RuntimeActionInvoker {
  constructor(readonly client: OntologyClient) {}

  private resolveTarget(
    actionApiName: string,
    options: ActionExecuteOptions = {},
  ): { objectName: string; actionName: string } {
    const registered = this.client.getActionType(actionApiName);
    const objectName =
      options.onObject?.objectTypeName ??
      options.onObjects?.objectTypeName ??
      options.objectTypeName ??
      registered?.objectTypeName;
    if (!objectName) {
      throw new ActionExecutionError(
        actionApiName,
        new Error(
          `Cannot resolve objectName for action "${actionApiName}". Register the action type with an objectTypeName or provide onObject/onObjects/objectTypeName.`,
        ),
      );
    }
    const actionName = registered?.apiName ?? actionApiName;
    return { objectName, actionName };
  }

  private buildByNameBody(
    parameters: object,
    options: ActionExecuteOptions = {},
    extra?: { dryRun?: boolean },
  ): ActionRunByNameCommandReqDto {
    const body: ActionRunByNameCommandReqDto = {
      input: parameters as NonNullable<ActionRunByNameCommandReqDto['input']>,
      idempotencyKey: options.idempotencyKey || generateIdempotencyKey(),
    };

    if (options.onObject) {
      body.primaryKeyValue = String(options.onObject.primaryKey);
    }
    if (options.onObjects && options.onObjects.primaryKeys.length > 0) {
      body.primaryKeyValues = options.onObjects.primaryKeys.map(String);
    }
    if (extra?.dryRun !== undefined) {
      body.dryRun = extra.dryRun;
    }
    if (options.executionMode !== undefined) body.executionMode = options.executionMode;
    if (options.stageId !== undefined) body.stageId = options.stageId;
    if (options.parentRunId !== undefined) body.parentRunId = options.parentRunId;
    if (options.actorId !== undefined) body.actorId = options.actorId;
    if (options.actorType !== undefined) body.actorType = options.actorType;
    if (options.purpose !== undefined) body.purpose = options.purpose;
    if (options.scenario !== undefined) body.scenario = options.scenario;
    if (options.decisionId !== undefined) body.decisionId = options.decisionId;
    if (options.traceId !== undefined) body.traceId = options.traceId;
    if (options.riskLevel !== undefined) body.riskLevel = options.riskLevel;

    return body;
  }

  private wrapError(actionApiName: string, error: unknown): never {
    if (error instanceof ActionExecutionError) {
      throw error;
    }
    if (error instanceof OntologyRuntimeError) {
      throw new ActionExecutionError(actionApiName, error);
    }
    throw new ActionExecutionError(
      actionApiName,
      error instanceof Error ? error : new Error(String(error)),
    );
  }

  async execute<TData = unknown, TInput extends object = object>(
    actionApiName: string,
    parameters: TInput = {} as TInput,
    options: ActionExecuteOptions = {},
  ): Promise<ActionResult<TData>> {
    try {
      const { objectName, actionName } = this.resolveTarget(actionApiName, options);
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'POST',
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/run`,
        this.buildByNameBody(parameters, options),
      );
      const res = toActionResult<TData>(data);
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(actionApiName, error);
    }
  }

  /** Alias for `execute`. */
  async run<TData = unknown, TInput extends object = object>(
    actionApiName: string,
    parameters: TInput = {} as TInput,
    options: ActionExecuteOptions = {},
  ): Promise<ActionResult<TData>> {
    return this.execute<TData, TInput>(actionApiName, parameters, options);
  }

  async dryRun<TData = unknown, TInput extends object = object>(
    actionApiName: string,
    parameters: TInput = {} as TInput,
    options: ActionExecuteOptions = {},
  ): Promise<ActionResult<TData>> {
    try {
      const { objectName, actionName } = this.resolveTarget(actionApiName, options);
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'POST',
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/dry-run`,
        this.buildByNameBody(parameters, options, { dryRun: true }),
      );
      const res = toActionResult<TData>(data);
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(actionApiName, error);
    }
  }

  async validate<TData = unknown, TInput extends object = object>(
    actionApiName: string,
    parameters: TInput = {} as TInput,
    options: ActionExecuteOptions = {},
  ): Promise<ActionResult<TData>> {
    try {
      const { objectName, actionName } = this.resolveTarget(actionApiName, options);
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'POST',
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/validate`,
        this.buildByNameBody(parameters, options),
      );
      const res = toActionResult<TData>(data, { isValidate: true });
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(actionApiName, error);
    }
  }

  async stage<TData = unknown, TInput extends object = object>(
    actionApiName: string,
    parameters: TInput = {} as TInput,
    options: ActionExecuteOptions = {},
  ): Promise<ActionResult<TData>> {
    try {
      const { objectName, actionName } = this.resolveTarget(actionApiName, options);
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'POST',
        `/api/v1/actions/objects/${encodeURIComponent(objectName)}/actions/${encodeURIComponent(actionName)}/stage`,
        this.buildByNameBody(parameters, options),
      );
      const res = toActionResult<TData>(data);
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(actionApiName, error);
    }
  }

  async commit<TData = unknown>(runId: string): Promise<ActionResult<TData>> {
    try {
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'POST',
        `/api/v1/actions/runs/${encodeURIComponent(runId)}/commit`,
      );
      const res = toActionResult<TData>(data, { fallbackRunId: runId });
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(runId, error);
    }
  }

  async rollback<TData = unknown>(runId: string): Promise<ActionResult<TData>> {
    try {
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'POST',
        `/api/v1/actions/runs/${encodeURIComponent(runId)}/rollback`,
      );
      const res = toActionResult<TData>(data, { fallbackRunId: runId });
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(runId, error);
    }
  }

  async getRunStatus<TData = unknown>(runId: string): Promise<ActionResult<TData>> {
    try {
      const { data, traceId } = await runtimeRequestJson<RawActionRunPayload>(
        this.client.getRequestConfig(),
        'GET',
        `/api/v1/actions/runs/${encodeURIComponent(runId)}`,
      );
      const res = toActionResult<TData>(data, { fallbackRunId: runId });
      return traceId && !res.traceId ? { ...res, traceId } : res;
    } catch (error) {
      this.wrapError(runId, error);
    }
  }

  /** Alias for `getRunStatus`. */
  async getRun<TData = unknown>(runId: string): Promise<ActionResult<TData>> {
    return this.getRunStatus<TData>(runId);
  }

  async stagePlan(
    options: {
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
    },
    callOptions?: RuntimeCallOptions,
  ): Promise<ActionStagePlanResult> {
    const idempotencyKey = options.idempotencyKey || generateIdempotencyKey();
    const { data, traceId } = await runtimeRequestJson<ActionStagePlanResult>(
      this.client.getRequestConfig(),
      'POST',
      '/api/v1/actions/stage-plan',
      {
        ...options,
        idempotencyKey,
      },
      {
        ...callOptions,
        headers: {
          'Idempotency-Key': idempotencyKey,
          ...(callOptions?.headers ?? {}),
        },
      },
    );
    return { ...(data ?? {}), traceId };
  }

  async commitPlan(
    stageId: string,
    callOptions?: RuntimeCallOptions,
  ): Promise<ActionStagePlanResult> {
    const { data, traceId } = await runtimeRequestJson<ActionStagePlanResult>(
      this.client.getRequestConfig(),
      'POST',
      `/api/v1/actions/stage-plan/${encodeURIComponent(stageId)}/commit`,
      undefined,
      callOptions,
    );
    return { ...(data ?? {}), traceId };
  }

  async rollbackPlan(
    stageId: string,
    reason?: string,
    callOptions?: RuntimeCallOptions,
  ): Promise<ActionStagePlanResult> {
    const qs = reason ? `?reason=${encodeURIComponent(reason)}` : '';
    const { data, traceId } = await runtimeRequestJson<ActionStagePlanResult>(
      this.client.getRequestConfig(),
      'POST',
      `/api/v1/actions/stage-plan/${encodeURIComponent(stageId)}/rollback${qs}`,
      undefined,
      callOptions,
    );
    return { ...(data ?? {}), traceId };
  }

  async listRuns(
    options?: {
      objectName?: string;
      primaryKeyValue?: string;
      actionName?: string;
      stageId?: string;
      decisionId?: string;
      status?: string;
      current?: number;
      size?: number;
    },
    callOptions?: RuntimeCallOptions,
  ): Promise<{ records: Array<Record<string, unknown>>; total: number; current: number; size: number; traceId?: string }> {
    const qs = new URLSearchParams();
    if (options?.objectName) qs.set('objectName', options.objectName);
    if (options?.primaryKeyValue) qs.set('primaryKeyValue', options.primaryKeyValue);
    if (options?.actionName) qs.set('actionName', options.actionName);
    if (options?.stageId) qs.set('stageId', options.stageId);
    if (options?.decisionId) qs.set('decisionId', options.decisionId);
    if (options?.status) qs.set('status', options.status);
    qs.set('current', String(options?.current ?? 1));
    qs.set('size', String(options?.size ?? 20));
    const { data, traceId } = await runtimeRequestJson<{
      records?: Array<Record<string, unknown>>;
      total?: number;
      current?: number;
      size?: number;
    }>(this.client.getRequestConfig(), 'GET', `/api/v1/actions/runs?${qs.toString()}`, undefined, callOptions);
    return {
      records: Array.isArray(data?.records) ? data.records : [],
      total: data?.total ?? 0,
      current: data?.current ?? (options?.current ?? 1),
      size: data?.size ?? (options?.size ?? 20),
      traceId,
    };
  }
}
