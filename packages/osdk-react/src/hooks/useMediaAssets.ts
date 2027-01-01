import { useCallback, useEffect, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike } from '../transport.js';

export interface UseMediaAssetsOptions {
  propertyApiName?: string;
  enabled?: boolean;
}

export interface UseMediaAssetsReturn {
  assets: Array<Record<string, unknown>>;
  loading: boolean;
  error: LoambaseErrorLike | null;
  refresh: () => Promise<Array<Record<string, unknown>>>;
  fetchBlob: (assetId: string) => Promise<{ blob: Blob; objectUrl: string; mimeType: string; fileName: string; sizeBytes: number } | null>;
  openPreview: (assetId: string) => Promise<void>;
  upload: (propertyApiName?: string) => Promise<Record<string, unknown> | null>;
}

export function useMediaAssets(
  objectName: string,
  primaryKey: string,
  options?: UseMediaAssetsOptions,
): UseMediaAssetsReturn {
  const { transport, reportError } = useLoambaseContext();
  const enabled = options?.enabled !== false && Boolean(objectName) && Boolean(primaryKey);
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled || !transport.media?.list) return [];
    setLoading(true);
    setError(null);
    try {
      const list = await transport.media.list(objectName, primaryKey, {
        propertyApiName: options?.propertyApiName,
      });
      setAssets(list);
      setLoading(false);
      return list;
    } catch (err) {
      const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
      setError(e);
      setLoading(false);
      reportError(e);
      return [];
    }
  }, [enabled, transport, objectName, primaryKey, options?.propertyApiName, reportError]);

  useEffect(() => {
    if (enabled) {
      void refresh();
    } else {
      setLoading(false);
    }
  }, [enabled, refresh]);

  const fetchBlob = useCallback(
    async (assetId: string) => {
      if (!transport.media?.fetchBlob) return null;
      try {
        return await transport.media.fetchBlob(assetId);
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        return null;
      }
    },
    [transport, reportError],
  );

  const openPreview = useCallback(
    async (assetId: string) => {
      if (!transport.media?.openPreview) return;
      await transport.media.openPreview(assetId);
    },
    [transport],
  );

  const upload = useCallback(
    async (overrideProp?: string) => {
      const prop = overrideProp ?? options?.propertyApiName;
      if (!prop || !transport.media?.upload) return null;
      try {
        const uploaded = await transport.media.upload(objectName, primaryKey, prop);
        if (uploaded) {
          void refresh();
        }
        return uploaded;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        return null;
      }
    },
    [transport, objectName, primaryKey, options?.propertyApiName, refresh, reportError],
  );

  return { assets, loading, error, refresh, fetchBlob, openPreview, upload };
}
