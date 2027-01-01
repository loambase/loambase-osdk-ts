import { describe, expect, it } from 'vitest';
import { OntologyClient, type WorkspaceEventPayload } from '../index.js';

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify({ code: 200, data }), {
    status,
    headers: { 'content-type': 'application/json', 'x-trace-id': 'tr_test_1', ...headers },
  });
}

describe('@loambase/osdk-runtime universal HTTP parity', () => {
  it('supports timeseries, functions (sync + async wait), decision, reasoning, workflow, media, views, permissions, batchQuery, facets, exportQuery and action.stagePlan', async () => {
    const seen: Array<{ method: string; url: string; auth?: string; ws?: string; body?: unknown }> = [];
    let pollCount = 0;

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      seen.push({ method, url, auth: headers.Authorization, ws: headers['X-Workspace-Id'], body });

      if (url.includes('/timeseries/')) {
        return jsonResponse({
          objectName: 'Mfg_ProductionEquipment',
          propertyApiName: 'ts_beat_sec',
          totalPoints: 2,
          truncated: false,
          series: [{ seriesKey: 'EQ300', summary: { count: 2, avg: 34.9 }, points: [] }],
        });
      }
      if (url.endsWith('/functions/risk_fn/execute')) {
        return jsonResponse({ risk: 'HIGH' });
      }
      if (url.endsWith('/functions/long_fn:execute-async')) {
        return jsonResponse({ id: 'run-99', apiName: 'long_fn', status: 'RUNNING' });
      }
      if (url.endsWith('/ontology/functions/runs/run-99')) {
        pollCount += 1;
        return jsonResponse({
          id: 'run-99',
          apiName: 'long_fn',
          status: pollCount >= 2 ? 'SUCCEEDED' : 'RUNNING',
          resultJson: pollCount >= 2 ? { optimized: true } : {},
        });
      }
      if (url.includes('/decision-models/dmn_guard:evaluate')) {
        return jsonResponse({ status: 'PASSED', totalScore: 92 });
      }
      if (url.includes('/reasoning/attributions')) {
        return jsonResponse({ target: 'Mfg_QualityShiftFact.mfg_defect_ppm', causes: [{ var: 'torque', share: 0.72 }] });
      }
      if (url.includes('/reasoning/breakdowns')) {
        return jsonResponse({ target: 'Mfg_QualityShiftFact.mfg_defect_ppm', items: [{ key: 'EQ300', contribution: 1200 }] });
      }
      if (url.includes('/reasoning/simulations/operator')) {
        return jsonResponse({ operatorId: 'mfg_takt_balance_optimizer', planComparisons: [{ planId: 'PLAN_A' }] });
      }
      if (url.includes('/workflows/instances')) {
        return jsonResponse({ instanceId: 'wf-1', status: 'RUNNING' });
      }
      if (url.includes('/ontology/objects/') && url.includes('/media')) {
        return jsonResponse([{ id: 'm-1', fileName: 'defect.png' }]);
      }
      if (url.includes('/view-runtime/tree/query')) {
        return jsonResponse({ nodes: [{ id: 'n-1' }] });
      }
      if (url.includes('/access-control/my-permissions')) {
        return jsonResponse({
          workspaceId: 'ws_demo',
          permissions: { OBJECT: { Mfg_Order: ['READ', 'WRITE'] } },
          globalRoles: ['MEMBER'],
        });
      }
      if (url.includes('/ontology/query:batch')) {
        return jsonResponse({ executedAt: '2026-12-29T00:00:00Z', results: { q1: { ok: true, result: { records: [] } } } });
      }
      if (url.includes('/ontology/query:facets')) {
        return jsonResponse({ facets: { line_code: { buckets: [{ value: '6_2', count: 10 }] } } });
      }
      if (url.includes('/ontology/query:export')) {
        return new Response('a,b\n1,2\n', {
          status: 200,
          headers: {
            'content-type': 'text/csv',
            'content-disposition': 'attachment; filename="orders.csv"',
            'x-export-row-count': '1',
          },
        });
      }
      if (url.includes('/actions/stage-plan')) {
        return jsonResponse({ stageId: 'stg-1', status: 'STAGED', actionCount: 1 });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-abc',
      workspaceId: 'ws_demo',
      tenantId: 'tenant-1',
      fetch: mockFetch,
    });

    const ts = await client.timeseries.query('Mfg_ProductionEquipment', 'ts_beat_sec', { primaryKeys: ['EQ300'] });
    expect(ts.series[0]?.seriesKey).toBe('EQ300');
    expect(ts.traceId).toBe('tr_test_1');

    const syncFn = await client.functions.execute<{ risk: string }>('risk_fn', { id: 'EQ300' });
    expect(syncFn.result.risk).toBe('HIGH');

    const statuses: string[] = [];
    const waited = await client.functions.executeAndWait<{ optimized: boolean }>(
      'long_fn',
      { lineCode: '6_2' },
      { pollIntervalMs: 150, timeoutMs: 5000, onStatus: (r) => statuses.push(r.status) },
    );
    expect(waited.result.optimized).toBe(true);
    expect(statuses).toEqual(['RUNNING', 'RUNNING', 'SUCCEEDED']);

    const dmn = await client.decision.evaluate<{ status: string }>('dmn_guard', { objectId: 'EQ300' });
    expect(dmn.status).toBe('PASSED');

    const attr = await client.reasoning.attribute<{ causes: unknown[] }>({ target: 'Mfg_QualityShiftFact.mfg_defect_ppm' });
    expect(attr.causes.length).toBe(1);

    const bd = await client.reasoning.breakdown<{ items: unknown[] }>({ target: 'Mfg_QualityShiftFact.mfg_defect_ppm' });
    expect(bd.items.length).toBe(1);

    const sim = await client.reasoning.simulateOperator<{ operatorId: string }>({ operatorId: 'mfg_takt_balance_optimizer' });
    expect(sim.operatorId).toBe('mfg_takt_balance_optimizer');

    const wf = await client.workflow.start('quality_8d', { batchNo: 'B01' });
    expect(wf.instanceId).toBe('wf-1');

    const media = await client.media.list('Mfg_QualityNotification', 'QN-1');
    expect(media.length).toBe(1);

    const tree = await client.views.tree({ rootObjectName: 'Mfg_ProductionLine' });
    expect(Array.isArray(tree.nodes)).toBe(true);

    expect(await client.permissions.can('OBJECT', 'Mfg_Order', 'READ')).toBe(true);
    expect(await client.permissions.can('OBJECT', 'Mfg_Order', 'DELETE')).toBe(false);

    const batch = await client.batchQuery({ q1: { objectName: 'Mfg_Order' } });
    expect(batch.results.q1?.ok).toBe(true);

    const facets = await client.facets('Mfg_Order', { facets: ['line_code'] });
    expect(facets.facets).toBeDefined();

    const exported = await client.exportQuery({ objectName: 'Mfg_Order' }, { format: 'CSV' });
    expect(exported.fileName).toBe('orders.csv');
    expect(exported.rowCount).toBe(1);

    const staged = await client.action.stagePlan({
      planName: 'Plan A',
      actions: [{ objectName: 'Mfg_ImprovementTicket', actionName: 'create_ticket', input: {} }],
    });
    expect(staged.stageId).toBe('stg-1');

    expect(seen.every((c) => c.auth === 'Bearer tok-abc' && c.ws === 'ws_demo')).toBe(true);
  });

  it('subscribes to SSE workspace events stream and dispatches dataInvalidated frames', async () => {
    const encoder = new TextEncoder();
    const ssePayload = [
      'event: connected',
      'data: {"subscriptionId":"sub-1"}',
      '',
      ': keepalive',
      '',
      'id: evt-1',
      'event: dataInvalidated',
      'data: {"eventType":"FUNCTION_RUN_COMPLETED","objectNames":[],"resourceId":"run-99","occurredAt":"2026-12-29T09:00:00Z","metadata":{"apiName":"long_fn"}}',
      '',
    ].join('\n');

    const mockFetch = (async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-sse',
      workspaceId: 'ws_demo',
      fetch: mockFetch,
    });

    const received: WorkspaceEventPayload[] = [];
    const unsubscribe = client.events.subscribe(
      (evt) => received.push(evt),
      { eventTypes: ['FUNCTION_RUN_COMPLETED'], reconnectDelayMs: 60_000 },
    );

    await new Promise((r) => setTimeout(r, 40));
    unsubscribe();

    expect(received.length).toBe(1);
    expect(received[0]?.eventType).toBe('FUNCTION_RUN_COMPLETED');
    expect(received[0]?.resourceId).toBe('run-99');
    expect(received[0]?.metadata?.apiName).toBe('long_fn');
  });
});
