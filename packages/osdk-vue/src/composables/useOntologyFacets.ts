import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue';
import type { FacetOptions, FacetResult, LoambaseErrorLike } from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  isAbortError,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseOntologyFacetsOptions extends FacetOptions {
  enabled?: boolean;
}

export interface UseOntologyFacetsReturn {
  data: ShallowRef<FacetResult | null>;
  facets: ComputedRef<FacetResult['facets']>;
  bucketsOf: (propertyApiName: string) => Array<{ value: unknown; count: number }>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<FacetResult | null>;
}

export function useOntologyFacets(
  objectName: ReactiveSource<string>,
  options: ReactiveSource<UseOntologyFacetsOptions>,
): UseOntologyFacetsReturn {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedOptions = computed(() => resolveSource(options));
  const enabled = computed(
    () =>
      resolvedOptions.value?.enabled !== false &&
      Boolean(resolvedObjectName.value) &&
      Array.isArray(resolvedOptions.value?.facets) &&
      resolvedOptions.value.facets.length > 0,
  );
  const serializedOpts = computed(() => {
    const { enabled: _e, signal: _s, ...rest } = resolvedOptions.value;
    return JSON.stringify(rest);
  });

  const data = shallowRef<FacetResult | null>(null);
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

  const execute = async (): Promise<FacetResult | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    if (!name) return null;
    if (!transport.facets) {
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
      const parsed = JSON.parse(serializedOpts.value) as FacetOptions;
      const res = await transport.facets(name, {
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

  const bucketsOf = (propertyApiName: string): Array<{ value: unknown; count: number }> =>
    data.value?.facets?.[propertyApiName]?.buckets ?? [];

  return {
    data,
    facets: computed(() => data.value?.facets ?? {}),
    bucketsOf,
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
