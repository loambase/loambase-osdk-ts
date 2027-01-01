import { useCallback, useEffect, useRef, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { FunctionRunResult, LoambaseErrorLike } from '../transport.js';

export interface UseOntologyFunctionOptions<TInput extends object = Record<string, unknown>> {
  /** 调用模式：'execute'（默认普通函数）、'simulate'（推演算子 :simulate）、'diagnose'（诊断函数 :diagnose） */
  mode?: 'execute' | 'simulate' | 'diagnose';
  /** 仅在 mode === 'simulate' 时生效：是否开启反事实 DMN 红线校验 */
  evaluateCounterfactualDmn?: boolean;
  /** 仅在 mode === 'simulate' 时生效：指定反事实决策模型 apiName */
  decisionModelApiName?: string;
  /** 开启异步长作业模式（仅 mode === 'execute'）：先提交 `:execute-async` 拿到 runId，再结合 SSE 事件 + 轮询等待终态 */
  async?: boolean;
  /** 异步模式下的轮询间隔毫秒数（默认 1000ms） */
  pollIntervalMs?: number;
  /** 异步模式最长等待超时毫秒数（默认 120000ms） */
  timeoutMs?: number;
  /** 组件挂载时自动执行一次 */
  autoRun?: boolean;
  defaultInput?: TInput;
}

export interface UseOntologyFunctionReturn<
  TInput extends object = Record<string, unknown>,
  TOutput = unknown,
> {
  data: TOutput | null;
  runHandle: FunctionRunResult | null;
  status: 'IDLE' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMEOUT' | string;
  loading: boolean;
  error: LoambaseErrorLike | null;
  traceId?: string;
  execute: (input?: TInput) => Promise<TOutput | null>;
  reset: () => void;
}

/**
 * 调用本体已发布 Function（支持 Python 与 TypeScript 运行时；支持同步执行与长耗时异步 Job + SSE/轮询追踪）。
 */
export function useOntologyFunction<
  TInput extends object = Record<string, unknown>,
  TOutput = unknown,
>(
  functionApiName: string,
  options?: UseOntologyFunctionOptions<TInput>,
): UseOntologyFunctionReturn<TInput, TOutput> {
  const { transport, reportError } = useLoambaseContext();
  const [data, setData] = useState<TOutput | null>(null);
  const [runHandle, setRunHandle] = useState<FunctionRunResult | null>(null);
  const [status, setStatus] = useState<string>('IDLE');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);
  const [traceId, setTraceId] = useState<string | undefined>(undefined);
  const reqIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(
    async (input?: TInput): Promise<TOutput | null> => {
      const payload = (input ?? options?.defaultInput ?? {}) as unknown as Record<string, unknown>;
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      setStatus('RUNNING');

      try {
        const mode = options?.mode ?? 'execute';

        if (mode === 'simulate') {
          if (!transport.simulateFunction) {
            throw Object.assign(new Error('Current transport does not support simulateFunction'), {
              code: 'UNSUPPORTED_TRANSPORT',
            });
          }
          const hasExplicitEnvelope =
            'params' in payload ||
            'evaluateCounterfactualDmn' in payload ||
            'decisionModelApiName' in payload ||
            'asOf' in payload;
          const simBody: Record<string, unknown> = hasExplicitEnvelope
            ? {
                ...(options?.evaluateCounterfactualDmn !== undefined
                  ? { evaluateCounterfactualDmn: options.evaluateCounterfactualDmn }
                  : {}),
                ...(options?.decisionModelApiName
                  ? { decisionModelApiName: options.decisionModelApiName }
                  : {}),
                ...payload,
              }
            : {
                params: payload,
                ...(options?.evaluateCounterfactualDmn !== undefined
                  ? { evaluateCounterfactualDmn: options.evaluateCounterfactualDmn }
                  : {}),
                ...(options?.decisionModelApiName
                  ? { decisionModelApiName: options.decisionModelApiName }
                  : {}),
              };
          const out = await transport.simulateFunction<TOutput>(functionApiName, simBody);
          if (!mountedRef.current || reqId !== reqIdRef.current) return null;
          setData(out);
          setStatus('SUCCEEDED');
          setTraceId((out as { traceId?: string } | null)?.traceId);
          setLoading(false);
          return out;
        }

        if (mode === 'diagnose') {
          if (!transport.diagnoseFunction) {
            throw Object.assign(new Error('Current transport does not support diagnoseFunction'), {
              code: 'UNSUPPORTED_TRANSPORT',
            });
          }
          const hasExplicitEnvelope = 'params' in payload || 'asOf' in payload;
          const diagBody: Record<string, unknown> = hasExplicitEnvelope ? payload : { params: payload };
          const out = await transport.diagnoseFunction<TOutput>(functionApiName, diagBody);
          if (!mountedRef.current || reqId !== reqIdRef.current) return null;
          setData(out);
          setStatus('SUCCEEDED');
          setTraceId((out as { traceId?: string } | null)?.traceId);
          setLoading(false);
          return out;
        }

        if (options?.async && transport.runFunctionAsync && transport.getFunctionRun) {
          const initial = await transport.runFunctionAsync(functionApiName, payload);
          if (!mountedRef.current || reqId !== reqIdRef.current) return null;
          setRunHandle(initial);
          setStatus(initial.status);
          setTraceId(initial.traceId);

          if (initial.status === 'SUCCEEDED') {
            const out = initial.resultJson as TOutput;
            setData(out);
            setLoading(false);
            return out;
          }
          if (initial.status === 'FAILED' || initial.status === 'TIMEOUT') {
            throw Object.assign(new Error(initial.errorMessage || `Function ${initial.status}`), {
              code: initial.status,
              traceId: initial.traceId,
            });
          }

          const pollIntervalMs = Math.max(150, options.pollIntervalMs ?? 1000);
          const timeoutMs = Math.max(1000, options.timeoutMs ?? 120_000);
          const deadline = Date.now() + timeoutMs;

          let wakePoll: (() => void) | null = null;
          const unsubscribe = transport.onDataInvalidated
            ? transport.onDataInvalidated((evt) => {
                if (
                  (evt.eventType === 'FUNCTION_RUN_COMPLETED' || evt.eventType === 'FUNCTION_RUN_FAILED') &&
                  evt.resourceId === initial.id
                ) {
                  wakePoll?.();
                }
              })
            : () => {};

          try {
            while (Date.now() < deadline) {
              if (!mountedRef.current || reqId !== reqIdRef.current) return null;
              await new Promise<void>((resolve) => {
                const timer = setTimeout(() => {
                  wakePoll = null;
                  resolve();
                }, pollIntervalMs);
                wakePoll = () => {
                  clearTimeout(timer);
                  wakePoll = null;
                  resolve();
                };
              });
              if (!mountedRef.current || reqId !== reqIdRef.current) return null;
              const latest = await transport.getFunctionRun(initial.id);
              if (!mountedRef.current || reqId !== reqIdRef.current) return null;
              setRunHandle(latest);
              setStatus(latest.status);
              if (latest.traceId) setTraceId(latest.traceId);

              if (latest.status === 'SUCCEEDED') {
                const out = latest.resultJson as TOutput;
                setData(out);
                setLoading(false);
                return out;
              }
              if (latest.status === 'FAILED' || latest.status === 'TIMEOUT') {
                throw Object.assign(new Error(latest.errorMessage || `Function ${latest.status}`), {
                  code: latest.status,
                  traceId: latest.traceId,
                });
              }
            }
            throw Object.assign(new Error(`Async function ${functionApiName} timed out after ${timeoutMs}ms`), {
              code: 'TIMEOUT',
              traceId: initial.traceId,
            });
          } finally {
            unsubscribe();
          }
        }

        const res = await transport.runFunction(functionApiName, payload);
        if (!mountedRef.current || reqId !== reqIdRef.current) return null;
        const out = res.result as TOutput;
        setData(out);
        setStatus('SUCCEEDED');
        setTraceId(res.traceId);
        setLoading(false);
        return out;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        if (mountedRef.current && reqId === reqIdRef.current) {
          setError(e);
          setStatus(e.code === 'TIMEOUT' ? 'TIMEOUT' : 'FAILED');
          setLoading(false);
          reportError(e);
        }
        return null;
      }
    },
    [
      functionApiName,
      options?.mode,
      options?.evaluateCounterfactualDmn,
      options?.decisionModelApiName,
      options?.async,
      options?.defaultInput,
      options?.pollIntervalMs,
      options?.timeoutMs,
      transport,
      reportError,
    ],
  );

  useEffect(() => {
    if (options?.autoRun) {
      void execute();
    }
  }, [options?.autoRun, execute]);

  const reset = useCallback(() => {
    setData(null);
    setRunHandle(null);
    setStatus('IDLE');
    setError(null);
    setLoading(false);
    setTraceId(undefined);
  }, []);

  return {
    data,
    runHandle,
    status,
    loading,
    error,
    traceId: error?.traceId || traceId,
    execute,
    reset,
  };
}
