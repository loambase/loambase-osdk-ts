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
  BatchQueryEntry,
  BatchQueryResult,
  LoambaseErrorLike,
  QueryOptions,
  QueryResult,
  TraverseOptions,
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

export interface UseOntologyQueryBatchOptions {
  failFast?: boolean;
  enabled?: boolean;
}

export interface UseOntologyQueryBatchReturn {
  data: ShallowRef<BatchQueryResult | null>;
  results: ComputedRef<BatchQueryResult['results']>;
  recordsOf: <T = Record<string, unknown>>(key: string) => T[];
  maskedOf: (key: string) => Record<string, string>;
  dataAsOf: ComputedRef<string | undefined>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<BatchQueryResult | null>;
}

export function useOntologyQueryBatch(
  queries: ReactiveSource<Record<string, BatchQueryEntry>>,
  options?: ReactiveSource<UseOntologyQueryBatchOptions | undefined>,
): UseOntologyQueryBatchReturn {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedQueries = computed(() => resolveSource(queries));
  const resolvedOptions = computed(() => resolveOptionalSource(options));
  const enabled = computed(
    () =>
      resolvedOptions.value?.enabled !== false &&
      Object.keys(resolvedQueries.value || {}).length > 0,
  );
  const failFast = computed(() => resolvedOptions.value?.failFast === true);
  const serializedQueries = computed(() => JSON.stringify(resolvedQueries.value || {}));
  const objectNamesKey = computed(() => {
    const names = Array.from(
      new Set(
        Object.values(resolvedQueries.value || {})
          .map((q) => q.objectName)
          .filter(Boolean),
      ),
    ).sort();
    return names.join(',');
  });

  const data = shallowRef<BatchQueryResult | null>(null);
  const loading = ref<boolean>(enabled.value);
  const error = shallowRef<LoambaseErrorLike | null>(null);
  const tick = ref<number>(0);

  let reqId = 0;
  let abortCtrl: AbortController | null = null;
  let disposed = false;

  watch(
    objectNamesKey,
    (key, _prev, onCleanup) => {
      if (!key) return;
      const names = key.split(',').filter(Boolean);
      const unsubs = names.map((name) =>
        cache.subscribe(name, () => {
          tick.value += 1;
        }),
      );
      onCleanup(() => {
        for (const unsub of unsubs) unsub();
      });
    },
    { immediate: true },
  );

  const execute = async (): Promise<BatchQueryResult | null> => {
    if (disposed || !enabled.value) return null;

    abortCtrl?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortCtrl = ctrl;
    const currentReqId = ++reqId;

    loading.value = true;
    error.value = null;

    try {
      const parsed = JSON.parse(serializedQueries.value) as Record<string, BatchQueryEntry>;
      let res: BatchQueryResult;
      if (transport.queryBatch) {
        res = await transport.queryBatch(parsed, {
          failFast: failFast.value,
          ...(ctrl ? { signal: ctrl.signal } : {}),
        });
      } else {
        const results: BatchQueryResult['results'] = {};
        await Promise.all(
          Object.entries(parsed).map(async ([k, entry]) => {
            try {
              const signalOpt = ctrl ? { signal: ctrl.signal } : {};
              let r: unknown;
              if (entry.kind === 'aggregate' && transport.aggregate) {
                r = await transport.aggregate(entry.objectName, {
                  ...(entry.options as AggregateOptions),
                  ...signalOpt,
                });
              } else if (entry.kind === 'traverse' && transport.traverse) {
                r = await transport.traverse(entry.objectName, {
                  ...(entry.options as TraverseOptions),
                  ...signalOpt,
                });
              } else {
                r = await transport.query(entry.objectName, {
                  ...(entry.options as QueryOptions | undefined),
                  ...signalOpt,
                });
              }
              results[k] = { ok: true, result: r };
            } catch (e) {
              results[k] = {
                ok: false,
                errorMessage: e instanceof Error ? e.message : String(e),
              };
            }
          }),
        );
        res = { executedAt: new Date().toISOString(), results };
      }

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
    [enabled, serializedQueries, failFast, tick],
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

  const recordsOf = <T = Record<string, unknown>>(key: string): T[] => {
    const item = data.value?.results?.[key];
    if (!item?.ok || !item.result || typeof item.result !== 'object') return [];
    const r = item.result as Partial<QueryResult<T>>;
    return Array.isArray(r.records) ? r.records : [];
  };

  const maskedOf = (key: string): Record<string, string> => {
    const item = data.value?.results?.[key];
    if (!item?.ok || !item.result || typeof item.result !== 'object') return {};
    const r = item.result as Partial<QueryResult>;
    return r.maskedProperties && typeof r.maskedProperties === 'object' ? r.maskedProperties : {};
  };

  const dataAsOf = computed<string | undefined>(() => {
    if (!data.value?.results) return data.value?.executedAt;
    for (const item of Object.values(data.value.results)) {
      if (item?.ok && item.result && typeof item.result === 'object') {
        const asOf = (item.result as { dataAsOf?: string }).dataAsOf;
        if (typeof asOf === 'string' && asOf) return asOf;
      }
    }
    return data.value.executedAt;
  });

  return {
    data,
    results: computed(() => data.value?.results ?? {}),
    recordsOf,
    maskedOf,
    dataAsOf,
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
