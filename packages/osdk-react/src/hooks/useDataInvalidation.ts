import { useLoambaseContext } from '../provider.js';
import type { DataInvalidatedEvent } from '../transport.js';

export interface UseDataInvalidationReturn {
  lastEvent: DataInvalidatedEvent | null;
  eventCount: number;
}

export function useDataInvalidation(): UseDataInvalidationReturn {
  const { lastInvalidation, invalidationCount } = useLoambaseContext();
  return {
    lastEvent: lastInvalidation,
    eventCount: invalidationCount,
  };
}
