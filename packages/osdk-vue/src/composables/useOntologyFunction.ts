import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue';
import type { FunctionRunResult, LoambaseErrorLike } from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  resolveOptionalSource,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseOntologyFunctionOptions<
  TInput extends object = Record<string, unknown>,
> {
  /** Execution mode: `'execute'` (default), `'simulate'` (`:simulate`), or `'diagnose'` (`:diagnose`). */
  mode?: 'execute' | 'simulate' | 'diagnose';
  /** Only applies when `mode === 'simulate'`: enable counterfactual DMN guardrail check. */
  evaluateCounterfactualDmn?: boolean;
  /** Only applies when `mode === 'simulate'`: counterfactual decision model API name. */
  decisionModelApiName?: string;
  /** Enable async long-running job execution with SSE wakeup + polling (`mode === 'execute'` only). */
  async?: boolean;
  /** Polling interval in milliseconds for async mode (default: 1000ms). */
  pollIntervalMs?: number;
  /** Max wait timeout in milliseconds for async mode (default: 120000ms). */
  timeoutMs?: number;
  /** Automatically execute once when mounted or when the function API name changes. */
  autoRun?: boolean;
  defaultInput?: TInput;
}

export interface UseOntologyFunctionReturn<
  TInput extends object = Record<string, unknown>,
  TOutput = unknown,
> {
  data: ShallowRef<TOutput | null>;
  runHandle: ShallowRef<FunctionRunResult | null>;
  status: Ref<'IDLE' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMEOUT' | string>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  execute: (input?: TInput) => Promise<TOutput | null>;
  reset: () => void;
}

/**
 * Invokes published Ontology Functions (Python or TypeScript runtimes), supporting synchronous
 * execution, simulation/diagnosis modes, and async long-running jobs with SSE/polling.
 */
export function useOntologyFunction<
  TInput extends object = Record<string, unknown>,
  TOutput = unknown,
