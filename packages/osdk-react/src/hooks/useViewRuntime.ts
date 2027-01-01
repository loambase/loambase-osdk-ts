import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type {
  LoambaseErrorLike,
  ViewGanttParams,
  ViewGeoParams,
  ViewTimelineParams,
  ViewTreeParams,
} from '../transport.js';

interface ViewHookOptions {
  enabled?: boolean;
  invalidateOn?: string[];
}

export interface UseViewRuntimeReturn<T = Record<string, unknown>> {
  data: T | null;
  loading: boolean;
  error: LoambaseErrorLike | null;
  refetch: () => Promise<T | null>;
}

function useGenericView<P, R = Record<string, unknown>>(
  kind: 'geo' | 'tree' | 'gantt' | 'timeline',
  params: P | null | undefined,
  options?: ViewHookOptions,
): UseViewRuntimeReturn<R> {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(params);
  const serializedParams = useMemo(() => JSON.stringify(params ?? null), [params]);
  const watchKey = useMemo(() => (options?.invalidateOn ?? []).filter(Boolean).sort().join(','), [options?.invalidateOn]);

  const [data, setData] = useState<R | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!watchKey) return;
    const unsubs = watchKey.split(',').map((obj) => cache.subscribe(obj, () => setTick((t) => t + 1)));
    return () => {
      for (const u of unsubs) u();
    };
  }, [cache, watchKey]);

  const execute = useCallback(async (): Promise<R | null> => {
    const fn = transport.views?.[kind] as ((p: P) => Promise<R>) | undefined;
    if (!enabled || !fn) {
      setLoading(false);
      return null;
    }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(serializedParams) as P;
      const res = await fn(parsed);
      if (reqId === reqIdRef.current) {
        setData(res);
        setLoading(false);
      }
      return res;
    } catch (err) {
      const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
      if (reqId === reqIdRef.current) {
        setError(e);
        setLoading(false);
        reportError(e);
      }
      return null;
    }
  }, [enabled, kind, reportError, serializedParams, transport]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void execute();
  }, [enabled, execute, tick]);

  return { data, loading, error, refetch: execute };
}

export function useGeoView(params: ViewGeoParams | null | undefined, options?: ViewHookOptions) {
  const defaultInvalidate = useMemo(() => {
    const objs = new Set<string>();
    if (params?.objectName) objs.add(params.objectName);
    if (Array.isArray(params?.layers)) {
      for (const layer of params.layers) {
        if (layer?.objectName) objs.add(layer.objectName);
      }
    }
    return Array.from(objs);
  }, [params?.objectName, params?.layers]);
  return useGenericView<ViewGeoParams>('geo', params, {
    ...options,
    invalidateOn: options?.invalidateOn ?? defaultInvalidate,
  });
}

export function useTreeView(params: ViewTreeParams | null | undefined, options?: ViewHookOptions) {
  return useGenericView<ViewTreeParams>('tree', params, {
    ...options,
    invalidateOn: options?.invalidateOn ?? (params?.rootObjectName ? [params.rootObjectName] : []),
  });
}

export function useGanttView(params: ViewGanttParams | null | undefined, options?: ViewHookOptions) {
  return useGenericView<ViewGanttParams>('gantt', params, {
    ...options,
    invalidateOn: options?.invalidateOn ?? (params?.taskObjectName ? [params.taskObjectName] : []),
  });
}

export function useTimelineView(params: ViewTimelineParams | null | undefined, options?: ViewHookOptions) {
  return useGenericView<ViewTimelineParams>('timeline', params, {
    ...options,
    invalidateOn: options?.invalidateOn ?? (params?.subjectObjectName ? [params.subjectObjectName] : []),
  });
}
