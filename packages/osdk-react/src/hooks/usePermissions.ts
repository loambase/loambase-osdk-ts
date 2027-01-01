import { useCallback, useEffect, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike, MyPermissionsResult } from '../transport.js';

export interface UsePermissionsOptions {
  enabled?: boolean;
}

export interface UsePermissionsReturn {
  data: MyPermissionsResult | null;
  permissions: Record<string, Record<string, string[]>>;
  globalRoles: string[];
  loading: boolean;
  error: LoambaseErrorLike | null;
  /** 按钮级权限快速判定，如 `can('OBJECT', 'Mfg_Order', 'WRITE')` 或 `can('ACTION', 'Mfg_Order.approve', 'EXECUTE')` */
  can: (resourceType: string, resourceKey: string, permission: string) => boolean;
  refresh: () => Promise<MyPermissionsResult | null>;
}

export function usePermissions(options?: UsePermissionsOptions): UsePermissionsReturn {
  const { transport, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false;
  const [data, setData] = useState<MyPermissionsResult | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled || !transport.getMyPermissions) return null;
    setLoading(true);
    setError(null);
    try {
      const res = await transport.getMyPermissions();
      setData(res);
      setLoading(false);
      return res;
    } catch (err) {
      const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
      setError(e);
      setLoading(false);
      reportError(e);
      return null;
    }
  }, [enabled, transport, reportError]);

  useEffect(() => {
    if (enabled) void refresh();
    else setLoading(false);
  }, [enabled, refresh]);

  const can = useCallback(
    (resourceType: string, resourceKey: string, permission: string): boolean => {
      if (!data) return false;
      if (
        data.globalRoles.some((r) => {
          const up = r.toUpperCase();
          return up === 'ADMIN' || up === 'WS_ADMIN' || up === 'PLATFORM_ADMIN' || up === '*';
        })
      ) {
        return true;
      }
      const bucket = data.permissions[resourceType] ?? data.permissions[resourceType.toUpperCase()];
      if (!bucket) return false;
      const grants = bucket[resourceKey] ?? bucket['*'];
      if (!Array.isArray(grants)) return false;
      const target = permission.toUpperCase();
      return grants.some((g) => g === '*' || g.toUpperCase() === target);
    },
    [data],
  );

  return {
    data,
    permissions: data?.permissions ?? {},
    globalRoles: data?.globalRoles ?? [],
    loading,
    error,
    can,
    refresh,
  };
}
