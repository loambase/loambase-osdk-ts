import { computeSchemaFingerprintFromRaw } from '../schema/fingerprint.js';

export interface OntologyMockPropertyLike {
  apiName?: string;
  propertyApiName?: string;
  displayName?: string;
  dataType?: string;
  pii?: boolean;
  isPii?: boolean;
  writable?: boolean;
  readOnly?: boolean;
  propertyKind?: string;
  valueTypeRef?: string;
  enumValues?: string[];
  enumLabels?: Record<string, string>;
}

export interface OntologyMockObjectLike {
  name: string;
  displayName?: string;
  description?: string;
  primaryKey?: string;
  primaryKeyProperty?: string;
  properties?: OntologyMockPropertyLike[];
  links?: Array<{ linkName: string; displayName?: string; targetObjectName: string; cardinality?: string }>;
  metrics?: Array<{
    apiName?: string;
    metricApiName?: string;
    displayName?: string;
    metricType?: string;
    defaultOperator?: string;
    basePropertyApiName?: string;
  }>;
  actions?: Array<{
    apiName?: string;
    name?: string;
    displayName?: string;
    bindingType?: string;
    parameters?: Array<{ name: string; dataType?: string; required?: boolean }>;
  }>;
}

export interface OntologyMockManifestLike {
  manifestVersion?: string;
  schemaFingerprint?: string;
  workspaceId?: string;
  objects?: OntologyMockObjectLike[];
  objectTypes?: OntologyMockObjectLike[];
  functions?: Array<{
    apiName: string;
    displayName?: string;
    description?: string;
    scopeType?: string;
    targetObjectName?: string;
    runtimeLanguage?: string;
    kind?: string;
    inputSchemaJson?: Record<string, unknown>;
    outputSchemaJson?: Record<string, unknown>;
  }>;
  permissions?: {
    workspaceId?: string;
    permissions: Record<string, Record<string, string[]>>;
    globalRoles: string[];
  };
}

export interface OntologyMockFixturesLike {
  objects?: Record<string, Array<Record<string, unknown>>>;
  maskedProperties?: Record<string, Record<string, string>>;
}

export interface OntologyMockFaultConfig {
  /** Automatically mask all `pii: true` fields with '***' and emit `maskedProperties`. */
  simulateCls?: boolean;
  /**
   * Operations to deny with HTTP 403, e.g. `['Order:WRITE', 'Customer:READ', 'Order.approve']`
   * or `['*']` to deny everything.
   */
  deny?: string[];
  /** Action names (`approve` or `Order.approve`) that return HTTP 409 conflict. */
  conflictActions?: string[];
  /** Inject a synthetic schema mutation so `verifySchema()` reports drift (`matches: false`). */
  simulateDrift?: boolean;
  /** Optional simulated network latency in milliseconds. */
  latencyMs?: number;
  /** Optional custom function result handlers keyed by function apiName. */
  functionHandlers?: Record<string, (input: Record<string, unknown>) => unknown>;
}

export interface OntologyMockController {
  fetch: typeof globalThis.fetch;
  getStore: () => Record<string, Array<Record<string, unknown>>>;
  getStagedRuns: () => Record<string, Record<string, unknown>>;
  reset: () => void;
}

function evalLike(actual: unknown, pattern: unknown, caseInsensitive: boolean): boolean {
  const s = caseInsensitive ? String(actual ?? '').toLowerCase() : String(actual ?? '');
  const raw = String(pattern ?? '');
  const norm = caseInsensitive ? raw.toLowerCase() : raw;
  if (!norm.includes('%') && !norm.includes('_')) return s.includes(norm);
  const escaped = norm.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  return new RegExp(`^${escaped}$`).test(s);
}

