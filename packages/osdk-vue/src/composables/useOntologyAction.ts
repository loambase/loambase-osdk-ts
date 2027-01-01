import {
  computed,
  ref,
  shallowRef,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue';
import type {
  ActionOptions,
  ActionResponse,
  ActionRunListItem,
  ExportChangeOrderOptions,
  ExportChangeOrderResponse,
  ListActionRunsOptions,
  ListActionRunsResponse,
  LoambaseErrorLike,
  LoambaseTransport,
  StageActionPlanOptions,
  StageActionPlanResponse,
} from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import { safeOnScopeDispose, toLoambaseError } from './_shared.js';

export interface ActionValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  dryRunResult?: Record<string, unknown>;
}

export interface UseOntologyActionConfig {
  /** Extra object names to auto-invalidate on success (target object & `affectedObjects` are always invalidated). */
  invalidateObjects?: string[];
  /** Optional optimistic update hook; returning a rollback function reverts state if the action fails or is cancelled. */
  onOptimisticUpdate?: () => (() => void) | void;
}

export interface UseOntologyActionReturn<
  TDefaultInput extends object = Record<string, unknown>,
> {
  submitting: Ref<boolean>;
  validating: Ref<boolean>;
  lastResult: ShallowRef<ActionResponse | StageActionPlanResponse | null>;
  dryRunResult: ShallowRef<Record<string, unknown> | null>;
  validationResult: ShallowRef<ActionValidationResult | null>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  validate: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<ActionValidationResult>;
  dryRun: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<Record<string, unknown>>;
  execute: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<ActionResponse>;
  /** Alias for `execute` matching `@loambase/osdk-react`. */
  run: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<ActionResponse>;
  stage: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<ActionResponse>;
  stagePlan: (options: StageActionPlanOptions) => Promise<StageActionPlanResponse>;
  getRun: (runId: string) => Promise<ActionRunListItem>;
  listRuns: (options: ListActionRunsOptions) => Promise<ListActionRunsResponse>;
  exportChangeOrder: (options: ExportChangeOrderOptions) => Promise<ExportChangeOrderResponse>;
  reset: () => void;
}

type TransportWithOptionalValidate = LoambaseTransport & {
  validateAction?: (
    objectName: string,
    actionName: string,
    options?: ActionOptions<any>,
  ) => Promise<Record<string, unknown>>;
};

function toStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === 'string') return item;
    if (item && typeof item === 'object' && 'message' in item) {
      return String((item as { message: unknown }).message);
    }
    return String(item);
  });
}

function normalizeValidationResponse(raw: Record<string, unknown>): ActionValidationResult {
  const errors = [
    ...toStringList(raw.errors),
    ...toStringList(raw.validationErrors),
  ];
  const warnings = toStringList(raw.warnings);
  const status = typeof raw.status === 'string' ? raw.status.toUpperCase() : '';
  const explicitlyInvalid =
    raw.valid === false ||
    status === 'FAILED' ||
    status === 'INVALID' ||
    status === 'REJECTED';

  if (explicitlyInvalid && errors.length === 0) {
    const msg =
      (typeof raw.errorMessage === 'string' && raw.errorMessage) ||
      (typeof raw.message === 'string' && raw.message) ||
      `Action validation failed (${status || 'INVALID'})`;
    errors.push(msg);
  }

  return {
    valid: !explicitlyInvalid && errors.length === 0,
    errors,
    warnings,
    dryRunResult: raw,
  };
}

export function useOntologyAction<
  TDefaultInput extends object = Record<string, unknown>,
