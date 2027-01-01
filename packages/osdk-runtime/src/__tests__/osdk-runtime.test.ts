import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OntologyClient } from '../client/OntologyClient.js';
import { RuntimeLinkNavigator } from '../link/RuntimeLinkNavigator.js';
import { RuntimeObject } from '../object/RuntimeObject.js';
import type {
  FilterOperator,
  GeoBboxFilter,
  GeoContainsPointFilter,
  GeoIntersectsFilter,
  GeoWithinDistanceFilter,
  TsAggCompareFilter,
  TsFilterWindow,
  TsMatchFilter,
} from '../types/index.js';
import { ObjectNotFoundError, OntologyRuntimeError } from '../utils/errors.js';
import { buildFilterSpec, toPageSpec } from '../utils/filter.js';

interface Employee extends Record<string, unknown> {
  id: string;
  name: string;
  department: string;
}

interface RecordedCall {
  method: string;
  url: string;
  path: string;
  headers: Record<string, string>;
  body: any;
}

function createFetchHarness(
  handler: (call: RecordedCall) => Response | Promise<Response>,
) {
  const calls: RecordedCall[] = [];
  const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const parsedUrl = new URL(url);
    const headers: Record<string, string> = {};
    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
    }
    let body: any = undefined;
    if (typeof init?.body === 'string' && init.body.length > 0) {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const call: RecordedCall = {
      method: (init?.method ?? 'GET').toUpperCase(),
      url,
      path: parsedUrl.pathname + parsedUrl.search,
      headers,
      body,
    };
    calls.push(call);
    return handler(call);
  }) as unknown as typeof fetch;
  return { calls, mockFetch };
}

function jsonOk(data: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ code: 200, data }), {
    status: 200,
    headers: { 'content-type': 'application/json', ...extraHeaders },
  });
}

function makeClient(
  fetchImpl?: typeof fetch,
  extra?: Partial<ConstructorParameters<typeof OntologyClient>[0]>,
): OntologyClient {
  return new OntologyClient({
    baseUrl: 'http://localhost:8080',
    authToken: 'token',
    retry: { maxRetries: 0 },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
    ...extra,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OntologyClient', () => {
  it('injects Authorization, workspaceId, tenantId, traceId, and traceparent headers on fetch requests', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({ records: [], page: { total: 0, current: 1, size: 10 } }),
    );
    const client = makeClient(mockFetch, {
      workspaceId: 'ws-42',
      tenantId: 'tenant-a',
      getTraceId: () => 'trace-abc',
      getTraceparent: () => '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    });

    await client.repository<Employee>('employee').query().execute();

    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers['authorization']).toBe('Bearer token');
    expect(calls[0]?.headers['x-workspace-id']).toBe('ws-42');
    expect(calls[0]?.headers['x-tenant-id']).toBe('tenant-a');
    expect(calls[0]?.headers['x-trace-id']).toBe('trace-abc');
    expect(calls[0]?.headers['traceparent']).toBe(
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
  });

  it('registers and retrieves schema types', () => {
    const client = makeClient();
    client
      .registerObjectType({
        objectTypeName: 'employee',
        apiName: 'Employee',
        primaryKeyPropertyApiName: 'id',
      })
      .registerActionType({
        actionApiName: 'promote',
        apiName: 'promote',
        objectTypeName: 'employee',
      });

    expect(client.getObjectType('employee')?.apiName).toBe('Employee');
    expect(client.getActionType('promote')?.objectTypeName).toBe('employee');
  });

  it('returns the same repository instance for an object type', () => {
    const client = makeClient();
    const a = client.repository<Employee>('employee');
    const b = client.repository<Employee>('employee');
    expect(a).toBe(b);
  });
});

describe('RuntimeRepository', () => {
  it('gets an object by primary key', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [{ id: '1', name: 'Alice' }],
        page: { total: 1, current: 1, size: 1 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const obj = await repo.get('1');

    expect(obj.primaryKey).toBe('1');
    expect(obj.get('name')).toBe('Alice');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.path).toBe('/api/v1/ontology/query');
    expect(calls[0]?.body.objectName).toBe('employee');
    expect(calls[0]?.body.primaryKeyValue).toBe('1');
  });

  it('throws ObjectNotFoundError when object is missing', async () => {
    const { mockFetch } = createFetchHarness(() =>
      jsonOk({ records: [], page: { total: 0, current: 1, size: 1 } }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await expect(repo.get('missing')).rejects.toBeInstanceOf(ObjectNotFoundError);
  });

  it('creates an object', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        snapshot: {
          employee: { id: '2', name: 'Bob' },
        },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const obj = await repo.create({ id: '2', name: 'Bob', department: 'HR' });

    expect(obj.primaryKey).toBe('2');
    expect(obj.get('name')).toBe('Bob');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.path).toBe('/api/v1/ontology/objects/employee');
  });

  it('updates an object', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        snapshot: {
          employee: { id: '1', name: 'Alice Updated' },
        },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const obj = await repo.update('1', { name: 'Alice Updated' });

    expect(obj.get('name')).toBe('Alice Updated');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('PUT');
    expect(calls[0]?.path).toBe('/api/v1/ontology/objects/employee/1');
  });

  it('deletes an object', async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe('http://localhost:8080/api/v1/ontology/objects/employee/1');
      expect(init?.method).toBe('DELETE');
      expect(init?.body).toBeUndefined();
      return jsonOk({ affectedRows: 1 });
    }) as unknown as typeof fetch;

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await repo.delete('1');
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it('finds many objects by primary keys', async () => {
    const { mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [
          { id: '1', name: 'Alice' },
          { id: '2', name: 'Bob' },
        ],
        page: { total: 2, current: 1, size: 2 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const page = await repo.findMany(['1', '2']);

    expect(page.data).toHaveLength(2);
    expect(page.total).toBe(2);
  });
});

