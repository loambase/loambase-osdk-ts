import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike, QueryOptions, QueryResult } from '../transport.js';

export interface UseOntologyQueryOptions extends QueryOptions {
  enabled?: boolean;
}

export interface UseOntologyQueryReturn<T> {
  data: QueryResult<T> | null;
  records: T[];
  total: number;
  dataAsOf?: string;
  nextCursor?: string | null;
  maskedProperties: Record<string, string>;
  warnings: string[];
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<QueryResult<T> | null>;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)))
  );
}

export function useOntologyQuery<T = Record<string, unknown>>(
  objectName: string,
  options?: UseOntologyQueryOptions,
): UseOntologyQueryReturn<T> {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName);
  const serializedOpts = useMemo(() => {
    const { enabled: _e, signal: _s, ...rest } = options || {};
    return JSON.stringify(rest);
  }, [options]);

  const [data, setData] = useState<QueryResult<T> | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!objectName) return;
    return cache.subscribe(objectName, () => setTick((t) => t + 1));
  }, [cache, objectName]);

  const execute = useCallback(async (): Promise<QueryResult<T> | null> => {
    if (!enabled) return null;
    abortRef.current?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsedOpts = JSON.parse(serializedOpts) as QueryOptions;
      const res = await transport.query<T>(objectName, {
        ...parsedOpts,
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

  return {
    data,
    records: data?.records ?? [],
    total: data?.total ?? 0,
    dataAsOf: data?.dataAsOf,
    nextCursor: data?.nextCursor,
    maskedProperties: data?.maskedProperties ?? {},
    warnings: data?.warnings ?? [],
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
