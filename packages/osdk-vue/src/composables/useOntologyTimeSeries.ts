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
  TimeSeriesBucket,
  TimeSeriesOptions,
  TimeSeriesResult,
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

export interface UseOntologyTimeSeriesOptions extends TimeSeriesOptions {
  enabled?: boolean;
}

export interface UseOntologyTimeSeriesReturn {
  data: ShallowRef<TimeSeriesResult | null>;
  series: ComputedRef<TimeSeriesBucket[]>;
  totalPoints: ComputedRef<number>;
  truncated: ComputedRef<boolean>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<TimeSeriesResult | null>;
}

/**
 * Queries platform-managed `TIME_SERIES` properties (TSP) including point series and summary statistics.
 */
export function useOntologyTimeSeries(
  objectName: ReactiveSource<string>,
  propertyApiName: ReactiveSource<string>,
  options?: ReactiveSource<UseOntologyTimeSeriesOptions | undefined>,
): UseOntologyTimeSeriesReturn {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedPropertyName = computed(() => resolveSource(propertyApiName));
  const resolvedOptions = computed(() => resolveOptionalSource(options));
  const enabled = computed(
    () =>
      resolvedOptions.value?.enabled !== false &&
      Boolean(resolvedObjectName.value) &&
      Boolean(resolvedPropertyName.value),
  );
  const serializedOpts = computed(() => {
    const opts = resolvedOptions.value;
    if (!opts) return '{}';
    const { enabled: _e, signal: _s, ...rest } = opts;
    return JSON.stringify(rest);
  });

  const data = shallowRef<TimeSeriesResult | null>(null);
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

  const execute = async (): Promise<TimeSeriesResult | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    const prop = resolvedPropertyName.value;
    if (!name || !prop) return null;

    if (!transport.queryTimeSeries) {
      const err = new Error(
        'Current transport does not support queryTimeSeries',
      ) as LoambaseErrorLike;
      error.value = err;
      loading.value = false;
      return null;
    }

    abortCtrl?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortCtrl = ctrl;
    const currentReqId = ++reqId;

    loading.value = true;
    error.value = null;

    try {
      const parsedOpts = JSON.parse(serializedOpts.value) as TimeSeriesOptions;
      const res = await transport.queryTimeSeries(name, prop, {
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
    [enabled, resolvedObjectName, resolvedPropertyName, serializedOpts, tick],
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
    series: computed(() => data.value?.series ?? []),
    totalPoints: computed(() => data.value?.totalPoints ?? 0),
    truncated: computed(() => data.value?.truncated ?? false),
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