describe('RuntimeQuery', () => {
  it('builds filters, sort and pagination', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [{ id: '1', name: 'Alice' }],
        page: { total: 1, current: 1, size: 10 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const page = await repo
      .query()
      .where('department', 'eq', 'Engineering')
      .orderBy('name', 'asc')
      .limit(10)
      .offset(0)
      .execute();

    expect(page.data).toHaveLength(1);
    const body = calls[0]!.body;
    expect(body.filters.conditions).toHaveLength(1);
    expect(body.filters.conditions[0]).toEqual({
      propertyApiName: 'department',
      operator: 'EQUALS',
      value: 'Engineering',
    });
    expect(body.sorts[0]).toEqual({ propertyApiName: 'name', direction: 'ASC' });
    expect(body.page).toEqual({ current: 1, size: 10 });
  });

  it('returns first result', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [{ id: '1', name: 'Alice' }],
        page: { total: 5, current: 1, size: 1 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const first = await repo.query().orderBy('name', 'asc').first();

    expect(first?.get('name')).toBe('Alice');
    expect(calls[0]!.body.page.size).toBe(1);
  });

  it('returns count', async () => {
    const { mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [],
        page: { total: 42, current: 1, size: 0 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const count = await repo.query().count();
    expect(count).toBe(42);
  });

  it('supports OR filter group', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [{ id: '1', name: 'Alice' }],
        page: { total: 1, current: 1, size: 10 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await repo
      .query()
      .filter({
        logicOperator: 'OR',
        conditions: [
          { field: 'department', operator: 'eq', value: 'Engineering' },
          { field: 'department', operator: 'eq', value: 'Sales' },
        ],
      })
      .execute();

    const body = calls[0]!.body;
    expect(body.filters.logicOperator).toBe('OR');
    expect(body.filters.conditions).toHaveLength(2);
  });

  it('supports nested filter groups', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [{ id: '1', name: 'Alice' }],
        page: { total: 1, current: 1, size: 10 },
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await repo
      .query()
      .filter({
        logicOperator: 'AND',
        conditions: [
          { field: 'department', operator: 'eq', value: 'Engineering' },
          {
            logicOperator: 'OR',
            conditions: [
              { field: 'salary', operator: 'gte', value: 100_000 },
              { field: 'name', operator: 'startsWith', value: 'A' },
            ],
          },
        ],
      })
      .execute();

    const body = calls[0]!.body;
    expect(body.filters.logicOperator).toBe('AND');
    expect(body.filters.conditions).toHaveLength(2);
    expect(body.filters.conditions[1].logicOperator).toBe('OR');
    expect(body.filters.conditions[1].conditions).toHaveLength(2);
  });

  it('maps contains/startsWith/endsWith directly to native backend operators and preserves CLS maskedProperties', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [{ id: '1', name: 'Alice Smith', phone: '***' }],
        page: { total: 1, current: 1, size: 10 },
        maskedProperties: { phone: 'MASK_PARTIAL' },
        warnings: ['partial_cache'],
        semantics: 'COMPLETE',
      }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    const page = await repo
      .query()
      .where('name', 'contains', 'Alice')
      .where('name', 'startsWith', 'A')
      .where('name', 'endsWith', 'e')
      .keyword('Smith')
      .timeRange({ preset: 'LAST_30_DAYS' })
      .execute();

    const body = calls[0]!.body;
    const conditions = body.filters.conditions;
    expect(conditions[0]).toEqual({
      propertyApiName: 'name',
      operator: 'CONTAINS',
      value: 'Alice',
    });
    expect(conditions[1]).toEqual({
      propertyApiName: 'name',
      operator: 'STARTS_WITH',
      value: 'A',
    });
    expect(conditions[2]).toEqual({
      propertyApiName: 'name',
      operator: 'ENDS_WITH',
      value: 'e',
    });
    expect(body.keyword).toBe('Smith');
    expect(body.timeRange).toEqual({ preset: 'LAST_30_DAYS' });
    expect(page.maskedProperties).toEqual({ phone: 'MASK_PARTIAL' });
    expect(page.warnings).toEqual(['partial_cache']);
    expect(page.semantics).toBe('COMPLETE');
  });
});

