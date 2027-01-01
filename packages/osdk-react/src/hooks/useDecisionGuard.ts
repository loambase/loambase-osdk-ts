import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { DecisionOptions, DecisionVerdictResult, LoambaseErrorLike } from '../transport.js';

export interface UseDecisionGuardOptions extends DecisionOptions {
  enabled?: boolean;
}

export interface UseDecisionGuardReturn {
  verdict: DecisionVerdictResult | null;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  evaluate: (override?: DecisionOptions) => Promise<DecisionVerdictResult | null>;
}

export function useDecisionGuard(
  modelApiName: string,
  options?: UseDecisionGuardOptions,
): UseDecisionGuardReturn {
  const { transport, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(modelApiName);
  const serializedOpts = useMemo(() => {
    const { enabled: _e, ...rest } = options || {};
    return JSON.stringify(rest);
  }, [options]);

  const [verdict, setVerdict] = useState<DecisionVerdictResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const reqIdRef = useRef(0);

  const evaluate = useCallback(
    async (override?: DecisionOptions): Promise<DecisionVerdictResult | null> => {
      if (!modelApiName) return null;
      const base = JSON.parse(serializedOpts) as DecisionOptions;
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await transport.evaluateDecision(modelApiName, { ...base, ...override });
        if (reqId === reqIdRef.current) {
          setVerdict(res);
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
    [modelApiName, serializedOpts, transport, reportError],
  );

  useEffect(() => {
    if (enabled) {
      void evaluate();
    }
  }, [enabled, evaluate]);

  return {
    verdict,
    loading,
    error,
    traceId: error?.traceId || verdict?.traceId,
    evaluate,
  };
}
