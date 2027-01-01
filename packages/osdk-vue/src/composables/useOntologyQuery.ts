import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue';
import type { LoambaseErrorLike, QueryOptions, QueryResult } from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  isAbortError,
  resolveOptionalSource,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseOntologyQueryOptions extends QueryOptions {
  enabled?: boolean;
}

export interface UseOntologyQueryReturn<T> {
  data: ShallowRef<QueryResult<T> | null>;
  records: ComputedRef<T[]>;
  total: ComputedRef<number>;
  dataAsOf: ComputedRef<string | undefined>;
  nextCursor: ComputedRef<string | null | undefined>;
  maskedProperties: ComputedRef<Record<string, string>>;
  warnings: ComputedRef<string[]>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<QueryResult<T> | null>;
}

export function useOntologyQuery<T = Record<string, unknown>>(
  objectName: ReactiveSource<string>,
  options?: ReactiveSource<UseOntologyQueryOptions | undefined>,
): UseOntologyQueryReturn<T> {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedOptions = computed(() => resolveOptionalSource(options));
  const enabled = computed(
    () => resolvedOptions.value?.enabled !== false && Boolean(resolvedObjectName.value),
  );
  const serializedOpts = computed(() => {
    const opts = resolvedOptions.value;
    if (!opts) return '{}';
    const { enabled: _e, signal: _s, ...rest } = opts;
    return JSON.stringify(rest);
  });

  const data = shallowRef<QueryResult<T> | null>(null);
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

  const execute = async (): Promise<QueryResult<T> | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    if (!name) return null;

    abortCtrl?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortCtrl = ctrl;
    const currentReqId = ++reqId;

    loading.value = true;
    error.value = null;

    try {
      const parsedOpts = JSON.parse(serializedOpts.value) as QueryOptions;
      const res = await transport.query<T>(name, {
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
    total: computed(() => data.value?.total ?? 0),
    dataAsOf: computed(() => data.value?.dataAsOf),
    nextCursor: computed(() => data.value?.nextCursor),
    maskedProperties: computed(() => data.value?.maskedProperties ?? {}),
    warnings: computed(() => data.value?.warnings ?? []),
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
