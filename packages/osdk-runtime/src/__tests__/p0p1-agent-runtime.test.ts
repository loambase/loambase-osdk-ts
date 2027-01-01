import { describe, expect, it } from 'vitest';
import {
  OntologyClient,
  OntologyRuntimeError,
  SchemaDriftError,
  createMockFetch,
  createMockOntologyController,
  findNearestCandidates,
  type OntologyMockManifestLike,
} from '../index.js';

const SAMPLE_MANIFEST: OntologyMockManifestLike = {
  manifestVersion: '3.0',
  workspaceId: 'ws_mock',
  objects: [
    {
      name: 'Customer',
      displayName: 'Customer',
      primaryKey: 'id',
      properties: [
        { apiName: 'id', dataType: 'STRING', writable: true },
        { apiName: 'name', dataType: 'STRING', writable: true },
        { apiName: 'phone', dataType: 'STRING', pii: true, writable: true },
        { apiName: 'age', dataType: 'INTEGER', writable: true },
        { apiName: 'computed_tier', dataType: 'STRING', writable: false, readOnly: true },
      ],
      metrics: [{ apiName: 'customer_count', metricType: 'BASE' }],
      actions: [{ apiName: 'approve_credit', bindingType: 'SINGLE_INSTANCE' }],
    },
  ],
  functions: [{ apiName: 'score_customer', scopeType: 'GLOBAL', kind: 'GENERAL' }],
};

describe('P0+P1 Runtime: Self-repairable errors, Query.explain(), and createMockFetch sandbox', () => {
  it('enriches OntologyRuntimeError with retryable, fixHint, suggestedCommand, candidates, and toAgentDiagnostic()', () => {
    const err401 = new OntologyRuntimeError('Unauthorized', undefined, 401, 'UNAUTHORIZED', undefined, 'tr-1');
    expect(err401.retryable).toBe(false);
    expect(err401.suggestedCommand).toBe('osdk init');
    expect(err401.toAgentDiagnostic()).toMatchObject({
      status: 401,
      traceId: 'tr-1',
      retryable: false,
      suggestedCommand: 'osdk init',
    });

    const err409Draft = new OntologyRuntimeError('409 对象状态不允许写回 (DRAFT)', undefined, 409, 'CONFLICT');
    expect(err409Draft.suggestedCommand).toContain('osdk schema publish');

    const err429 = new OntologyRuntimeError('Too Many Requests', undefined, 429, 429);
    expect(err429.retryable).toBe(true);

    const driftErr = new SchemaDriftError('aaaaaaaaaaaa', 'bbbbbbbbbbbb', './src/gen');
    expect(driftErr.code).toBe('SCHEMA_DRIFT');
    expect(driftErr.suggestedCommand).toBe('osdk generate --out ./src/gen');

    expect(findNearestCandidates('cust_nam', ['cust_name', 'customer_id', 'age'])).toContain('cust_name');
  });

  it('supports offline query, filter, explain(), CLS masking, fault injection (403/409/drift), and Action 2PC via createMockFetch', async () => {
    const ctrl = createMockOntologyController(
      SAMPLE_MANIFEST,
      {
        objects: {
          Customer: [
            { id: 'c1', name: 'Alice', phone: '13800138000', age: 32 },
            { id: 'c2', name: 'Bob', phone: '13900139000', age: 21 },
          ],
        },
      },
      {
        simulateCls: true,
        deny: ['Customer:WRITE'],
        conflictActions: ['Customer.approve_credit'],
      },
    );

    const client = new OntologyClient({
      baseUrl: 'http://mock.local',
      authToken: 'pat_mock',
      workspaceId: 'ws_mock',
      fetch: ctrl.fetch,
    });

    // 1. Filtered query + CLS masking
    const page = await client
      .repository('Customer')
      .query()
      .where('age', 'gt', 25)
      .execute();
    expect(page.total).toBe(1);
    expect(page.data[0]?.get('name')).toBe('Alice');
    expect(page.data[0]?.get('phone')).toBe('***');
    expect(page.maskedProperties).toEqual({ phone: 'MASK' });

    // 2. Query.explain()
    const plan = await client.repository('Customer').query().where('age', 'gt', 25).explain();
    expect((plan as unknown as { executionEngine: string }).executionEngine).toBe('MOCK_SANDBOX');

    // 3. Fault injection: 403 deny on write -> self-repairable OntologyRuntimeError
    await expect(
      client.repository('Customer').upsert({ id: 'c3', name: 'Carol' }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof OntologyRuntimeError &&
        err.status === 403 &&
        Boolean(err.traceId) &&
        err.suggestedCommand === 'osdk permission ls'
      );
    });

    // 4. Fault injection: 409 conflict on action
    await expect(
      client.action.execute('approve_credit', { limit: 1000 }, { onObject: { objectTypeName: 'Customer', primaryKey: 'c1' } }),
    ).rejects.toSatisfy((err: unknown) => err instanceof OntologyRuntimeError && err.status === 409);

    // 5. Normal Action 2PC stage -> commit & schema drift simulation
    const driftClient = new OntologyClient({
      baseUrl: 'http://mock.local',
      authToken: 'pat_mock',
      workspaceId: 'ws_mock',
      fetch: createMockFetch(SAMPLE_MANIFEST, {}, { simulateDrift: true }),
    });
    const cleanClient = new OntologyClient({
      baseUrl: 'http://mock.local',
      authToken: 'pat_mock',
      workspaceId: 'ws_mock',
      fetch: createMockFetch(SAMPLE_MANIFEST),
    });

    const cleanVerify = await cleanClient.verifySchema('000000000000');
    const driftVerify = await driftClient.verifySchema(cleanVerify.liveFingerprint);
    expect(driftVerify.matches).toBe(false);

    const staged = await cleanClient.action.stage(
      'approve_credit',
      { limit: 5000 },
      { onObject: { objectTypeName: 'Customer', primaryKey: 'c1' }, idempotencyKey: 'idem-1' },
    );
    expect(staged.staged).toBe(true);
    expect(staged.runId).toBeTruthy();

    const committed = await cleanClient.action.commit(staged.runId!);
    expect(committed.status).toBe('COMMITTED');
  });
});
