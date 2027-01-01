import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OntologyClient,
  OntologyRuntimeError,
  compileWhereClause,
  computeSchemaFingerprintFromRaw,
  isSafeToRetryRequest,
  type BooleanFilterOps,
  type DateFilterOps,
  type DecimalFilterOps,
  type EnumFilterOps,
  type GeoPointFilterOps,
  type GeoShapeFilterOps,
  type MediaFilterOps,
  type NumberFilterOps,
  type RuntimeErrorInfo,
  type RuntimeRequestInfo,
  type RuntimeResponseInfo,
  type StringFilterOps,
  type StructFilterOps,
  type TimeSeriesFilterOps,
  type WhereClause,
} from '../index.js';
import { buildFilterSpec } from '../utils/filter.js';

function jsonResponse(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ code: status >= 400 ? status : 200, data }), {
    status,
    headers: { 'content-type': 'application/json', 'x-trace-id': 'tr_dx_1', ...headers },
  });
}

function extractHeaders(raw: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (raw instanceof Headers) {
    raw.forEach((v, k) => {
      out[k.toLowerCase()] = v;
    });
  } else if (Array.isArray(raw)) {
    for (const [k, v] of raw) {
      out[k.toLowerCase()] = v;
    }
  } else {
    for (const [k, v] of Object.entries(raw)) {
      if (v !== undefined) out[k.toLowerCase()] = String(v);
    }
  }
  return out;
}

