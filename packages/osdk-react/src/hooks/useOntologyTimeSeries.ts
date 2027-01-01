import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type {
  LoambaseErrorLike,
  TimeSeriesBucket,
  TimeSeriesOptions,
  TimeSeriesResult,
} from '../transport.js';

export interface UseOntologyTimeSeriesOptions extends TimeSeriesOptions {
  enabled?: boolean;
}

export interface UseOntologyTimeSeriesReturn {
  data: TimeSeriesResult | null;
  series: TimeSeriesBucket[];
  totalPoints: number;
  truncated: boolean;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<TimeSeriesResult | null>;
}

/**
 * 查询本体对象挂载的平台级 `TIME_SERIES` 属性（TSP）点列与分布统计（avg/p50/p95/latest）。
 * 同时支持托管 Custom App (`BridgeTransport`) 与独立外部 Web (`HttpTransport`)。
 */
export function useOntologyTimeSeries(
  objectName: string,
  propertyApiName: string,
  options?: UseOntologyTimeSeriesOptions,
): UseOntologyTimeSeriesReturn {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName) && Boolean(propertyApiName);
  const serializedOpts = useMemo(() => {
    const { enabled: _e, signal: _s, ...rest } = options || {};
    return JSON.stringify(rest);
  }, [options]);

  const [data, setData] = useState<TimeSeriesResult | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!objectName) return;
    return cache.subscribe(objectName, () => setTick((t) => t + 1));
  }, [cache, objectName]);

  const execute = useCallback(async (): Promise<TimeSeriesResult | null> => {
    if (!enabled) return null;
    if (!transport.queryTimeSeries) {
      const err = new Error('Current transport does not support queryTimeSeries') as LoambaseErrorLike;
      setError(err);
      setLoading(false);
      return null;
    }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsedOpts = JSON.parse(serializedOpts) as TimeSeriesOptions;
      const res = await transport.queryTimeSeries(objectName, propertyApiName, parsedOpts);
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
  }, [enabled, objectName, propertyApiName, serializedOpts, transport, reportError]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void execute();
  }, [enabled, execute, tick]);

  return {
    data,
    series: data?.series ?? [],
    totalPoints: data?.totalPoints ?? 0,
    truncated: data?.truncated ?? false,
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
