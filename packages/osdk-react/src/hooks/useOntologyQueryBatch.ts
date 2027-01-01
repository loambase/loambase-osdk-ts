import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { BatchQueryEntry, BatchQueryResult, LoambaseErrorLike, QueryResult } from '../transport.js';

export interface UseOntologyQueryBatchOptions {
  failFast?: boolean;
  enabled?: boolean;
}

export interface UseOntologyQueryBatchReturn {
  data: BatchQueryResult | null;
  results: BatchQueryResult['results'];
  recordsOf: <T = Record<string, unknown>>(key: string) => T[];
  maskedOf: (key: string) => Record<string, string>;
  dataAsOf?: string;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<BatchQueryResult | null>;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)))
  );
}

export function useOntologyQueryBatch(
  queries: Record<string, BatchQueryEntry>,
  options?: UseOntologyQueryBatchOptions,
): UseOntologyQueryBatchReturn {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Object.keys(queries).length > 0;
  const serializedQueries = useMemo(() => JSON.stringify(queries), [queries]);
  const objectNamesKey = useMemo(() => {
    const names = Array.from(
      new Set(
        Object.values(queries)
          .map((q) => q.objectName)
          .filter(Boolean),
      ),
    ).sort();
    return names.join(',');
  }, [queries]);

  const [data, setData] = useState<BatchQueryResult | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!objectNamesKey) return;
    const names = objectNamesKey.split(',').filter(Boolean);
    const unsubs = names.map((name) => cache.subscribe(name, () => setTick((t) => t + 1)));
    return () => {
      for (const u of unsubs) u();
    };
  }, [cache, objectNamesKey]);

  const execute = useCallback(async (): Promise<BatchQueryResult | null> => {
    if (!enabled) return null;
    abortRef.current?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(serializedQueries) as Record<string, BatchQueryEntry>;
      let res: BatchQueryResult;
      if (transport.queryBatch) {
        res = await transport.queryBatch(parsed, {
          failFast: options?.failFast === true,
          ...(ctrl ? { signal: ctrl.signal } : {}),
        });
      } else {
        const results: BatchQueryResult['results'] = {};
        await Promise.all(
          Object.entries(parsed).map(async ([k, entry]) => {
            try {
              const r = await transport.query(entry.objectName, {
                ...(entry.options as Record<string, unknown>),
                ...(ctrl ? { signal: ctrl.signal } : {}),
              });
              results[k] = { ok: true, result: r };
            } catch (e) {
              results[k] = { ok: false, errorMessage: e instanceof Error ? e.message : String(e) };
            }
          }),
        );
        res = { executedAt: new Date().toISOString(), results };
      }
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
  }, [enabled, serializedQueries, options?.failFast, transport, reportError]);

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

  const recordsOf = useCallback(
    <T = Record<string, unknown>>(key: string): T[] => {
      const item = data?.results?.[key];
      if (!item?.ok || !item.result || typeof item.result !== 'object') return [];
      const r = item.result as Partial<QueryResult<T>>;
      return Array.isArray(r.records) ? r.records : [];
    },
    [data],
  );

  const maskedOf = useCallback(
    (key: string): Record<string, string> => {
      const item = data?.results?.[key];
      if (!item?.ok || !item.result || typeof item.result !== 'object') return {};
      const r = item.result as Partial<QueryResult>;
      return r.maskedProperties && typeof r.maskedProperties === 'object' ? r.maskedProperties : {};
    },
    [data],
  );

  const dataAsOf = useMemo(() => {
    if (!data?.results) return data?.executedAt;
    for (const item of Object.values(data.results)) {
      if (item?.ok && item.result && typeof item.result === 'object') {
        const asOf = (item.result as { dataAsOf?: string }).dataAsOf;
        if (typeof asOf === 'string' && asOf) return asOf;
      }
    }
    return data.executedAt;
  }, [data]);

  return {
    data,
    results: data?.results ?? {},
    recordsOf,
    maskedOf,
    dataAsOf,
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
