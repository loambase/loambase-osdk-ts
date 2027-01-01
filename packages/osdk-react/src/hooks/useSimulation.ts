import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { BusinessDiffResult, LoambaseErrorLike, SimulationOptions } from '../transport.js';

export interface UseSimulationConfig extends Partial<SimulationOptions> {
  autoRun?: boolean;
}

export interface UseSimulationReturn<T> {
  data: T | null;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  run: (override?: Partial<SimulationOptions>) => Promise<T | null>;
  reset: () => void;
}

export function useSimulation<T = BusinessDiffResult>(
  config?: UseSimulationConfig,
): UseSimulationReturn<T> {
  const { transport, reportError } = useLoambaseContext();
  const serializedConfig = useMemo(() => {
    const { autoRun: _a, ...rest } = config || {};
    return JSON.stringify(rest);
  }, [config]);

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const reqIdRef = useRef(0);

  const run = useCallback(
    async (override?: Partial<SimulationOptions>): Promise<T | null> => {
      const base = JSON.parse(serializedConfig) as Partial<SimulationOptions>;
      const merged = { ...base, ...override } as SimulationOptions;
      if (!merged.mode) {
        merged.mode = merged.operatorId ? 'operator' : merged.actions ? 'action_plan' : 'causal';
      }
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await transport.simulate<T>(merged);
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
}