describe('TypedFilter ($where) compilation across all 27 operators', () => {
  interface EquipmentWhereFields {
    equipName?: StringFilterOps;
    status?: EnumFilterOps<'RUNNING' | 'IDLE' | 'FAULT'>;
    lineNo?: NumberFilterOps;
    unitCostCny?: DecimalFilterOps;
    isCritical?: BooleanFilterOps;
    commissionedDate?: DateFilterOps;
    tags?: { $contains?: string; $isEmpty?: boolean; $isNotEmpty?: boolean; $isNull?: boolean; $isNotNull?: boolean };
    specPayload?: StructFilterOps;
    locationPoint?: GeoPointFilterOps;
    safetyZone?: GeoShapeFilterOps;
    manualDoc?: MediaFilterOps;
    spindleTempTs?: TimeSeriesFilterOps;
  }

  const fieldMap = {
    equipName: 'equip_name',
    status: 'status',
    lineNo: 'line_no',
    unitCostCny: 'unit_cost_cny',
    isCritical: 'is_critical',
    commissionedDate: 'commissioned_date',
    tags: 'tags',
    specPayload: 'spec_payload',
    locationPoint: 'location_point',
    safetyZone: 'safety_zone',
    manualDoc: 'manual_doc',
    spindleTempTs: 'spindle_temp_ts',
  } as const;

  it('compiles all 27 operators, boolean inversions, Date normalization, nested $and/$or/$not, and camelCase -> wire mapping', () => {
    const dt = new Date('2026-01-15T00:00:00.000Z');
    const where: WhereClause<EquipmentWhereFields> = {
      equipName: {
        $eq: 'CNC-1',
        $ne: 'CNC-0',
        $in: ['CNC-1', 'CNC-2'],
        $notIn: ['CNC-9'],
        $contains: 'CNC',
        $like: 'CNC-%',
        $ilike: 'cnc-%',
        $startsWith: 'CNC',
        $endsWith: '1',
        $isNull: false,
        $isNotNull: true,
        $isEmpty: false,
        $isNotEmpty: true,
      },
      lineNo: { $gt: 1, $gte: 2, $lt: 10, $lte: 9 },
      unitCostCny: { $gte: '10000.50' },
      isCritical: { $eq: true },
      commissionedDate: { $gte: dt },
      tags: { $contains: 'robot' },
      specPayload: { $contains: { axis: 5 } },
      locationPoint: {
        $geoBbox: [120, 30, 122, 32],
        $geoWithinDistance: { centerLat: 31.2, centerLon: 121.5, radiusMeters: 500 },
        $geoIntersects: { type: 'Polygon', coordinates: [[[120, 30], [121, 30], [121, 31], [120, 30]]] },
      },
      safetyZone: {
        $geoContainsPoint: { pointLat: 31.2, pointLon: 121.5 },
      },
      manualDoc: { $isNull: true, $isEmpty: true },
      spindleTempTs: {
        $tsHasData: { last: '24h' },
        $tsNoData: true,
        $tsAggCompare: { agg: 'MAX', op: 'GT', threshold: 95, window: { last: '1h' } },
        $tsLatestEq: 88.5,
        $tsAnyMatch: { values: ['ALARM'], window: { last: '24h' } },
        $tsMatchCount: { value: 'ALARM', minCount: 3 },
      },
      $or: [
        { status: { $eq: 'RUNNING' }, lineNo: { $gte: 3 } },
        { status: { $eq: 'FAULT' } },
      ],
      $and: [
        { isCritical: { $ne: false } },
      ],
      $not: {
        equipName: { $startsWith: 'LEGACY' },
      },
    };

    const compiled = compileWhereClause(where, fieldMap);
    const spec = buildFilterSpec(compiled);
    expect(spec?.logicOperator).toBe('AND');

    const conditions = (spec?.conditions ?? []) as Array<Record<string, unknown>>;
    const byOp = new Map<string, Record<string, unknown>>();
    for (const c of conditions) {
      if (typeof c.operator === 'string') {
        byOp.set(`${String(c.propertyApiName)}:${c.operator}`, c);
      }
    }

    expect(byOp.get('equip_name:EQUALS')?.value).toBe('CNC-1');
    expect(byOp.get('equip_name:NOT_EQUALS')?.value).toBe('CNC-0');
    expect(byOp.get('equip_name:IN')?.value).toEqual(['CNC-1', 'CNC-2']);
    expect(byOp.get('equip_name:NOT_IN')?.value).toEqual(['CNC-9']);
    expect(byOp.get('equip_name:CONTAINS')?.value).toBe('CNC');
    expect(byOp.get('equip_name:LIKE')?.value).toBe('CNC-%');
    expect(byOp.get('equip_name:ILIKE')?.value).toBe('cnc-%');
    expect(byOp.get('equip_name:STARTS_WITH')?.value).toBe('CNC');
    expect(byOp.get('equip_name:ENDS_WITH')?.value).toBe('1');
    expect(byOp.get('equip_name:IS_NOT_NULL')).toEqual({ propertyApiName: 'equip_name', operator: 'IS_NOT_NULL' });
    expect(byOp.get('equip_name:IS_NOT_EMPTY')).toEqual({ propertyApiName: 'equip_name', operator: 'IS_NOT_EMPTY' });
    expect(byOp.get('manual_doc:IS_NULL')).toEqual({ propertyApiName: 'manual_doc', operator: 'IS_NULL' });
    expect(byOp.get('manual_doc:IS_EMPTY')).toEqual({ propertyApiName: 'manual_doc', operator: 'IS_EMPTY' });
    expect(byOp.get('line_no:GREATER_THAN')?.value).toBe(1);
    expect(byOp.get('line_no:GREATER_OR_EQUALS')?.value).toBe(2);
    expect(byOp.get('line_no:LESS_THAN')?.value).toBe(10);
    expect(byOp.get('line_no:LESS_OR_EQUALS')?.value).toBe(9);
    expect(byOp.get('unit_cost_cny:GREATER_OR_EQUALS')?.value).toBe('10000.50');
    expect(byOp.get('commissioned_date:GREATER_OR_EQUALS')?.value).toBe('2026-01-15T00:00:00.000Z');
    expect(byOp.get('location_point:GEO_BBOX')?.value).toEqual([120, 30, 122, 32]);
    expect(byOp.get('location_point:GEO_WITHIN_DISTANCE')?.value).toEqual({
      centerLat: 31.2,
      centerLon: 121.5,
      radiusMeters: 500,
    });
    expect(byOp.get('safety_zone:GEO_CONTAINS_POINT')?.value).toEqual({ pointLat: 31.2, pointLon: 121.5 });
    expect(byOp.get('spindle_temp_ts:TS_HAS_DATA')?.value).toEqual({ last: '24h' });
    expect(byOp.get('spindle_temp_ts:TS_NO_DATA')).toEqual({
      propertyApiName: 'spindle_temp_ts',
      operator: 'TS_NO_DATA',
    });
    expect(byOp.get('spindle_temp_ts:TS_AGG_COMPARE')?.value).toEqual({
      agg: 'MAX',
      op: 'GT',
      threshold: 95,
      window: { last: '1h' },
    });
    expect(byOp.get('spindle_temp_ts:TS_LATEST_EQ')?.value).toEqual({ value: 88.5 });
    expect(byOp.get('spindle_temp_ts:TS_ANY_MATCH')?.value).toEqual({
      values: ['ALARM'],
      window: { last: '24h' },
    });
    expect(byOp.get('spindle_temp_ts:TS_MATCH_COUNT')?.value).toEqual({
      value: 'ALARM',
      minCount: 3,
    });

    // Nested $or wraps multi-field branch in AND
    const orGroup = conditions.find((c) => c.logicOperator === 'OR') as {
      logicOperator: string;
      conditions: Array<Record<string, unknown>>;
    };
    expect(orGroup).toBeDefined();
    expect(orGroup.conditions).toHaveLength(2);
    expect(orGroup.conditions[0]).toEqual({
      logicOperator: 'AND',
      conditions: [
        { propertyApiName: 'status', operator: 'EQUALS', value: 'RUNNING' },
        { propertyApiName: 'line_no', operator: 'GREATER_OR_EQUALS', value: 3 },
      ],
    });
    expect(orGroup.conditions[1]).toEqual({
      propertyApiName: 'status',
      operator: 'EQUALS',
      value: 'FAULT',
    });

    // $not group
    const notGroup = conditions.find((c) => c.logicOperator === 'NOT') as {
      logicOperator: string;
      conditions: Array<Record<string, unknown>>;
    };
    expect(notGroup).toEqual({
      logicOperator: 'NOT',
      conditions: [{ propertyApiName: 'equip_name', operator: 'STARTS_WITH', value: 'LEGACY' }],
    });
  });

  it('rejects unknown filter operators at runtime', () => {
    expect(() =>
      compileWhereClause({ name: { $unknownOp: 'x' } } as unknown as WhereClause),
    ).toThrow(OntologyRuntimeError);
  });
});