describe('RuntimeActionInvoker', () => {
  it('executes an action using semantic runByName endpoint', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        action_run_id: 'run-123',
        status: 'SUCCESS',
        result_json: { ok: true },
        trace_id: 'tr-1',
      }),
    );

    const client = makeClient(mockFetch).registerActionType({
      actionApiName: 'promote',
      apiName: 'promote',
      objectTypeName: 'employee',
    });

    const result = await client.action.execute('promote', { level: 2 }, {
      idempotencyKey: 'idem-001',
      purpose: 'quarterly_review',
      scenario: 'hr-sim',
    });

    expect(result.success).toBe(true);
    expect(result.staged).toBe(false);
    expect(result.status).toBe('SUCCESS');
    expect(result.runId).toBe('run-123');
    expect(result.traceId).toBe('tr-1');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.path).toBe('/api/v1/actions/objects/employee/actions/promote/run');
    expect(calls[0]?.body.idempotencyKey).toBe('idem-001');
    expect(calls[0]?.body.purpose).toBe('quarterly_review');
    expect(calls[0]?.body.scenario).toBe('hr-sim');
  });

  it('supports onObject, MULTI_INSTANCE onObjects, and GLOBAL objectTypeName', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({ action_run_id: 'run-456', status: 'COMMITTED' }),
    );

    const client = makeClient(mockFetch);
    const res1 = await client.action.execute(
      'archive',
      {},
      { onObject: { objectTypeName: 'employee', primaryKey: '1' } },
    );
    expect(res1.success).toBe(true);
    expect(res1.status).toBe('COMMITTED');
    expect(calls[0]?.body.primaryKeyValue).toBe('1');

    const res2 = await client.action.execute(
      'batch_archive',
      { reason: 'cleanup' },
      { onObjects: { objectTypeName: 'employee', primaryKeys: ['1', '2'] } },
    );
    expect(res2.success).toBe(true);
    expect(calls[1]?.body.primaryKeyValues).toEqual(['1', '2']);

    await client.action.execute('recalc_all', {}, { objectTypeName: 'employee' });
    expect(calls[2]?.path).toBe('/api/v1/actions/objects/employee/actions/recalc_all/run');
  });

  it('handles dryRun, validate, stage (STAGED), commit, and rollback accurately', async () => {
    const { calls, mockFetch } = createFetchHarness((call) => {
      if (call.path.endsWith('/validate')) {
        return jsonOk({ status: 'PENDING' });
      }
      if (call.path.endsWith('/dry-run')) {
        return jsonOk({
          action_run_id: 'dry-1',
          status: 'DRY_RUN',
          dry_run: true,
          dry_run_result: { affected_rows: 2, changes: [] },
          warnings: ['near_threshold'],
        });
      }
      if (call.path.endsWith('/stage')) {
        return jsonOk({
          action_run_id: 'run-staged-1',
          status: 'STAGED',
          stage_id: 'st-99',
          dry_run_result: { affected_rows: 1 },
        });
      }
      if (call.path.endsWith('/commit')) {
        return jsonOk({ action_run_id: 'run-staged-1', status: 'COMMITTED' });
      }
      if (call.path.endsWith('/rollback')) {
        return jsonOk({ action_run_id: 'run-staged-1', status: 'ROLLED_BACK' });
      }
      return jsonOk({});
    });

    const client = makeClient(mockFetch).registerActionType({
      actionApiName: 'adjust_stock',
      apiName: 'adjust_stock',
      objectTypeName: 'material',
    });

    const valRes = await client.action.validate('adjust_stock', { qty: 10 });
    expect(valRes.success).toBe(true);
    expect(valRes.staged).toBe(false);
    expect(valRes.status).toBe('PENDING');

    const dryRes = await client.action.dryRun('adjust_stock', { qty: 10 });
    expect(dryRes.success).toBe(true);
    expect(dryRes.status).toBe('DRY_RUN');
    expect(dryRes.dryRun).toBe(true);
    expect(dryRes.diffPreview).toEqual({ affected_rows: 2, changes: [] });
    expect(dryRes.warnings).toEqual(['near_threshold']);

    const stageRes = await client.action.stage('adjust_stock', { qty: 10 });
    expect(stageRes.staged).toBe(true);
    expect(stageRes.status).toBe('STAGED');
    expect(stageRes.stageId).toBe('st-99');
    expect(stageRes.diffPreview).toEqual({ affected_rows: 1 });

    const commitRes = await client.action.commit('run-staged-1');
    expect(commitRes.success).toBe(true);
    expect(commitRes.status).toBe('COMMITTED');

    const rbRes = await client.action.rollback('run-staged-1');
    expect(rbRes.status).toBe('ROLLED_BACK');
    expect(rbRes.success).toBe(false);

    expect(calls.map((c) => c.path)).toEqual([
      '/api/v1/actions/objects/material/actions/adjust_stock/validate',
      '/api/v1/actions/objects/material/actions/adjust_stock/dry-run',
      '/api/v1/actions/objects/material/actions/adjust_stock/stage',
      '/api/v1/actions/runs/run-staged-1/commit',
      '/api/v1/actions/runs/run-staged-1/rollback',
    ]);
  });

  it('checks run status and maps result_json / error_message', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        status: 'COMMITTED',
        result_json: { done: true },
        stage_id: 'st-1',
      }),
    );

    const result = await makeClient(mockFetch).action.getRunStatus('run-789');
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.path).toBe('/api/v1/actions/runs/run-789');
    expect(result.success).toBe(true);
    expect(result.status).toBe('COMMITTED');
    expect(result.runId).toBe('run-789');
    expect(result.data).toEqual({ done: true });
    expect(result.stageId).toBe('st-1');
  });
});

