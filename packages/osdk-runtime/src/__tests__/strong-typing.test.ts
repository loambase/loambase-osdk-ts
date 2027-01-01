import { describe, expect, expectTypeOf, it, vi, beforeEach } from 'vitest';
import {
  OntologyClient,
  RuntimeLinkNavigator,
  RuntimeObject,
  type ActionResult,
  type FacetQueryResult,
  type GeoViewResult,
  type MediaAssetInfo,
  type PageResult,
  type ReasoningAttributionResult,
  type WorkflowInstance,
  type WorkflowTask,
  type WorkflowTaskCompletion,
} from '../index.js';

/** Plain TS interface WITHOUT `[key: string]: unknown` index signature */
interface Equipment {
  equipmentId: string;
  lineCode: string;
  status: 'RUNNING' | 'STOPPED' | 'MAINTENANCE';
  temperature: number;
}

interface DispatchMaintenanceInput {
  equipmentId: string;
  priority: 'HIGH' | 'LOW';
  budgetAmount: string;
}

interface DispatchMaintenanceResult {
  ticketId: string;
  dispatched: boolean;
}

interface RiskScoreInput {
  equipmentId: string;
  windowHours: number;
}

interface RiskScoreOutput {
  riskScore: number;
  estimatedLoss: string;
  level: 'LOW' | 'HIGH';
}