describe('RuntimeQuery.where($where), iterate(), and searchAround()', () => {
  it('streams multi-page results lazily via iterate() and stops fetching on early break', async () => {
    const allRecords = [
      { id: 'EQ-1', status: 'RUNNING' },
      { id: 'EQ-2', status: 'RUNNING' },
      { id: 'EQ-3', status: 'RUNNING' },
      { id: 'EQ-4', status: 'RUNNING' },
      { id: 'EQ-5', status: 'RUNNING' },
    ];
    const requestedPages: Array<{ current?: number; size?: number; filters?: unknown }> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const text =
        typeof init?.body === 'string'
          ? init.body
          : input instanceof Request
            ? await input.clone().text()
            : '';
      const body = text ? JSON.parse(text) : {};
      requestedPages.push({ current: body.page?.current, size: body.page?.size, filters: body.filters });
      const current = body.page?.current ?? 1;
      const size = body.page?.size ?? 20;
      const start = (current - 1) * size;
      const slice = allRecords.slice(start, start + size);
      return jsonResponse({
        records: slice,
        page: { total: allRecords.length, current, size },
      });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFetch,
    });

    const collected: string[] = [];
    for await (const obj of client
      .repository<{ id: string; status: string }>('Equipment')
      .query()
      .where({ status: { $eq: 'RUNNING' } })
      .iterate(2)) {
      collected.push(String(obj.primaryKey));
    }

    expect(collected).toEqual(['EQ-1', 'EQ-2', 'EQ-3', 'EQ-4', 'EQ-5']);
    expect(requestedPages).toHaveLength(3);
    expect(requestedPages.map((p) => ({ current: p.current, size: p.size }))).toEqual([
      { current: 1, size: 2 },
      { current: 2, size: 2 },
      { current: 3, size: 2 },
    ]);

    // Early break only fetches page 1
    requestedPages.length = 0;
    const partial: string[] = [];
    for await (const obj of client.repository('Equipment').query().iterate(2)) {
      partial.push(String(obj.primaryKey));
      if (partial.length === 2) break;
    }
    expect(partial).toEqual(['EQ-1', 'EQ-2']);
    expect(requestedPages).toHaveLength(1);
  });

  it('supports searchAround() with deduplicated target PKs and zero-match short-circuit', async () => {
    const queryBodies: Array<Record<string, unknown>> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const text =
        typeof init?.body === 'string'
          ? init.body
          : input instanceof Request
            ? await input.clone().text()
            : '';
      const body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      queryBodies.push(body);

      if (body.objectName === 'tck_equipment' && Array.isArray(body.joins)) {
        const filtersJson = JSON.stringify(body.filters ?? {});
        if (filtersJson.includes('NO_MATCH')) {
          return jsonResponse({
            records: [{ equip_id: 'EQ-99', equipment_work_orders: [] }],
            page: { total: 1, current: 1, size: 10 },
          });
        }
        return jsonResponse({
          records: [
            { equip_id: 'EQ-1', equipment_work_orders: [{ wo_id: 'WO-1' }, { wo_id: 'WO-2' }] },
            { equip_id: 'EQ-2', equipment_work_orders: [{ wo_id: 'WO-2' }, { wo_id: 'WO-3' }] },
          ],
          page: { total: 2, current: 1, size: 10 },
        });
      }

      if (body.objectName === 'tck_work_order') {
        return jsonResponse({
          records: [
            { wo_id: 'WO-1', severity: 'HIGH' },
            { wo_id: 'WO-2', severity: 'CRITICAL' },
          ],
          page: { total: 2, current: 1, size: 10 },
        });
      }

      return jsonResponse({ records: [], page: { total: 0, current: 1, size: 10 } });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFetch,
    })
      .registerObjectType({ objectTypeName: 'tck_equipment', apiName: 'tck_equipment', primaryKeyPropertyApiName: 'equip_id' })
      .registerObjectType({ objectTypeName: 'tck_work_order', apiName: 'tck_work_order', primaryKeyPropertyApiName: 'wo_id' })
      .registerLinkType({
        linkName: 'equipment_work_orders',
        apiName: 'equipmentWorkOrders',
        sourceObjectName: 'tck_equipment',
        targetObjectName: 'tck_work_order',
      });

    // 1. Matching searchAround -> deduplicates WO-2 and scopes target query with IN ['WO-1', 'WO-2', 'WO-3']
    const woQuery = await client
      .repository('tck_equipment')
      .query()
      .where({ status: { $eq: 'FAULT' } })
      .searchAround('equipment_work_orders', 'tck_work_order', 'wo_id');

    const wos = await woQuery.where({ severity: { $in: ['HIGH', 'CRITICAL'] } }).toArray();
    expect(wos.map((w) => w.primaryKey)).toEqual(['WO-1', 'WO-2']);
    expect(queryBodies).toHaveLength(2);
    expect(queryBodies[0]?.joins).toEqual([
      {
        linkName: 'equipment_work_orders',
        alias: 'equipment_work_orders',
        projection: { propertyApiNames: ['wo_id'] },
      },
    ]);
    expect(queryBodies[1]?.objectName).toBe('tck_work_order');
    const targetConds = ((queryBodies[1]?.filters as { conditions?: Array<Record<string, unknown>> })?.conditions ?? []);
    expect(targetConds[0]).toEqual({
      propertyApiName: 'wo_id',
      operator: 'IN',
      value: ['WO-1', 'WO-2', 'WO-3'],
    });

    // 2. Zero-match short-circuit: no extra HTTP request issued by execute/toArray/first/count/iterate!
    queryBodies.length = 0;
    const emptyWoQuery = await client
      .repository('tck_equipment')
      .query()
      .where({ status: { $eq: 'NO_MATCH' } })
      .searchAround('equipment_work_orders', 'tck_work_order', 'wo_id');
    expect(queryBodies).toHaveLength(1);

    const execRes = await emptyWoQuery.execute();
    expect(execRes.data).toEqual([]);
    expect(execRes.total).toBe(0);
    expect(execRes.semantics).toBe('EMPTY');
    expect(await emptyWoQuery.toArray()).toEqual([]);
    expect(await emptyWoQuery.first()).toBeUndefined();
    expect(await emptyWoQuery.count()).toBe(0);
    const iterated: unknown[] = [];
    for await (const item of emptyWoQuery.iterate(50)) {
      iterated.push(item);
    }
    expect(iterated).toEqual([]);
    // Still only the 1 initial joins call!
    expect(queryBodies).toHaveLength(1);
  });
});