describe('RuntimeMetricInvoker', () => {
  it('passes metricApiName without operator for BASE metrics and reads rows from data.records or data.aggregations', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [
          { department: 'Engineering', paid_rev: 1500 },
          { department: 'Sales', paid_rev: 800 },
        ],
        maskedProperties: { cost: 'REDACTED' },
      }),
    );

    const client = makeClient(mockFetch).registerMetricType({
      metricApiName: 'paid_rev',
      apiName: 'paid_rev',
      objectTypeName: 'order',
      metricType: 'BASE',
    });

    const result = await client.metric.evaluate('paid_rev', {
      filters: [{ field: 'status', operator: 'eq', value: 'PAID' }],
      groupBy: ['department'],
      timeRange: { preset: 'THIS_MONTH' },
    });

    expect(result.value).toBe(1500);
    expect(result.rows).toHaveLength(2);
    expect(result.rows?.[1]).toEqual({ department: 'Sales', paid_rev: 800 });
    expect(result.maskedProperties).toEqual({ cost: 'REDACTED' });
    const body = calls[0]!.body;
    expect(body.aggregations[0]).toEqual({
      metricApiName: 'paid_rev',
      alias: 'paid_rev',
    });
    expect(body.aggregations[0].operator).toBeUndefined();
    expect(body.timeRange).toEqual({ preset: 'THIS_MONTH' });
  });

  it('routes DERIVED metrics through batchQuery MetricExecutionEngine with groupBy', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        results: {
          m: {
            rows: [
              { dept_id: 'D1', value: 0.4 },
              { dept_id: 'D2', value: 0.2 },
            ],
          },
        },
      }),
    );

    const client = makeClient(mockFetch).registerMetricType({
      metricApiName: 'gross_margin',
      apiName: 'gross_margin',
      objectTypeName: 'order',
      metricType: 'DERIVED',
    });

    const result = await client.metric.evaluate('gross_margin', {
      groupBy: ['dept_id'],
    });

    expect(result.value).toBe(0.4);
    expect(result.rows).toHaveLength(2);
    expect(result.rows?.[1]).toEqual({ dept_id: 'D2', value: 0.2, gross_margin: 0.2 });
    expect(calls[0]?.path).toBe('/api/v1/view-runtime/dashboard/query');
    expect(calls[0]?.body.metricQueries.m).toEqual({
      objectName: 'order',
      metricApiName: 'gross_margin',
      groupBy: ['dept_id'],
    });
  });

  it('supports evaluateProperty with extended operators like P90 and STDDEV', async () => {
    const { calls, mockFetch } = createFetchHarness(() =>
      jsonOk({
        aggregations: [{ p90_lead_time: 14.5 }],
      }),
    );

    const result = await makeClient(mockFetch).metric.evaluateProperty('order', 'lead_time', 'P90');
    expect(result.value).toBe(14.5);
    expect(calls[0]!.body.aggregations[0]).toEqual({
      propertyApiName: 'lead_time',
      operator: 'P90',
      alias: 'p90_lead_time',
    });
  });
});

