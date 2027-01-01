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
  TraverseOptions,
  TraverseResult,
} from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  isAbortError,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseOntologyTraverseOptions extends TraverseOptions {
  enabled?: boolean;
}

export interface UseOntologyTraverseReturn<
  TNode = Record<string, unknown>,
  TEdge = Record<string, unknown>,
> {
  data: ShallowRef<TraverseResult<TNode, TEdge> | null>;
  nodes: ComputedRef<TNode[]>;
  edges: ComputedRef<TEdge[]>;
  maskedProperties: ComputedRef<Record<string, string>>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  traceId: ComputedRef<string | undefined>;
  refetch: () => Promise<TraverseResult<TNode, TEdge> | null>;
}

export function useOntologyTraverse<
  TNode = Record<string, unknown>,
  TEdge = Record<string, unknown>,
>(
  objectName: ReactiveSource<string>,
  options: ReactiveSource<UseOntologyTraverseOptions>,
): UseOntologyTraverseReturn<TNode, TEdge> {
  const { transport, cache, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedOptions = computed(() => resolveSource(options));
  const enabled = computed(
    () =>
      resolvedOptions.value?.enabled !== false &&
      Boolean(resolvedObjectName.value) &&
      Boolean(resolvedOptions.value?.primaryKey),
  );
  const serializedOpts = computed(() => {
    const { enabled: _e, signal: _s, ...rest } = resolvedOptions.value;
    return JSON.stringify(rest);
  });

  const data = shallowRef<TraverseResult<TNode, TEdge> | null>(null);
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

  const execute = async (): Promise<TraverseResult<TNode, TEdge> | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    if (!name) return null;
    if (!transport.traverse) {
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
      const parsed = JSON.parse(serializedOpts.value) as TraverseOptions;
      const res = (await transport.traverse(name, {
        ...parsed,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      })) as TraverseResult<TNode, TEdge>;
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
    nodes: computed(() => data.value?.graph?.nodes ?? []),
    edges: computed(() => data.value?.graph?.edges ?? []),
    maskedProperties: computed(() => data.value?.maskedProperties ?? {}),
    loading,
    error,
    traceId: computed(() => error.value?.traceId || data.value?.traceId),
    refetch: execute,
  };
}
