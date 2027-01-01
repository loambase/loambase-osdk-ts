import { useCallback, useEffect, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import { useHostContext } from './useHostContext.js';

function readWindowParams(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const out: Record<string, string> = {};
  const sp = new URLSearchParams(window.location.search);
  sp.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export interface UseUrlStateReturn {
  urlState: Record<string, string>;
  getParam: (key: string) => string | undefined;
  setUrlState: (params: Record<string, string | null>, options?: { replace?: boolean }) => Promise<void>;
}

/**
 * 宿主 URL 深链同步 Hook（自动合并宿主 p_* urlState、launchParams 与本地查询串）。
 */
export function useUrlState(): UseUrlStateReturn {
  const { transport } = useLoambaseContext();
  const { urlState: ctxUrlState, launchParams } = useHostContext();
  const [state, setState] = useState<Record<string, string>>(() => readWindowParams());

  useEffect(() => {
    if (ctxUrlState && Object.keys(ctxUrlState).length > 0) {
      setState((prev) => ({ ...prev, ...ctxUrlState }));
    }
  }, [ctxUrlState]);

  useEffect(() => {
    if (!transport.onUrlStateChange) return undefined;
    return transport.onUrlStateChange((next) => {
      setState((prev) => ({ ...prev, ...next }));
    });
  }, [transport]);

  const getParam = useCallback(
    (key: string): string | undefined => {
      if (state[key] !== undefined) return state[key];
      const lp = launchParams[key];
      if (lp !== undefined && lp !== null && lp !== '') return String(lp);
      return readWindowParams()[key];
    },
    [launchParams, state],
  );

  const setUrlState = useCallback(
    async (params: Record<string, string | null>, options?: { replace?: boolean }) => {
      setState((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(params)) {
          if (v === null || v === undefined || v === '') delete next[k];
          else next[k] = v;
        }
        return next;
      });
      if (transport.setUrlState) {
        await transport.setUrlState(params, options);
      }
    },
    [transport],
  );

  return { urlState: state, getParam, setUrlState };
}
