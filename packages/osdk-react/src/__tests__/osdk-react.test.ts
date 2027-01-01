import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import React from 'react';
import {
  LoambaseCache,
  LoambaseProvider,
  LoambaseTransportError,
  createBridgeTransport,
  createFixtureTransport,
  createHttpTransport,
  formatMaskedValue,
  useOntologyAction,
  useOntologyTraverse,
  type ActionOptions,
  type BridgeLike,
  type UseOntologyActionReturn,
  type UseOntologyTraverseReturn,
} from '../index.js';

describe('@loambase/osdk-react core', () => {
  it('LoambaseCache notifies object-scoped and global subscribers on invalidateObjects', () => {
    const cache = new LoambaseCache();
    const orderSpy = vi.fn();
    const ticketSpy = vi.fn();
    const globalSpy = vi.fn();

    const u1 = cache.subscribe('MktMfgInventoryPeriod', orderSpy);
    cache.subscribe('MktMfgGovernanceTicket', ticketSpy);
    cache.subscribeAll(globalSpy);

    cache.invalidateObjects(['MktMfgInventoryPeriod']);
    expect(orderSpy).toHaveBeenCalledTimes(1);
    expect(ticketSpy).toHaveBeenCalledTimes(0);
    expect(globalSpy).toHaveBeenCalledTimes(1);

    u1();
    cache.invalidateObjects(['MktMfgInventoryPeriod']);
    expect(orderSpy).toHaveBeenCalledTimes(1);
  });

  it('createFixtureTransport queries, evaluates metrics, simulates, and stages plans offline', async () => {
    const tr = createFixtureTransport({
      objects: {
        MktMfgInventoryPeriod: [
          { period_key: 'P1', plant_id: 'P100', slow_moving_value: 1_200_000, cost: '***' },
          { period_key: 'P2', plant_id: 'P200', slow_moving_value: 300_000, cost: '***' },
        ],
      },
      maskedProperties: {
        MktMfgInventoryPeriod: { cost: 'REDACT' },
      },
      metrics: {
        'MktMfgInventoryPeriod.mkt_mfg_slow_moving_value': {
          value: 1_500_000,
          rows: [{ plant_id: 'P100', mkt_mfg_slow_moving_value: 1_200_000 }],
          maskedProperties: {},
        },
      },
    });

    const page = await tr.query('MktMfgInventoryPeriod', { where: { plant_id: 'P100' } });
    expect(page.records).toHaveLength(1);
    expect(page.maskedProperties.cost).toBe('REDACT');
    expect(formatMaskedValue(page.records[0], 'cost', page.maskedProperties)).toBe('•••');

    const metric = await tr.queryMetric('MktMfgInventoryPeriod', 'mkt_mfg_slow_moving_value');
    expect(metric.value).toBe(1_500_000);

    const plan = await tr.stageActionPlan({
      planName: 'Plan A',
      actions: [{ objectName: 'MktMfgGovernanceTicket', actionName: 'mkt_mfg_create_ticket', input: {} }],
    });
    expect(plan.status).toBe('STAGED');
    expect(plan.affectedObjects).toEqual(['MktMfgGovernanceTicket']);
  });

  it('createBridgeTransport surfaces structured traceId errors without silent mock fallback', async () => {
    const brokenBridge = {
      mode: 'host' as const,
      query: async () => {
        throw Object.assign(new Error('Backend 500'), { code: 500, traceId: 'tr-xyz-999' });
      },
    } as unknown as BridgeLike;

    const tr = createBridgeTransport(brokenBridge);
    try {
      await tr.query('MktMfgInventoryPeriod');
      expect.unreachable('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(LoambaseTransportError);
      expect((err as LoambaseTransportError).code).toBe(500);
      expect((err as LoambaseTransportError).traceId).toBe('tr-xyz-999');
    }
  });

  it('createBridgeTransport forwards aggregate, traverse, queryBatch, facets, storage, and media', async () => {
    const bridge = {
      mode: 'host' as const,
      aggregate: vi.fn().mockResolvedValue({ records: [{ cnt: 3 }], maskedProperties: {} }),
      traverse: vi.fn().mockResolvedValue({ graph: { nodes: [], edges: [] }, maskedProperties: {} }),
      queryBatch: vi.fn().mockResolvedValue({ results: { a: { ok: true } } }),
      facets: vi.fn().mockResolvedValue({ facets: { region: { propertyApiName: 'region', masked: false, totalDistinct: 1, buckets: [{ value: 'APAC', count: 3 }] } } }),
      storage: {
        get: vi.fn().mockResolvedValue({ value: { tab: 'a' }, version: 1 }),
        set: vi.fn().mockResolvedValue({ value: { tab: 'b' }, version: 2 }),
        delete: vi.fn().mockResolvedValue(true),
        list: vi.fn().mockResolvedValue([]),
      },
      media: {
        list: vi.fn().mockResolvedValue([{ id: 'm1' }]),
        fetchBlob: vi.fn().mockResolvedValue({ blob: new Blob(['ok']), objectUrl: 'blob:1', mimeType: 'text/plain', fileName: 'a.txt', sizeBytes: 2 }),
        openPreview: vi.fn().mockResolvedValue(undefined),
      },
    } as unknown as BridgeLike;

    const tr = createBridgeTransport(bridge);
    expect((await tr.aggregate!('Order', { metrics: [{ op: 'COUNT' }] })).records).toEqual([{ cnt: 3 }]);
    expect((await tr.traverse!('Order', { primaryKey: '1' })).graph.nodes).toEqual([]);
    expect((await tr.queryBatch!({ a: { objectName: 'Order' } })).results.a.ok).toBe(true);
    expect((await tr.facets!('Order', { facets: ['region'] })).facets.region.buckets[0].count).toBe(3);
    expect((await tr.storage!.get('prefs'))?.version).toBe(1);
    expect((await tr.media!.list('Order', '1')).length).toBe(1);
  });

  it('createHttpTransport.queryMetric routes DERIVED metrics via dashboard/query metricQueries map', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 200, data: { results: { q1: { value: 18.5, rows: [{ value: 18.5 }] } } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const tr = createHttpTransport({ baseUrl: 'http://example.local', fetchImpl: fetchMock as unknown as typeof fetch });
    const res = await tr.queryMetric('Sales', 'margin_rate', { metricType: 'DERIVED', where: { region: 'EU' }, timeCompare: ['YOY'] });
    expect(res.value).toBe(18.5);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://example.local/api/v1/view-runtime/dashboard/query');
    const parsed = JSON.parse(String(init.body)) as { metricQueries?: { q1?: Record<string, unknown> } };
    expect(parsed.metricQueries?.q1?.metricApiName).toBe('margin_rate');
    expect(parsed.metricQueries?.q1?.timeCompare).toEqual(['YOY']);
  });

  it('forwards Phase 3 views, exportQuery and onDataInvalidated events from Bridge', async () => {
    let invalidatedHandler: ((e: { eventType: string; objectNames: string[]; occurredAt: string }) => void) | null = null;
    const bridge = {
      mode: 'host' as const,
      views: {
        tree: vi.fn().mockResolvedValue({ nodes: [] }),
        gantt: vi.fn().mockResolvedValue({ tasks: [] }),
        geo: vi.fn().mockResolvedValue({ features: [] }),
        timeline: vi.fn().mockResolvedValue({ events: [] }),
      },
      exportQuery: vi.fn().mockResolvedValue({ buffer: new ArrayBuffer(4), fileName: 'a.csv', mimeType: 'text/csv', rowCount: 1, truncated: false }),
      onDataInvalidated: vi.fn((fn) => {
        invalidatedHandler = fn;
        return () => { invalidatedHandler = null; };
      }),
    } as unknown as BridgeLike;

    const tr = createBridgeTransport(bridge);
    const seen: string[] = [];
    const unsub = tr.onDataInvalidated!((evt) => seen.push(evt.eventType));
    invalidatedHandler!({ eventType: 'ACTION_COMMITTED', objectNames: ['Order'], occurredAt: new Date().toISOString() });
    expect(seen).toEqual(['ACTION_COMMITTED']);
    unsub();
    expect(invalidatedHandler).toBeNull();
    expect((await tr.views!.geo({ objectName: 'Site' })).features).toEqual([]);
    expect((await tr.exportQuery!('Order', { format: 'CSV' })).rowCount).toBe(1);
  });

  it('createFixtureTransport supports Phase 1-3 batch, facets, buckets aggregate, storage 409, export, views, dryRun and invalidation', async () => {
    const tr = createFixtureTransport({
      objects: {
        Order: [
          { id: '1', region: 'APAC', amount: 100, lat: 31.2, lng: 121.5 },
          { id: '2', region: 'APAC', amount: 300, lat: 32.0, lng: 118.8 },
          { id: '3', region: 'EU', amount: 600, lat: 48.8, lng: 2.3 },
        ],
      },
    });

    const batch = await tr.queryBatch!({
      all: { objectName: 'Order', kind: 'query', options: { pageSize: 10 } },
    });
    expect(batch.results.all.ok).toBe(true);

    const facets = await tr.facets!('Order', {
      where: { region: 'APAC' },
      facets: [{ propertyApiName: 'region', excludeSelfFilter: true }],
    });
    expect(facets.facets.region.buckets).toHaveLength(2);

    const agg = await tr.aggregate!('Order', {
      groupBy: [{ propertyApiName: 'amount', alias: 'amt_bin', buckets: [{ max: 250, label: 'LOW' }, { min: 250, label: 'HIGH' }] }],
      metrics: [{ op: 'SUM', propertyApiName: 'amount', alias: 'sum_amt', windowType: 'SHARE_OF_TOTAL', windowAlias: 'share' }],
      includeGroupTotal: true,
    });
    expect(agg.total).toBe(2);
    expect((agg.records[0] as Record<string, unknown>).share).toBe(0.1);

    const saved = await tr.storage!.set('preset:default', { tab: 1 });
    expect(saved.version).toBe(1);
    const listed = await tr.storage!.list({ prefix: 'preset:' });
    expect(listed).toHaveLength(1);
    await expect(tr.storage!.set('preset:default', { tab: 2 }, { expectedVersion: 99 })).rejects.toThrow();

    const exp = await tr.exportQuery!('Order', { format: 'CSV' });
    expect(exp.rowCount).toBe(3);
    expect(exp.buffer.byteLength).toBeGreaterThan(10);

    const geo = await tr.views!.geo({ objectName: 'Order', bbox: { minLng: 110, maxLng: 125, minLat: 30, maxLat: 35 } });
    expect((geo.features as unknown[]).length).toBe(2);

    const dry = await tr.dryRunAction!('Order', 'update', { input: { region: 'US' } });
    expect(dry.status).toBe('DRY_RUN');

    const events: string[] = [];
    const unsub = tr.onDataInvalidated!((e) => events.push(e.eventType));
    await tr.runAction('Order', 'update', { input: { id: '4', region: 'US', amount: 50 } });
    expect(events).toEqual(['ACTION_COMMITTED']);
    unsub();
    const runs = await tr.listActionRuns!({ objectName: 'Order' });
    expect(runs.total).toBe(1);
  });

  it('supports generic useOntologyTraverse<TNode> and typed interface inputs on useOntologyAction', async () => {
    interface EquipmentNode {
      id: string;
      objectName: string;
      properties: { equipCode: string; status: string };
    }
    interface DispatchInput {
      equipmentId: string;
      priority: 'HIGH' | 'LOW';
      budgetAmount: string;
    }

    const tr = createFixtureTransport({
      objects: {
        Equipment: [{ id: 'EQ-1', equipCode: 'EQ-1', status: 'RUNNING' }],
      },
    });

    let capturedTraverse: UseOntologyTraverseReturn<EquipmentNode> | undefined;
    let capturedAction: UseOntologyActionReturn | undefined;
    let capturedTypedAction: UseOntologyActionReturn<DispatchInput> | undefined;

    function Probe() {
      const defaultTraverse = useOntologyTraverse('Equipment', { primaryKey: 'EQ-1' });
      expectTypeOf(defaultTraverse.nodes).toEqualTypeOf<Array<Record<string, unknown>>>();

      capturedTraverse = useOntologyTraverse<EquipmentNode>('Equipment', { primaryKey: 'EQ-1' });
      expectTypeOf(capturedTraverse.nodes).toEqualTypeOf<EquipmentNode[]>();

      capturedAction = useOntologyAction();
      capturedTypedAction = useOntologyAction<DispatchInput>();
      return React.createElement('div', null, 'probe');
    }

    const { renderToStaticMarkup } = (await import('react-dom/server' as string)) as {
      renderToStaticMarkup: (element: React.ReactElement) => string;
    };
    const html = renderToStaticMarkup(
      React.createElement(LoambaseProvider, {
        transport: tr,
        children: React.createElement(Probe),
      }),
    );
    expect(html).toContain('probe');
    expect(capturedTraverse?.nodes).toEqual([]);
    expect(capturedAction).toBeDefined();
    expect(capturedTypedAction).toBeDefined();

    const typedInput: DispatchInput = {
      equipmentId: 'EQ-1',
      priority: 'HIGH',
      budgetAmount: '4500.00',
    };
    const typedOpts: ActionOptions<DispatchInput> = {
      primaryKeyValue: 'EQ-1',
      input: typedInput,
    };

    // Call with explicit generic and with inferred typed interface (no `as Record<string, unknown>` cast)
    const dryRes = await capturedAction!.dryRun<DispatchInput>('Equipment', 'dispatch_maintenance', typedOpts);
    expect(dryRes.status).toBe('DRY_RUN');

    const runRes = await capturedAction!.run('Equipment', 'dispatch_maintenance', { input: typedInput });
    expect(runRes.status).toBe('SUCCESS');

    const stageRes = await capturedTypedAction!.stage('Equipment', 'dispatch_maintenance', {
      input: typedInput,
    });
    expect(stageRes.status).toBe('STAGED');
  });
});
