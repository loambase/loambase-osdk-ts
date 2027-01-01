import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { effectScope, nextTick, ref, type App, type ComputedRef } from 'vue';
import {
  LOAMBASE_INJECTION_KEY,
  LoambaseTransportError,
  createFixtureTransport,
  createLoambasePlugin,
  formatMaskedValue,
  provideLoambase,
  useHostContext,
  useLaunchParams,
  useLoambaseCache,
  useLoambaseContext,
  useLoambaseLastError,
  useLoambaseTransport,
  useObjectSchema,
  useOntologyAction,
  useOntologyAggregate,
  useOntologyFacets,
  useOntologyFunction,
  useOntologyMetric,
  useOntologyQuery,
  useOntologyQueryBatch,
  useOntologyTimeSeries,
  useOntologyTraverse,
  usePermissions,
  type DataInvalidatedEvent,
  type HostContext,
  type LoambaseTransport,
  type QueryOptions,
  type QueryResult,
} from '../index.js';

async function flushAsync(turns = 6): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await nextTick();
    await Promise.resolve();
  }
}

function createMockTransport(overrides: Partial<LoambaseTransport> = {}): LoambaseTransport {
  const base = createFixtureTransport({
    objects: {
      Order: [
        { id: 'o1', status: 'OPEN', region: 'APAC', amount: 100, cost: '***' },
        { id: 'o2', status: 'CLOSED', region: 'EU', amount: 300, cost: '***' },
      ],
    },
    maskedProperties: {
      Order: { cost: 'REDACT' },
    },
  });
  return {
    ...base,
    ...overrides,
  };
}