>(config?: UseOntologyActionConfig): UseOntologyActionReturn<TDefaultInput> {
  const { transport, cache, reportError } = useLoambaseContext();

  const submitting = ref<boolean>(false);
  const validating = ref<boolean>(false);
  const lastResult = shallowRef<ActionResponse | StageActionPlanResponse | null>(null);
  const dryRunResult = shallowRef<Record<string, unknown> | null>(null);
  const validationResult = shallowRef<ActionValidationResult | null>(null);
  const error = shallowRef<LoambaseErrorLike | null>(null);

  let disposed = false;
  safeOnScopeDispose(() => {
    disposed = true;
  });

  const runWithGuard = async <R extends { cancelled?: boolean; affectedObjects?: string[] }>(
    objectsHint: string[],
    fn: () => Promise<R>,
  ): Promise<R> => {
    submitting.value = true;
    error.value = null;
    const rollback = config?.onOptimisticUpdate?.();
    const versionBefore = cache.getVersion();
    try {
      const res = await fn();
      if (res.cancelled) {
        if (typeof rollback === 'function') rollback();
      } else {
        const transportAlreadyInvalidated = cache.getVersion() !== versionBefore;
        const candidates = transportAlreadyInvalidated
          ? (config?.invalidateObjects || []).filter((o) => !objectsHint.includes(o))
          : [
              ...objectsHint,
              ...(res.affectedObjects || []),
              ...(config?.invalidateObjects || []),
            ];
        const toInvalidate = Array.from(new Set(candidates.filter(Boolean)));
        if (toInvalidate.length > 0) {
          cache.invalidateObjects(toInvalidate);
        }
      }
      if (!disposed) {
        lastResult.value = res as unknown as ActionResponse | StageActionPlanResponse;
      }
      return res;
    } catch (err) {
      if (typeof rollback === 'function') rollback();
      const e = toLoambaseError(err);
      if (!disposed) {
        error.value = e;
        reportError(e);
      }
      throw e;
    } finally {
      if (!disposed) {
        submitting.value = false;
      }
    }
  };

  const validate = async <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ): Promise<ActionValidationResult> => {
    if (!objectName || !actionName) {
      const invalid: ActionValidationResult = {
        valid: false,
        errors: ['objectName and actionName are required'],
        warnings: [],
      };
      if (!disposed) {
        validationResult.value = invalid;
      }
      return invalid;
    }

    validating.value = true;
    error.value = null;
    try {
      const extTransport = transport as TransportWithOptionalValidate;
      let result: ActionValidationResult;
      if (extTransport.validateAction) {
        const raw = await extTransport.validateAction(objectName, actionName, options);
        result = normalizeValidationResponse(raw);
      } else if (transport.dryRunAction) {
        const raw = await transport.dryRunAction(objectName, actionName, options);
        if (!disposed) {
          dryRunResult.value = raw;
        }
        result = normalizeValidationResponse(raw);
      } else {
        result = {
          valid: true,
          errors: [],
          warnings: ['Current transport does not support server-side dry-run validation'],
        };
      }
      if (!disposed) {
        validationResult.value = result;
      }
      return result;
    } catch (err) {
      const e = toLoambaseError(err);
      if (!disposed) {
        error.value = e;
        validationResult.value = {
          valid: false,
          errors: [e.message],
          warnings: [],
        };
        reportError(e);
      }
      throw e;
    } finally {
      if (!disposed) {
        validating.value = false;
      }
    }
  };

  const dryRun = async <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ): Promise<Record<string, unknown>> => {
    if (!transport.dryRunAction) {
      const e = toLoambaseError(new Error('Current transport does not support dryRunAction'));
      if (!disposed) {
        error.value = e;
        reportError(e);
      }
      throw e;
    }
    validating.value = true;
    error.value = null;
    try {
      const res = await transport.dryRunAction(objectName, actionName, options);
      if (!disposed) {
        dryRunResult.value = res;
      }
      return res;
    } catch (err) {
      const e = toLoambaseError(err);
      if (!disposed) {
        error.value = e;
        reportError(e);
      }
      throw e;
    } finally {
      if (!disposed) {
        validating.value = false;
      }
    }
  };

  const execute = <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ): Promise<ActionResponse> =>
    runWithGuard([objectName], () => transport.runAction(objectName, actionName, options));

  const stage = <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ): Promise<ActionResponse> =>
    runWithGuard([objectName], () => transport.stageAction(objectName, actionName, options));

  const stagePlan = (options: StageActionPlanOptions): Promise<StageActionPlanResponse> =>
    runWithGuard(
      options.actions.map((a) => a.objectName),
      () => transport.stageActionPlan(options),
    );

  const exportChangeOrder = async (
    options: ExportChangeOrderOptions,
  ): Promise<ExportChangeOrderResponse> => {
    submitting.value = true;
    error.value = null;
    try {
      return await transport.exportChangeOrder(options);
    } catch (err) {
      const e = toLoambaseError(err);
      if (!disposed) {
        error.value = e;
        reportError(e);
      }
      throw e;
    } finally {
      if (!disposed) {
        submitting.value = false;
      }
    }
  };

  const getRun = async (runId: string): Promise<ActionRunListItem> => {
    if (!transport.getActionRun) {
      throw new Error('Current transport does not support getActionRun');
    }
    return transport.getActionRun(runId);
  };

  const listRuns = async (options: ListActionRunsOptions): Promise<ListActionRunsResponse> => {
    if (!transport.listActionRuns) {
      return {
        records: [],
        total: 0,
        current: options.current ?? 1,
        size: options.size ?? 20,
      };
    }
    return transport.listActionRuns(options);
  };

  const reset = (): void => {
    submitting.value = false;
    validating.value = false;
    lastResult.value = null;
    dryRunResult.value = null;
    validationResult.value = null;
    error.value = null;
  };

  return {
    submitting,
    validating,
    lastResult,
    dryRunResult,
    validationResult,
    error,
    traceId: computed(() => error.value?.traceId || lastResult.value?.traceId),
    validate,
    dryRun,
    execute,
    run: execute,
    stage,
    stagePlan,
    getRun,
    listRuns,
    exportChangeOrder,
    reset,
  };
}
