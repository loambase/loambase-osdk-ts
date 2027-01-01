import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LoambaseCache } from './cache.js';
import {
  createAutoTransport,
  type DataInvalidatedEvent,
  type LoambaseErrorLike,
  type LoambaseFixtureSet,
  type LoambaseTransport,
} from './transport.js';

export type TransportWrapper = (base: LoambaseTransport) => LoambaseTransport;

export interface LoambaseContextValue {
  transport: LoambaseTransport;
  cache: LoambaseCache;
  fixtures?: LoambaseFixtureSet;
  lastError: LoambaseErrorLike | null;
  lastInvalidation: DataInvalidatedEvent | null;
  invalidationCount: number;
  reportError: (err: LoambaseErrorLike | null) => void;
  clearError: () => void;
  setTransportWrapper: (wrapper: TransportWrapper | null) => void;
}

const LoambaseContext = createContext<LoambaseContextValue | null>(null);

export interface LoambaseProviderProps {
  transport?: LoambaseTransport;
  fixtures?: LoambaseFixtureSet;
  onError?: (error: LoambaseErrorLike) => void;
  children: React.ReactNode;
}

export function LoambaseProvider({
  transport,
  fixtures,
  onError,
  children,
}: LoambaseProviderProps): React.ReactElement {
  const cacheRef = useRef<LoambaseCache | null>(null);
  if (!cacheRef.current) {
    cacheRef.current = new LoambaseCache();
  }

  const baseTransport = useMemo(
    () => transport || createAutoTransport({ fixtures }),
    [transport, fixtures],
  );

  const [transportWrapper, setTransportWrapperState] = useState<TransportWrapper | null>(null);
  const setTransportWrapper = useCallback((wrapper: TransportWrapper | null) => {
    setTransportWrapperState(() => wrapper);
  }, []);

  const resolvedTransport = useMemo(
    () => (transportWrapper ? transportWrapper(baseTransport) : baseTransport),
    [baseTransport, transportWrapper],
  );

  const [lastInvalidation, setLastInvalidation] = useState<DataInvalidatedEvent | null>(null);
  const [invalidationCount, setInvalidationCount] = useState<number>(0);

  useEffect(() => {
    const cache = cacheRef.current!;
    if (!resolvedTransport.onDataInvalidated) {
      return undefined;
    }
    return resolvedTransport.onDataInvalidated((evt) => {
      setLastInvalidation(evt);
      setInvalidationCount((c) => c + 1);
      if (evt.objectNames && evt.objectNames.length > 0) {
        cache.invalidateObjects(evt.objectNames);
      } else {
        cache.invalidateAll();
      }
    });
  }, [resolvedTransport]);

  const [lastError, setLastError] = useState<LoambaseErrorLike | null>(null);

  const reportError = useCallback(
    (err: LoambaseErrorLike | null) => {
      setLastError(err);
      if (err && onError) {
        onError(err);
      }
    },
    [onError],
  );

  const clearError = useCallback(() => setLastError(null), []);

  const value = useMemo<LoambaseContextValue>(
    () => ({
      transport: resolvedTransport,
      cache: cacheRef.current!,
      fixtures,
      lastError,
      lastInvalidation,
      invalidationCount,
      reportError,
      clearError,
      setTransportWrapper,
    }),
    [
      resolvedTransport,
      fixtures,
      lastError,
      lastInvalidation,
      invalidationCount,
      reportError,
      clearError,
      setTransportWrapper,
    ],
  );

  return React.createElement(LoambaseContext.Provider, { value }, children);
}

export function useLoambaseContext(): LoambaseContextValue {
  const ctx = useContext(LoambaseContext);
  if (!ctx) {
    throw new Error('useLoambase* hooks must be used inside <LoambaseProvider>');
  }
  return ctx;
}

export function useLoambaseTransport(): LoambaseTransport {
  return useLoambaseContext().transport;
}

export function useLoambaseCache(): LoambaseCache {
  return useLoambaseContext().cache;
}

export function useLoambaseLastError(): {
  error: LoambaseErrorLike | null;
  clearError: () => void;
} {
  const { lastError, clearError } = useLoambaseContext();
  return { error: lastError, clearError };
}
