import { describe, expect, it } from 'vitest';
import { OntologyClient } from '@loambase/osdk-runtime';
import {
  createBridgeTransport,
  createFixtureTransport,
  createHttpTransport,
  type BridgeLike,
  type DataInvalidatedEvent,
} from '../index.js';

describe('@loambase/osdk-react isomorphic transport parity (Bridge / Http+OntologyClient / Fixture)', () => {
  it('accepts an OntologyClient instance in createHttpTransport and supports TSP, reasoning, async functions, permissions, and SSE', async () => {
    const calls: Array<{ method: string; url: string; auth?: string; ws?: string }> = [];
    const encoder = new TextEncoder();

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ method, url, auth: headers.Authorization, ws: headers['X-Workspace-Id'] });

      if (url.includes('/api/v1/events/stream')) {
        const sse = [
          'event: dataInvalidated',
          'data: {"eventType":"FUNCTION_RUN_COMPLETED","objectNames":[],"resourceId":"run-77","occurredAt":"2026-12-29T10:00:00Z"}',
          '',
          '',
        ].join('\n');
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(sse));
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      if (url.includes('/timeseries/')) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              objectName: 'Mfg_ProductionEquipment',
              propertyApiName: 'ts_beat_sec',
              totalPoints: 1,
              truncated: false,
              series: [{ seriesKey: 'EQ300', summary: { count: 1, avg: 35.1 }, points: [{ timestamp: '2026-12-29T00:00:00Z', value: 35.1 }] }],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/reasoning/breakdowns')) {
        return new Response(JSON.stringify({ code: 200, data: { target: 'Mfg_QualityShiftFact.mfg_defect_ppm', items: [{ key: 'EQ300' }] } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/functions/solver_fn/execute')) {
        return new Response(JSON.stringify({ code: 200, data: { answer: 42 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/functions/solver_fn:execute-async')) {
        return new Response(JSON.stringify({ code: 200, data: { id: 'run-77', apiName: 'solver_fn', status: 'RUNNING' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/ontology/functions/runs/run-77')) {
        return new Response(
          JSON.stringify({ code: 200, data: { id: 'run-77', apiName: 'solver_fn', status: 'SUCCEEDED', resultJson: { ok: true } } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/access-control/my-permissions')) {
        return new Response(
          JSON.stringify({ code: 200, data: { workspaceId: 'ws_iso', permissions: { OBJECT: { Order: ['READ'] } }, globalRoles: ['BUILDER'] } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const ontologyClient = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'iso-token',
      workspaceId: 'ws_iso',
      tenantId: 'tenant-1',
      fetch: mockFetch,
    });

    const transport = createHttpTransport({ client: ontologyClient });
    expect(transport.mode).toBe('http');

    const ts = await transport.queryTimeSeries!('Mfg_ProductionEquipment', 'ts_beat_sec', { primaryKeys: ['EQ300'] });
    expect(ts.totalPoints).toBe(1);

    const bd = await transport.reasoning!.breakdown({ target: 'Mfg_QualityShiftFact.mfg_defect_ppm' });
    expect(Array.isArray(bd.items)).toBe(true);

    const fnRes = await transport.runFunction('solver_fn', { lineCode: '6_2' });
    expect((fnRes.result as { answer: number }).answer).toBe(42);

    const asyncRun = await transport.runFunctionAsync!('solver_fn', { lineCode: '6_2' });
    expect(asyncRun.id).toBe('run-77');
    const fetchedRun = await transport.getFunctionRun!('run-77');
    expect(fetchedRun.status).toBe('SUCCEEDED');

    const perms = await transport.getMyPermissions!();
    expect(perms.globalRoles).toEqual(['BUILDER']);

    const events: DataInvalidatedEvent[] = [];
    const unsub = transport.onDataInvalidated!((evt) => events.push(evt));
    await new Promise((r) => setTimeout(r, 30));
    unsub();
    expect(events.length).toBe(1);
    expect(events[0]?.eventType).toBe('FUNCTION_RUN_COMPLETED');
    expect(events[0]?.resourceId).toBe('run-77');

    expect(calls.every((c) => c.auth === 'Bearer iso-token' && c.ws === 'ws_iso')).toBe(true);
  });

  it('forwards queryTimeSeries, reasoning, async function runs and permissions through BridgeTransport and FixtureTransport', async () => {
    const fakeBridge = {
      mode: 'host',
      query: async () => ({ records: [], total: 0, page: 1, pageSize: 20, maskedProperties: {} }),
      queryMetric: async () => ({ value: 0, rows: [], maskedProperties: {} }),
      queryTimeSeries: async (obj: string, prop: string) => ({
        objectName: obj,
        propertyApiName: prop,
        totalPoints: 3,
        truncated: false,
        series: [{ seriesKey: 'EQ100', points: [] }],
      }),
      reasoning: {
        attribute: async () => ({ causes: [{ var: 'x' }] }),
        breakdown: async () => ({ items: [{ key: 'y' }] }),
        trend: async () => ({ series: [] }),
        graph: async () => ({ nodes: [], edges: [] }),
        impact: async () => ({ impacts: [] }),
      },
      simulate: async () => ({} as never),
      evaluateDecision: async () => ({}),
      runFunction: async () => ({ result: { sync: true } }),
      runFunctionAsync: async (apiName: string) => ({ id: 'run-b1', apiName, status: 'RUNNING' }),
      getFunctionRun: async (runId: string) => ({ id: runId, apiName: 'fn', status: 'SUCCEEDED', resultJson: { done: 1 } }),
      getMyPermissions: async () => ({ workspaceId: 'ws_b', permissions: {}, globalRoles: ['ADMIN'] }),
      runAction: async () => ({ status: 'SUCCESS' }),
      stageAction: async () => ({ status: 'STAGED' }),
      stageActionPlan: async () => ({ status: 'STAGED' }),
      exportChangeOrder: async () => ({ filename: 'a.csv', contentType: 'text/csv', downloaded: true }),
      getContext: async () => ({
        protocolVersion: '2.0',
        appName: 'app',
        workspaceId: 'ws_b',
        theme: 'light',
        themeMode: 'inherit',
        density: 'comfortable',
        locale: 'zh-CN',
        embed: false,
        definitionRef: 'published',
      }),
      onContextChange: () => () => {},
      openObject360: async () => {},
    } as unknown as BridgeLike;

    const bridgeTransport = createBridgeTransport(fakeBridge);
    expect((await bridgeTransport.queryTimeSeries!('Mfg_ProductionEquipment', 'ts_beat_sec')).totalPoints).toBe(3);
    expect(((await bridgeTransport.reasoning!.attribute({ target: 'a' })) as { causes: unknown[] }).causes.length).toBe(1);
    expect((await bridgeTransport.runFunctionAsync!('fn_1', {})).id).toBe('run-b1');
    expect((await bridgeTransport.getFunctionRun!('run-b1')).status).toBe('SUCCEEDED');
    expect((await bridgeTransport.getMyPermissions!()).globalRoles).toEqual(['ADMIN']);

    const fixtureTransport = createFixtureTransport({
      objects: { Mfg_ProductionEquipment: [{ equip_code: 'EQ300' }] },
      timeSeries: {
        'Mfg_ProductionEquipment.ts_beat_sec': {
          objectName: 'Mfg_ProductionEquipment',
          propertyApiName: 'ts_beat_sec',
          totalPoints: 1,
          truncated: false,
          series: [{ seriesKey: 'EQ300', summary: { count: 1, avg: 34.5 }, points: [{ timestamp: '2026-12-29T00:00:00Z', value: 34.5 }] }],
        },
      },
      functions: { demo_fn: (inp) => ({ echoed: inp }) },
    });
    expect((await fixtureTransport.queryTimeSeries!('Mfg_ProductionEquipment', 'ts_beat_sec')).totalPoints).toBe(1);
    expect(((await fixtureTransport.runFunctionAsync!('demo_fn', { x: 1 })).resultJson as { echoed: { x: number } }).echoed.x).toBe(1);
    expect((await fixtureTransport.getMyPermissions!()).globalRoles).toContain('ADMIN');
  });
});
