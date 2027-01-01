import {
  LoambaseTransportError,
  type ActionOptions,
  type ActionResponse,
  type AggregateOptions,
  type BatchQueryEntry,
  type BatchQueryResult,
  type FacetOptions,
  type LoambaseTransport,
  type QueryOptions,
  type QueryResult,
  type TraverseOptions,
  type ViewGanttParams,
  type ViewGeoParams,
  type ViewTimelineParams,
  type ViewTreeParams,
} from '../transport.js';

export interface DevtoolsCallEntry {
  id: string;
  method: string;
  objectName?: string;
  properties?: string[];
  durationMs: number;
  status: 'ok' | 'error';
  errorCode?: number | string;
  errorMessage?: string;
  rowCount?: number;
  dataAsOf?: string;
  simulated?: boolean;
  timestamp: string;
}

export interface DevtoolsSimulationState {
  transportOverride: 'auto' | 'fixture';
  strictContract: boolean;
  maskedFields: Record<string, string[]>;
  forceStageActions: boolean;
}

export interface AppContractManifest {
  contractVersion?: string;
  objects?: string[];
  objectProperties?: Record<string, string[]>;
  actions?: string[];
  metrics?: string[];
  decisionModels?: string[];
  scenarios?: string[];
  capabilities?: string[];
  [key: string]: unknown;
}

export interface ContractDiffResult {
  hasManifest: boolean;
  undeclaredObjects: string[];
  undeclaredProperties: Record<string, string[]>;
  undeclaredActions: string[];
  hasDrift: boolean;
  patchedManifest: AppContractManifest;
}

const MAX_CALL_ENTRIES = 100;

function collectWhereKeys(where?: Record<string, unknown>, out: Set<string> = new Set()): Set<string> {
  if (!where || typeof where !== 'object') return out;
  if ('conditions' in where && Array.isArray(where.conditions)) {
    for (const c of where.conditions) {
      if (c && typeof c === 'object') {
        const rec = c as Record<string, unknown>;
        const prop = rec.propertyApiName ?? rec.field;
        if (typeof prop === 'string' && prop.trim()) {
          out.add(prop.trim());
        } else if (Array.isArray(rec.conditions)) {
          collectWhereKeys(rec, out);
        }
      }
    }
    return out;
  }
  for (const key of Object.keys(where)) {
    if (key && !key.startsWith('$')) out.add(key);
  }
  return out;
}

function extractQueryProps(options?: QueryOptions): string[] {
  if (!options) return [];
  const props = new Set<string>();
  if (Array.isArray(options.select)) {
    for (const col of options.select) {
      if (typeof col === 'string' && col.trim()) props.add(col.trim());
    }
  }
  collectWhereKeys(options.where, props);
  if (Array.isArray(options.orderBy)) {
    for (const item of options.orderBy) {
      const col = item?.propertyApiName || item?.field;
      if (typeof col === 'string' && col.trim()) props.add(col.trim());
    }
  }
  return Array.from(props);
}

function extractAggregateProps(options?: AggregateOptions): string[] {
  if (!options) return [];
  const props = new Set<string>();
  collectWhereKeys(options.where, props);
  if (Array.isArray(options.groupBy)) {
    for (const g of options.groupBy) {
      if (typeof g === 'string' && g.trim()) props.add(g.trim());
      else if (g && typeof g === 'object') {
        const col = (g as { propertyApiName?: string; field?: string }).propertyApiName
          || (g as { field?: string }).field;
        if (typeof col === 'string' && col.trim()) props.add(col.trim());
      }
    }
  }
  if (Array.isArray(options.metrics)) {
    for (const m of options.metrics) {
      const col = m?.propertyApiName || m?.field;
      if (typeof col === 'string' && col.trim()) props.add(col.trim());
    }
  }
  return Array.from(props);
}