describe('RuntimeFunctionClient envelope auto-unwrap, executeRaw, executeOnObject, executeOnObjectAsync', () => {
  it('auto-unwraps execution envelopes while preserving direct payloads and executeRaw()', async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });

      if (url.endsWith('/functions/wrapped_output_fn/execute')) {
        return jsonResponse({
          runId: 'run-out-1',
          status: 'SUCCEEDED',
          output: { riskScore: 91, level: 'HIGH' },
        });
      }
      if (url.endsWith('/functions/wrapped_resultjson_fn/execute')) {
        return jsonResponse({
          id: 'run-rj-2',
          status: 'SUCCEEDED',
          output: null,
          resultJson: { riskScore: 42, level: 'LOW' },
        });
      }
      if (url.endsWith('/functions/plain_fn/execute')) {
        return jsonResponse({ id: 'EQ-1', status: 'RUNNING' });
      }
      if (url.endsWith('/ontology/objects/tck_equipment/instances/EQ-1/functions/calc_equipment_risk_score:execute')) {
        return jsonResponse({
          runId: 'run-obj-3',
          status: 'SUCCEEDED',
          output: { riskScore: 88, level: 'HIGH' },
        });
      }
      if (url.endsWith('/ontology/objects/tck_equipment/instances/EQ-1/functions/calc_equipment_risk_score:execute-async')) {
        return jsonResponse({
          id: 'run-obj-async-4',
          apiName: 'calc_equipment_risk_score',
          status: 'RUNNING',
        });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-fn',
      fetch: mockFetch,
    });

    const r1 = await client.functions.execute<{ riskScore: number; level: string }>('wrapped_output_fn', { x: 1 });
    expect(r1.result).toEqual({ riskScore: 91, level: 'HIGH' });
    expect(r1.runId).toBe('run-out-1');
    expect(r1.status).toBe('SUCCEEDED');
    expect(r1.traceId).toBe('tr_dx_1');

    const r2 = await client.functions.execute<{ riskScore: number; level: string }>('wrapped_resultjson_fn');
    expect(r2.result).toEqual({ riskScore: 42, level: 'LOW' });
    expect(r2.runId).toBe('run-rj-2');
    expect(r2.status).toBe('SUCCEEDED');

    // Domain object with id + status but no output/resultJson is NOT unwrapped
    const plain = await client.functions.execute<{ id: string; status: string }>('plain_fn');
    expect(plain.result).toEqual({ id: 'EQ-1', status: 'RUNNING' });
    expect(plain.runId).toBeUndefined();

    // executeRaw preserves the envelope verbatim
    const raw = await client.functions.executeRaw<{ runId: string; status: string; output: { riskScore: number } }>(
      'wrapped_output_fn',
      { x: 1 },
    );
    expect(raw.result).toEqual({
      runId: 'run-out-1',
      status: 'SUCCEEDED',
      output: { riskScore: 91, level: 'HIGH' },
    });

    // executeOnObject calls canonical object-scoped endpoint and unwraps envelope
    const onObj = await client.functions.executeOnObject<{ riskScore: number; level: string }>(
      'tck_equipment',
      'EQ-1',
      'calc_equipment_risk_score',
      { windowHours: 24 },
    );
    expect(onObj.result).toEqual({ riskScore: 88, level: 'HIGH' });
    expect(onObj.runId).toBe('run-obj-3');

    // executeOnObjectAsync calls :execute-async
    const handle = await client.functions.executeOnObjectAsync(
      'tck_equipment',
      'EQ-1',
      'calc_equipment_risk_score',
      { windowHours: 24 },
    );
    expect(handle.id).toBe('run-obj-async-4');
    expect(handle.status).toBe('RUNNING');
    expect(calls[4]?.body).toEqual({ windowHours: 24 });
    expect(calls[5]?.body).toEqual({ windowHours: 24 });
  });
});

