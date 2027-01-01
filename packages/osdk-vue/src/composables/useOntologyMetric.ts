import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue';
import type {
  LoambaseErrorLike,
  MetricOptions,
  MetricResult,
} from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  isAbortError,
  resolveOptionalSource,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseOntologyMetricOptions extends MetricOptions {
  enabled?: boolean;
}

export interface UseOntologyMetricReturn<T> {
  data: ShallowRef<MetricResult<T> | null>;
  value: ComputedRef<number | null>;
  rows: ComputedRef<T[]>;
  maskedProperties: ComputedRef<Record<string, string>>;
  warnings: ComputedRef<string[]>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<MetricResult<T> | null>;
}

export function useOntologyMetric<T = Record<string, unknown>>(
  objectName: ReactiveSource<string>,
  metricApiName: ReactiveSource<string>,
  options?: ReactiveSource<UseOntologyMetricOptions | undefined>,
): UseOntologyMetricReturn<T> {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedMetricName = computed(() => resolveSource(metricApiName));
  const resolvedOptions = computed(() => resolveOptionalSource(options));
  const enabled = computed(
    () =>
      resolvedOptions.value?.enabled !== false &&
      Boolean(resolvedObjectName.value) &&
      Boolean(resolvedMetricName.value),
  );
  const serializedOpts = computed(() => {
    const opts = resolvedOptions.value;
    if (!opts) return '{}';
    const { enabled: _e, signal: _s, ...rest } = opts;
    return JSON.stringify(rest);
  });

  const data = shallowRef<MetricResult<T> | null>(null);
  const loading = ref<boolean>(enabled.value);
  const error = shallowRef<LoambaseErrorLike | null>(null);
  const tick = ref<number>(0);

  let reqId = 0;
  let abortCtrl: AbortController | null = null;
  let disposed = false;

  watch(
    resolvedObjectName,
    (name, _prev, onCleanup) => {
      if (!name) return;
      const unsub = cache.subscribe(name, () => {
        tick.value += 1;
      });
      onCleanup(unsub);
    },
    { immediate: true },
  );

  const execute = async (): Promise<MetricResult<T> | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    const metric = resolvedMetricName.value;
    if (!name || !metric) return null;

    abortCtrl?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortCtrl = ctrl;
    const currentReqId = ++reqId;

    loading.value = true;
    error.value = null;

    try {
      const parsedOpts = JSON.parse(serializedOpts.value) as MetricOptions;
      const res = await transport.queryMetric<T>(name, metric, {
        ...parsedOpts,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (!disposed && currentReqId === reqId) {
        data.value = res;
        loading.value = false;
      }
      return res;
    } catch (err) {
      if (isAbortError(err)) return null;
      const e = toLoambaseError(err);
      if (!disposed && currentReqId === reqId) {
        error.value = e;
        loading.value = false;
        reportError(e);
      }
      return null;
    }
  };

  watch(
    [enabled, resolvedObjectName, resolvedMetricName, serializedOpts, tick],
    ([isEnabled], _prev, onCleanup) => {
      if (!isEnabled) {
        loading.value = false;
        return;
      }
      void execute();
      onCleanup(() => {
        abortCtrl?.abort();
      });
    },
    { immediate: true },
  );

  safeOnScopeDispose(() => {
    disposed = true;
    abortCtrl?.abort();
    abortCtrl = null;
  });

  return {
    data,
    value: computed(() => data.value?.value ?? null),
    rows: computed(() => data.value?.rows ?? []),
    maskedProperties: computed(() => data.value?.maskedProperties ?? {}),
    warnings: computed(() => data.value?.warnings ?? []),
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