describe('RuntimeLinkNavigator', () => {
  it('loads linked objects strictly from link key and ignores unrelated MEDIA_LIST arrays', async () => {
    const { calls, mockFetch } = createFetchHarness((call) => {
      if (call.path === '/api/v1/ontology/query') {
        return jsonOk({
          records: [
            {
              id: '1',
              attachments: [{ mediaId: 'm-1', filename: 'ecn.pdf' }],
              manager: [{ id: '10', name: 'Manager' }],
            },
          ],
          page: { total: 1, current: 1, size: 1 },
          maskedProperties: { phone: 'MASK' },
        });
      }
      return jsonOk({ affectedRows: 1 });
    });

    const client = makeClient(mockFetch).registerLinkType({
      linkName: 'manager',
      apiName: 'manager',
      sourceObjectName: 'employee',
      targetObjectName: 'employee',
    });

    const source = new RuntimeObject<Employee>(client, 'employee', '1', {
      name: 'Alice',
      department: 'Engineering',
    });

    const page = await source.navigate('manager').load();
    expect(page.data).toHaveLength(1);
    expect(page.data[0]?.get('name')).toBe('Manager');
    expect(page.maskedProperties).toEqual({ phone: 'MASK' });
    expect(calls[0]?.body.objectName).toBe('employee');
    expect(calls[0]?.body.primaryKeyValue).toBe('1');
    expect(calls[0]?.body.joins[0].linkName).toBe('manager');
    expect(calls[0]?.body.joins[0].alias).toBe('manager');

    await source.link('manager', '10');
    await source.unlink('manager', '10');
    expect(calls.slice(1).map((c) => ({ method: c.method, url: c.url, body: c.body }))).toEqual([
      {
        method: 'POST',
        url: 'http://localhost:8080/api/v1/ontology/objects/employee/1/links/manager',
        body: { targetPrimaryKey: '10' },
      },
      {
        method: 'DELETE',
        url: 'http://localhost:8080/api/v1/ontology/objects/employee/1/links/manager',
        body: { targetPrimaryKey: '10' },
      },
    ]);
  });
});

