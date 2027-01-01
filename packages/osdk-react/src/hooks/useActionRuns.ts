import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { ActionRunListItem, ListActionRunsOptions, LoambaseErrorLike } from '../transport.js';

export interface UseActionRunsOptions extends ListActionRunsOptions {
  enabled?: boolean;
}

export interface UseActionRunsReturn {
  records: ActionRunListItem[];
  total: number;
  loading: boolean;
  error: LoambaseErrorLike | null;
  refresh: () => Promise<ActionRunListItem[]>;
  getRun: (runId: string) => Promise<ActionRunListItem | null>;
}

export function useActionRuns(options?: UseActionRunsOptions): UseActionRunsReturn {
  const { transport, cache, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false;
  const serialized = useMemo(() => {
    const { enabled: _e, ...rest } = options || {};
    return JSON.stringify(rest);
  }, [options]);

  const [records, setRecords] = useState<ActionRunListItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!options?.objectName) return;
    return cache.subscribe(options.objectName, () => setTick((t) => t + 1));
  }, [cache, options?.objectName]);

  const refresh = useCallback(async () => {
    if (!enabled || !transport.listActionRuns) return [];
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(serialized) as ListActionRunsOptions;
      const res = await transport.listActionRuns(parsed);
      setRecords(res.records || []);
      setTotal(res.total || 0);
      setLoading(false);
      return res.records || [];
    } catch (err) {
      const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
      setError(e);
      setLoading(false);
      reportError(e);
      return [];
    }
  }, [enabled, serialized, transport, reportError]);

  useEffect(() => {
    if (enabled) void refresh();
    else setLoading(false);
  }, [enabled, refresh, tick]);

  const getRun = useCallback(
    async (runId: string) => {
      if (!transport.getActionRun) return null;
      try {
        return await transport.getActionRun(runId);
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        return null;
      }
    },
    [transport, reportError],
  );

  return { records, total, loading, error, refresh, getRun };
}
