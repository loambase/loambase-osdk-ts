import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike, TraverseOptions, TraverseResult } from '../transport.js';

export interface UseOntologyTraverseOptions extends TraverseOptions {
  enabled?: boolean;
}

export interface UseOntologyTraverseReturn<
  TNode = Record<string, unknown>,
  TEdge = Record<string, unknown>,
> {
  data: TraverseResult<TNode, TEdge> | null;
  nodes: TNode[];
  edges: TEdge[];
  maskedProperties: Record<string, string>;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  refetch: () => Promise<TraverseResult<TNode, TEdge> | null>;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)))
  );
}

export function useOntologyTraverse<
  TNode = Record<string, unknown>,
  TEdge = Record<string, unknown>,
>(
  objectName: string,
  options: UseOntologyTraverseOptions,
): UseOntologyTraverseReturn<TNode, TEdge> {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName) && Boolean(options?.primaryKey);
  const serializedOpts = useMemo(() => {
    const { enabled: _e, signal: _s, ...rest } = options;
    return JSON.stringify(rest);
  }, [options]);

  const [data, setData] = useState<TraverseResult<TNode, TEdge> | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!objectName) return;
    return cache.subscribe(objectName, () => setTick((t) => t + 1));
  }, [cache, objectName]);

  const execute = useCallback(async (): Promise<TraverseResult<TNode, TEdge> | null> => {
    if (!enabled || !transport.traverse) return null;
    abortRef.current?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(serializedOpts) as TraverseOptions;
      const res = (await transport.traverse(objectName, {
        ...parsed,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      })) as TraverseResult<TNode, TEdge>;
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
    nodes: data?.graph?.nodes ?? [],
    edges: data?.graph?.edges ?? [],
    maskedProperties: data?.maskedProperties ?? {},
    loading,
    error,
    traceId: error?.traceId || data?.traceId,
    refetch: execute,
  };
}
