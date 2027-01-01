import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { FacetOptions, FacetResult, LoambaseErrorLike } from '../transport.js';

export interface UseOntologyFacetsOptions extends FacetOptions {
  enabled?: boolean;
}

export interface UseOntologyFacetsReturn {
  data: FacetResult | null;
  facets: FacetResult['facets'];
  bucketsOf: (propertyApiName: string) => Array<{ value: unknown; count: number }>;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<FacetResult | null>;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)))
  );
}

export function useOntologyFacets(
  objectName: string,
  options: UseOntologyFacetsOptions,
): UseOntologyFacetsReturn {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName) && options.facets.length > 0;
  const serializedOpts = useMemo(() => {
    const { enabled: _e, signal: _s, ...rest } = options;
    return JSON.stringify(rest);
  }, [options]);

  const [data, setData] = useState<FacetResult | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!objectName) return;
    return cache.subscribe(objectName, () => setTick((t) => t + 1));
  }, [cache, objectName]);

  const execute = useCallback(async (): Promise<FacetResult | null> => {
    if (!enabled || !transport.facets) return null;
    abortRef.current?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(serializedOpts) as FacetOptions;
      const res = await transport.facets(objectName, {
        ...parsed,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (reqId === reqIdRef.current) {
        setData(res);
        setLoading(false);
      }
      return res;
    } catch (err) {
      if (isAbortError(err)) return null;
      const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
      if (reqId === reqIdRef.current) {
        setError(e);
        setLoading(false);
        reportError(e);
      }
      return null;
    }
  }, [enabled, objectName, serializedOpts, transport, reportError]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void execute();
    return () => {
      abortRef.current?.abort();
    };
  }, [enabled, execute, tick]);

  const bucketsOf = useCallback(
    (propertyApiName: string) => data?.facets?.[propertyApiName]?.buckets ?? [],
    [data],
  );

  return {
    data,
    facets: data?.facets ?? {},
    bucketsOf,
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