describe('Error propagation & toPageSpec', () => {
  it('propagates 403 error from RuntimeQuery.execute instead of returning empty', async () => {
    const { mockFetch } = createFetchHarness(
      () =>
        new Response(JSON.stringify({ code: 403, message: 'RLS denied' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await expect(repo.query().execute()).rejects.toThrow(OntologyRuntimeError);
    await expect(repo.query().execute()).rejects.toMatchObject({
      status: 403,
      code: 403,
    });
  });

  it('propagates 403 from RuntimeRepository.get instead of masking as ObjectNotFoundError', async () => {
    const { mockFetch } = createFetchHarness(
      () =>
        new Response(JSON.stringify({ message: 'Forbidden' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    try {
      await repo.get('1');
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(OntologyRuntimeError);
      expect(err).not.toBeInstanceOf(ObjectNotFoundError);
      expect((err as OntologyRuntimeError).status).toBe(403);
    }
  });

  it('throws on non-200 business envelope code in RuntimeRepository.create', async () => {
    const { mockFetch } = createFetchHarness(
      () =>
        new Response(JSON.stringify({ code: 403, message: 'Missing ontology.write' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await expect(repo.create({ id: '1' })).rejects.toThrow(OntologyRuntimeError);
  });

  it('throws on delete error', async () => {
    const { mockFetch } = createFetchHarness(
      () =>
        new Response(JSON.stringify({ code: 500, message: 'Internal error' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        }),
    );

    const repo = makeClient(mockFetch).repository<Employee>('employee');
    await expect(repo.delete('1')).rejects.toThrow(OntologyRuntimeError);
  });

  it('returns valid PageSpec for toPageSpec(0)', () => {
    expect(toPageSpec(0)).toEqual({ current: 1, size: 1, countTotal: true });
  });
});

describe('FilterOperator wire serialization (all 27 operators)', () => {
  it('maps all 27 FilterOperator values to exact backend FilterOperatorEnum names and omits undefined unary values', () => {
    const geoWithin: GeoWithinDistanceFilter = {
      centerLat: 31.2304,
      centerLon: 121.4737,
      radiusMeters: 500,
    };
    const geoBbox: GeoBboxFilter = [121.0, 31.0, 122.0, 32.0];
    const geoPoint: GeoContainsPointFilter = { pointLat: 31.23, pointLon: 121.47 };
    const geoIntersects: GeoIntersectsFilter = {
      type: 'Polygon',
      coordinates: [[[121, 31], [122, 31], [122, 32], [121, 31]]],
    };
    const tsWindow: TsFilterWindow = { last: '24h' };
    const tsAgg: TsAggCompareFilter = {
      agg: 'MAX',
      op: 'GT',
      threshold: 95,
      window: tsWindow,
    };
    const tsMatch: TsMatchFilter = {
      values: ['OVERHEAT', 'FAULT'],
      minCount: 2,
      window: tsWindow,
    };

    const cases: Array<{
      operator: FilterOperator;
      expectedBackend: string;
      value?: unknown;
      expectOmitValue?: boolean;
    }> = [
      { operator: 'eq', expectedBackend: 'EQUALS', value: 'A' },
      { operator: 'ne', expectedBackend: 'NOT_EQUALS', value: 'B' },
      { operator: 'gt', expectedBackend: 'GREATER_THAN', value: 10 },
      { operator: 'gte', expectedBackend: 'GREATER_OR_EQUALS', value: 10 },
      { operator: 'lt', expectedBackend: 'LESS_THAN', value: 20 },
      { operator: 'lte', expectedBackend: 'LESS_OR_EQUALS', value: 20 },
      { operator: 'in', expectedBackend: 'IN', value: ['A', 'B'] },
      { operator: 'nin', expectedBackend: 'NOT_IN', value: ['C'] },
      { operator: 'contains', expectedBackend: 'CONTAINS', value: 'foo' },
      { operator: 'startsWith', expectedBackend: 'STARTS_WITH', value: 'pre' },
      { operator: 'endsWith', expectedBackend: 'ENDS_WITH', value: 'suf' },
      { operator: 'isNull', expectedBackend: 'IS_NULL', expectOmitValue: true },
      { operator: 'isNotNull', expectedBackend: 'IS_NOT_NULL', expectOmitValue: true },
      { operator: 'like', expectedBackend: 'LIKE', value: 'EQ-%' },
      { operator: 'ilike', expectedBackend: 'ILIKE', value: 'eq-%' },
      { operator: 'isEmpty', expectedBackend: 'IS_EMPTY', expectOmitValue: true },
      { operator: 'isNotEmpty', expectedBackend: 'IS_NOT_EMPTY', expectOmitValue: true },
      { operator: 'geoWithinDistance', expectedBackend: 'GEO_WITHIN_DISTANCE', value: geoWithin },
      { operator: 'geoBbox', expectedBackend: 'GEO_BBOX', value: geoBbox },
      { operator: 'geoContainsPoint', expectedBackend: 'GEO_CONTAINS_POINT', value: geoPoint },
      { operator: 'geoIntersects', expectedBackend: 'GEO_INTERSECTS', value: geoIntersects },
      { operator: 'tsAggCompare', expectedBackend: 'TS_AGG_COMPARE', value: tsAgg },
      { operator: 'tsLatestEq', expectedBackend: 'TS_LATEST_EQ', value: { value: 42 } },
      { operator: 'tsAnyMatch', expectedBackend: 'TS_ANY_MATCH', value: tsMatch },
      { operator: 'tsMatchCount', expectedBackend: 'TS_MATCH_COUNT', value: tsMatch },
      { operator: 'tsHasData', expectedBackend: 'TS_HAS_DATA', value: tsWindow },
      { operator: 'tsNoData', expectedBackend: 'TS_NO_DATA', expectOmitValue: true },
    ];

    expect(cases).toHaveLength(27);
    expect(new Set(cases.map((c) => c.operator)).size).toBe(27);

    const spec = buildFilterSpec(
      cases.map((c, idx) => ({
        field: `field_${idx}`,
        operator: c.operator,
        ...(c.value !== undefined ? { value: c.value } : {}),
      })),
    );

    expect(spec?.logicOperator).toBe('AND');
    const serialized = (spec?.conditions ?? []) as Array<Record<string, unknown>>;
    expect(serialized).toHaveLength(27);

    cases.forEach((c, idx) => {
      const cond = serialized[idx]!;
      expect(cond.propertyApiName).toBe(`field_${idx}`);
      expect(cond.operator).toBe(c.expectedBackend);
      if (c.expectOmitValue) {
        expect('value' in cond).toBe(false);
        expect(cond).toStrictEqual({
          propertyApiName: `field_${idx}`,
          operator: c.expectedBackend,
        });
      } else {
        expect(cond.value).toEqual(c.value);
      }
    });
  });
});

describe('RuntimeLinkNavigator typed subclass wrapping', () => {
  interface WorkOrderProps extends Record<string, unknown> {
    wo_id: string;
    severity: 'LOW' | 'HIGH';
  }

  class WorkOrderObject extends RuntimeObject<WorkOrderProps> {
    get severity(): 'LOW' | 'HIGH' {
      return this.get('severity') as 'LOW' | 'HIGH';
    }

    isHighPriority(): boolean {
      return this.severity === 'HIGH';
    }
  }

  it('returns typed subclass instances from load(), toArray(), and first()', async () => {
    const { mockFetch } = createFetchHarness(() =>
      jsonOk({
        records: [
          {
            id: 'EQ-1',
            equipment_work_orders: [
              { wo_id: 'WO-101', severity: 'HIGH' },
              { wo_id: 'WO-102', severity: 'LOW' },
            ],
          },
        ],
        page: { total: 2, current: 1, size: 10 },
      }),
    );

    const client = makeClient(mockFetch)
      .registerObjectType({
        objectTypeName: 'tck_work_order',
        apiName: 'tck_work_order',
        primaryKeyPropertyApiName: 'wo_id',
      })
      .registerLinkType({
        linkName: 'equipment_work_orders',
        apiName: 'equipmentWorkOrders',
        sourceObjectName: 'tck_equipment',
        targetObjectName: 'tck_work_order',
      });

    const source = new RuntimeObject(client, 'tck_equipment', 'EQ-1', { id: 'EQ-1' });
    const nav = new RuntimeLinkNavigator<WorkOrderProps, WorkOrderObject>(
      client,
      source,
      'equipment_work_orders',
      (obj) => new WorkOrderObject(client, obj.objectTypeName, obj.primaryKey, obj.properties),
    );

    const page = await nav.load();
    expect(page.data).toHaveLength(2);
    expect(page.data[0]).toBeInstanceOf(WorkOrderObject);
    expect(page.data[0]?.primaryKey).toBe('WO-101');
    expect(page.data[0]?.isHighPriority()).toBe(true);

    const arr = await nav.toArray();
    expect(arr[1]).toBeInstanceOf(WorkOrderObject);
    expect(arr[1]?.severity).toBe('LOW');

    const first = await nav.first();
    expect(first).toBeInstanceOf(WorkOrderObject);
    expect(first?.isHighPriority()).toBe(true);
  });
});