describe('@loambase/osdk-vue', () => {
  it('installs via createLoambasePlugin and cleans up on app unmount', () => {
    const unsubSpy = vi.fn();
    const transport = createMockTransport({
      onDataInvalidated: vi.fn(() => unsubSpy),
    });

    const provided = new Map<unknown, unknown>();
    let unmountCb: (() => void) | undefined;
    const fakeApp = {
      provide(key: unknown, value: unknown) {
        provided.set(key, value);
        return this;
      },
      onUnmount(cb: () => void) {
        unmountCb = cb;
      },
    } as unknown as App;

    const plugin = createLoambasePlugin({ transport });
    if (typeof plugin === 'function') {
      plugin(fakeApp);
    } else {
      plugin.install(fakeApp);
    }

    expect(provided.has(LOAMBASE_INJECTION_KEY)).toBe(true);
    expect(unsubSpy).not.toHaveBeenCalled();

    unmountCb?.();
    expect(unsubSpy).toHaveBeenCalledTimes(1);
  });

  it('throws a clear error when composables are called outside a provider/scope', () => {
    const scope = effectScope();
    expect(() => {
      scope.run(() => {
        useLoambaseContext();
      });
    }).toThrow(/createLoambasePlugin|provideLoambase/);
    scope.stop();
  });

  it('reactively refetches useOntologyQuery when MaybeRefOrGetter filters or objectName change', async () => {
    const transport = createFixtureTransport({
      objects: {
        Order: [
          { id: 'o1', status: 'OPEN', amount: 100, cost: '***', phone: '138****0000' },
          { id: 'o2', status: 'CLOSED', amount: 250, cost: '***', phone: '139****1111' },
          { id: 'o3', status: 'OPEN', amount: 400, cost: '***', phone: '137****2222' },
        ],
        Shipment: [{ id: 's1', carrier: 'DHL' }],
      },
      maskedProperties: {
        Order: { cost: 'REDACT', phone: 'PARTIAL' },
      },
    });

    const status = ref<'OPEN' | 'CLOSED'>('OPEN');
    const objectName = ref<'Order' | 'Shipment'>('Order');
    const enabled = ref(true);

    const scope = effectScope();
    const query = scope.run(() => {
      provideLoambase({ transport });
      return useOntologyQuery<Record<string, unknown>>(objectName, () => ({
        where: objectName.value === 'Order' ? { status: status.value } : undefined,
        enabled: enabled.value,
      }));
    })!;

    await flushAsync();
    expect(query.loading.value).toBe(false);
    expect(query.records.value).toHaveLength(2);
    expect(query.total.value).toBe(2);
    expect(query.maskedProperties.value).toEqual({ cost: 'REDACT', phone: 'PARTIAL' });

    // CLS formatMaskedValue integration
    expect(
      formatMaskedValue(query.records.value[0], 'cost', query.maskedProperties.value),
    ).toBe('•••');
    expect(
      formatMaskedValue(query.records.value[0], 'phone', query.maskedProperties.value),
    ).toBe('138****0000');
    expect(
      formatMaskedValue({ hash: 'sha256:deadbeef' }, 'hash'),
    ).toBe('sha256:deadbeef');
    expect(
      formatMaskedValue(query.records.value[0], 'amount', query.maskedProperties.value, {
        formatter: (v) => `¥${Number(v).toFixed(2)}`,
      }),
    ).toBe('¥100.00');

    // Reactive filter change -> automatic refetch
    status.value = 'CLOSED';
    await flushAsync();
    expect(query.records.value).toHaveLength(1);
    expect(query.records.value[0]?.id).toBe('o2');

    // Reactive objectName change -> automatic cache rebind & refetch
    objectName.value = 'Shipment';
    await flushAsync();
    expect(query.records.value).toHaveLength(1);
    expect(query.records.value[0]?.id).toBe('s1');

    // Disabling keeps query idle
    enabled.value = false;
    await flushAsync();
    expect(query.loading.value).toBe(false);

    scope.stop();
  });

  it('supports validate, dryRun, and execute on useOntologyAction with automatic cache invalidation + query refetch', async () => {
    const transport = createFixtureTransport({
      objects: {
        Order: [{ id: 'o1', status: 'OPEN', amount: 100 }],
      },
    });
    const querySpy = vi.spyOn(transport, 'query');

    const scope = effectScope();
    const { query, action } = scope.run(() => {
      provideLoambase({ transport });
      return {
        query: useOntologyQuery<{ id: string; status: string; amount: number }>('Order'),
        action: useOntologyAction(),
      };
    })!;

    await flushAsync();
    expect(query.records.value).toHaveLength(1);
    expect(querySpy).toHaveBeenCalledTimes(1);

    // dryRun and validate should NOT trigger cache invalidation or mutate records
    const dry = await action.dryRun('Order', 'create_order', {
      input: { id: 'o2', status: 'OPEN', amount: 500 },
    });
    expect(dry.status).toBe('DRY_RUN');
    expect(action.dryRunResult.value?.status).toBe('DRY_RUN');

    const validation = await action.validate('Order', 'create_order', {
      input: { id: 'o2', status: 'OPEN', amount: 500 },
    });
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
    await flushAsync();
    expect(querySpy).toHaveBeenCalledTimes(1);

    // execute commits the new record, invalidates 'Order', and automatically refetches active query
    const res = await action.execute('Order', 'create_order', {
      input: { id: 'o2', status: 'OPEN', amount: 500 },
    });
    expect(res.status).toBe('SUCCESS');
    expect(action.submitting.value).toBe(false);
    expect(action.lastResult.value?.status).toBe('SUCCESS');

    await flushAsync();
    expect(querySpy).toHaveBeenCalledTimes(2);
    expect(query.records.value).toHaveLength(2);
    expect(query.records.value[0]?.id).toBe('o2');

    scope.stop();
  });

  it('invalidates cache via useOntologyAction even without transport.onDataInvalidated and rolls back optimistic updates on failure', async () => {
    let queryCount = 0;
    const rollbackSpy = vi.fn();
    let failAction = false;

    const transport = createMockTransport({
      onDataInvalidated: undefined,
      query: vi.fn(async () => {
        queryCount += 1;
        return {
          records: [{ id: `row-${queryCount}` }],
          total: 1,
          page: 1,
          pageSize: 20,
          maskedProperties: {},
          traceId: `tr-q-${queryCount}`,
        };
      }) as unknown as LoambaseTransport['query'],
      runAction: vi.fn(async (objectName: string) => {
        if (failAction) {
          throw new LoambaseTransportError(409, 'Conflict during action', 'tr-act-err');
        }
        return {
          action_run_id: 'run-1',
          status: 'SUCCESS',
          affectedObjects: [objectName, 'Inventory'],
          traceId: 'tr-act-ok',
        };
      }),
    });

    const scope = effectScope();
    const { orderQuery, invQuery, action } = scope.run(() => {
      provideLoambase({ transport });
      return {
        orderQuery: useOntologyQuery('Order'),
        invQuery: useOntologyQuery('Inventory'),
        action: useOntologyAction({
          onOptimisticUpdate: () => rollbackSpy,
        }),
      };
    })!;

    await flushAsync();
    expect(orderQuery.records.value).toHaveLength(1);
    expect(invQuery.records.value).toHaveLength(1);
    const initialCalls = queryCount;

    await action.execute('Order', 'approve');
    await flushAsync();
    expect(queryCount).toBe(initialCalls + 2);
    expect(rollbackSpy).not.toHaveBeenCalled();

    failAction = true;
    await expect(action.execute('Order', 'approve')).rejects.toThrow('Conflict during action');
    expect(rollbackSpy).toHaveBeenCalledTimes(1);
    expect(action.error.value?.traceId).toBe('tr-act-err');

    scope.stop();
  });

  it('reports transport errors to composable, useLoambaseLastError, and onError callback', async () => {
    const onError = vi.fn();
    const transport = createMockTransport({
      query: vi.fn(async () => {
        throw new LoambaseTransportError(500, 'Ontology backend failure', 'tr-err-500');
      }),
    });

    const scope = effectScope();
    const { query, lastErrorState } = scope.run(() => {
      provideLoambase({ transport, onError });
      return {
        query: useOntologyQuery('Order'),
        lastErrorState: useLoambaseLastError(),
      };
    })!;

    await flushAsync();
    expect(query.loading.value).toBe(false);
    expect(query.error.value?.message).toBe('Ontology backend failure');
    expect(query.traceId.value).toBe('tr-err-500');
    expect(lastErrorState.error.value?.traceId).toBe('tr-err-500');
    expect(onError).toHaveBeenCalledTimes(1);

    lastErrorState.clearError();
    expect(lastErrorState.error.value).toBeNull();

    scope.stop();
  });

  it('subscribes to transport.onDataInvalidated, aborts in-flight queries, and cleans up on scope disposal', async () => {
    const holders: {
      invalidationListener: ((evt: DataInvalidatedEvent) => void) | null;
      resolvePending: ((res: QueryResult<Record<string, unknown>>) => void) | null;
    } = {
      invalidationListener: null,
      resolvePending: null,
    };
    const unsubInvalidation = vi.fn(() => {
      holders.invalidationListener = null;
    });

    let capturedSignal: AbortSignal | undefined;
    let callNum = 0;

    const transport = createMockTransport({
      onDataInvalidated: vi.fn((listener: (evt: DataInvalidatedEvent) => void) => {
        holders.invalidationListener = listener;
        return unsubInvalidation;
      }),
      query: vi.fn(
        <T = Record<string, unknown>>(
          _obj: string,
          opts?: QueryOptions,
        ): Promise<QueryResult<T>> => {
          callNum += 1;
          capturedSignal = opts?.signal;
          if (callNum === 1) {
            return Promise.resolve({
              records: [{ id: 'initial' }] as unknown as T[],
              total: 1,
              page: 1,
              pageSize: 20,
              maskedProperties: {},
            });
          }
          return new Promise<QueryResult<T>>((resolve) => {
            holders.resolvePending = resolve as unknown as (
              res: QueryResult<Record<string, unknown>>,
            ) => void;
          });
        },
      ) as unknown as LoambaseTransport['query'],
    });

    const scope = effectScope();
    const { ctx, query, cache, tr } = scope.run(() => {
      const c = provideLoambase({ transport });
      return {
        ctx: c,
        query: useOntologyQuery('Order'),
        cache: useLoambaseCache(),
        tr: useLoambaseTransport(),
      };
    })!;

    expect(tr).toBe(transport);
    await flushAsync();
    expect(query.records.value).toEqual([{ id: 'initial' }]);

    // Host pushes invalidation event -> updates context and triggers query refetch
    holders.invalidationListener?.({
      eventType: 'ACTION_COMMITTED',
      objectNames: ['Order'],
      occurredAt: new Date().toISOString(),
    });
    await flushAsync();
    expect(ctx.invalidationCount.value).toBe(1);
    expect(ctx.lastInvalidation.value?.eventType).toBe('ACTION_COMMITTED');
    expect(callNum).toBe(2);
    expect(capturedSignal?.aborted).toBe(false);

    // Disposing the scope aborts the in-flight request and unsubscribes transport + cache
    scope.stop();
    expect(unsubInvalidation).toHaveBeenCalledTimes(1);
    expect(capturedSignal?.aborted).toBe(true);

    // Resolving the stale promise after disposal must NOT mutate records
    holders.resolvePending?.({
      records: [{ id: 'stale-after-dispose' }],
      total: 1,
      page: 1,
      pageSize: 20,
      maskedProperties: {},
    });
    await flushAsync();
    expect(query.records.value).toEqual([{ id: 'initial' }]);

    // Subsequent cache invalidations must NOT invoke transport.query
    cache.invalidateObjects(['Order']);
    await flushAsync();
    expect(callNum).toBe(2);
  });

  it('supports batch, aggregate, facets, traverse, metric, timeSeries, function, permissions, schema, and hostContext composables', async () => {
    const contextListeners = new Set<(ctx: HostContext) => void>();
    const invalidationListeners = new Set<(evt: DataInvalidatedEvent) => void>();

    const fixture = createFixtureTransport({
      objects: {
        Order: [
          { id: '1', region: 'APAC', amount: 100 },
          { id: '2', region: 'APAC', amount: 300 },
          { id: '3', region: 'EU', amount: 600 },
        ],
      },
      metrics: {
        'Order.total_revenue': {
          value: 1000,
          rows: [{ region: 'APAC', value: 400 }],
          maskedProperties: {},
          traceId: 'tr-metric-1',
        },
      },
      timeSeries: {
        'Order.throughput': {
          objectName: 'Order',
          propertyApiName: 'throughput',
          totalPoints: 2,
          truncated: false,
          series: [
            {
              seriesKey: 'line-a',
              points: [
                { timestamp: '2026-01-01T00:00:00Z', value: 12 },
                { timestamp: '2026-01-02T00:00:00Z', value: 18 },
              ],
            },
          ],
          traceId: 'tr-ts-1',
        },
      },
      functions: {
        calc_discount: (input) => ({ discounted: Number(input?.amount ?? 0) * 0.9 }),
      },
      permissions: {
        workspaceId: 'ws-1',
        globalRoles: [],
        permissions: {
          OBJECT: { Order: ['READ', 'WRITE'] },
          ACTION: { 'Order.approve': ['EXECUTE'] },
        },
      },
    });

    let asyncStatus: 'RUNNING' | 'SUCCEEDED' = 'RUNNING';
    const transport: LoambaseTransport = {
      ...fixture,
      async getContext(): Promise<HostContext> {
        return {
          protocolVersion: '2.0',
          appName: 'vue-workbench',
          workspaceId: 'ws-1',
          theme: 'dark',
          themeMode: 'inherit',
          density: 'comfortable',
          locale: 'zh-CN',
          embed: true,
          definitionRef: 'draft',
          launchParams: { plantId: 'P100' },
          caseId: 'case-42',
          shadowMode: true,
        };
      },
      onContextChange(listener) {
        contextListeners.add(listener);
        return () => {
          contextListeners.delete(listener);
        };
      },
      onDataInvalidated(listener) {
        invalidationListeners.add(listener);
        return () => {
          invalidationListeners.delete(listener);
        };
      },
      async runFunctionAsync() {
        return {
          id: 'fn-run-1',
          apiName: 'slow_job',
          status: 'RUNNING',
          traceId: 'tr-fn-async',
        };
      },
      async getFunctionRun(runId) {
        return {
          id: runId,
          apiName: 'slow_job',
          status: asyncStatus,
          resultJson: asyncStatus === 'SUCCEEDED' ? { ok: true } : null,
          traceId: 'tr-fn-async',
        };
      },
    };

    const scope = effectScope();
    const res = scope.run(() => {
      provideLoambase({ transport });
      return {
        batch: useOntologyQueryBatch({
          orders: { objectName: 'Order', kind: 'query', options: { pageSize: 10 } },
        }),
        agg: useOntologyAggregate('Order', {
          groupBy: ['region'],
          metrics: [{ op: 'SUM', propertyApiName: 'amount', alias: 'sum_amount' }],
          includeGroupTotal: true,
        }),
        facets: useOntologyFacets('Order', {
          facets: ['region'],
        }),
        traverse: useOntologyTraverse('Order', { primaryKey: '1', maxDepth: 2 }),
        metric: useOntologyMetric('Order', 'total_revenue'),
        ts: useOntologyTimeSeries('Order', 'throughput'),
        syncFn: useOntologyFunction<{ amount: number }, { discounted: number }>('calc_discount'),
        asyncFn: useOntologyFunction<Record<string, unknown>, { ok: boolean }>('slow_job', {
          async: true,
          pollIntervalMs: 5000,
        }),
        perms: usePermissions(),
        schema: useObjectSchema('Order'),
        host: useHostContext(),
        launch: useLaunchParams<{ plantId: string }>(),
      };
    })!;

    await flushAsync();

    // Batch
    expect(res.batch.recordsOf('orders')).toHaveLength(3);
    expect(res.batch.maskedOf('orders')).toEqual({});

    // Aggregate
    expect(res.agg.total.value).toBe(2);
    expect(res.agg.records.value).toHaveLength(2);

    // Facets
    expect(res.facets.bucketsOf('region')).toEqual([
      { value: 'APAC', count: 2 },
      { value: 'EU', count: 1 },
    ]);

    // Traverse
    expect(res.traverse.nodes.value).toHaveLength(3);
    expect(res.traverse.edges.value).toEqual([]);

    // Metric
    expect(res.metric.value.value).toBe(1000);
    expect(res.metric.rows.value).toHaveLength(1);

    // TimeSeries
    expect(res.ts.totalPoints.value).toBe(2);
    expect(res.ts.series.value).toHaveLength(1);
    expect(res.ts.truncated.value).toBe(false);

    // Sync Function
    const discountOut = await res.syncFn.execute({ amount: 200 });
    expect(discountOut).toEqual({ discounted: 180 });
    expect(res.syncFn.status.value).toBe('SUCCEEDED');
    res.syncFn.reset();
    expect(res.syncFn.status.value).toBe('IDLE');
    expect(res.syncFn.data.value).toBeNull();

    // Async Function with SSE wakeup (instant, no timer wait)
    const asyncPromise = res.asyncFn.execute({});
    await flushAsync();
    expect(res.asyncFn.status.value).toBe('RUNNING');
    asyncStatus = 'SUCCEEDED';
    const doneEvt: DataInvalidatedEvent = {
      eventType: 'FUNCTION_RUN_COMPLETED',
      objectNames: [],
      resourceId: 'fn-run-1',
      occurredAt: new Date().toISOString(),
    };
    for (const fn of invalidationListeners) {
      fn(doneEvt);
    }
    const asyncOut = await asyncPromise;
    expect(asyncOut).toEqual({ ok: true });
    expect(res.asyncFn.status.value).toBe('SUCCEEDED');

    // Permissions
    expect(res.perms.can('OBJECT', 'Order', 'WRITE')).toBe(true);
    expect(res.perms.can('OBJECT', 'Order', 'DELETE')).toBe(false);
    expect(res.perms.can('ACTION', 'Order.approve', 'EXECUTE')).toBe(true);

    // Object Schema
    expect(res.schema.schema.value?.objectName).toBe('Order');
    expect(res.schema.schema.value?.properties?.length).toBeGreaterThan(0);

    // Host Context & live context change
    expect(res.host.theme.value).toBe('dark');
    expect(res.host.embed.value).toBe(true);
    expect(res.host.transportMode).toBe('fixture');
    expect(res.launch.launchParams.value.plantId).toBe('P100');
    expect(res.launch.caseId.value).toBe('case-42');
    expect(res.launch.shadowMode.value).toBe(true);

    const updatedCtx: HostContext = {
      protocolVersion: '2.0',
      appName: 'vue-workbench',
      workspaceId: 'ws-1',
      theme: 'light',
      themeMode: 'inherit',
      density: 'compact',
      locale: 'en-US',
      embed: true,
      definitionRef: 'published',
      launchParams: { plantId: 'P200' },
    };
    for (const fn of contextListeners) {
      fn(updatedCtx);
    }
    await flushAsync();
    expect(res.host.theme.value).toBe('light');
    expect(res.host.isDraft.value).toBe(false);
    expect(res.launch.launchParams.value.plantId).toBe('P200');

    scope.stop();
    expect(contextListeners.size).toBe(0);
    expect(invalidationListeners.size).toBe(0);
  });

  it('supports generic useOntologyTraverse<TNode> and typed interface inputs on useOntologyAction', async () => {
    interface EquipmentNode {
      id: string;
      objectName: string;
      properties: { id: string; status: string };
    }
    interface DispatchInput {
      equipmentId: string;
      priority: 'HIGH' | 'LOW';
      budgetAmount: string;
    }

    const transport = createFixtureTransport({
      objects: {
        Equipment: [
          { id: 'EQ-1', status: 'RUNNING' },
          { id: 'EQ-2', status: 'STOPPED' },
        ],
      },
    });

    const scope = effectScope();
    const { defaultTraverse, typedTraverse, action, typedAction } = scope.run(() => {
      provideLoambase({ transport });
      return {
        defaultTraverse: useOntologyTraverse('Equipment', { primaryKey: 'EQ-1' }),
        typedTraverse: useOntologyTraverse<EquipmentNode>('Equipment', { primaryKey: 'EQ-1' }),
        action: useOntologyAction(),
        typedAction: useOntologyAction<DispatchInput>(),
      };
    })!;

    await flushAsync();

    expectTypeOf(defaultTraverse.nodes).toEqualTypeOf<ComputedRef<Array<Record<string, unknown>>>>();
    expectTypeOf(typedTraverse.nodes).toEqualTypeOf<ComputedRef<EquipmentNode[]>>();
    expect(typedTraverse.nodes.value).toHaveLength(2);
    expect(typedTraverse.nodes.value[0]?.objectName).toBe('Equipment');
    expect(typedTraverse.nodes.value[0]?.id).toBe('EQ-1');

    const typedInput: DispatchInput = {
      equipmentId: 'EQ-1',
      priority: 'HIGH',
      budgetAmount: '8900.25',
    };

    const val = await action.validate<DispatchInput>('Equipment', 'dispatch_maintenance', {
      input: typedInput,
    });
    expect(val.valid).toBe(true);

    const dry = await action.dryRun<DispatchInput>('Equipment', 'dispatch_maintenance', {
      input: typedInput,
    });
    expect(dry.status).toBe('DRY_RUN');

    const exec = await action.execute('Equipment', 'dispatch_maintenance', {
      input: typedInput,
    });
    expect(exec.status).toBe('SUCCESS');

    const runRes = await typedAction.run('Equipment', 'dispatch_maintenance', {
      input: typedInput,
    });
    expect(runRes.status).toBe('SUCCESS');

    const stageRes = await action.stage<DispatchInput>('Equipment', 'dispatch_maintenance', {
      input: typedInput,
    });
    expect(stageRes.status).toBe('STAGED');

    scope.stop();
  });
});
