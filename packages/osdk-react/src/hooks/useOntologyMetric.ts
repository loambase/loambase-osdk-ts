import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike, MetricOptions, MetricResult } from '../transport.js';

export interface UseOntologyMetricOptions extends MetricOptions {
  enabled?: boolean;
}

export interface UseOntologyMetricReturn<T> {
  data: MetricResult<T> | null;
  value: number | null;
  rows: T[];
  maskedProperties: Record<string, string>;
  warnings: string[];
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<MetricResult<T> | null>;
}

export function useOntologyMetric<T = Record<string, unknown>>(
  objectName: string,
  metricApiName: string,
  options?: UseOntologyMetricOptions,
): UseOntologyMetricReturn<T> {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName) && Boolean(metricApiName);
  const serializedOpts = useMemo(() => {
    const { enabled: _e, ...rest } = options || {};
    return JSON.stringify(rest);
  }, [options]);

  const [data, setData] = useState<MetricResult<T> | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!objectName) return;
    return cache.subscribe(objectName, () => setTick((t) => t + 1));
  }, [cache, objectName]);

  const execute = useCallback(async (): Promise<MetricResult<T> | null> => {
    if (!enabled) return null;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsedOpts = JSON.parse(serializedOpts) as MetricOptions;
      const res = await transport.queryMetric<T>(objectName, metricApiName, parsedOpts);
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
  }, [enabled, objectName, metricApiName, serializedOpts, transport, reportError]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void execute();
  }, [enabled, execute, tick]);

  return {
    data,
    value: data?.value ?? null,
    rows: data?.rows ?? [],
    maskedProperties: data?.maskedProperties ?? {},
    warnings: data?.warnings ?? [],
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
