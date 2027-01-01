import { useCallback, useEffect, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { AppStateItem, LoambaseErrorLike } from '../transport.js';

export interface UseAppStorageOptions {
  scope?: 'USER' | 'WORKSPACE';
  prefix?: string;
  enabled?: boolean;
}

export interface UseAppStorageReturn<T = unknown> {
  items: Array<AppStateItem<T>>;
  loading: boolean;
  saving: boolean;
  error: LoambaseErrorLike | null;
  getItem: (key: string) => AppStateItem<T> | undefined;
  save: (key: string, value: T, expectedVersion?: number) => Promise<AppStateItem<T>>;
  remove: (key: string) => Promise<boolean>;
  refetch: () => Promise<Array<AppStateItem<T>>>;
}

/**
 * 托管应用 KV 状态 Hook：挂载时始终走 list() 预加载，避免对未设置键发 GET 触发 HTTP 404。
 */
export function useAppStorage<T = unknown>(
  options?: UseAppStorageOptions,
): UseAppStorageReturn<T> {
  const { transport, reportError } = useLoambaseContext();
  const scope = options?.scope || 'USER';
  const prefix = options?.prefix;
  const enabled = options?.enabled !== false;

  const [items, setItems] = useState<Array<AppStateItem<T>>>([]);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const refetch = useCallback(async (): Promise<Array<AppStateItem<T>>> => {
    if (!enabled || !transport.storage?.list) {
      setLoading(false);
      return [];
    }
    setLoading(true);
    setError(null);
    try {
      const list = await transport.storage.list<T>({ scope, prefix });
      const normalized = Array.isArray(list) ? list : [];
      setItems(normalized);
      return normalized;
    } catch (err) {
      const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
      setError(e);
      reportError(e);
      return [];
    } finally {
      setLoading(false);
    }
  }, [enabled, prefix, reportError, scope, transport]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const getItem = useCallback(
    (key: string) => items.find((i) => i.key === key),
    [items],
  );

  const save = useCallback(
    async (key: string, value: T, expectedVersion?: number): Promise<AppStateItem<T>> => {
      if (!transport.storage?.set) {
        throw new Error('Current transport does not support storage.set');
      }
      setSaving(true);
      setError(null);
      try {
        const existing = items.find((i) => i.key === key);
        const res = await transport.storage.set<T>(key, value, {
          scope,
          expectedVersion: expectedVersion ?? existing?.version,
        });
        setItems((prev) => {
          const next = prev.filter((i) => i.key !== key);
          return [{ ...res, key: res.key || key, scope: res.scope || scope }, ...next];
        });
        return res;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      } finally {
        setSaving(false);
      }
    },
    [items, reportError, scope, transport],
  );

  const remove = useCallback(
    async (key: string): Promise<boolean> => {
      if (!transport.storage?.delete) {
        throw new Error('Current transport does not support storage.delete');
      }
      setSaving(true);
      setError(null);
      try {
        const ok = await transport.storage.delete(key, scope);
        if (ok) {
          setItems((prev) => prev.filter((i) => i.key !== key));
        }
        return ok;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      } finally {
        setSaving(false);
      }
    },
    [reportError, scope, transport],
  );

  return { items, loading, saving, error, getItem, save, remove, refetch };
}
