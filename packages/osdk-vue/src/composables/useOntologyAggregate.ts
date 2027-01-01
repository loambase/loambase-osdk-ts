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
  AggregateOptions,
  AggregateResult,
  LoambaseErrorLike,
} from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  isAbortError,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseOntologyAggregateOptions extends AggregateOptions {
  enabled?: boolean;
}

export interface UseOntologyAggregateReturn<T> {
  data: ShallowRef<AggregateResult<T> | null>;
  records: ComputedRef<T[]>;
  total: ComputedRef<number | undefined>;
  dataAsOf: ComputedRef<string | undefined>;
  maskedProperties: ComputedRef<Record<string, string>>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<AggregateResult<T> | null>;
}

export function useOntologyAggregate<T = Record<string, unknown>>(
  objectName: ReactiveSource<string>,
  options: ReactiveSource<UseOntologyAggregateOptions>,
): UseOntologyAggregateReturn<T> {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedOptions = computed(() => resolveSource(options));
  const enabled = computed(
    () =>
      resolvedOptions.value?.enabled !== false &&
      Boolean(resolvedObjectName.value) &&
      Array.isArray(resolvedOptions.value?.metrics) &&
      resolvedOptions.value.metrics.length > 0,
  );
  const serializedOpts = computed(() => {
    const { enabled: _e, signal: _s, ...rest } = resolvedOptions.value;
    return JSON.stringify(rest);
  });

  const data = shallowRef<AggregateResult<T> | null>(null);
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

  const execute = async (): Promise<AggregateResult<T> | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    if (!name) return null;
    if (!transport.aggregate) {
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
      const parsed = JSON.parse(serializedOpts.value) as AggregateOptions;
      const res = await transport.aggregate<T>(name, {
        ...parsed,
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
    [enabled, resolvedObjectName, serializedOpts, tick],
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
    records: computed(() => data.value?.records ?? []),
    total: computed(() => data.value?.total),
    dataAsOf: computed(() => data.value?.dataAsOf),
    maskedProperties: computed(() => data.value?.maskedProperties ?? {}),
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
