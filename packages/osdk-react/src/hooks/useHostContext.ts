import { useEffect, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { HostContext } from '../transport.js';

export interface UseHostContextReturn {
  context: HostContext | null;
  theme: 'light' | 'dark';
  embed: boolean;
  isDraft: boolean;
  shadowMode: boolean;
  caseId?: string;
  launchParams: Record<string, unknown>;
  capabilities: string[];
  urlState: Record<string, string>;
  transportMode: 'bridge' | 'http' | 'fixture';
}

export function useHostContext(): UseHostContextReturn {
  const { transport } = useLoambaseContext();
  const [context, setContext] = useState<HostContext | null>(null);

  useEffect(() => {
    let active = true;
    void transport
      .getContext()
      .then((ctx) => {
        if (active) setContext(ctx);
      })
      .catch(() => {
        // leave null on error
      });
    const unsub = transport.onContextChange((ctx) => {
      if (active) setContext(ctx);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [transport]);

  return {
    context,
    theme: context?.theme || 'light',
    embed: context?.embed === true,
    isDraft: context?.definitionRef === 'draft',
    shadowMode: context?.shadowMode === true,
    caseId: context?.caseId,
    launchParams: context?.launchParams ?? {},
    capabilities: context?.capabilities ?? [],
    urlState: context?.urlState ?? {},
    transportMode: transport.mode,
  };
}

/**
 * 便捷读取宿主透传给推演作战台的上下文启动参数（响应 contextChanged 实时热切）。
 */
export function useLaunchParams<
  T extends Record<string, unknown> = Record<string, unknown>,
>(): {
  launchParams: Partial<T>;
  caseId?: string;
  shadowMode: boolean;
} {
  const { launchParams, caseId, shadowMode } = useHostContext();
  return {
    launchParams: launchParams as Partial<T>,
    caseId,
    shadowMode,
  };
}
