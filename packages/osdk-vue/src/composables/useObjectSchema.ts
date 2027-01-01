import {
  computed,
  ref,
  shallowRef,
  watch,
  type Ref,
  type ShallowRef,
} from 'vue';
import type { LoambaseErrorLike, ObjectRuntimeMeta } from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import {
  resolveOptionalSource,
  resolveSource,
  safeOnScopeDispose,
  toLoambaseError,
  type ReactiveSource,
} from './_shared.js';

export interface UseObjectSchemaOptions {
  enabled?: boolean;
}

export interface UseObjectSchemaReturn {
  schema: ShallowRef<ObjectRuntimeMeta | null>;
  loading: Ref<boolean>;
  error: ShallowRef<LoambaseErrorLike | null>;
  refetch: () => Promise<ObjectRuntimeMeta | null>;
}

export function useObjectSchema(
  objectName: ReactiveSource<string>,
  options?: ReactiveSource<UseObjectSchemaOptions | undefined>,
): UseObjectSchemaReturn {
  const { transport, reportError } = useLoambaseContext();

  const resolvedObjectName = computed(() => resolveSource(objectName));
  const resolvedOptions = computed(() => resolveOptionalSource(options));
  const enabled = computed(
    () => resolvedOptions.value?.enabled !== false && Boolean(resolvedObjectName.value),
  );

  const schema = shallowRef<ObjectRuntimeMeta | null>(null);
  const loading = ref<boolean>(enabled.value);
  const error = shallowRef<LoambaseErrorLike | null>(null);

  let reqId = 0;
  let disposed = false;

  const execute = async (): Promise<ObjectRuntimeMeta | null> => {
    if (disposed || !enabled.value) return null;
    const name = resolvedObjectName.value;
    if (!name) return null;
    if (!transport.getSchema) {
      loading.value = false;
      return null;
    }

    const currentReqId = ++reqId;
    loading.value = true;
    error.value = null;

    try {
      const res = await transport.getSchema(name);
      if (!disposed && currentReqId === reqId) {
        schema.value = res;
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
    [enabled, resolvedObjectName],
    ([isEnabled]) => {
      if (!isEnabled) {
        loading.value = false;
        return;
      }
      void execute();
    },
    { immediate: true },
  );

  safeOnScopeDispose(() => {
    disposed = true;
  });

  return {
    schema,
    loading,
    error,
    refetch: execute,
  };
}