function jsonResponse(data: unknown) {
  return new Response(JSON.stringify({ code: 200, data }), {
    status: 200,
    headers: { 'content-type': 'application/json', 'x-trace-id': 'tr_strong_1' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('@loambase/osdk-runtime strong typing', () => {
  it('supports typed where/orderBy on interfaces without index signatures plus dynamic string fallback', async () => {
    const capturedBodies: Array<{ filters: { conditions: unknown[] }; sorts: unknown[] }> = [];
    const mockFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      if (typeof init?.body === 'string') {
        capturedBodies.push(JSON.parse(init.body));
      }
      return jsonResponse({
        records: [
          {
            equipmentId: 'EQ-300',
            lineCode: 'L6',
            status: 'RUNNING',
            temperature: 88.5,
          },
        ],
        page: { total: 1, current: 1, size: 10 },
      });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://localhost:8080',
      authToken: 'tok',
      fetch: mockFetch,
    }).registerObjectType({
      objectTypeName: 'Equipment',
      apiName: 'Equipment',
      primaryKeyPropertyApiName: 'equipmentId',
    });

    const page = await client
      .repository<Equipment>('Equipment')
      .query()
      .where('status', 'eq', 'RUNNING')
      .where('status', 'in', ['RUNNING', 'MAINTENANCE'] as const)
      .where('temperature', 'gte', 80)
      .where('dynamic_extra_field', 'isNotNull')
      .orderBy('temperature', 'desc')
      .orderBy('dynamic_sort_field', 'asc')
      .execute();

    expect(page.data).toHaveLength(1);
    const first = page.data[0]!;
    const status = first.get('status');
    const temp = first.get('temperature');
    expectTypeOf(status).toEqualTypeOf<'RUNNING' | 'STOPPED' | 'MAINTENANCE' | undefined>();
    expectTypeOf(temp).toEqualTypeOf<number | undefined>();
    expect(status).toBe('RUNNING');
    expect(temp).toBe(88.5);

    expect(capturedBodies[0]?.filters.conditions).toHaveLength(4);
    expect(capturedBodies[0]?.sorts).toEqual([
      { propertyApiName: 'temperature', direction: 'DESC' },
      { propertyApiName: 'dynamic_sort_field', direction: 'ASC' },
    ]);
  });

  it('accepts typed TS interfaces without casts in action.execute/run/validate/dryRun/stage and returns ActionResult<TData>', async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/run')) {
        return jsonResponse({
          action_run_id: 'run-dispatch-1',
          status: 'SUCCESS',
          result_json: { ticketId: 'TK-900', dispatched: true },
          trace_id: 'tr-act-1',
        });
      }
      if (url.endsWith('/validate')) {
        return jsonResponse({ status: 'PENDING', result_json: { ticketId: 'TK-900', dispatched: false } });
      }
      if (url.endsWith('/dry-run')) {
        return jsonResponse({
          status: 'DRY_RUN',
          dry_run: true,
          dry_run_result: { ticketId: 'TK-PREVIEW', dispatched: false },
        });
      }
      if (url.endsWith('/stage')) {
        return jsonResponse({
          action_run_id: 'run-stage-1',
          status: 'STAGED',
          stage_id: 'stg-100',
        });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://localhost:8080',
      authToken: 'tok',
      fetch: mockFetch,
    }).registerActionType({
      actionApiName: 'dispatch_maintenance',
      apiName: 'dispatch_maintenance',
      objectTypeName: 'Equipment',
    });

    const typedInput: DispatchMaintenanceInput = {
      equipmentId: 'EQ-300',
      priority: 'HIGH',
      budgetAmount: '12500.50',
    };

    const execRes = await client.action.execute<DispatchMaintenanceResult>(
      'dispatch_maintenance',
      typedInput,
      { purpose: 'preventive' },
    );
    expectTypeOf(execRes).toEqualTypeOf<ActionResult<DispatchMaintenanceResult>>();
    expectTypeOf(execRes.data).toEqualTypeOf<DispatchMaintenanceResult | undefined>();
    expect(execRes.success).toBe(true);
    expect(execRes.data?.ticketId).toBe('TK-900');
    expect(execRes.data?.dispatched).toBe(true);

    const runRes = await client.action.run<DispatchMaintenanceResult, DispatchMaintenanceInput>(
      'dispatch_maintenance',
      typedInput,
    );
    expect(runRes.data?.ticketId).toBe('TK-900');

    const valRes = await client.action.validate<DispatchMaintenanceResult>(
      'dispatch_maintenance',
      typedInput,
    );
    expect(valRes.success).toBe(true);

    const dryRes = await client.action.dryRun<DispatchMaintenanceResult>(
      'dispatch_maintenance',
      typedInput,
    );
    expect(dryRes.data?.ticketId).toBe('TK-PREVIEW');

    const stageRes = await client.action.stage<DispatchMaintenanceResult>(
      'dispatch_maintenance',
      typedInput,
    );
    expect(stageRes.staged).toBe(true);
    expect(stageRes.stageId).toBe('stg-100');
  });

  it('returns typed shapes for functions.execute<TOut, TIn>, workflow, media, reasoning, views.geo, and facets', async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/functions/calc_risk_score/execute')) {
        return jsonResponse({ riskScore: 0.91, estimatedLoss: '42000.00', level: 'HIGH' });
      }
      if (url.endsWith('/workflows/instances')) {
        return jsonResponse({
          instanceId: 'wf-inst-1',
          workflowName: 'maintenance_approval',
          status: 'RUNNING',
          activeNode: 'manager_review',
        });
      }
      if (url.endsWith('/workflows/instances/wf-inst-1')) {
        return jsonResponse({
          instanceId: 'wf-inst-1',
          workflowName: 'maintenance_approval',
          status: 'RUNNING',
          activeNode: 'manager_review',
        });
      }
      if (url.includes('/workflows/tasks/task-1/complete')) {
        return jsonResponse({ taskId: 'task-1', status: 'COMPLETED', outcome: 'APPROVED' });
      }
      if (url.includes('/workflows/tasks')) {
        return jsonResponse({
          records: [
            {
              taskId: 'task-1',
              instanceId: 'wf-inst-1',
              status: 'OPEN',
              title: 'Approve dispatch',
              assignee: 'alice',
            },
          ],
        });
      }
      if (url.includes('/media') && url.includes('/stream-url')) {
        return jsonResponse({
          assetId: 'asset-1',
          url: 'https://cdn.local/asset-1.png',
          fileName: 'thermal.png',
          mimeType: 'image/png',
          sizeBytes: 2048,
        });
      }
      if (url.includes('/media')) {
        return jsonResponse([
          {
            assetId: 'asset-1',
            fileName: 'thermal.png',
            mimeType: 'image/png',
            sizeBytes: 2048,
          },
        ]);
      }
      if (url.includes('/reasoning/attributions')) {
        return jsonResponse({
          metricApiName: 'mfg_defect_ppm',
          topFactors: [{ dimension: 'lineCode', value: 'L6', deltaPct: 18.4 }],
        });
      }
      if (url.includes('/view-runtime/geo/query')) {
        return jsonResponse({
          features: [
            {
              id: 'feat-1',
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [121.5, 31.2] },
              properties: { equipmentId: 'EQ-300' },
            },
          ],
          total: 1,
        });
      }
      if (url.includes('/ontology/query:facets')) {
        return jsonResponse({
          objectName: 'Equipment',
          facets: {
            status: [
              { value: 'RUNNING', count: 12 },
              { value: 'STOPPED', count: 2 },
            ],
          },
        });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok',
      workspaceId: 'ws_typed',
      fetch: mockFetch,
    });

    const fnInput: RiskScoreInput = { equipmentId: 'EQ-300', windowHours: 24 };
    const fnRes = await client.functions.execute<RiskScoreOutput, RiskScoreInput>(
      'calc_risk_score',
      fnInput,
    );
    expectTypeOf(fnRes.result).toEqualTypeOf<RiskScoreOutput>();
    expect(fnRes.result.riskScore).toBe(0.91);
    expect(fnRes.result.estimatedLoss).toBe('42000.00');

    const fnRes2 = await client.functions.execute<RiskScoreOutput>('calc_risk_score', fnInput);
    expect(fnRes2.result.level).toBe('HIGH');

    const wfInst = await client.workflow.start('maintenance_approval', fnInput);
    expectTypeOf(wfInst).toEqualTypeOf<WorkflowInstance>();
    expect(wfInst.instanceId).toBe('wf-inst-1');
    expect(wfInst.activeNode).toBe('manager_review');

    const wfGet = await client.workflow.getInstance('wf-inst-1');
    expectTypeOf(wfGet).toEqualTypeOf<WorkflowInstance>();
    expect(wfGet.status).toBe('RUNNING');

    const tasks = await client.workflow.listTasks({ instanceId: 'wf-inst-1' });
    expectTypeOf(tasks).toEqualTypeOf<WorkflowTask[]>();
    expect(tasks[0]?.assignee).toBe('alice');

    const done = await client.workflow.completeTask('task-1', { approved: true });
    expectTypeOf(done).toEqualTypeOf<WorkflowTaskCompletion>();
    expect(done.outcome).toBe('APPROVED');

    const assets = await client.media.list('Equipment', 'EQ-300');
    expectTypeOf(assets).toEqualTypeOf<MediaAssetInfo[]>();
    expect(assets[0]?.assetId).toBe('asset-1');
    expect(assets[0]?.sizeBytes).toBe(2048);

    const stream = await client.media.getStreamUrl('asset-1');
    expect(stream.assetId).toBe('asset-1');
    expect(stream.url).toContain('asset-1.png');

    const attr = await client.reasoning.attribute({ metricApiName: 'mfg_defect_ppm' });
    expectTypeOf(attr).toEqualTypeOf<ReasoningAttributionResult & { traceId?: string }>();
    expect(attr.metricApiName).toBe('mfg_defect_ppm');
    expect(attr.topFactors?.[0]?.deltaPct).toBe(18.4);
    expect(attr.traceId).toBe('tr_strong_1');

    const geo = await client.views.geo({ objectName: 'Equipment' });
    expectTypeOf(geo).toEqualTypeOf<GeoViewResult>();
    expect(geo.total).toBe(1);
    expect(geo.features?.[0]?.id).toBe('feat-1');

    const facets = await client.facets('Equipment', { facets: ['status'] });
    expectTypeOf(facets).toEqualTypeOf<FacetQueryResult>();
    expect(facets.objectName).toBe('Equipment');
    const statusFacet = facets.facets?.status;
    const statusBuckets = Array.isArray(statusFacet) ? statusFacet : statusFacet?.buckets;
    expect(statusBuckets?.[0]?.count).toBe(12);
    expect(facets.traceId).toBe('tr_strong_1');
  });

  it('infers exact subclass TObj on RuntimeLinkNavigator<T, TObj>', () => {
    class EquipmentObject extends RuntimeObject<Equipment> {
      isRunning(): boolean {
        return this.get('status') === 'RUNNING';
      }
    }

    const client = new OntologyClient({ baseUrl: 'http://localhost:8080', authToken: 'tok' });
    const src = new RuntimeObject<Equipment>(client, 'Equipment', 'EQ-1');
    const typedNav = new RuntimeLinkNavigator<Equipment, EquipmentObject>(
      client,
      src,
      'related_equipment',
      (obj) => new EquipmentObject(client, obj.objectTypeName, obj.primaryKey, obj.properties as Partial<Equipment>),
    );
    expectTypeOf(typedNav.load).returns.toEqualTypeOf<Promise<PageResult<EquipmentObject>>>();
    expectTypeOf(typedNav.toArray).returns.toEqualTypeOf<Promise<EquipmentObject[]>>();
    expectTypeOf(typedNav.first).returns.toEqualTypeOf<Promise<EquipmentObject | undefined>>();

    const defaultNav = new RuntimeLinkNavigator<Equipment>(client, src, 'related_equipment');
    expectTypeOf(defaultNav.first).returns.toEqualTypeOf<Promise<RuntimeObject<Equipment> | undefined>>();
  });
});
