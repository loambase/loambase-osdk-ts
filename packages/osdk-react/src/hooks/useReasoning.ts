import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike, ReasoningApi, ReasoningQueryOptions } from '../transport.js';

export interface UseReasoningOptions extends ReasoningQueryOptions {
  autoRun?: boolean;
}

export interface UseReasoningReturn<T> {
  data: T | null;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  run: (override?: ReasoningQueryOptions) => Promise<T | null>;
  reset: () => void;
}

function createReasoningHook(method: keyof ReasoningApi) {
  return function useReasoningMethod<T = Record<string, unknown>>(
    config?: UseReasoningOptions,
  ): UseReasoningReturn<T> {
    const { transport, reportError } = useLoambaseContext();
    const serializedConfig = useMemo(() => {
      const { autoRun: _a, signal: _s, ...rest } = config || {};
      return JSON.stringify(rest);
    }, [config]);

    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<LoambaseErrorLike | null>(null);
    const reqIdRef = useRef(0);

    const run = useCallback(
      async (override?: ReasoningQueryOptions): Promise<T | null> => {
        const api = transport.reasoning?.[method];
        if (!api) {
          const e = new Error(`Current transport does not support reasoning.${method}`) as LoambaseErrorLike;
          setError(e);
          reportError(e);
          return null;
        }
        const base = JSON.parse(serializedConfig) as ReasoningQueryOptions;
        const merged = { ...base, ...override };
        const reqId = ++reqIdRef.current;
        setLoading(true);
        setError(null);
        try {
          const res = await api<T>(merged);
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
      },
      [serializedConfig, transport, reportError],
    );

    useEffect(() => {
      if (config?.autoRun) {
        void run();
      }
    }, [config?.autoRun, run]);

    const reset = useCallback(() => {
      setData(null);
      setError(null);
      setLoading(false);
    }, []);

    const dataTraceId =
      data && typeof data === 'object' && 'traceId' in data
        ? (data as { traceId?: string }).traceId
        : undefined;

    return {
      data,
      loading,
      error,
      traceId: error?.traceId || dataTraceId,
      run,
      reset,
    };
  };
}

/** A 类零代码因果传播图变化归因 (`POST /api/v1/reasoning/attributions`) */
export const useReasoningAttribution = createReasoningHook('attribute');
/** A 类 L0 零因果边多维下钻 / Bennet 分解 (`POST /api/v1/reasoning/breakdowns`) */
export const useReasoningBreakdown = createReasoningHook('breakdown');
/** A 类多期自然周期趋势对比 (`POST /api/v1/reasoning/trends`) */
export const useReasoningTrend = createReasoningHook('trend');
/** A 类传播子图解释 (`POST /api/v1/reasoning/graph`) */
export const useReasoningGraph = createReasoningHook('graph');
/** A 类源变量下游影响路径分析 (`POST /api/v1/reasoning/impacts`) */
export const useReasoningImpact = createReasoningHook('impact');
