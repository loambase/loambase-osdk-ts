import { useCallback, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike } from '../transport.js';

export interface UseAskAiReturn {
  streaming: boolean;
  text: string;
  error: LoambaseErrorLike | null;
  ask: (prompt: string, context?: Record<string, unknown>) => Promise<string>;
  reset: () => void;
}

export function useAskAi(): UseAskAiReturn {
  const { transport, reportError } = useLoambaseContext();
  const [streaming, setStreaming] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const ask = useCallback(
    async (prompt: string, context?: Record<string, unknown>): Promise<string> => {
      if (!transport.askAi) {
        throw new Error('Current transport does not support askAi');
      }
      setStreaming(true);
      setText('');
      setError(null);
      let acc = '';
      try {
        const res = await transport.askAi(prompt, {
          context,
          onChunk: (chunk) => {
            const part = typeof chunk === 'string' ? chunk : JSON.stringify(chunk);
            acc += part;
            setText((prev) => prev + part);
          },
        });
        if (!acc && res && typeof res === 'object' && 'text' in res && typeof (res as { text?: unknown }).text === 'string') {
          acc = (res as { text: string }).text;
          setText(acc);
        }
        return acc;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      } finally {
        setStreaming(false);
      }
    },
    [reportError, transport],
  );

  const reset = useCallback(() => {
    setText('');
    setError(null);
    setStreaming(false);
  }, []);

  return { streaming, text, error, ask, reset };
}

export interface UseHostActionsReturn {
  setActiveSelection: (selection: Record<string, unknown> | null) => Promise<void>;
  openApp: (appName: string, params?: Record<string, string>) => Promise<void>;
  openObject360: (objectName: string, primaryKey: string) => Promise<void>;
}

export function useHostActions(): UseHostActionsReturn {
  const { transport } = useLoambaseContext();
  const setActiveSelection = useCallback(
    async (selection: Record<string, unknown> | null) => {
      if (transport.setActiveSelection) {
        await transport.setActiveSelection(selection);
      }
    },
    [transport],
  );
  const openApp = useCallback(
    async (appName: string, params?: Record<string, string>) => {
      if (transport.openApp) {
        await transport.openApp(appName, params);
      }
    },
    [transport],
  );
  const openObject360 = useCallback(
    async (objectName: string, primaryKey: string) => {
      await transport.openObject360(objectName, primaryKey);
    },
    [transport],
  );
  return { setActiveSelection, openApp, openObject360 };
}