function extractFacetProps(options?: FacetOptions): string[] {
  if (!options) return [];
  const props = new Set<string>();
  collectWhereKeys(options.where, props);
  for (const f of options.facets || []) {
    if (typeof f === 'string' && f.trim()) props.add(f.trim());
    else if (f && typeof f === 'object' && typeof f.propertyApiName === 'string') {
      props.add(f.propertyApiName.trim());
    }
  }
  return Array.from(props);
}

function applyMaskedSimulation<T>(
  objectName: string,
  result: QueryResult<T>,
  maskedFields: Record<string, string[]>,
): { result: QueryResult<T>; simulated: boolean } {
  const fields = maskedFields[objectName];
  if (!fields || fields.length === 0) return { result, simulated: false };
  const maskedSet = new Set(fields);
  const maskedProperties: Record<string, string> = { ...(result.maskedProperties || {}) };
  for (const f of maskedSet) maskedProperties[f] = 'MASKED_SIMULATED';
  const records = (result.records || []).map((row) => {
    if (!row || typeof row !== 'object') return row;
    const copy = { ...(row as Record<string, unknown>) };
    for (const f of maskedSet) {
      if (f in copy) copy[f] = '***';
    }
    return copy as T;
  });
  return {
    result: { ...result, records, maskedProperties },
    simulated: true,
  };
}

