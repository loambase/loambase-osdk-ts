import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { AggregateOptions, AggregateResult, LoambaseErrorLike } from '../transport.js';

export interface UseOntologyAggregateOptions extends AggregateOptions {
  enabled?: boolean;
}

export interface UseOntologyAggregateReturn<T> {
  data: AggregateResult<T> | null;
  records: T[];
  total?: number;
  dataAsOf?: string;
  maskedProperties: Record<string, string>;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<AggregateResult<T> | null>;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)))
  );
}

export function useOntologyAggregate<T = Record<string, unknown>>(
  objectName: string,
  options: UseOntologyAggregateOptions,
): UseOntologyAggregateReturn<T> {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName) && options.metrics.length > 0;
  const serializedOpts = useMemo(() => {
    const { enabled: _e, signal: _s, ...rest } = options;
    return JSON.stringify(rest);
  }, [options]);

  const [data, setData] = useState<AggregateResult<T> | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!objectName) return;
    return cache.subscribe(objectName, () => setTick((t) => t + 1));
  }, [cache, objectName]);

  const execute = useCallback(async (): Promise<AggregateResult<T> | null> => {
    if (!enabled || !transport.aggregate) return null;
    abortRef.current?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(serializedOpts) as AggregateOptions;
      const res = await transport.aggregate<T>(objectName, {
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

  return {
    data,
    records: data?.records ?? [],
    total: data?.total,
    dataAsOf: data?.dataAsOf,
    maskedProperties: data?.maskedProperties ?? {},
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