function evalFilterNode(rec: Record<string, unknown>, node: unknown): boolean {
  if (!node || typeof node !== 'object') return true;
  if (Array.isArray(node)) return node.every((c) => evalFilterNode(rec, c));
  const cond = node as Record<string, unknown>;
  if (Array.isArray(cond.conditions)) {
    const logic = String(cond.logicOperator ?? 'AND').toUpperCase();
    if (logic === 'OR') return cond.conditions.some((c) => evalFilterNode(rec, c));
    if (logic === 'NOT') return !cond.conditions.every((c) => evalFilterNode(rec, c));
    return cond.conditions.every((c) => evalFilterNode(rec, c));
  }
  const field = String(cond.propertyApiName ?? cond.field ?? '');
  if (!field) return true;
  const op = String(cond.operator ?? 'EQUALS').toUpperCase();
  const actual = rec[field];
  const expected = cond.value;

  switch (op) {
    case 'EQUALS':
    case 'EQ':
      return actual === expected || String(actual) === String(expected);
    case 'NOT_EQUALS':
    case 'NE':
    case 'NEQ':
      return actual !== expected && String(actual) !== String(expected);
    case 'GREATER_THAN':
    case 'GT':
      return Number(actual) > Number(expected);
    case 'GREATER_OR_EQUALS':
    case 'GTE':
      return Number(actual) >= Number(expected);
    case 'LESS_THAN':
    case 'LT':
      return Number(actual) < Number(expected);
    case 'LESS_OR_EQUALS':
    case 'LTE':
      return Number(actual) <= Number(expected);
    case 'IN':
      return (
        Array.isArray(expected) &&
        expected.some((v) => v === actual || (actual != null && String(v) === String(actual)))
      );
    case 'NOT_IN':
    case 'NIN':
      return (
        Array.isArray(expected) &&
        !expected.some((v) => v === actual || (actual != null && String(v) === String(actual)))
      );
    case 'CONTAINS':
      if (Array.isArray(actual)) return actual.includes(expected);
      if (actual && typeof actual === 'object') return JSON.stringify(actual).includes(String(expected ?? ''));
      return String(actual ?? '').includes(String(expected ?? ''));
    case 'STARTS_WITH':
      return String(actual ?? '').startsWith(String(expected ?? ''));
    case 'ENDS_WITH':
      return String(actual ?? '').endsWith(String(expected ?? ''));
    case 'LIKE':
      return evalLike(actual, expected, false);
    case 'ILIKE':
      return evalLike(actual, expected, true);
    case 'IS_NULL':
      return actual === null || actual === undefined;
    case 'IS_NOT_NULL':
      return actual !== null && actual !== undefined;
    case 'IS_EMPTY':
      return (
        actual === null ||
        actual === undefined ||
        actual === '' ||
        (Array.isArray(actual) && actual.length === 0)
      );
    case 'IS_NOT_EMPTY':
      return !(
        actual === null ||
        actual === undefined ||
        actual === '' ||
        (Array.isArray(actual) && actual.length === 0)
      );
    default:
      return true;
  }
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function normalizeManifestObjects(manifest: OntologyMockManifestLike): OntologyMockObjectLike[] {
  return manifest.objects ?? manifest.objectTypes ?? [];
}

function toBackendSchemaObject(obj: OntologyMockObjectLike, simulateDrift: boolean): Record<string, unknown> {
  const props = (obj.properties ?? []).map((p) => {
    const apiName = p.propertyApiName ?? p.apiName ?? '';
    const dataType = p.dataType ?? 'STRING';
    const isTs = String(dataType).toUpperCase() === 'TIME_SERIES';
    const isDerived = String(p.propertyKind ?? '').toUpperCase() === 'DERIVED';
    const wireWritable = isTs ? !isDerived : p.readOnly ? false : p.writable !== false;
    return {
      propertyApiName: apiName,
      displayName: p.displayName ?? apiName,
      dataType,
      isPii: Boolean(p.isPii ?? p.pii),
      writable: wireWritable,
      ...(p.propertyKind ? { propertyKind: p.propertyKind } : {}),
      ...(p.valueTypeRef ? { valueTypeRef: p.valueTypeRef } : {}),
      ...(p.enumLabels ? { enumDictMapping: p.enumLabels } : {}),
    };
  });
  if (simulateDrift) {
    props.push({
      propertyApiName: '__simulated_drift_col__',
      displayName: 'Simulated Drift Column',
      dataType: 'STRING',
      isPii: false,
      writable: false,
    });
  }
  return {
    name: obj.name,
    displayName: obj.displayName ?? obj.name,
    ...(obj.description ? { description: obj.description } : {}),
    primaryKeyProperty: obj.primaryKeyProperty ?? obj.primaryKey ?? 'id',
    properties: props,
    links: (obj.links ?? []).map((l) => ({
      linkName: l.linkName,
      displayName: l.displayName ?? l.linkName,
      targetObjectName: l.targetObjectName,
      cardinality: l.cardinality ?? 'ONE_TO_MANY',
    })),
    metrics: (obj.metrics ?? []).map((m) => ({
      metricApiName: m.metricApiName ?? m.apiName ?? '',
      displayName: m.displayName ?? m.metricApiName ?? m.apiName ?? '',
      metricType: m.metricType ?? 'BASE',
      defaultOperator: m.defaultOperator ?? 'COUNT',
      basePropertyApiName: m.basePropertyApiName ?? obj.primaryKey ?? 'id',
    })),
    actions: (obj.actions ?? []).map((a) => ({
      apiName: a.apiName ?? a.name ?? '',
      displayName: a.displayName ?? a.apiName ?? a.name ?? '',
      bindingType: a.bindingType ?? 'SINGLE_INSTANCE',
      ...(a.parameters ? { parameters: a.parameters } : {}),
    })),
  };
}

/**
 * Creates a deterministic, zero-network in-process `fetch` implementation driven by any
 * workspace's `.loambase/ontology-manifest.json` + optional `fixtures.json` and fault-injection
 * config. Designed for unit tests and Code Agent offline verification loops.
 */
export function createMockOntologyController(
  manifest: OntologyMockManifestLike,
  fixtures: OntologyMockFixturesLike = {},
  faults: OntologyMockFaultConfig = {},
): OntologyMockController {
  const objects = normalizeManifestObjects(manifest);
  const objectByName = new Map(objects.map((o) => [o.name, o]));
  const denySet = new Set((faults.deny ?? []).map((d) => d.trim()).filter(Boolean));
  const conflictSet = new Set((faults.conflictActions ?? []).map((c) => c.trim()).filter(Boolean));

  let store: Record<string, Array<Record<string, unknown>>> = {};
  let stagedRuns: Record<string, Record<string, unknown>> = {};
  let idempotencyCache: Record<string, Record<string, unknown>> = {};
  let seq = 0;

  const initStore = () => {
    store = {};
    stagedRuns = {};
    idempotencyCache = {};
    for (const obj of objects) {
      store[obj.name] = deepClone(fixtures.objects?.[obj.name] ?? []);
    }
    for (const [k, recs] of Object.entries(fixtures.objects ?? {})) {
      if (!(k in store)) {
        store[k] = deepClone(recs);
      }
    }
  };
  initStore();

  const nextTraceId = () => `mock-trace-${++seq}`;

  const jsonResponse = (status: number, body: unknown, traceId: string): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-trace-id': traceId,
      },
    });

  const isDenied = (...keys: string[]): boolean =>
    denySet.has('*') || keys.some((k) => denySet.has(k));

  const applyCls = (
    objectName: string,
    records: Array<Record<string, unknown>>,
  ): { records: Array<Record<string, unknown>>; maskedProperties: Record<string, string> } => {
    const obj = objectByName.get(objectName);
    const masked: Record<string, string> = { ...(fixtures.maskedProperties?.[objectName] ?? {}) };
    if (faults.simulateCls && obj) {
      for (const p of obj.properties ?? []) {
        const apiName = p.propertyApiName ?? p.apiName;
        if (apiName && (p.pii || p.isPii)) {
          masked[apiName] = 'MASK';
        }
      }
    }
    const maskedKeys = Object.keys(masked);
    if (maskedKeys.length === 0) {
      return { records: deepClone(records), maskedProperties: {} };
    }
    const out = records.map((rec) => {
      const copy = deepClone(rec);
      for (const mk of maskedKeys) {
        if (mk in copy && copy[mk] !== null && copy[mk] !== undefined) {
          copy[mk] = '***';
        }
      }
      return copy;
    });
    return { records: out, maskedProperties: masked };
  };

  const runQuery = (body: Record<string, unknown>) => {
    const objectName = String(body.objectName ?? '');
    const all = store[objectName] ?? [];
    let matched = all.filter((rec) => evalFilterNode(rec, body.filters));
    if (typeof body.keyword === 'string' && body.keyword.trim()) {
      const kw = body.keyword.trim().toLowerCase();
      matched = matched.filter((rec) => JSON.stringify(rec).toLowerCase().includes(kw));
    }
    if (Array.isArray(body.sorts) && body.sorts.length > 0) {
      const sorts = body.sorts as Array<{ propertyApiName?: string; field?: string; direction?: string }>;
      matched = [...matched].sort((a, b) => {
        for (const s of sorts) {
          const f = s.propertyApiName ?? s.field ?? '';
          const dir = String(s.direction ?? 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
          const va = a[f];
          const vb = b[f];
          if (va === vb) continue;
          if (va === undefined || va === null) return 1;
          if (vb === undefined || vb === null) return -1;
          return va > vb ? dir : -dir;
        }
        return 0;
      });
    }
    const pageSpec = (body.page as { current?: number; size?: number } | undefined) ?? {};
    const current = Math.max(1, Number(pageSpec.current ?? 1));
    const size = Math.max(0, Number(pageSpec.size ?? 50));
    const start = (current - 1) * size;
    const sliced = size === 0 ? [] : matched.slice(start, start + size);

    const projection = (body.projection as { propertyApiNames?: string[] } | undefined)?.propertyApiNames;
    const projected =
      Array.isArray(projection) && projection.length > 0
        ? sliced.map((rec) => {
            const pk = objectByName.get(objectName)?.primaryKeyProperty ?? objectByName.get(objectName)?.primaryKey ?? 'id';
            const out: Record<string, unknown> = {};
            if (pk in rec) out[pk] = rec[pk];
            for (const f of projection) {
              if (f in rec) out[f] = rec[f];
            }
            return out;
          })
        : sliced;

    const { records, maskedProperties } = applyCls(objectName, projected);
    return {
      records,
      dataAsOf: new Date().toISOString(),
      page: {
        current,
        size,
        total: matched.length,
        hasMore: start + records.length < matched.length,
        nextCursor: null,
      },
      maskedProperties,
      warnings: [],
    };
  };

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (faults.latencyMs && faults.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, faults.latencyMs));
    }
    const traceId = nextTraceId();
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const parsedUrl = new URL(urlStr, 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    let bodyJson: Record<string, unknown> = {};
    const rawBody =
      init?.body !== undefined
        ? typeof init.body === 'string'
          ? init.body
          : String(init.body)
        : input instanceof Request && method !== 'GET' && method !== 'HEAD'
          ? await input.clone().text()
          : '';
    if (rawBody.trim()) {
      try {
        bodyJson = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        bodyJson = {};
      }
    }

    // 1. Health & Schema discovery
    if (pathname === '/__mock/health') {
      const schemaObjs = objects.map((o, idx) => toBackendSchemaObject(o, Boolean(faults.simulateDrift && idx === 0)));
      return jsonResponse(
        200,
        {
          ok: true,
          schemaFingerprint: computeSchemaFingerprintFromRaw({ objectTypes: schemaObjs, functions: manifest.functions ?? [] }),
          objects: objects.map((o) => o.name),
          faults: {
            simulateCls: Boolean(faults.simulateCls),
            deny: [...denySet],
            conflictActions: [...conflictSet],
            simulateDrift: Boolean(faults.simulateDrift),
          },
        },
        traceId,
      );
    }

    if (pathname === '/api/v1/ontology/sdk/schema') {
      const schemaObjs = objects.map((o, idx) => toBackendSchemaObject(o, Boolean(faults.simulateDrift && idx === 0)));
      return jsonResponse(
        200,
        {
          code: 200,
          data: {
            workspaceId: manifest.workspaceId ?? 'mock-workspace',
            objectTypes: schemaObjs,
            functions: manifest.functions ?? [],
          },
        },
        traceId,
      );
    }

    if (pathname === '/api/v1/ontology/object-types/schemas') {
      const schemaObjs = objects.map((o, idx) => toBackendSchemaObject(o, Boolean(faults.simulateDrift && idx === 0)));
      return jsonResponse(200, { code: 200, data: schemaObjs }, traceId);
    }

    if (pathname === '/api/v1/ontology/functions') {
      return jsonResponse(200, { code: 200, data: { records: manifest.functions ?? [] } }, traceId);
    }

    if (pathname === '/api/v1/access-control/my-permissions') {
      return jsonResponse(
        200,
        {
          code: 200,
          data: manifest.permissions ?? {
            workspaceId: manifest.workspaceId ?? 'mock-workspace',
            permissions: {
              OBJECT_TYPE: Object.fromEntries(objects.map((o) => [o.name, ['READ', 'WRITE', 'EXECUTE']])),
            },
            globalRoles: ['WS_ADMIN'],
          },
        },
        traceId,
      );
    }

    // 2. Query / Explain / Batch / Facets
    if (pathname === '/api/v1/ontology/query' && method === 'POST') {
      const objName = String(bodyJson.objectName ?? '');
      if (isDenied(`${objName}:READ`, objName)) {
        return jsonResponse(
          403,
          { code: 'FORBIDDEN', message: `Access denied to read object ${objName}`, traceId },
          traceId,
        );
      }
      if (objName && !objectByName.has(objName) && !(objName in store)) {
        return jsonResponse(
          404,
          {
            code: 'NOT_FOUND',
            message: `Unknown object type '${objName}'`,
            details: { candidates: objects.map((o) => o.name) },
            traceId,
          },
          traceId,
        );
      }
      return jsonResponse(200, { code: 200, data: runQuery(bodyJson) }, traceId);
    }

    if ((pathname === '/api/v1/ontology/query:explain' || pathname === '/api/v1/ontology/query/explain') && method === 'POST') {
      const objName = String(bodyJson.objectName ?? '');
      const result = runQuery(bodyJson);
      return jsonResponse(
        200,
        {
          code: 200,
          data: {
            objectName: objName,
            executionEngine: 'MOCK_SANDBOX',
            estimatedRows: result.page.total,
            hasFilters: Boolean(bodyJson.filters),
            sqlPreview: `SELECT * FROM "${objName}"`,
          },
        },
        traceId,
      );
    }

    if (pathname === '/api/v1/ontology/query:batch' && method === 'POST') {
      const queries = (bodyJson.queries as Record<string, Record<string, unknown>> | undefined) ?? {};
      const results: Record<string, unknown> = {};
      for (const [k, q] of Object.entries(queries)) {
        results[k] = { ok: true, result: runQuery(q) };
      }
      return jsonResponse(200, { code: 200, data: { executedAt: new Date().toISOString(), results } }, traceId);
    }

    if (pathname === '/api/v1/ontology/query:facets' && method === 'POST') {
      const objName = String(bodyJson.objectName ?? '');
      const records = store[objName] ?? [];
      const specs = (Array.isArray(bodyJson.facets) ? bodyJson.facets : []) as Array<Record<string, unknown>>;
      const facets: Record<string, unknown> = {};
      for (const spec of specs) {
        const prop = String(spec.propertyApiName ?? '');
        const counts = new Map<string, number>();
        for (const r of records) {
          const key = r[prop] == null ? '' : String(r[prop]);
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        facets[prop] = {
          propertyApiName: prop,
          totalDistinct: counts.size,
          buckets: Array.from(counts.entries()).map(([value, count]) => ({ value, count })),
        };
      }
      return jsonResponse(200, { code: 200, data: { executedAt: new Date().toISOString(), facets } }, traceId);
    }

    // 3. Direct Object CRUD (GET / POST / PUT / DELETE / upsert)
    const objItemMatch = pathname.match(/^\/api\/v1\/ontology\/objects\/([^/]+)\/([^/:]+)$/);
    if (objItemMatch) {
      const objName = decodeURIComponent(objItemMatch[1]!);
      const seg = decodeURIComponent(objItemMatch[2]!);
      const objDef = objectByName.get(objName);
      const pkField = objDef?.primaryKeyProperty ?? objDef?.primaryKey ?? 'id';

      if (seg === 'upsert' && method === 'POST') {
        if (isDenied(`${objName}:WRITE`, objName)) {
          return jsonResponse(403, { code: 'FORBIDDEN', message: `Access denied to write ${objName}`, traceId }, traceId);
        }
        const props = (bodyJson.properties as Record<string, unknown> | undefined) ?? bodyJson;
        const readOnlyBad = (objDef?.properties ?? [])
          .filter((p) => p.readOnly || p.writable === false)
          .map((p) => p.propertyApiName ?? p.apiName)
          .filter((name): name is string => Boolean(name && name in props));
        if (readOnlyBad.length > 0) {
          return jsonResponse(
            400,
            {
              code: 'READONLY_PROPERTY',
              message: `Cannot write read-only property: ${readOnlyBad.join(', ')}`,
              details: { readOnlyProperties: readOnlyBad },
              traceId,
            },
            traceId,
          );
        }
        const pkVal = String(props[pkField] ?? bodyJson.primaryKeyValue ?? `mock-${++seq}`);
        const list = store[objName] ?? (store[objName] = []);
        const idx = list.findIndex((r) => String(r[pkField]) === pkVal);
        const saved = { ...props, [pkField]: pkVal };
        if (idx >= 0) list[idx] = { ...list[idx], ...saved };
        else list.push(saved);
        return jsonResponse(200, { code: 200, data: { primaryKey: pkVal, properties: saved } }, traceId);
      }

      if (method === 'GET') {
        if (isDenied(`${objName}:READ`, objName)) {
          return jsonResponse(403, { code: 'FORBIDDEN', message: `Access denied to read ${objName}`, traceId }, traceId);
        }
        const found = (store[objName] ?? []).find((r) => String(r[pkField]) === seg);
        if (!found) {
          return jsonResponse(404, { code: 'NOT_FOUND', message: `Object ${objName}#${seg} not found`, traceId }, traceId);
        }
        const { records } = applyCls(objName, [found]);
        return jsonResponse(200, { code: 200, data: { primaryKey: seg, properties: records[0] } }, traceId);
      }

      if (method === 'PUT' || method === 'PATCH') {
        if (isDenied(`${objName}:WRITE`, objName)) {
          return jsonResponse(403, { code: 'FORBIDDEN', message: `Access denied to write ${objName}`, traceId }, traceId);
        }
        const list = store[objName] ?? [];
        const idx = list.findIndex((r) => String(r[pkField]) === seg);
        if (idx < 0) {
          return jsonResponse(404, { code: 'NOT_FOUND', message: `Object ${objName}#${seg} not found`, traceId }, traceId);
        }
        const changes = (bodyJson.properties as Record<string, unknown> | undefined) ?? bodyJson;
        list[idx] = { ...list[idx], ...changes };
        return jsonResponse(200, { code: 200, data: { primaryKey: seg, properties: list[idx] } }, traceId);
      }

      if (method === 'DELETE') {
        if (isDenied(`${objName}:WRITE`, `${objName}:DELETE`, objName)) {
          return jsonResponse(403, { code: 'FORBIDDEN', message: `Access denied to delete ${objName}`, traceId }, traceId);
        }
        const list = store[objName] ?? [];
        store[objName] = list.filter((r) => String(r[pkField]) !== seg);
        return jsonResponse(200, { code: 200, data: { deleted: true } }, traceId);
      }
    }

    // 4. Actions 2PC lifecycle (byName: /api/v1/actions/objects/{obj}/actions/{action}/{phase} or legacy /api/v1/actions/objects/{obj}/{action}:{phase})
    const actionMatch = pathname.match(
      /^\/api\/v1\/actions\/(?:objects\/)?([^/]+)\/(?:actions\/)?([^/:]+)(?::|\/)(validate|dry-run|dryRun|stage|run|execute)$/,
    );
    if (actionMatch && method === 'POST') {
      const objName = decodeURIComponent(actionMatch[1]!);
      const actName = decodeURIComponent(actionMatch[2]!);
      const phase = actionMatch[3]!;

      if (isDenied(`${objName}.${actName}`, `${objName}:EXECUTE`, actName)) {
        return jsonResponse(
          403,
          { code: 'FORBIDDEN', message: `Access denied for action ${objName}.${actName}`, traceId },
          traceId,
        );
      }
      if (conflictSet.has(actName) || conflictSet.has(`${objName}.${actName}`)) {
        return jsonResponse(
          409,
          { code: 'CONFLICT', message: `Simulated 409 conflict on action ${objName}.${actName}`, traceId },
          traceId,
        );
      }

      const idempKey = typeof bodyJson.idempotencyKey === 'string' ? bodyJson.idempotencyKey : undefined;
      if (idempKey && phase !== 'validate' && phase !== 'dry-run' && phase !== 'dryRun') {
        const cacheKey = `${objName}.${actName}:${phase}:${idempKey}`;
        if (idempotencyCache[cacheKey]) {
          return jsonResponse(200, { code: 200, data: idempotencyCache[cacheKey] }, traceId);
        }
      }

      const runId = `mock-run-${++seq}`;
      const status =
        phase === 'validate'
          ? 'PENDING'
          : phase === 'dry-run' || phase === 'dryRun'
            ? 'DRY_RUN'
            : phase === 'stage'
              ? 'STAGED'
              : 'SUCCESS';

      const payload: Record<string, unknown> = {
        action_run_id: runId,
        status,
        dry_run: phase === 'dry-run' || phase === 'dryRun',
        stage_id: phase === 'stage' ? `mock-stage-${seq}` : undefined,
        dry_run_result: {
          objectName: objName,
          actionName: actName,
          primaryKeyValue: bodyJson.primaryKeyValue,
          input: bodyJson.input ?? {},
          mockPreview: true,
        },
        result_json: {
          ok: true,
          objectName: objName,
          actionName: actName,
          input: bodyJson.input ?? {},
        },
        trace_id: traceId,
      };
      stagedRuns[runId] = payload;
      if (idempKey && phase !== 'validate' && phase !== 'dry-run' && phase !== 'dryRun') {
        idempotencyCache[`${objName}.${actName}:${phase}:${idempKey}`] = payload;
      }
      return jsonResponse(200, { code: 200, data: payload }, traceId);
    }

    const runActionMatch = pathname.match(/^\/api\/v1\/actions\/runs\/([^/:]+)(?::|\/)(commit|rollback)$/);
    if (runActionMatch && method === 'POST') {
      const runId = decodeURIComponent(runActionMatch[1]!);
      const op = runActionMatch[2]!;
      const existing = stagedRuns[runId];
      if (!existing) {
        return jsonResponse(404, { code: 'NOT_FOUND', message: `Action run ${runId} not found`, traceId }, traceId);
      }
      existing.status = op === 'commit' ? 'COMMITTED' : 'ROLLED_BACK';
      return jsonResponse(200, { code: 200, data: existing }, traceId);
    }

    // 5. Metrics
    const metricMatch = pathname.match(/^\/api\/v1\/ontology\/(?:objects\/([^/]+)\/)?metrics\/([^/:]+)(?::evaluate)?$/);
    if (metricMatch && method === 'POST') {
      const objName = metricMatch[1] ? decodeURIComponent(metricMatch[1]) : String(bodyJson.objectName ?? '');
      const metricName = decodeURIComponent(metricMatch[2]!);
      const rows = store[objName] ?? [];
      return jsonResponse(
        200,
        {
          code: 200,
          data: {
            metricApiName: metricName,
            objectName: objName,
            value: rows.length,
            rows: [{ value: rows.length }],
            maskedProperties: {},
            traceId,
          },
        },
        traceId,
      );
    }

    // 6. Functions
    const fnMatch = pathname.match(/^\/api\/v1\/ontology\/functions\/([^/:]+)(?::|\/)(execute|execute-async|simulate|diagnose)$/);
    if (fnMatch && method === 'POST') {
      const fnName = decodeURIComponent(fnMatch[1]!);
      const mode = fnMatch[2]!;
      const input = (bodyJson.input ?? bodyJson.params ?? bodyJson) as Record<string, unknown>;
      const custom = faults.functionHandlers?.[fnName];
      const output = custom ? custom(input) : { ok: true, functionApiName: fnName, echo: input, mock: true };
      if (mode === 'execute-async') {
        const runId = `mock-fn-run-${++seq}`;
        stagedRuns[runId] = { id: runId, status: 'SUCCEEDED', resultJson: output, traceId };
        return jsonResponse(202, { code: 202, data: stagedRuns[runId] }, traceId);
      }
      return jsonResponse(200, { code: 200, data: { result: output, traceId } }, traceId);
    }

    const fnRunMatch = pathname.match(/^\/api\/v1\/ontology\/functions\/runs\/([^/]+)$/);
    if (fnRunMatch && method === 'GET') {
      const runId = decodeURIComponent(fnRunMatch[1]!);
      const existing = stagedRuns[runId];
      if (!existing) {
        return jsonResponse(404, { code: 'NOT_FOUND', message: `Function run ${runId} not found`, traceId }, traceId);
      }
      return jsonResponse(200, { code: 200, data: existing }, traceId);
    }

    return jsonResponse(
      404,
      { code: 'MOCK_ROUTE_NOT_FOUND', message: `Mock sandbox has no route for ${method} ${pathname}`, traceId },
      traceId,
    );
  }) as typeof globalThis.fetch;

  return {
    fetch: mockFetch,
    getStore: () => store,
    getStagedRuns: () => stagedRuns,
    reset: initStore,
  };
}

/**
 * Convenience wrapper returning a drop-in `fetch` for `new OntologySdk({ baseUrl: 'http://mock.local', fetch: createMockFetch(...) })`.
 */
export function createMockFetch(
  manifest: OntologyMockManifestLike,
  fixtures: OntologyMockFixturesLike = {},
  faults: OntologyMockFaultConfig = {},
): typeof globalThis.fetch {
  return createMockOntologyController(manifest, fixtures, faults).fetch;
}
