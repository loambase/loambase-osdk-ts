import { useCallback, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type {
  ActionOptions,
  ActionResponse,
  ActionRunListItem,
  ExportChangeOrderOptions,
  ExportChangeOrderResponse,
  ListActionRunsOptions,
  ListActionRunsResponse,
  LoambaseErrorLike,
  StageActionPlanOptions,
  StageActionPlanResponse,
} from '../transport.js';

export interface UseOntologyActionConfig {
  /** 成功后额外需要自动失效刷新的对象列表（默认自动失效被操作对象自身）。 */
  invalidateObjects?: string[];
  /** 可选乐观更新钩子，返回回滚函数；动作失败或取消时自动触发回滚。 */
  onOptimisticUpdate?: () => (() => void) | void;
}

export interface UseOntologyActionReturn<
  TDefaultInput extends object = Record<string, unknown>,
> {
  submitting: boolean;
  lastResult: ActionResponse | StageActionPlanResponse | null;
  error: LoambaseErrorLike | null;
  traceId?: string;
  run: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<ActionResponse>;
  stage: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<ActionResponse>;
  stagePlan: (options: StageActionPlanOptions) => Promise<StageActionPlanResponse>;
  dryRun: <TInput extends object = TDefaultInput>(
    objectName: string,
    actionName: string,
    options?: ActionOptions<TInput>,
  ) => Promise<Record<string, unknown>>;
  getRun: (runId: string) => Promise<ActionRunListItem>;
  listRuns: (options: ListActionRunsOptions) => Promise<ListActionRunsResponse>;
  exportChangeOrder: (options: ExportChangeOrderOptions) => Promise<ExportChangeOrderResponse>;
}

export function useOntologyAction<
  TDefaultInput extends object = Record<string, unknown>,
>(config?: UseOntologyActionConfig): UseOntologyActionReturn<TDefaultInput> {
  const { transport, cache, reportError } = useLoambaseContext();
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<ActionResponse | StageActionPlanResponse | null>(null);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const runWithGuard = useCallback(
    async <R extends { cancelled?: boolean; affectedObjects?: string[] }>(
      objectsHint: string[],
      fn: () => Promise<R>,
    ): Promise<R> => {
      setSubmitting(true);
      setError(null);
      const rollback = config?.onOptimisticUpdate?.();
      try {
        const res = await fn();
        if (res.cancelled) {
          if (typeof rollback === 'function') rollback();
        } else {
          const toInvalidate = Array.from(
            new Set([
              ...objectsHint,
              ...(res.affectedObjects || []),
              ...(config?.invalidateObjects || []),
            ]),
          );
          if (toInvalidate.length > 0) {
            cache.invalidateObjects(toInvalidate);
          }
        }
        setLastResult(res as unknown as ActionResponse | StageActionPlanResponse);
        return res;
      } catch (err) {
        if (typeof rollback === 'function') rollback();
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      } finally {
        setSubmitting(false);
      }
    },
    [cache, config, reportError],
  );

  const run = useCallback(
    <TInput extends object = TDefaultInput>(
      objectName: string,
      actionName: string,
      options?: ActionOptions<TInput>,
    ) =>
      runWithGuard([objectName], () => transport.runAction(objectName, actionName, options)),
    [runWithGuard, transport],
  );

  const stage = useCallback(
    <TInput extends object = TDefaultInput>(
      objectName: string,
      actionName: string,
      options?: ActionOptions<TInput>,
    ) =>
      runWithGuard([objectName], () => transport.stageAction(objectName, actionName, options)),
    [runWithGuard, transport],
  );

  const stagePlan = useCallback(
    (options: StageActionPlanOptions) =>
      runWithGuard(
        options.actions.map((a) => a.objectName),
        () => transport.stageActionPlan(options),
      ),
    [runWithGuard, transport],
  );

  const exportChangeOrder = useCallback(
    async (options: ExportChangeOrderOptions) => {
      setSubmitting(true);
      setError(null);
      try {
        return await transport.exportChangeOrder(options);
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      } finally {
        setSubmitting(false);
      }
    },
    [transport, reportError],
  );

  const dryRun = useCallback(
    async <TInput extends object = TDefaultInput>(
      objectName: string,
      actionName: string,
      options?: ActionOptions<TInput>,
    ) => {
      if (!transport.dryRunAction) {
        throw new Error('Current transport does not support dryRunAction');
      }
      setError(null);
      try {
        return await transport.dryRunAction(objectName, actionName, options);
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        throw e;
      }
    },
    [transport, reportError],
  );

  const getRun = useCallback(
    async (runId: string) => {
      if (!transport.getActionRun) {
        throw new Error('Current transport does not support getActionRun');
      }
      return transport.getActionRun(runId);
    },
    [transport],
  );

  const listRuns = useCallback(
    async (options: ListActionRunsOptions) => {
      if (!transport.listActionRuns) {
        return { records: [], total: 0, current: options.current ?? 1, size: options.size ?? 20 };
      }
      return transport.listActionRuns(options);
    },
    [transport],
  );

  return {
    submitting,
    lastResult,
    error,
    traceId: error?.traceId || lastResult?.traceId,
    run,
    stage,
    stagePlan,
    dryRun,
    getRun,
    listRuns,
    exportChangeOrder,
  };
}