describe('Safe Auto-Retry, RuntimeObserver hooks, and W3C traceparent', () => {
  it('classifies safe vs unsafe retryable requests accurately', () => {
    expect(isSafeToRetryRequest('GET', '/api/v1/ontology/value-types', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/ontology/query', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/ontology/objects/eq/timeseries/temp:query', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/ontology/decision-models/m:evaluate', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/ontology/explain', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/dashboard/query', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/reasoning/slices', {})).toBe(true);
    expect(isSafeToRetryRequest('POST', '/api/v1/ontology/objects/eq', {})).toBe(false);
    expect(isSafeToRetryRequest('POST', '/api/v1/functions/fn/execute', {})).toBe(false);
    expect(isSafeToRetryRequest('DELETE', '/api/v1/ontology/objects/eq/1', {})).toBe(false);
    expect(isSafeToRetryRequest('POST', '/api/v1/ontology/objects/eq', { 'Idempotency-Key': 'idem-1' })).toBe(true);
    expect(isSafeToRetryRequest('DELETE', '/api/v1/ontology/objects/eq/1', { 'idempotency-key': 'idem-2' })).toBe(true);
  });

  it('retries 429 (with Retry-After: 0) on safe GET/read-only POST and Idempotency-Key POST, does NOT retry unsafe POST, and invokes observer + traceparent', async () => {
    const reqLogs: RuntimeRequestInfo[] = [];
    const resLogs: RuntimeResponseInfo[] = [];
    const errLogs: RuntimeErrorInfo[] = [];
    const seenTraceparents: Array<string | undefined> = [];

    let getAttempts = 0;
    let unsafePostAttempts = 0;
    let idemPostAttempts = 0;

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = extractHeaders(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      seenTraceparents.push(headers['traceparent']);

      if (url.endsWith('/api/v1/ontology/value-types')) {
        getAttempts += 1;
        if (getAttempts === 1) {
          return new Response(JSON.stringify({ code: 429, message: 'Rate limited' }), {
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '0' },
          });
        }
        return jsonResponse([{ apiName: 'sys.percent_0_100' }]);
      }

      if (url.endsWith('/api/v1/functions/side_effect_fn/execute')) {
        if (headers['idempotency-key']) {
          idemPostAttempts += 1;
          if (idemPostAttempts === 1) {
            return new Response(JSON.stringify({ code: 503, message: 'Transient outage' }), {
              status: 503,
              headers: { 'content-type': 'application/json', 'retry-after': '0' },
            });
          }
          return jsonResponse({ ok: true });
        }
        unsafePostAttempts += 1;
        return new Response(JSON.stringify({ code: 429, message: 'Rate limited' }), {
          status: 429,
          headers: { 'content-type': 'application/json', 'retry-after': '0' },
        });
      }

      return jsonResponse({});
    }) as typeof fetch;

    const tp = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      getTraceparent: () => tp,
      retry: { maxRetries: 2, baseDelayMs: 1, maxDelayMs: 50, jitter: false },
      observer: {
        onRequest: (info) => reqLogs.push(info),
        onResponse: (info) => resLogs.push(info),
        onError: (info) => errLogs.push(info),
      },
      fetch: mockFetch,
    });

    // 1. Safe GET retries on 429 and succeeds
    const vts = await client.listValueTypes();
    expect(vts).toHaveLength(1);
    expect(getAttempts).toBe(2);
    expect(reqLogs.map((r) => r.attempt)).toEqual([0, 1]);
    expect(errLogs).toHaveLength(1);
    expect(errLogs[0]).toMatchObject({ status: 429, attempt: 0, willRetry: true });
    expect(resLogs).toHaveLength(1);
    expect(resLogs[0]).toMatchObject({ status: 200, attempt: 1, retried: true, traceId: 'tr_dx_1' });

    // 2. Unsafe POST without Idempotency-Key does NOT retry on 429
    reqLogs.length = 0;
    resLogs.length = 0;
    errLogs.length = 0;
    await expect(client.functions.execute('side_effect_fn', { x: 1 })).rejects.toThrow(
      OntologyRuntimeError,
    );
    expect(unsafePostAttempts).toBe(1);
    expect(reqLogs).toHaveLength(1);
    expect(errLogs).toHaveLength(1);
    expect(errLogs[0]).toMatchObject({ status: 429, attempt: 0, willRetry: false });

    // 3. POST with Idempotency-Key DOES retry on 503 and succeeds
    reqLogs.length = 0;
    resLogs.length = 0;
    errLogs.length = 0;
    const idemRes = await client.functions.execute(
      'side_effect_fn',
      { x: 1 },
      { headers: { 'Idempotency-Key': 'idem-fn-1' } },
    );
    expect(idemRes.result).toEqual({ ok: true });
    expect(idemPostAttempts).toBe(2);
    expect(resLogs[0]?.retried).toBe(true);
    expect(seenTraceparents.every((h) => h === tp)).toBe(true);
  });
});

