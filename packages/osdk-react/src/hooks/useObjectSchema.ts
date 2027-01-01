import { useCallback, useEffect, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike, ObjectRuntimeMeta } from '../transport.js';

export interface UseObjectSchemaReturn {
  schema: ObjectRuntimeMeta | null;
  loading: boolean;
  error: LoambaseErrorLike | null;
  refetch: () => Promise<ObjectRuntimeMeta | null>;
}

export function useObjectSchema(
  objectName: string,
  options?: { enabled?: boolean },
): UseObjectSchemaReturn {
  const { transport, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName);
  const [schema, setSchema] = useState<ObjectRuntimeMeta | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const reqIdRef = useRef(0);

  const execute = useCallback(async (): Promise<ObjectRuntimeMeta | null> => {
    if (!enabled || !transport.getSchema) return null;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await transport.getSchema(objectName);
      if (reqId === reqIdRef.current) {
        setSchema(res);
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
  }, [enabled, objectName, transport, reportError]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void execute();
  }, [enabled, execute]);

  return { schema, loading, error, refetch: execute };
}
