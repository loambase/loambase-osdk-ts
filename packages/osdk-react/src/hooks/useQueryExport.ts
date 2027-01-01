import { useCallback, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type {
  ExportQueryOptions,
  ExportQueryResult,
  LoambaseErrorLike,
  QueryOptions,
} from '../transport.js';

export interface UseQueryExportReturn {
  exporting: boolean;
  lastExport: ExportQueryResult | null;
  error: LoambaseErrorLike | null;
  exportData: (
    objectName: string,
    options?: QueryOptions & ExportQueryOptions,
  ) => Promise<ExportQueryResult>;
}

export function useQueryExport(): UseQueryExportReturn {
  const { transport, reportError } = useLoambaseContext();
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<ExportQueryResult | null>(null);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const exportData = useCallback(
    async (
      objectName: string,
      options?: QueryOptions & ExportQueryOptions,
    ): Promise<ExportQueryResult> => {
      if (!transport.exportQuery) {
        throw new Error('Current transport does not support exportQuery');
      }
      setExporting(true);
      setError(null);
      try {
        const res = await transport.exportQuery(objectName, { download: true, ...options });
        setLastExport(res);
        return res;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      } finally {
        setExporting(false);
      }
    },
    [reportError, transport],
  );

  return { exporting, lastExport, error, exportData };
}