describe('OntologyClient.fromEnv() and verifySchema()', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'LOAMBASE_BASE_URL',
    'LOAMBASE_WORKSPACE_ID',
    'LOAMBASE_TENANT_ID',
    'LOAMBASE_TOKEN',
    'LOAMBASE_CLIENT_ID',
    'LOAMBASE_CLIENT_SECRET',
    'LOAMBASE_TOKEN_URL',
  ];

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
    vi.restoreAllMocks();
  });

  it('constructs client from LOAMBASE_* env vars with static bearer token or OAuth2 Service Principal', async () => {
    expect(() => OntologyClient.fromEnv()).toThrow(OntologyRuntimeError);

    // 1. Static token mode
    process.env.LOAMBASE_BASE_URL = 'http://env.loambase.local';
    process.env.LOAMBASE_WORKSPACE_ID = 'ws_env';
    process.env.LOAMBASE_TENANT_ID = 'tenant_env';
    process.env.LOAMBASE_TOKEN = 'env-bearer-tok';

    const seenHeaders: Array<Record<string, string>> = [];
    const mockFetch1 = (async (_input: string | URL | Request, init?: RequestInit) => {
      seenHeaders.push(extractHeaders(init?.headers));
      return jsonResponse([]);
    }) as typeof fetch;

    const c1 = OntologyClient.fromEnv({ fetch: mockFetch1 });
    await c1.listValueTypes();
    expect(seenHeaders[0]).toMatchObject({
      authorization: 'Bearer env-bearer-tok',
      'x-workspace-id': 'ws_env',
      'x-tenant-id': 'tenant_env',
    });

    // 2. Service Principal mode when LOAMBASE_CLIENT_ID & LOAMBASE_CLIENT_SECRET exist
    process.env.LOAMBASE_CLIENT_ID = 'sp-id-1';
    process.env.LOAMBASE_CLIENT_SECRET = 'sp-sec-1';
    const seenUrls: string[] = [];
    const mockFetch2 = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      seenUrls.push(url);
      if (url === 'http://env.loambase.local/api/v1/iam/oauth/token') {
        const headers = extractHeaders(init?.headers);
        expect(headers['content-type']).toContain('application/x-www-form-urlencoded');
        expect(headers['x-tenant-id']).toBe('tenant_env');
        return new Response(
          JSON.stringify({ access_token: 'sp-access-tok', expires_in: 600 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      const headers = extractHeaders(init?.headers);
      expect(headers.authorization).toBe('Bearer sp-access-tok');
      return jsonResponse([]);
    }) as typeof fetch;

    const c2 = OntologyClient.fromEnv({ fetch: mockFetch2 });
    await c2.listValueTypes();
    expect(seenUrls).toEqual([
      'http://env.loambase.local/api/v1/iam/oauth/token',
      'http://env.loambase.local/api/v1/ontology/value-types',
    ]);
  });

  it('computes identical 12-char SHA-256 fingerprint as node:crypto and detects live schema match vs drift in verifySchema()', async () => {
    const tckCandidates = [
      resolve(process.cwd(), '../../../tck/fixtures/schema.json'),
      resolve(process.cwd(), '../../tck/fixtures/schema.json'),
      resolve(process.cwd(), 'tck/fixtures/schema.json'),
    ];
    const tckPath = tckCandidates.find((p) => existsSync(p)) ?? tckCandidates[0]!;
    const rawTck = JSON.parse(readFileSync(tckPath, 'utf-8')) as {
      objectTypes: Array<Record<string, unknown>>;
      functions: Array<Record<string, unknown>>;
    };

    const fp = computeSchemaFingerprintFromRaw(rawTck);
    expect(fp).toMatch(/^[0-9a-f]{12}$/);

    // Verify pure-JS SHA-256 matches node:crypto on the canonical JSON directly
    const canonicalCheck = computeSchemaFingerprintFromRaw({
      objectTypes: [{ name: 'Demo', primaryKeyProperty: 'id', properties: [{ propertyApiName: 'id', dataType: 'STRING' }] }],
      functions: [{ apiName: 'fn1', scopeType: 'GLOBAL' }],
    });
    const expectedNodeSha = createHash('sha256')
      .update(
        JSON.stringify({
          objects: [{ name: 'Demo', pk: 'id', props: ['id:STRING::rw'], links: [], metrics: [], actions: [] }],
          functions: ['fn1:GLOBAL:'],
        }),
      )
      .digest('hex')
      .slice(0, 12);
    expect(canonicalCheck).toBe(expectedNodeSha);

    // verifySchema against live endpoints
    let drifted = false;
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/v1/ontology/object-types/schemas')) {
        if (!drifted) {
          return jsonResponse(rawTck.objectTypes);
        }
        return jsonResponse([
          ...rawTck.objectTypes,
          { name: 'tck_extra_object', primaryKeyProperty: 'id', properties: [] },
        ]);
      }
      if (url.includes('/api/v1/ontology/functions')) {
        return jsonResponse({ records: rawTck.functions, total: rawTck.functions.length });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      fetch: mockFetch,
    });

    const okRes = await client.verifySchema(fp);
    expect(okRes).toEqual({
      matches: true,
      expectedFingerprint: fp,
      liveFingerprint: fp,
      objectCount: rawTck.objectTypes.length,
      functionCount: rawTck.functions.length,
    });

    drifted = true;
    const driftRes = await client.verifySchema(fp);
    expect(driftRes.matches).toBe(false);
    expect(driftRes.expectedFingerprint).toBe(fp);
    expect(driftRes.liveFingerprint).not.toBe(fp);
    expect(driftRes.objectCount).toBe(rawTck.objectTypes.length + 1);
  });
});
