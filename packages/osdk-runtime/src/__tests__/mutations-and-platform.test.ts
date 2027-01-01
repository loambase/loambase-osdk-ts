import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OntologyClient,
  RuntimeObject,
  createServicePrincipalTokenProvider,
} from '../index.js';

interface Equipment extends Record<string, unknown> {
  equip_id: string;
  equip_name: string;
  status: string;
  health_grade?: string;
}

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify({ code: 200, data }), {
    status,
    headers: { 'content-type': 'application/json', 'x-trace-id': 'tr_mut_1', ...headers },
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

describe('OSDK Runtime mutations, batch-write, links, stage-plan, media, value-types, and service principal auth', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('unwraps flat and nested mutation snapshots and forwards Idempotency-Key across create/update/upsert/delete', async () => {
    const seen: Array<{ method: string; url: string; headers: Record<string, string>; body?: unknown }> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const rawHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined);
      const headers = extractHeaders(rawHeaders);
      let body: unknown;
      if (typeof init?.body === 'string') {
        body = JSON.parse(init.body);
      } else if (input instanceof Request && method !== 'GET' && method !== 'HEAD') {
        const text = await input.clone().text();
        body = text ? JSON.parse(text) : undefined;
      }
      seen.push({ method, url, headers, body });

      if (method === 'POST' && url.endsWith('/api/v1/ontology/objects/tck_equipment')) {
        // Flat snapshot (canonical backend OntologyMutationResultVO.snapshot)
        return jsonResponse({
          affectedRows: 1,
          snapshot: { equip_id: 'EQ-101', equip_name: 'CNC-101', status: 'RUNNING', health_grade: 'A' },
        });
      }
      if (method === 'PUT' && url.endsWith('/api/v1/ontology/objects/tck_equipment/EQ-101')) {
        // Flat snapshot on update
        return jsonResponse({
          affectedRows: 1,
          snapshot: { equip_id: 'EQ-101', equip_name: 'CNC-101-V2', status: 'IDLE', health_grade: 'B' },
        });
      }
      if (method === 'POST' && url.endsWith('/api/v1/ontology/objects/tck_equipment/upsert')) {
        // Nested legacy snapshot under default key
        return jsonResponse({
          affectedRows: 1,
          snapshot: {
            default: { equip_id: 'EQ-102', equip_name: 'CNC-102', status: 'RUNNING' },
          },
        });
      }
      if (method === 'DELETE' && url.endsWith('/api/v1/ontology/objects/tck_equipment/EQ-101')) {
        return jsonResponse({ affectedRows: 1 });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-mut',
      workspaceId: 'ws-1',
      fetch: mockFetch,
    }).registerObjectType({
      objectTypeName: 'tck_equipment',
      apiName: 'tck_equipment',
      primaryKeyPropertyApiName: 'equip_id',
    });

    const repo = client.repository<Equipment>('tck_equipment');

    const created = await repo.create(
      { equip_id: 'EQ-101', equip_name: 'CNC-101', status: 'RUNNING' },
      { idempotencyKey: 'idem-create-1' },
    );
    expect(created.primaryKey).toBe('EQ-101');
    expect(created.get('equip_name')).toBe('CNC-101');
    expect(created.get('health_grade')).toBe('A');

    const updated = await repo.update(
      'EQ-101',
      { equip_name: 'CNC-101-V2', status: 'IDLE' },
      { idempotencyKey: 'idem-update-1' },
    );
    expect(updated.get('equip_name')).toBe('CNC-101-V2');
    expect(updated.get('health_grade')).toBe('B');

    const upserted = await repo.upsert(
      { equip_id: 'EQ-102', equip_name: 'CNC-102', status: 'RUNNING' },
      { idempotencyKey: 'idem-upsert-1' },
    );
    expect(upserted.primaryKey).toBe('EQ-102');
    expect(upserted.get('equip_name')).toBe('CNC-102');

    // Soft delete (no hardDelete -> no body)
    await repo.delete('EQ-101', { idempotencyKey: 'idem-del-soft' });
    // Hard delete via RuntimeObject (passes hardDelete body + Idempotency-Key)
    await created.delete({ hardDelete: true, idempotencyKey: 'idem-del-hard' });

    expect(seen[0]?.headers['idempotency-key']).toBe('idem-create-1');
    expect(seen[1]?.headers['idempotency-key']).toBe('idem-update-1');
    expect(seen[2]?.headers['idempotency-key']).toBe('idem-upsert-1');
    expect(seen[3]).toMatchObject({
      method: 'DELETE',
      url: 'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/EQ-101',
      body: undefined,
    });
    expect(seen[3]?.headers['idempotency-key']).toBe('idem-del-soft');
    expect(seen[4]).toMatchObject({
      method: 'DELETE',
      url: 'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/EQ-101',
      body: { objectName: 'tck_equipment', primaryKeyValue: 'EQ-101', hardDelete: true },
    });
    expect(seen[4]?.headers['idempotency-key']).toBe('idem-del-hard');
  });

  it('calls canonical POST/DELETE /links/{linkName} on repository and RuntimeObject', async () => {
    const seen: Array<{ method: string; url: string; body?: unknown }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({
        method: init?.method || 'GET',
        url: String(input),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      return jsonResponse({ affectedRows: 1, ruleDecision: { decision: 'PASS', matchedRules: 0 } });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-link',
      fetch: mockFetch,
    });
    const repo = client.repository<Equipment>('tck_equipment');

    const linkRes = await repo.link('EQ-1', 'equipment_work_orders', 'WO-9');
    expect(linkRes.affectedRows).toBe(1);
    expect(linkRes.traceId).toBe('tr_mut_1');

    const unlinkRes = await repo.unlink('EQ-1', 'equipment_work_orders', 'WO-9');
    expect(unlinkRes.affectedRows).toBe(1);

    const obj = new RuntimeObject<Equipment>(client, 'tck_equipment', 'EQ-2', { equip_id: 'EQ-2' });
    await obj.link('equipment_work_orders', 'WO-10');
    await obj.unlink('equipment_work_orders', 'WO-10');

    expect(seen).toEqual([
      {
        method: 'POST',
        url: 'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/EQ-1/links/equipment_work_orders',
        body: { targetPrimaryKey: 'WO-9' },
      },
      {
        method: 'DELETE',
        url: 'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/EQ-1/links/equipment_work_orders',
        body: { targetPrimaryKey: 'WO-9' },
      },
      {
        method: 'POST',
        url: 'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/EQ-2/links/equipment_work_orders',
        body: { targetPrimaryKey: 'WO-10' },
      },
      {
        method: 'DELETE',
        url: 'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/EQ-2/links/equipment_work_orders',
        body: { targetPrimaryKey: 'WO-10' },
      },
    ]);
  });

  it('supports governed batchWrite (atomic & partial-success) and convenience batchCreate/batchUpsert/batchUpdate/batchDelete', async () => {
    const requests: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      requests.push({
        url: String(input),
        headers: extractHeaders(init?.headers),
        body,
      });

      if (body.atomic === false) {
        return jsonResponse({
          mode: body.mode,
          atomic: false,
          totalCount: 2,
          succeededCount: 1,
          failedCount: 1,
          results: [
            { index: 0, primaryKey: 'EQ-1', ok: true, affectedRows: 1, snapshot: { equip_id: 'EQ-1', status: 'IDLE' } },
            { index: 1, primaryKey: 'EQ-MISSING', ok: false, affectedRows: 0, errorCode: 'NOT_FOUND', errorMessage: 'Record not found' },
          ],
        });
      }

      const items = (body.items as Array<Record<string, unknown>>) ?? [];
      return jsonResponse({
        mode: body.mode,
        atomic: true,
        totalCount: items.length,
        succeededCount: items.length,
        failedCount: 0,
        results: items.map((it, idx) => ({
          index: idx,
          primaryKey: String(it.primaryKeyValue ?? `EQ-${idx}`),
          ok: true,
          affectedRows: 1,
          snapshot: (it.propertiesByPropertyApiName as Record<string, unknown>) ?? { equip_id: String(it.primaryKeyValue ?? '') },
        })),
      });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-batch',
      fetch: mockFetch,
    }).registerObjectType({
      objectTypeName: 'tck_equipment',
      apiName: 'tck_equipment',
      primaryKeyPropertyApiName: 'equip_id',
    });

    const repo = client.repository<Equipment>('tck_equipment');

    const createRes = await repo.batchCreate(
      [
        { equip_id: 'EQ-1', equip_name: 'CNC-1', status: 'RUNNING' },
        { equip_id: 'EQ-2', equip_name: 'CNC-2', status: 'IDLE' },
      ],
      { idempotencyKey: 'batch-create-1' },
    );
    expect(createRes.atomic).toBe(true);
    expect(createRes.succeededCount).toBe(2);
    expect(createRes.failedCount).toBe(0);
    expect(createRes.results[0]?.snapshot?.equip_name).toBe('CNC-1');
    expect(createRes.traceId).toBe('tr_mut_1');

    const upsertRes = await repo.batchUpsert([
      { equip_id: 'EQ-1', equip_name: 'CNC-1B', status: 'RUNNING' },
    ]);
    expect(upsertRes.mode).toBe('UPSERT');
    expect(upsertRes.totalCount).toBe(1);

    const partialUpdateRes = await repo.batchUpdate(
      [
        { primaryKey: 'EQ-1', changes: { status: 'IDLE' } },
        { primaryKey: 'EQ-MISSING', changes: { status: 'FAULT' } },
      ],
      { atomic: false, idempotencyKey: 'batch-upd-partial' },
    );
    expect(partialUpdateRes.atomic).toBe(false);
    expect(partialUpdateRes.succeededCount).toBe(1);
    expect(partialUpdateRes.failedCount).toBe(1);
    expect(partialUpdateRes.results[0]?.ok).toBe(true);
    expect(partialUpdateRes.results[1]?.ok).toBe(false);
    expect(partialUpdateRes.results[1]?.errorCode).toBe('NOT_FOUND');

    const deleteRes = await repo.batchDelete(['EQ-1', 'EQ-2'], {
      atomic: true,
      hardDelete: true,
      idempotencyKey: 'batch-del-1',
    });
    expect(deleteRes.mode).toBe('DELETE');
    expect(deleteRes.succeededCount).toBe(2);

    expect(requests[0]?.url).toBe('http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment:batch-write');
    expect(requests[0]?.headers['idempotency-key']).toBe('batch-create-1');
    expect(requests[0]?.body).toEqual({
      objectName: 'tck_equipment',
      mode: 'CREATE',
      atomic: true,
      items: [
        { primaryKeyValue: 'EQ-1', propertiesByPropertyApiName: { equip_id: 'EQ-1', equip_name: 'CNC-1', status: 'RUNNING' } },
        { primaryKeyValue: 'EQ-2', propertiesByPropertyApiName: { equip_id: 'EQ-2', equip_name: 'CNC-2', status: 'IDLE' } },
      ],
    });
    expect(requests[2]?.body.atomic).toBe(false);
    expect(requests[2]?.headers['idempotency-key']).toBe('batch-upd-partial');
    expect(requests[3]?.body).toEqual({
      objectName: 'tck_equipment',
      mode: 'DELETE',
      atomic: true,
      hardDelete: true,
      items: [{ primaryKeyValue: 'EQ-1' }, { primaryKeyValue: 'EQ-2' }],
    });
  });

  it('commits and rolls back staged ActionPlans via commitPlan and rollbackPlan', async () => {
    const calls: Array<{ method: string; url: string }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ method: init?.method || 'GET', url });
      if (url.endsWith('/commit')) {
        return jsonResponse({ stageId: 'plan:abc', status: 'COMMITTED', actionCount: 2, runIds: ['r1', 'r2'] });
      }
      return jsonResponse({ stageId: 'plan:abc', status: 'ROLLED_BACK', actionCount: 2, runIds: ['r1', 'r2'] });
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-plan',
      fetch: mockFetch,
    });

    const committed = await client.action.commitPlan('plan:abc');
    expect(committed.status).toBe('COMMITTED');
    expect(committed.runIds).toEqual(['r1', 'r2']);
    expect(committed.traceId).toBe('tr_mut_1');

    const rolledBack = await client.action.rollbackPlan('plan:abc', 'operator cancelled');
    expect(rolledBack.status).toBe('ROLLED_BACK');

    await client.action.rollbackPlan('plan:abc');

    expect(calls).toEqual([
      { method: 'POST', url: 'http://127.0.0.1:8080/api/v1/actions/stage-plan/plan%3Aabc/commit' },
      { method: 'POST', url: 'http://127.0.0.1:8080/api/v1/actions/stage-plan/plan%3Aabc/rollback?reason=operator%20cancelled' },
      { method: 'POST', url: 'http://127.0.0.1:8080/api/v1/actions/stage-plan/plan%3Aabc/rollback' },
    ]);
  });

  it('supports RuntimeMediaClient.upload (normal + deduplicated) and unbind', async () => {
    const payloadBytes = new TextEncoder().encode('fake-pdf-binary-content');
    const expectedSha = createHash('sha256').update(payloadBytes).digest('hex');
    const calls: Array<{ method: string; url: string; headers: Record<string, string>; body?: unknown }> = [];
    let prepareCount = 0;

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = extractHeaders(init?.headers);
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, url, headers, body });

      if (url.endsWith('/api/v1/media/upload:prepare')) {
        prepareCount += 1;
        if (prepareCount === 1) {
          return jsonResponse({
            assetId: 'asset-100',
            deduplicated: false,
            uploadUrl: 'https://storage.local/presigned/asset-100',
            requiredHeaders: { 'Content-Type': 'application/pdf', 'x-amz-meta-sha256': expectedSha },
            modality: 'DOCUMENT',
            ingestionStatus: 'PENDING_UPLOAD',
          });
        }
        return jsonResponse({
          assetId: 'asset-100',
          bindingId: 'bind-dedup-2',
          deduplicated: true,
          modality: 'DOCUMENT',
          ingestionStatus: 'INDEXED',
        });
      }
      if (url === 'https://storage.local/presigned/asset-100' && method === 'PUT') {
        return new Response(null, { status: 200 });
      }
      if (url.endsWith('/api/v1/media/asset-100:commit')) {
        return jsonResponse({
          assetId: 'asset-100',
          bindingId: 'bind-100',
          objectName: 'tck_equipment',
          objectPk: 'EQ-1',
          propertyApiName: 'manual_doc',
          fileName: 'manual.pdf',
          mimeType: 'application/pdf',
          sizeBytes: payloadBytes.byteLength,
          ingestionStatus: 'INDEXED',
        });
      }
      if (method === 'DELETE' && url.includes('/media/bind-100')) {
        return jsonResponse(null);
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-media',
      workspaceId: 'ws-media',
      fetch: mockFetch,
    });

    // 1. Normal upload: prepare -> presigned PUT -> commit
    const uploaded = await client.media.upload({
      objectName: 'tck_equipment',
      primaryKey: 'EQ-1',
      propertyApiName: 'manual_doc',
      fileName: 'manual.pdf',
      mimeType: 'application/pdf',
      content: payloadBytes,
      caption: 'Operator manual',
      syncIndex: true,
    });
    expect(uploaded.assetId).toBe('asset-100');
    expect(uploaded.bindingId).toBe('bind-100');
    expect(uploaded.ingestionStatus).toBe('INDEXED');

    expect(calls[0]?.url).toBe('http://127.0.0.1:8080/api/v1/media/upload:prepare');
    expect(calls[0]?.body).toMatchObject({
      fileName: 'manual.pdf',
      mimeType: 'application/pdf',
      sizeBytes: payloadBytes.byteLength,
      contentSha256: expectedSha,
      objectName: 'tck_equipment',
      objectPk: 'EQ-1',
      propertyApiName: 'manual_doc',
      caption: 'Operator manual',
    });
    // Presigned PUT should include requiredHeaders and must NOT leak Foundry Authorization header
    expect(calls[1]?.method).toBe('PUT');
    expect(calls[1]?.url).toBe('https://storage.local/presigned/asset-100');
    expect(calls[1]?.headers['x-amz-meta-sha256']).toBe(expectedSha);
    expect(calls[1]?.headers['authorization']).toBeUndefined();
    expect(calls[2]?.url).toBe('http://127.0.0.1:8080/api/v1/media/asset-100:commit');
    expect(calls[2]?.body).toMatchObject({
      objectName: 'tck_equipment',
      objectPk: 'EQ-1',
      propertyApiName: 'manual_doc',
      syncIndex: true,
    });

    // 2. Deduplicated upload: only prepare is called (skips PUT & commit)
    const callCountBeforeDedup = calls.length;
    const dedup = await client.media.upload({
      objectName: 'tck_equipment',
      primaryKey: 'EQ-2',
      propertyApiName: 'manual_doc',
      fileName: 'manual.pdf',
      mimeType: 'application/pdf',
      content: payloadBytes,
    });
    expect(calls.length).toBe(callCountBeforeDedup + 1);
    expect(dedup.assetId).toBe('asset-100');
    expect(dedup.bindingId).toBe('bind-dedup-2');
    expect(dedup.fileName).toBe('manual.pdf');
    expect(dedup.deduplicated).toBe(true);

    // 3. Unbind
    await client.media.unbind('tck_equipment', 'EQ-1', 'bind-100');
    const lastCall = calls[calls.length - 1]!;
    expect(lastCall.method).toBe('DELETE');
    expect(lastCall.url).toBe(
      'http://127.0.0.1:8080/api/v1/ontology/objects/tck_equipment/instances/EQ-1/media/bind-100',
    );
  });

  it('lists ValueTypes and converts units via OntologyClient', async () => {
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        method: init?.method || 'GET',
        url,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      if (url.endsWith('/api/v1/ontology/value-types')) {
        return jsonResponse([
          { apiName: 'sys.duration_sec', baseType: 'DOUBLE', unit: { dimension: 'TIME_DURATION', symbol: 's' } },
          { apiName: 'sys.duration_min', baseType: 'DOUBLE', unit: { dimension: 'TIME_DURATION', symbol: 'min' } },
        ]);
      }
      if (url.endsWith('/api/v1/ontology/value-types:convert-unit')) {
        return jsonResponse({
          fromValueType: 'sys.duration_sec',
          toValueType: 'sys.duration_min',
          dimension: 'TIME_DURATION',
          sourceValue: 90,
          sourceSymbol: 's',
          convertedValue: 1.5,
          targetSymbol: 'min',
        });
      }
      return jsonResponse({});
    }) as typeof fetch;

    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'tok-vt',
      fetch: mockFetch,
    });

    const list = await client.listValueTypes();
    expect(list).toHaveLength(2);
    expect(list[0]?.apiName).toBe('sys.duration_sec');

    const converted = await client.convertUnit('sys.duration_sec', 'sys.duration_min', 90);
    expect(converted.convertedValue).toBe(1.5);
    expect(converted.targetSymbol).toBe('min');
    expect(converted.traceId).toBe('tr_mut_1');

    expect(calls).toEqual([
      { method: 'GET', url: 'http://127.0.0.1:8080/api/v1/ontology/value-types', body: undefined },
      {
        method: 'POST',
        url: 'http://127.0.0.1:8080/api/v1/ontology/value-types:convert-unit',
        body: { fromValueType: 'sys.duration_sec', toValueType: 'sys.duration_min', value: 90 },
      },
    ]);
  });

  it('caches and automatically refreshes Service Principal OAuth2 tokens and integrates with OntologyClient', async () => {
    let tokenFetches = 0;
    let nowMs = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    const tokenRequests: Array<{ url: string; body: string; tenantId?: string }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers = extractHeaders(init?.headers);
      if (url.endsWith('/api/v1/iam/oauth/token')) {
        tokenFetches += 1;
        tokenRequests.push({
          url,
          body: String(init?.body ?? ''),
          tenantId: headers['x-tenant-id'],
        });
        return new Response(
          JSON.stringify({
            access_token: `sp-token-${tokenFetches}`,
            token_type: 'Bearer',
            expires_in: 120,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/ontology/value-types')) {
        expect(headers.authorization).toMatch(/^Bearer sp-token-/);
        return jsonResponse([]);
      }
      return jsonResponse({});
    }) as typeof fetch;

    const getToken = createServicePrincipalTokenProvider({
      baseUrl: 'http://127.0.0.1:8080',
      clientId: 'sp-client-1',
      clientSecret: 'sp-secret-xyz',
      scope: 'ontology.read ontology.write',
      tenantId: 'tenant-demo',
      refreshSkewMs: 30_000,
      fetch: mockFetch,
    });

    // Concurrent calls deduplicate to a single token fetch
    const [t1, t2] = await Promise.all([getToken(), getToken()]);
    expect(t1).toBe('sp-token-1');
    expect(t2).toBe('sp-token-1');
    expect(tokenFetches).toBe(1);

    // Cached while within TTL - skew (now + 60s < now + 120s - 30s)
    nowMs += 60_000;
    expect(await getToken()).toBe('sp-token-1');
    expect(tokenFetches).toBe(1);

    // Refreshes once inside refreshSkewMs window (now + 95s >= now + 120s - 30s)
    nowMs += 35_000;
    expect(await getToken()).toBe('sp-token-2');
    expect(tokenFetches).toBe(2);

    // Directly usable as OntologyClientConfig.authToken
    const client = new OntologyClient({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: getToken,
      workspaceId: 'ws-1',
      fetch: mockFetch,
    });
    await client.listValueTypes();
    expect(tokenFetches).toBe(2);

    const form = new URLSearchParams(tokenRequests[0]!.body);
    expect(tokenRequests[0]!.url).toBe('http://127.0.0.1:8080/api/v1/iam/oauth/token');
    expect(tokenRequests[0]!.tenantId).toBe('tenant-demo');
    expect(form.get('grant_type')).toBe('client_credentials');
    expect(form.get('client_id')).toBe('sp-client-1');
    expect(form.get('client_secret')).toBe('sp-secret-xyz');
    expect(form.get('scope')).toBe('ontology.read ontology.write');
  });
});