>(
  functionApiName: ReactiveSource<string>,
  options?: ReactiveSource<UseOntologyFunctionOptions<TInput> | undefined>,
): UseOntologyFunctionReturn<TInput, TOutput> {
  const { transport, reportError } = useLoambaseContext();

  const resolvedFunctionName = computed(() => resolveSource(functionApiName));
  const resolvedOptions = computed(() => resolveOptionalSource(options));

  const data = shallowRef<TOutput | null>(null);
  const runHandle = shallowRef<FunctionRunResult | null>(null);
  const status = ref<string>('IDLE');
  const loading = ref<boolean>(false);
  const error = shallowRef<LoambaseErrorLike | null>(null);
  const _traceId = ref<string | undefined>(undefined);

  let reqId = 0;
  let disposed = false;
  let activeWakePoll: (() => void) | null = null;
  let activeUnsubscribe: (() => void) | null = null;

  safeOnScopeDispose(() => {
    disposed = true;
    activeUnsubscribe?.();
    activeUnsubscribe = null;
    activeWakePoll?.();
    activeWakePoll = null;
  });

  const execute = async (input?: TInput): Promise<TOutput | null> => {
    if (disposed) return null;
    const fnName = resolvedFunctionName.value;
    if (!fnName) return null;
    const opts = resolvedOptions.value;
    const payload = (input ?? opts?.defaultInput ?? {}) as unknown as Record<string, unknown>;
    const currentReqId = ++reqId;

    loading.value = true;
    error.value = null;
    status.value = 'RUNNING';

    try {
      const mode = opts?.mode ?? 'execute';

      if (mode === 'simulate') {
        if (!transport.simulateFunction) {
          throw Object.assign(new Error('Current transport does not support simulateFunction'), {
            code: 'UNSUPPORTED_TRANSPORT',
          });
        }
        const hasExplicitEnvelope =
          'params' in payload ||
          'evaluateCounterfactualDmn' in payload ||
          'decisionModelApiName' in payload ||
          'asOf' in payload;
        const simBody: Record<string, unknown> = hasExplicitEnvelope
          ? {
              ...(opts?.evaluateCounterfactualDmn !== undefined
                ? { evaluateCounterfactualDmn: opts.evaluateCounterfactualDmn }
                : {}),
              ...(opts?.decisionModelApiName
                ? { decisionModelApiName: opts.decisionModelApiName }
                : {}),
              ...payload,
            }
          : {
              params: payload,
              ...(opts?.evaluateCounterfactualDmn !== undefined
                ? { evaluateCounterfactualDmn: opts.evaluateCounterfactualDmn }
                : {}),
              ...(opts?.decisionModelApiName
                ? { decisionModelApiName: opts.decisionModelApiName }
                : {}),
            };
        const out = await transport.simulateFunction<TOutput>(fnName, simBody);
        if (disposed || currentReqId !== reqId) return null;
        data.value = out;
        status.value = 'SUCCEEDED';
        _traceId.value = (out as { traceId?: string } | null)?.traceId;
        loading.value = false;
        return out;
      }

      if (mode === 'diagnose') {
        if (!transport.diagnoseFunction) {
          throw Object.assign(new Error('Current transport does not support diagnoseFunction'), {
            code: 'UNSUPPORTED_TRANSPORT',
          });
        }
        const hasExplicitEnvelope = 'params' in payload || 'asOf' in payload;
        const diagBody: Record<string, unknown> = hasExplicitEnvelope
          ? payload
          : { params: payload };
        const out = await transport.diagnoseFunction<TOutput>(fnName, diagBody);
        if (disposed || currentReqId !== reqId) return null;
        data.value = out;
        status.value = 'SUCCEEDED';
        _traceId.value = (out as { traceId?: string } | null)?.traceId;
        loading.value = false;
        return out;
      }

      if (opts?.async && transport.runFunctionAsync && transport.getFunctionRun) {
        const initial = await transport.runFunctionAsync(fnName, payload);
        if (disposed || currentReqId !== reqId) return null;
        runHandle.value = initial;
        status.value = initial.status;
        _traceId.value = initial.traceId;

        if (initial.status === 'SUCCEEDED') {
          const out = initial.resultJson as TOutput;
          data.value = out;
          loading.value = false;
          return out;
        }
        if (initial.status === 'FAILED' || initial.status === 'TIMEOUT') {
          throw Object.assign(new Error(initial.errorMessage || `Function ${initial.status}`), {
            code: initial.status,
            traceId: initial.traceId,
          });
        }

        const pollIntervalMs = Math.max(150, opts.pollIntervalMs ?? 1000);
        const timeoutMs = Math.max(1000, opts.timeoutMs ?? 120_000);
        const deadline = Date.now() + timeoutMs;

        const unsubscribe = transport.onDataInvalidated
          ? transport.onDataInvalidated((evt) => {
              if (
                (evt.eventType === 'FUNCTION_RUN_COMPLETED' ||
                  evt.eventType === 'FUNCTION_RUN_FAILED') &&
                evt.resourceId === initial.id
              ) {
                activeWakePoll?.();
              }
            })
          : () => {};
        activeUnsubscribe = unsubscribe;

        try {
          while (Date.now() < deadline) {
            if (disposed || currentReqId !== reqId) return null;
            await new Promise<void>((resolve) => {
              const timer = setTimeout(() => {
                if (activeWakePoll === wake) activeWakePoll = null;
                resolve();
              }, pollIntervalMs);
              const wake = () => {
                clearTimeout(timer);
                if (activeWakePoll === wake) activeWakePoll = null;
                resolve();
              };
              activeWakePoll = wake;
            });
            if (disposed || currentReqId !== reqId) return null;
            const latest = await transport.getFunctionRun(initial.id);
            if (disposed || currentReqId !== reqId) return null;
            runHandle.value = latest;
            status.value = latest.status;
            if (latest.traceId) _traceId.value = latest.traceId;

            if (latest.status === 'SUCCEEDED') {
              const out = latest.resultJson as TOutput;
              data.value = out;
              loading.value = false;
              return out;
            }
            if (latest.status === 'FAILED' || latest.status === 'TIMEOUT') {
              throw Object.assign(new Error(latest.errorMessage || `Function ${latest.status}`), {
                code: latest.status,
                traceId: latest.traceId,
              });
            }
          }
          throw Object.assign(
            new Error(`Async function ${fnName} timed out after ${timeoutMs}ms`),
            {
              code: 'TIMEOUT',
              traceId: initial.traceId,
            },
          );
        } finally {
          unsubscribe();
          if (activeUnsubscribe === unsubscribe) activeUnsubscribe = null;
        }
      }

      const res = await transport.runFunction(fnName, payload);
      if (disposed || currentReqId !== reqId) return null;
      const out = res.result as TOutput;
      data.value = out;
      status.value = 'SUCCEEDED';
      _traceId.value = res.traceId;
      loading.value = false;
      return out;
    } catch (err) {
      const e = toLoambaseError(err);
      if (!disposed && currentReqId === reqId) {
        error.value = e;
        status.value = e.code === 'TIMEOUT' ? 'TIMEOUT' : 'FAILED';
        loading.value = false;
        reportError(e);
      }
      return null;
    }
  };

  watch(
    [resolvedFunctionName, () => resolvedOptions.value?.autoRun === true],
    ([name, shouldAutoRun]) => {
      if (shouldAutoRun && name) {
        void execute();
      }
    },
    { immediate: true },
  );

  const reset = (): void => {
    reqId += 1;
    activeWakePoll?.();
    activeWakePoll = null;
    data.value = null;
    runHandle.value = null;
    status.value = 'IDLE';
    error.value = null;
    loading.value = false;
    _traceId.value = undefined;
  };

  return {
    data,
    runHandle,
    status,
    loading,
    error,
    traceId: computed(() => error.value?.traceId || _traceId.value),
    execute,
    reset,
  };
}
