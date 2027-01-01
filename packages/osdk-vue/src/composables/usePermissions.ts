import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue';
import type { LoambaseErrorLike, MyPermissionsResult } from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  resolveOptionalSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UsePermissionsOptions {
  enabled?: boolean;
}

export interface UsePermissionsReturn {
  data: ShallowRef<MyPermissionsResult | null>;
  permissions: ComputedRef<Record<string, Record<string, string[]>>>;
  globalRoles: ComputedRef<string[]>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  /** Checks button/action-level grants, e.g. `can('OBJECT', 'Mfg_Order', 'WRITE')`. */
  can: (resourceType: string, resourceKey: string, permission: string) => boolean;
  refresh: () => Promise<MyPermissionsResult | null>;
}

export function usePermissions(
  options?: ReactiveSource<UsePermissionsOptions | undefined>,
): UsePermissionsReturn {
  const { transport, reportError } = useLoambaseContext();

  const resolvedOptions = computed(() => resolveOptionalSource(options));
  const enabled = computed(() => resolvedOptions.value?.enabled !== false);

  const data = shallowRef<MyPermissionsResult | null>(null);
  const loading = ref<boolean>(enabled.value);
  const error = shallowRef<LoambaseErrorLike | null>(null);

  let reqId = 0;
  let disposed = false;

  const refresh = async (): Promise<MyPermissionsResult | null> => {
    if (disposed || !enabled.value) return null;
    if (!transport.getMyPermissions) {
      loading.value = false;
      return null;
    }

    const currentReqId = ++reqId;
    loading.value = true;
    error.value = null;

    try {
      const res = await transport.getMyPermissions();
      if (!disposed && currentReqId === reqId) {
        data.value = res;
        loading.value = false;
      }
      return res;
    } catch (err) {
      const e = toLoambaseError(err);
      if (!disposed && currentReqId === reqId) {
        error.value = e;
        loading.value = false;
        reportError(e);
      }
      return null;
    }
  };

  watch(
    enabled,
    (isEnabled) => {
      if (isEnabled) {
        void refresh();
      } else {
        loading.value = false;
      }
    },
    { immediate: true },
  );

  safeOnScopeDispose(() => {
    disposed = true;
  });

  const can = (resourceType: string, resourceKey: string, permission: string): boolean => {
    const current = data.value;
    if (!current) return false;
    if (
      current.globalRoles.some((r) => {
        const up = r.toUpperCase();
        return up === 'ADMIN' || up === 'WS_ADMIN' || up === 'PLATFORM_ADMIN' || up === '*';
      })
    ) {
      return true;
    }
    const bucket =
      current.permissions[resourceType] ?? current.permissions[resourceType.toUpperCase()];
    if (!bucket) return false;
    const grants = bucket[resourceKey] ?? bucket['*'];
    if (!Array.isArray(grants)) return false;
    const target = permission.toUpperCase();
    return grants.some((g) => g === '*' || g.toUpperCase() === target);
  };

  return {
    data,
    permissions: computed(() => data.value?.permissions ?? {}),
    globalRoles: computed(() => data.value?.globalRoles ?? []),
    loading,
    error,
    can,
    refresh,
  };
}