export class LoambaseDevtoolsController {
  private calls: DevtoolsCallEntry[] = [];
  private listeners = new Set<() => void>();
  private callCounter = 0;
  private observedObjects = new Set<string>();
  private observedProperties = new Map<string, Set<string>>();
  private observedActions = new Set<string>();
  private manifest: AppContractManifest | null = null;
  private manifestUrl: string | null = null;
  private transportMode: 'bridge' | 'fixture' | 'http' = 'fixture';
  private simulation: DevtoolsSimulationState = {
    transportOverride: 'auto',
    strictContract: false,
    maskedFields: {},
    forceStageActions: false,
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  getCalls(): DevtoolsCallEntry[] {
    return this.calls;
  }

  getSimulation(): DevtoolsSimulationState {
    return this.simulation;
  }

  getManifest(): AppContractManifest | null {
    return this.manifest;
  }

  getManifestUrl(): string | null {
    return this.manifestUrl;
  }

  getTransportMode(): 'bridge' | 'fixture' | 'http' {
    return this.simulation.transportOverride === 'fixture' ? 'fixture' : this.transportMode;
  }

  setManifest(manifest: AppContractManifest | null, url?: string): void {
    this.manifest = manifest;
    this.manifestUrl = url ?? this.manifestUrl;
    this.emit();
  }

  async loadManifest(url = './loambase.app.json'): Promise<AppContractManifest | null> {
    if (typeof fetch !== 'function') return null;
    try {
      const resp = await fetch(url, { cache: 'no-store' });
      if (!resp.ok) return null;
      const json = (await resp.json()) as AppContractManifest;
      this.manifest = json;
      this.manifestUrl = url;
      this.emit();
      return json;
    } catch {
      return null;
    }
  }

  updateSimulation(patch: Partial<DevtoolsSimulationState>): void {
    this.simulation = { ...this.simulation, ...patch };
    this.emit();
  }

  addMaskedField(objectName: string, fieldName: string): void {
    const obj = objectName.trim();
    const field = fieldName.trim();
    if (!obj || !field) return;
    const prev = this.simulation.maskedFields[obj] || [];
    if (prev.includes(field)) return;
    this.simulation = {
      ...this.simulation,
      maskedFields: {
        ...this.simulation.maskedFields,
        [obj]: [...prev, field],
      },
    };
    this.emit();
  }

  removeMaskedField(objectName: string, fieldName: string): void {
    const prev = this.simulation.maskedFields[objectName] || [];
    const next = prev.filter((f) => f !== fieldName);
    const maskedFields = { ...this.simulation.maskedFields };
    if (next.length === 0) delete maskedFields[objectName];
    else maskedFields[objectName] = next;
    this.simulation = { ...this.simulation, maskedFields };
    this.emit();
  }

  clearCalls(): void {
    this.calls = [];
    this.emit();
  }

  clearObservations(): void {
    this.observedObjects.clear();
    this.observedProperties.clear();
    this.observedActions.clear();
    this.emit();
  }

  private observeObject(objectName?: string, properties?: string[]): void {
    if (!objectName) return;
    const cleanObj = objectName.trim();
    if (!cleanObj) return;
    this.observedObjects.add(cleanObj);
    if (properties && properties.length > 0) {
      let set = this.observedProperties.get(cleanObj);
      if (!set) {
        set = new Set<string>();
        this.observedProperties.set(cleanObj, set);
      }
      for (const p of properties) {
        if (p && p.trim()) set.add(p.trim());
      }
    }
  }

  private observeAction(objectName: string, actionName: string): void {
    if (!objectName || !actionName) return;
    this.observedActions.add(`${objectName.trim()}.${actionName.trim()}`);
  }

  private record(entry: Omit<DevtoolsCallEntry, 'id' | 'timestamp'>): void {
    this.callCounter += 1;
    const full: DevtoolsCallEntry = {
      ...entry,
      id: `call-${this.callCounter}`,
      timestamp: new Date().toISOString(),
    };
    this.calls = [full, ...this.calls].slice(0, MAX_CALL_ENTRIES);
    this.emit();
  }

  private assertContract(objectName: string, properties: string[]): void {
    if (!this.simulation.strictContract || !this.manifest) return;
    const allowedObjects = this.manifest.objects || [];
    if (allowedObjects.length > 0 && !allowedObjects.includes(objectName)) {
      throw new LoambaseTransportError(
        403,
        `[Devtools Strict] Object "${objectName}" is not declared in loambase.app.json`,
        'devtools-strict-contract',
      );
    }
    const allowedProps = this.manifest.objectProperties?.[objectName];
    if (allowedProps && allowedProps.length > 0) {
      const denied = properties.filter((p) => !allowedProps.includes(p));
      if (denied.length > 0) {
        throw new LoambaseTransportError(
          403,
          `[Devtools Strict] Undeclared properties on "${objectName}": ${denied.join(', ')}`,
          'devtools-strict-contract',
        );
      }
    }
  }

  computeContractDiff(): ContractDiffResult {
    const base: AppContractManifest = this.manifest
      ? JSON.parse(JSON.stringify(this.manifest))
      : { contractVersion: '2.2', objects: [], objectProperties: {}, actions: [] };

    const declaredObjects = new Set(base.objects || []);
    const declaredActions = new Set(base.actions || []);
    const declaredPropsMap = base.objectProperties || {};

    const undeclaredObjects: string[] = [];
    const undeclaredProperties: Record<string, string[]> = {};
    const undeclaredActions: string[] = [];

    for (const obj of Array.from(this.observedObjects).sort()) {
      if (!declaredObjects.has(obj)) {
        undeclaredObjects.push(obj);
      }
      const observed = this.observedProperties.get(obj);
      if (observed && observed.size > 0) {
        const declared = new Set(declaredPropsMap[obj] || []);
        const missing = Array.from(observed).filter((p) => !declared.has(p)).sort();
        if (missing.length > 0) {
          undeclaredProperties[obj] = missing;
        }
      }
    }

    for (const act of Array.from(this.observedActions).sort()) {
      if (!declaredActions.has(act)) {
        undeclaredActions.push(act);
      }
    }

    const patchedObjects = Array.from(new Set([...(base.objects || []), ...undeclaredObjects])).sort();
    const patchedProps: Record<string, string[]> = { ...(base.objectProperties || {}) };
    for (const [obj, missing] of Object.entries(undeclaredProperties)) {
      patchedProps[obj] = Array.from(new Set([...(patchedProps[obj] || []), ...missing])).sort();
    }
    const patchedActions = Array.from(new Set([...(base.actions || []), ...undeclaredActions])).sort();

    return {
      hasManifest: this.manifest !== null,
      undeclaredObjects,
      undeclaredProperties,
      undeclaredActions,
      hasDrift:
        undeclaredObjects.length > 0 ||
        Object.keys(undeclaredProperties).length > 0 ||
        undeclaredActions.length > 0,
      patchedManifest: {
        ...base,
        objects: patchedObjects,
        objectProperties: patchedProps,
        actions: patchedActions,
      },
    };
  }

  private pickTransport(primary: LoambaseTransport, fixtureFallback?: LoambaseTransport): LoambaseTransport {
    if (this.simulation.transportOverride === 'fixture' && fixtureFallback) {
      return fixtureFallback;
    }
    return primary;
  }

  private async trace<T>(
    method: string,
    objectName: string | undefined,
    properties: string[] | undefined,
    fn: () => Promise<{ value: T; rowCount?: number; dataAsOf?: string; simulated?: boolean }>,
  ): Promise<T> {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const { value, rowCount, dataAsOf, simulated } = await fn();
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.record({
        method,
        objectName,
        properties,
        durationMs: Math.max(0, Math.round(end - start)),
        status: 'ok',
        rowCount,
        dataAsOf,
        simulated,
      });
      return value;
    } catch (err) {
      const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const errorCode =
        err instanceof LoambaseTransportError
          ? err.code
          : (err as { code?: number })?.code;
      this.record({
        method,
        objectName,
        properties,
        durationMs: Math.max(0, Math.round(end - start)),
        status: 'error',
        errorCode,
        errorMessage: err instanceof Error ? err.message : String(err),
        simulated:
          err instanceof LoambaseTransportError && err.traceId === 'devtools-strict-contract',
      });
      throw err;
    }
  }

