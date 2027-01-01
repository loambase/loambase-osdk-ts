import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import type { LoambaseErrorLike } from '../transport.js';

export interface UseWorkflowOptions {
  autoLoadTasks?: boolean;
  taskFilter?: Record<string, unknown>;
}

export interface UseWorkflowReturn {
  tasks: Array<Record<string, unknown>>;
  loading: boolean;
  submitting: boolean;
  error: LoambaseErrorLike | null;
  start: (workflowName: string, input?: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  getInstance: (instanceId: string) => Promise<Record<string, unknown> | null>;
  refreshTasks: (filter?: Record<string, unknown>) => Promise<Array<Record<string, unknown>>>;
  completeTask: (taskId: string, output?: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
}

export function useWorkflow(options?: UseWorkflowOptions): UseWorkflowReturn {
  const { transport, reportError } = useLoambaseContext();
  const serializedFilter = useMemo(() => JSON.stringify(options?.taskFilter || {}), [options?.taskFilter]);
  const [tasks, setTasks] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(options?.autoLoadTasks));
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<LoambaseErrorLike | null>(null);

  const refreshTasks = useCallback(
    async (filter?: Record<string, unknown>) => {
      if (!transport.workflow?.listTasks) return [];
      setLoading(true);
      setError(null);
      try {
        const effFilter = filter ?? (JSON.parse(serializedFilter) as Record<string, unknown>);
        const list = await transport.workflow.listTasks(effFilter);
        setTasks(list);
        setLoading(false);
        return list;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        setLoading(false);
        reportError(e);
        return [];
      }
    },
    [transport, serializedFilter, reportError],
  );

  useEffect(() => {
    if (options?.autoLoadTasks) {
      void refreshTasks();
    }
  }, [options?.autoLoadTasks, refreshTasks]);

  const start = useCallback(
    async (workflowName: string, input?: Record<string, unknown>) => {
      if (!transport.workflow?.start) return null;
      setSubmitting(true);
      setError(null);
      try {
        const res = await transport.workflow.start(workflowName, input);
        setSubmitting(false);
        return res;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        setSubmitting(false);
        reportError(e);
        return null;
      }
    },
    [transport, reportError],
  );

  const getInstance = useCallback(
    async (instanceId: string) => {
      if (!transport.workflow?.getInstance) return null;
      try {
        return await transport.workflow.getInstance(instanceId);
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        reportError(e);
        return null;
      }
    },
    [transport, reportError],
  );

  const completeTask = useCallback(
    async (taskId: string, output?: Record<string, unknown>) => {
      if (!transport.workflow?.completeTask) return null;
      setSubmitting(true);
      setError(null);
      try {
        const res = await transport.workflow.completeTask(taskId, output);
        setSubmitting(false);
        if (options?.autoLoadTasks) {
          void refreshTasks();
        }
        return res;
      } catch (err) {
        const e = (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
        setError(e);
        setSubmitting(false);
        reportError(e);
        return null;
      }
    },
    [transport, reportError, options?.autoLoadTasks, refreshTasks],
  );

  return {
    tasks,
    loading,
    submitting,
    error,
    start,
    getInstance,
    refreshTasks,
    completeTask,
  };
}
