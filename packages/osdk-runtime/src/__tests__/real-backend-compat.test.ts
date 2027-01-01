import { describe, expect, it } from 'vitest';
import {
  OntologyClient,
  OntologyRuntimeError,
  computeSchemaFingerprintFromRaw,
  type FacetFieldResult,
} from '../index.js';

function jsonResp(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-trace-id': 'tr_hdr_1', ...headers },
  });
}

describe('Real Loambase Foundry backend contract compatibility (TS)', () => {
  it('parses real ApiErrorResponse prioritizing body.error.code, error.message, details (array & object), and traceId', async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/forbidden-array')) {
        return jsonResp(
          {
            code: 403,
            message: 'Top-level forbidden message',
            error: {
              code: 'POLICY_DENIED',
              message: 'RLS policy blocked plant=P02',
              details: [{ field: 'plant', code: 'DENIED', message: 'not authorized' }],
              retryable: false,
            },
            traceId: 'tr_api_err_403',
          },
          403,
        );
      }
      return jsonResp(
        {
          code: 400,
          message: 'Validation failed',
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid threshold parameter',
            details: { field: 'threshold', reason: 'must be positive' },
          },
          traceId: 'tr_api_err_400',
        },
        400,
      );
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFetch,
    });

    await expect(
      client.functions.execute('forbidden-array', {}),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(OntologyRuntimeError);
      const e = err as OntologyRuntimeError;
      expect(e.status).toBe(403);
      expect(e.code).toBe('POLICY_DENIED');
      expect(e.errorCode).toBe('POLICY_DENIED');
      expect(e.message).toBe('RLS policy blocked plant=P02');
      expect(e.details).toEqual([{ field: 'plant', code: 'DENIED', message: 'not authorized' }]);
      expect(e.traceId).toBe('tr_api_err_403');
      return true;
    });

    await expect(
      client.functions.execute('bad-request-obj', {}),
    ).rejects.toSatisfy((err: unknown) => {
      const e = err as OntologyRuntimeError;
      expect(e.status).toBe(400);
      expect(e.code).toBe('VALIDATION_ERROR');
      expect(e.errorCode).toBe('VALIDATION_ERROR');
      expect(e.details).toEqual({ field: 'threshold', reason: 'must be positive' });
      expect(e.traceId).toBe('tr_api_err_400');
      return true;
    });
  });

  it('verifySchema() prefers GET /api/v1/ontology/sdk/schema and falls back on 404 to object-types/schemas?includeComputed=true&includeActions=true + functions', async () => {
    const sdkSchemaPayload = {
      workspaceId: 'ws_real',
      objectTypes: [
        {
          name: 'Equipment',
          primaryKeyProperty: 'equip_id',
          properties: [
            { propertyApiName: 'equip_id', dataType: 'STRING' },
            { propertyApiName: 'status', dataType: 'STRING' },
          ],
          links: [{ linkName: 'work_orders', targetObjectName: 'WorkOrder' }],
          metrics: [{ metricApiName: 'total_equip', metricType: 'BASE' }],
          actions: [{ apiName: 'dispatch_maint', bindingType: 'SINGLE_INSTANCE' }],
        },
      ],
      valueTypes: [
        { apiName: 'mfg_torque_nm', unit: { symbol: 'N·m', dimension: 'TORQUE' } },
      ],
      decisionModels: [{ apiName: 'dmn_overheat', displayName: 'Overheat Guard' }],
      functions: [
        { apiName: 'calc_risk', scopeType: 'OBJECT', targetObjectName: 'Equipment', status: 'PUBLISHED' },
        { apiName: 'old_fn', scopeType: 'GLOBAL', status: 'DISABLED' },
      ],
    };

    const expectedFp = computeSchemaFingerprintFromRaw({
      objectTypes: sdkSchemaPayload.objectTypes,
      functions: [sdkSchemaPayload.functions[0]],
    });

    const seenUrls: string[] = [];
    const mockSdkFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.endsWith('/api/v1/ontology/sdk/schema')) {
        return jsonResp({ code: 200, data: sdkSchemaPayload });
      }
      return jsonResp({ code: 404, message: 'Not found' }, 404);
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      workspaceId: 'ws_real',
      fetch: mockSdkFetch,
    });

    const ver = await client.verifySchema(expectedFp);
    expect(ver.matches).toBe(true);
    expect(ver.liveFingerprint).toBe(expectedFp);
    expect(ver.objectCount).toBe(1);
    expect(ver.functionCount).toBe(1);
    expect(seenUrls).toEqual(['http://127.0.0.1:8080/api/v1/ontology/sdk/schema']);

    // 404 fallback path -> object-types/schemas?includeComputed=true&includeActions=true + functions
    const fallbackUrls: string[] = [];
    const mockFallbackFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      fallbackUrls.push(url);
      if (url.endsWith('/api/v1/ontology/sdk/schema')) {
        return jsonResp({ code: 404, message: 'Not found', error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
      }
      if (url.includes('/api/v1/ontology/object-types/schemas')) {
        return jsonResp({ code: 200, data: sdkSchemaPayload.objectTypes });
      }
      if (url.includes('/api/v1/ontology/functions')) {
        return jsonResp({ code: 200, data: { records: sdkSchemaPayload.functions, total: 2 } });
      }
      return jsonResp({ code: 200, data: {} });
    }) as typeof fetch;

    const fallbackClient = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFallbackFetch,
    });
    const fbVer = await fallbackClient.verifySchema(expectedFp);
    expect(fbVer.matches).toBe(true);
    expect(fallbackUrls[0]).toContain('/api/v1/ontology/sdk/schema');
    expect(fallbackUrls[1]).toContain('/api/v1/ontology/object-types/schemas?includeComputed=true&includeActions=true');
    expect(fallbackUrls[2]).toContain('/api/v1/ontology/functions');
  });

  it('handles raw direct JsonNode sync function output & executeObjectFunction alias', async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/api/v1/functions/score_risk/execute')) {
        return jsonResp({ code: 200, data: { riskScore: 0.87, level: 'HIGH' } });
      }
      if (url.endsWith('/api/v1/ontology/objects/Equipment/instances/EQ-1/functions/score_risk:execute')) {
        return jsonResp({ code: 200, data: { riskScore: 0.93, level: 'CRITICAL' } });
      }
      return jsonResp({ code: 200, data: {} });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFetch,
    });

    const gRes = await client.functions.execute<{ riskScore: number; level: string }>('score_risk', { id: 'EQ-1' });
    expect(gRes.result).toEqual({ riskScore: 0.87, level: 'HIGH' });
    expect(gRes.output).toEqual({ riskScore: 0.87, level: 'HIGH' });
    expect(gRes.status).toBe('SUCCEEDED');

    const oRes = await client.functions.executeObjectFunction<{ riskScore: number; level: string }>(
      'Equipment',
      'EQ-1',
      'score_risk',
      { windowHours: 24 },
    );
    expect(oRes.result).toEqual({ riskScore: 0.93, level: 'CRITICAL' });
    expect(oRes.output).toEqual({ riskScore: 0.93, level: 'CRITICAL' });
    expect(oRes.status).toBe('SUCCEEDED');
  });

  it('handles real backend Enterprise modules: Workflow, DMN Decision, Facets, ViewRuntime Geo, Reasoning, ValueTypes, Action stagePlan/getRun', async () => {
    const captured: Array<{ method: string; url: string; headers: Record<string, string>; body?: unknown }> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const headers: Record<string, string> = {};
      const rawH = init?.headers ?? (input instanceof Request ? input.headers : undefined);
      if (rawH instanceof Headers) {
        rawH.forEach((v, k) => {
          headers[k.toLowerCase()] = v;
        });
      } else if (rawH && !Array.isArray(rawH)) {
        for (const [k, v] of Object.entries(rawH)) {
          if (v !== undefined) headers[k.toLowerCase()] = String(v);
        }
      }
      let body: unknown;
      if (typeof init?.body === 'string') {
        body = JSON.parse(init.body);
      } else if (input instanceof Request && method !== 'GET' && method !== 'HEAD') {
        const text = await input.clone().text();
        body = text ? JSON.parse(text) : undefined;
      }
      captured.push({ method, url, headers, body });

      // Workflow real backend shapes: raw string on start, WorkflowInstanceDetailVO, PageVO<WorkflowTaskVO>, raw boolean on complete
      if (method === 'POST' && url.endsWith('/api/v1/workflows/instances')) {
        return jsonResp({ code: 200, data: 'wf_inst_123' });
      }
      if (method === 'GET' && url.endsWith('/api/v1/workflows/instances/wf_inst_123')) {
        return jsonResp({
          code: 200,
          data: {
            id: 'wf_inst_123',
            definitionId: 'def_maint_8d',
            status: 'RUNNING',
            activeNodes: [{ id: 'ni-1', nodeDefId: 'mgr_approve', nodeName: 'Manager Approval' }],
          },
        });
      }
      if (method === 'GET' && url.includes('/api/v1/workflows/tasks')) {
        return jsonResp({
          code: 200,
          data: {
            records: [{ id: 'task_99', instanceId: 'wf_inst_123', status: 'TODO', title: 'Approve Order' }],
            total: 1,
          },
        });
      }
      if (method === 'POST' && url.endsWith('/api/v1/workflows/tasks/task_99/complete')) {
        return jsonResp({ code: 200, data: true });
      }

      // DMN Decision real DecisionVerdictDTO & batch summary
      if (url.endsWith('/api/v1/ontology/decision-models/overheat_guard:evaluate')) {
        return jsonResp({
          code: 200,
          data: {
            modelApiName: 'overheat_guard',
            status: 'GATE_SHORT_CIRCUIT',
            gateTriggered: { id: 'g1', label: 'Temp > 120C', output: { verdict: 'BLOCK' } },
            primary: null,
            hits: [],
            totalScore: 0,
            grade: 'F',
          },
        });
      }
      if (url.endsWith('/api/v1/ontology/decision-models/overheat_guard:evaluate-batch')) {
        return jsonResp({
          code: 200,
          data: {
            modelApiName: 'overheat_guard',
            total: 2,
            succeeded: 2,
            failed: 0,
            results: [{ itemKey: 'EQ-1', status: 'OK', result: { status: 'DECIDED' } }],
          },
        });
      }

      // Facets real FacetQueryResult
      if (url.endsWith('/api/v1/ontology/query:facets')) {
        return jsonResp({
          code: 200,
          data: {
            executedAt: '2027-01-01T00:00:00Z',
            facets: {
              status: {
                propertyApiName: 'status',
                masked: false,
                totalDistinct: 2,
                buckets: [
                  { value: 'RUNNING', count: 10 },
                  { value: 'FAULT', count: 2 },
                ],
              },
            },
          },
        });
      }

      // ViewRuntime Geo real GeoQueryRespVO (no total field)
      if (url.endsWith('/api/v1/view-runtime/geo/query')) {
        return jsonResp({
          code: 200,
          data: {
            features: [
              { id: 'f1', type: 'Feature', geometry: { type: 'Point', coordinates: [121.4, 31.2] }, properties: {} },
              { id: 'f2', type: 'Feature', geometry: { type: 'Point', coordinates: [121.5, 31.3] }, properties: {} },
            ],
            bbox: { minLng: 121.0, minLat: 31.0, maxLng: 122.0, maxLat: 32.0 },
          },
        });
      }

      // Reasoning real AttributionResultVO & ImpactResultVO
      if (url.endsWith('/api/v1/reasoning/attributions')) {
        return jsonResp({
          code: 200,
          data: {
            causes: [{ var: 'spindle_temp', score: 0.91, contribution: 14.5, path: ['spindle_temp', 'defect_ppm'] }],
            meta: { graphVersion: 'v3', confidence: 0.88, truncated: false },
          },
        });
      }
      if (url.endsWith('/api/v1/reasoning/impacts')) {
        return jsonResp({
          code: 200,
          data: {
            reachable: [{ var: 'oee_pct', path: ['temp', 'oee_pct'], depth: 1, pathWeight: -0.6 }],
            edges: [{ from: 'temp', to: 'oee_pct', weight: -0.6 }],
            affectedObjects: [{ objectType: 'Equipment', instanceCount: 3, instanceIds: ['EQ-1'], variables: ['oee_pct'], minDepth: 1 }],
            converged: true,
            meta: { confidence: 0.9 },
          },
        });
      }

      // ValueTypes real ValueTypeSpecDTO
      if (url.endsWith('/api/v1/ontology/value-types')) {
        return jsonResp({
          code: 200,
          data: [
            {
              apiName: 'mfg_torque_nm',
              displayName: 'Torque',
              baseType: 'DOUBLE',
              unit: { symbol: 'N·m', dimension: 'TORQUE' },
              semantics: { polarity: 'TARGET_BAND' },
            },
          ],
        });
      }

      // Action stage-plan & getRun
      if (url.endsWith('/api/v1/actions/stage-plan')) {
        return jsonResp({ code: 200, data: { stageId: 'plan:xyz', status: 'STAGED', actionCount: 1 } });
      }
      if (url.endsWith('/api/v1/actions/runs/run_77')) {
        return jsonResp({ code: 200, data: { status: 'COMMITTED', result_json: { ok: true }, stage_id: 'plan:xyz' } });
      }

      return jsonResp({ code: 200, data: {} });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      workspaceId: 'ws_real',
      fetch: mockFetch,
    });

    // 1. Workflow
    const wfStart = await client.workflow.start({
      workflowName: 'def_maint_8d',
      businessKey: 'EQ-001',
      input: { priority: 'P1' },
      version: 2,
      timeoutSeconds: 600,
    });
    expect(wfStart).toMatchObject({ instanceId: 'wf_inst_123', id: 'wf_inst_123', status: 'RUNNING' });
    expect(captured[0]?.body).toEqual({
      definitionId: 'def_maint_8d',
      businessKey: 'EQ-001',
      context: { priority: 'P1' },
      version: 2,
      timeoutSeconds: 600,
    });

    const wfDetail = await client.workflow.getInstance('wf_inst_123');
    expect(wfDetail.instanceId).toBe('wf_inst_123');
    expect(wfDetail.id).toBe('wf_inst_123');
    expect(wfDetail.activeNode).toBe('mgr_approve');
    expect(wfDetail.activeNodes).toHaveLength(1);

    const tasks = await client.workflow.listTasks({ status: 'TODO' });
    expect(tasks[0]?.id).toBe('task_99');
    expect(tasks[0]?.taskId).toBe('task_99');

    const comp = await client.workflow.completeTask('task_99', { outcome: 'APPROVED', variables: { note: 'lgtm' } });
    expect(comp).toEqual({
      id: 'task_99',
      taskId: 'task_99',
      status: 'COMPLETED',
      outcome: 'APPROVED',
      ok: true,
    });

    // 2. DMN Decision
    const verdict = await client.decision.evaluate('overheat_guard', {
      objectId: 'EQ-1',
      input: { spindle_temp: 135 },
    });
    expect(verdict.status).toBe('GATE_SHORT_CIRCUIT');
    expect(verdict.gateTriggered?.id).toBe('g1');
    expect(verdict.verdict).toBe('BLOCK');
    expect(verdict.reason).toBe('Temp > 120C');
    const dmnReq = captured.find((c) => c.url.endsWith(':evaluate'));
    expect(dmnReq?.body).toEqual({ objectId: 'EQ-1', evidenceOverrides: { spindle_temp: 135 } });

    const batchVerdict = await client.decision.evaluateBatch('overheat_guard', {
      items: [{ objectId: 'EQ-1', input: { spindle_temp: 60 } }],
    });
    expect(batchVerdict.total).toBe(2);
    expect(batchVerdict.totalCount).toBe(2);
    const batchReq = captured.find((c) => c.url.endsWith(':evaluate-batch'));
    expect(batchReq?.body).toEqual({
      items: [{ objectId: 'EQ-1', evidenceOverrides: { spindle_temp: 60 } }],
    });

    // 3. Facets (legacy fields -> facets & real buckets)
    const facets = await client.facets('Equipment', { fields: ['status'] });
    const facetsReq = captured.find((c) => c.url.endsWith('/query:facets'));
    expect(facetsReq?.body).toEqual({
      objectName: 'Equipment',
      facets: [{ propertyApiName: 'status' }],
    });
    const statusFacet = facets.facets?.status as FacetFieldResult;
    expect(statusFacet.totalDistinct).toBe(2);
    expect(statusFacet.buckets[0]).toEqual({ value: 'RUNNING', count: 10 });

    // 4. ViewRuntime Geo (tuple bbox -> object bbox & normalized features/total)
    const geo = await client.views.geo({
      objectName: 'Equipment',
      geoField: 'location_point',
      bbox: [121.0, 31.0, 122.0, 32.0],
    });
    const geoReq = captured.find((c) => c.url.endsWith('/view-runtime/geo/query'));
    expect(geoReq?.body).toEqual({
      objectName: 'Equipment',
      geoField: 'location_point',
      bbox: { minLng: 121.0, minLat: 31.0, maxLng: 122.0, maxLat: 32.0 },
    });
    expect(geo.features).toHaveLength(2);
    expect(geo.total).toBe(2);

    // 5. Reasoning Attribution & Impact
    const attr = await client.reasoning.attribute({
      target: 'Quality.defect_ppm',
      window: { from: '2026-01-01T00:00:00Z', to: '2026-01-31T00:00:00Z' },
    });
    expect(attr.causes?.[0]?.var).toBe('spindle_temp');
    expect(attr.meta?.confidence).toBe(0.88);

    const imp = await client.reasoning.impact({ source: 'Equipment.temp' });
    expect(imp.reachable?.[0]?.var).toBe('oee_pct');
    expect(imp.edges).toHaveLength(1);
    expect(imp.affectedObjects?.[0]?.objectType).toBe('Equipment');

    // 6. ValueTypes
    const vts = await client.listValueTypes();
    expect(vts[0]?.apiName).toBe('mfg_torque_nm');
    expect(vts[0]?.unitSymbol).toBe('N·m');
    expect(vts[0]?.dimension).toBe('TORQUE');
    expect(vts[0]?.polarity).toBe('TARGET_BAND');

    // 7. Action stagePlan forwards Idempotency-Key in BOTH body & header, and getRun works
    await client.action.stagePlan({
      planName: 'Plan Real',
      idempotencyKey: 'idem-plan-99',
      actions: [{ objectName: 'Equipment', actionName: 'dispatch', input: {} }],
    });
    const spReq = captured.find((c) => c.url.endsWith('/api/v1/actions/stage-plan'));
    expect(spReq?.headers['idempotency-key']).toBe('idem-plan-99');
    expect((spReq?.body as Record<string, unknown>)?.idempotencyKey).toBe('idem-plan-99');

    const runStatus = await client.action.getRun('run_77');
    expect(runStatus.runId).toBe('run_77');
    expect(runStatus.status).toBe('COMMITTED');
    expect(runStatus.success).toBe(true);
  });

  it('parses Plan A + Plan B pagination metadata (exact total, PK 0/1, null total cursor) and iterate() does not stop early when hasExactTotal=false', async () => {
    const requestedPages: Array<{ current?: number; size?: number }> = [];
    let mode: 'exact' | 'pk-hit' | 'pk-miss' | 'cursor-unknown' | 'legacy-neg1' | 'iterate-unknown' = 'exact';

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const text =
        typeof init?.body === 'string'
          ? init.body
          : input instanceof Request
            ? await input.clone().text()
            : '';
      const body = text ? (JSON.parse(text) as Record<string, any>) : {};

      if (mode === 'exact') {
        return jsonResp({
          code: 200,
          data: {
            records: [
              { equip_id: 'EQ-1', status: 'RUNNING' },
              { equip_id: 'EQ-2', status: 'FAULT' },
            ],
            page: {
              total: 5,
              current: 1,
              size: 2,
              nextCursor: null,
              hasMore: true,
              hasExactTotal: true,
            },
          },
        });
      }
      if (mode === 'pk-hit') {
        return jsonResp({
          code: 200,
          data: {
            records: [{ equip_id: 'EQ-1', status: 'RUNNING' }],
            page: {
              total: 1,
              current: 1,
              size: 1,
              nextCursor: null,
              hasMore: false,
              hasExactTotal: true,
            },
          },
        });
      }
      if (mode === 'pk-miss') {
        return jsonResp({
          code: 200,
          data: {
            records: [],
            page: {
              total: 0,
              current: 1,
              size: 1,
              nextCursor: null,
              hasMore: false,
              hasExactTotal: true,
            },
          },
        });
      }
      if (mode === 'cursor-unknown') {
        return jsonResp({
          code: 200,
          data: {
            records: [
              { equip_id: 'EQ-1', status: 'RUNNING' },
              { equip_id: 'EQ-2', status: 'FAULT' },
            ],
            page: {
              total: null,
              current: 1,
              size: 2,
              nextCursor: 'cur_2',
              hasMore: true,
              hasExactTotal: false,
            },
          },
        });
      }
      if (mode === 'legacy-neg1') {
        return jsonResp({
          code: 200,
          data: {
            records: [{ equip_id: 'EQ-1', status: 'RUNNING' }],
            page: { total: -1, current: 1, size: 1 },
          },
        });
      }

      // iterate-unknown: 2 pages where total is null and hasExactTotal is false
      const current = body.page?.current ?? 1;
      const size = body.page?.size ?? 2;
      requestedPages.push({ current, size });
      if (current === 1) {
        return jsonResp({
          code: 200,
          data: {
            records: [
              { equip_id: 'EQ-1', status: 'RUNNING' },
              { equip_id: 'EQ-2', status: 'RUNNING' },
            ],
            page: {
              total: null,
              current: 1,
              size: 2,
              nextCursor: 'cur_2',
              hasMore: true,
              hasExactTotal: false,
            },
          },
        });
      }
      return jsonResp({
        code: 200,
        data: {
          records: [
            { equip_id: 'EQ-3', status: 'RUNNING' },
            { equip_id: 'EQ-4', status: 'RUNNING' },
          ],
          page: {
            total: null,
            current: 2,
            size: 2,
            nextCursor: null,
            hasMore: false,
            hasExactTotal: false,
          },
        },
      });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFetch,
    }).registerObjectType({
      objectTypeName: 'Equipment',
      apiName: 'Equipment',
      primaryKeyPropertyApiName: 'equip_id',
    });

    // 1. Exact total
    mode = 'exact';
    const exactPage = await client.repository('Equipment').query().limit(2).execute();
    expect(exactPage.total).toBe(5);
    expect(exactPage.exactTotal).toBe(5);
    expect(exactPage.hasExactTotal).toBe(true);
    expect(exactPage.hasMore).toBe(true);
    expect(exactPage.nextCursor).toBeNull();

    // 2. PK hit (total=1) & miss (total=0)
    mode = 'pk-hit';
    const pkHit = await client.repository('Equipment').query().where('equip_id', 'eq', 'EQ-1').execute();
    expect(pkHit.total).toBe(1);
    expect(pkHit.exactTotal).toBe(1);
    expect(pkHit.hasExactTotal).toBe(true);
    expect(pkHit.hasMore).toBe(false);

    mode = 'pk-miss';
    const pkMiss = await client.repository('Equipment').query().where('equip_id', 'eq', 'EQ-404').execute();
    expect(pkMiss.total).toBe(0);
    expect(pkMiss.exactTotal).toBe(0);
    expect(pkMiss.hasExactTotal).toBe(true);
    expect(pkMiss.hasMore).toBe(false);

    // 3. Unknown total (cursor mid-stream): total falls back to data.length (never -1!)
    mode = 'cursor-unknown';
    const cursorPage = await client.repository('Equipment').query().limit(2).execute();
    expect(cursorPage.total).toBe(2);
    expect(cursorPage.exactTotal).toBeNull();
    expect(cursorPage.hasExactTotal).toBe(false);
    expect(cursorPage.hasMore).toBe(true);
    expect(cursorPage.nextCursor).toBe('cur_2');

    // 4. Legacy -1 sentinel is never exposed as total=-1
    mode = 'legacy-neg1';
    const negPage = await client.repository('Equipment').query().limit(1).execute();
    expect(negPage.total).toBe(1);
    expect(negPage.exactTotal).toBeNull();
    expect(negPage.hasExactTotal).toBe(false);

    // 5. iterate() does NOT stop after page 1 when hasExactTotal=false, and DOES stop on hasMore=false without fetching page 3
    mode = 'iterate-unknown';
    const streamedIds: string[] = [];
    for await (const obj of client.repository('Equipment').query().iterate(2)) {
      streamedIds.push(String(obj.primaryKey));
    }
    expect(streamedIds).toEqual(['EQ-1', 'EQ-2', 'EQ-3', 'EQ-4']);
    expect(requestedPages).toEqual([
      { current: 1, size: 2 },
      { current: 2, size: 2 },
    ]);
  });
});