  wrapTransport(primary: LoambaseTransport, fixtureFallback?: LoambaseTransport): LoambaseTransport {
    this.transportMode = primary.mode;
    const ctrl = this;

    const wrapped: LoambaseTransport = {
      ...primary,
      get mode() {
        return ctrl.pickTransport(primary, fixtureFallback).mode;
      },

      async query<T = Record<string, unknown>>(objectName: string, options?: QueryOptions): Promise<QueryResult<T>> {
        const props = extractQueryProps(options);
        ctrl.observeObject(objectName, props);
        return ctrl.trace('query', objectName, props, async () => {
          ctrl.assertContract(objectName, props);
          const target = ctrl.pickTransport(primary, fixtureFallback);
          const raw = await target.query<T>(objectName, options);
          const { result, simulated } = applyMaskedSimulation(
            objectName,
            raw,
            ctrl.simulation.maskedFields,
          );
          return {
            value: result,
            rowCount: result.records?.length ?? 0,
            dataAsOf: result.dataAsOf,
            simulated: simulated || target !== primary,
          };
        });
      },

      async queryBatch(
        queries: Record<string, BatchQueryEntry>,
        options?: { failFast?: boolean; signal?: AbortSignal },
      ): Promise<BatchQueryResult> {
        const keys = Object.keys(queries);
        for (const entry of Object.values(queries)) {
          const props =
            entry.kind === 'aggregate'
              ? extractAggregateProps(entry.options as AggregateOptions | undefined)
              : entry.kind === 'traverse'
                ? []
                : extractQueryProps(entry.options as QueryOptions | undefined);
          ctrl.observeObject(entry.objectName, props);
        }
        return ctrl.trace('queryBatch', keys.join(', '), undefined, async () => {
          for (const entry of Object.values(queries)) {
            const props =
              entry.kind === 'aggregate'
                ? extractAggregateProps(entry.options as AggregateOptions | undefined)
                : entry.kind === 'traverse'
                  ? []
                  : extractQueryProps(entry.options as QueryOptions | undefined);
            ctrl.assertContract(entry.objectName, props);
          }
          const target = ctrl.pickTransport(primary, fixtureFallback);
          if (!target.queryBatch) {
            throw new LoambaseTransportError(501, 'Transport does not support queryBatch');
          }
          const res = await target.queryBatch(queries, options);
          let simulated = target !== primary;
          let totalRows = 0;
          const patchedResults: BatchQueryResult['results'] = {};
          for (const [k, item] of Object.entries(res.results || {})) {
            const entry = queries[k];
            if (item.ok && entry && item.result && typeof item.result === 'object' && 'records' in item.result) {
              const applied = applyMaskedSimulation(
                entry.objectName,
                item.result as QueryResult<Record<string, unknown>>,
                ctrl.simulation.maskedFields,
              );
              patchedResults[k] = { ...item, result: applied.result };
              totalRows += applied.result.records?.length ?? 0;
              if (applied.simulated) simulated = true;
            } else {
              patchedResults[k] = item;
            }
          }
          return {
            value: { ...res, results: patchedResults },
            rowCount: totalRows,
            dataAsOf: res.executedAt,
            simulated,
          };
        });
      },

      async facets(objectName: string, options: FacetOptions) {
        const props = extractFacetProps(options);
        ctrl.observeObject(objectName, props);
        return ctrl.trace('facets', objectName, props, async () => {
          ctrl.assertContract(objectName, props);
          const target = ctrl.pickTransport(primary, fixtureFallback);
          if (!target.facets) {
            throw new LoambaseTransportError(501, 'Transport does not support facets');
          }
          const value = await target.facets(objectName, options);
          return { value, dataAsOf: value.executedAt, simulated: target !== primary };
        });
      },

      async aggregate<T = Record<string, unknown>>(objectName: string, options: AggregateOptions) {
        const props = extractAggregateProps(options);
        ctrl.observeObject(objectName, props);
        return ctrl.trace('aggregate', objectName, props, async () => {
          ctrl.assertContract(objectName, props);
          const target = ctrl.pickTransport(primary, fixtureFallback);
          if (!target.aggregate) {
            throw new LoambaseTransportError(501, 'Transport does not support aggregate');
          }
          const value = await target.aggregate<T>(objectName, options);
          return {
            value,
            rowCount: value.records?.length ?? 0,
            dataAsOf: value.dataAsOf,
            simulated: target !== primary,
          };
        });
      },

      async traverse(objectName: string, options: TraverseOptions) {
        ctrl.observeObject(objectName);
        return ctrl.trace('traverse', objectName, undefined, async () => {
          ctrl.assertContract(objectName, []);
          const target = ctrl.pickTransport(primary, fixtureFallback);
          if (!target.traverse) {
            throw new LoambaseTransportError(501, 'Transport does not support traverse');
          }
          const value = await target.traverse(objectName, options);
          return {
            value,
            rowCount: value.graph?.nodes?.length ?? 0,
            simulated: target !== primary,
          };
        });
      },

      async runAction(objectName: string, actionName: string, options?: ActionOptions): Promise<ActionResponse> {
        ctrl.observeObject(objectName);
        ctrl.observeAction(objectName, actionName);
        return ctrl.trace(`runAction:${actionName}`, objectName, undefined, async () => {
          if (ctrl.simulation.forceStageActions) {
            return {
              value: {
                status: 'STAGED',
                stage_id: `sim_stage_${Date.now()}`,
                affectedObjects: [objectName],
                warnings: ['[Devtools Simulated] Action forced into STAGED approval state'],
              },
              simulated: true,
            };
          }
          const target = ctrl.pickTransport(primary, fixtureFallback);
          const value = await target.runAction(objectName, actionName, options);
          return { value, simulated: target !== primary };
        });
      },

      async stageAction(objectName: string, actionName: string, options?: ActionOptions): Promise<ActionResponse> {
        ctrl.observeObject(objectName);
        ctrl.observeAction(objectName, actionName);
        return ctrl.trace(`stageAction:${actionName}`, objectName, undefined, async () => {
          const target = ctrl.pickTransport(primary, fixtureFallback);
          const value = await target.stageAction(objectName, actionName, options);
          return { value, simulated: target !== primary };
        });
      },

      async dryRunAction(objectName: string, actionName: string, options?: ActionOptions) {
        ctrl.observeObject(objectName);
        ctrl.observeAction(objectName, actionName);
        return ctrl.trace(`dryRunAction:${actionName}`, objectName, undefined, async () => {
          const target = ctrl.pickTransport(primary, fixtureFallback);
          if (!target.dryRunAction) {
            throw new LoambaseTransportError(501, 'Transport does not support dryRunAction');
          }
          const value = await target.dryRunAction(objectName, actionName, options);
          return { value, simulated: target !== primary };
        });
      },

      async getSchema(objectName: string) {
        ctrl.observeObject(objectName);
        return ctrl.trace('getSchema', objectName, undefined, async () => {
          const target = ctrl.pickTransport(primary, fixtureFallback);
          if (!target.getSchema) {
            throw new LoambaseTransportError(501, 'Transport does not support getSchema');
          }
          const value = await target.getSchema(objectName);
          return { value, simulated: target !== primary };
        });
      },

      views: primary.views || fixtureFallback?.views
        ? {
            async geo(params: ViewGeoParams) {
              const layers = params.layers || [];
              const layerObjs = layers.map((l) => l.objectName);
              const targetNames = layerObjs.length > 0 ? layerObjs : params.objectName ? [params.objectName] : [];
              for (const l of layers) {
                const cols = [l.latField, l.lngField, l.tooltipField].filter((c): c is string => Boolean(c));
                ctrl.observeObject(l.objectName, cols);
              }
              if (layers.length === 0 && params.objectName) {
                const cols = [params.latField, params.lngField, params.tooltipField].filter((c): c is string => Boolean(c));
                ctrl.observeObject(params.objectName, cols);
              }
              return ctrl.trace('views.geo', targetNames.join(', '), undefined, async () => {
                for (const l of layers) {
                  const cols = [l.latField, l.lngField, l.tooltipField].filter((c): c is string => Boolean(c));
                  ctrl.assertContract(l.objectName, cols);
                }
                if (layers.length === 0 && params.objectName) {
                  const cols = [params.latField, params.lngField, params.tooltipField].filter((c): c is string => Boolean(c));
                  ctrl.assertContract(params.objectName, cols);
                }
                const target = ctrl.pickTransport(primary, fixtureFallback);
                if (!target.views?.geo) {
                  throw new LoambaseTransportError(501, 'Transport does not support views.geo');
                }
                const value = await target.views.geo(params);
                const features = (value as { features?: unknown[] }).features;
                return {
                  value,
                  rowCount: Array.isArray(features) ? features.length : undefined,
                  simulated: target !== primary,
                };
              });
            },
            async gantt(params: ViewGanttParams) {
              ctrl.observeObject(params.taskObjectName);
              return ctrl.trace('views.gantt', params.taskObjectName, undefined, async () => {
                const target = ctrl.pickTransport(primary, fixtureFallback);
                if (!target.views?.gantt) {
                  throw new LoambaseTransportError(501, 'Transport does not support views.gantt');
                }
                const value = await target.views.gantt(params);
                return { value, simulated: target !== primary };
              });
            },
            async timeline(params: ViewTimelineParams) {
              ctrl.observeObject(params.subjectObjectName);
              return ctrl.trace('views.timeline', params.subjectObjectName, undefined, async () => {
                const target = ctrl.pickTransport(primary, fixtureFallback);
                if (!target.views?.timeline) {
                  throw new LoambaseTransportError(501, 'Transport does not support views.timeline');
                }
                const value = await target.views.timeline(params);
                return { value, simulated: target !== primary };
              });
            },
            async tree(params: ViewTreeParams) {
              ctrl.observeObject(params.rootObjectName);
              return ctrl.trace('views.tree', params.rootObjectName, undefined, async () => {
                const target = ctrl.pickTransport(primary, fixtureFallback);
                if (!target.views?.tree) {
                  throw new LoambaseTransportError(501, 'Transport does not support views.tree');
                }
                const value = await target.views.tree(params);
                return { value, simulated: target !== primary };
              });
            },
          }
        : undefined,
    };

    return wrapped;
  }
}

export function createDevtoolsController(): LoambaseDevtoolsController {
  return new LoambaseDevtoolsController();
}
