import type { ObjectSchemaRespVo } from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import { OntologyRuntimeError } from '../utils/errors.js';
import { runtimeRequestJson } from '../utils/http.js';
import type {
  CatalogAction,
  CatalogDimension,
  CatalogLink,
  CatalogMatch,
  CatalogMatchKind,
  CatalogMetric,
  CatalogObject,
  CatalogPath,
  CatalogPathStep,
  CatalogProperty,
  FindPathsOptions,
} from './types.js';

export interface SchemaCatalogOptions {
  /** 元数据缓存 TTL，默认 60s。 */
  ttlMs?: number;
  /** 是否包含计算属性，默认 true（问数需要派生字段）。 */
  includeComputed?: boolean;
}

function mergeDictEntries(
  target: Record<string, string>,
  source: Record<string, string> | undefined,
  override: boolean,
): void {
  if (!source) return;
  for (const [rawKey, rawLabel] of Object.entries(source)) {
    const key = rawKey.trim();
    const label = typeof rawLabel === 'string' ? rawLabel.trim() : '';
    if (!key || !label) continue;
    if (override || !(key in target)) {
      target[key] = label;
    }
  }
}

function toProperty(
  property: NonNullable<ObjectSchemaRespVo['properties']>[number],
): CatalogProperty | undefined {
  if (!property.propertyApiName) return undefined;
  const enumConfig = property.metaConfigJson?.enumConfig;
  const mergedLabels: Record<string, string> = {};
  mergeDictEntries(mergedLabels, property.metaConfigJson?.semantics?.dictMapping, true);
  mergeDictEntries(mergedLabels, property.enumDictMapping, true);
  for (const item of enumConfig?.values ?? []) {
    if (!item.key) continue;
    mergedLabels[item.key] = item.displayName ?? item.key;
  }

  const enumLabels = Object.keys(mergedLabels).length > 0 ? mergedLabels : undefined;
  const configValues = enumConfig?.values
    ?.map((value) => value.key)
    .filter((value): value is string => Boolean(value));
  const enumValues =
    configValues && configValues.length > 0
      ? configValues
      : enumLabels
        ? Object.keys(enumLabels)
        : undefined;

  return {
    apiName: property.propertyApiName,
    displayName: property.displayName,
    description: property.description,
    dataType: property.dataType,
    isSearchable: property.isSearchable,
    isSortable: property.isSortable,
    isGroupable: property.isGroupable,
    isTitleProperty: property.isTitleProperty,
    isPii: property.isPii,
    propertyKind: property.propertyKind,
    semanticType: property.metaConfigJson?.semantics?.semanticType,
    enumValues,
    enumLabels,
    computeConfigJson: property.computeConfigJson,
    dependencySpecJson: property.dependencySpecJson,
    lineageSpecJson: property.lineageSpecJson,
  };
}

function toDimension(
  dimension: NonNullable<ObjectSchemaRespVo['dimensions']>[number],
): CatalogDimension | undefined {
  if (!dimension.propertyApiName) return undefined;
  return {
    propertyApiName: dimension.propertyApiName,
    displayName: dimension.displayName,
    description: dimension.description,
    dataType: dimension.dataType,
    dictMapping: dimension.dictMapping,
  };
}

function toMetric(
  metric: NonNullable<ObjectSchemaRespVo['metrics']>[number],
): CatalogMetric | undefined {
  if (!metric.metricApiName) return undefined;
  return {
    metricApiName: metric.metricApiName,
    displayName: metric.displayName,
    description: metric.description,
    metricType: metric.metricType,
    defaultOperator: metric.defaultOperator,
    basePropertyApiName: metric.basePropertyApiName,
    expression: metric.expression,
    relationPath: metric.relationPath,
    unit: metric.unit,
    format: metric.format,
  };
}

function nonEmptyArray(items: string[] | undefined): string[] | undefined {
  if (!items) return undefined;
  const cleaned = items.map((item) => item.trim()).filter(Boolean);
  return cleaned.length > 0 ? [...new Set(cleaned)] : undefined;
}

function toLink(
  sourceObjectName: string,
  link: NonNullable<ObjectSchemaRespVo['links']>[number],
): CatalogLink | undefined {
  if (!link.linkName) return undefined;
  const targetObjectName =
    link.targetObjectName ?? link.relatedObjectName ?? undefined;
  if (!targetObjectName) return undefined;
  return {
    linkName: link.linkName,
    displayName: link.displayName,
    description: link.description,
    sourceObjectName,
    targetObjectName,
    direction: link.direction,
    cardinality: link.cardinality,
    semanticType: link.semanticType,
    causeMeasures: nonEmptyArray(link.causeMeasures),
    effectMeasures: nonEmptyArray(link.effectMeasures),
    polarity: link.polarity,
    graphLabel: link.graphLabel,
    weight: link.weight,
    lag: link.lag,
    hierarchical: link.joinConditionJson?.hierarchical,
    sourceRole: link.joinConditionJson?.sourceRole,
    targetRole: link.joinConditionJson?.targetRole,
  };
}

function toAction(
  action: NonNullable<ObjectSchemaRespVo['actions']>[number],
): CatalogAction | undefined {
  if (!action.apiName) return undefined;
  return {
    actionId: action.actionId,
    apiName: action.apiName,
    displayName: action.displayName,
    bindingType: action.bindingType,
    type: action.type,
  };
}

function normalizeObject(schema: ObjectSchemaRespVo): CatalogObject | undefined {
  if (!schema.name) return undefined;
  const objectName = schema.name;
  const properties = (schema.properties ?? [])
    .map(toProperty)
    .filter((item): item is CatalogProperty => item !== undefined);
  const dimensions = (schema.dimensions ?? [])
    .map(toDimension)
    .filter((item): item is CatalogDimension => item !== undefined);

  if (dimensions.length > 0) {
    const propertyByName = new Map(
      properties.map((property) => [property.apiName.toLowerCase(), property]),
    );
    for (const dimension of dimensions) {
      if (!dimension.dictMapping) continue;
      const target = propertyByName.get(dimension.propertyApiName.toLowerCase());
      if (!target) continue;
      const merged: Record<string, string> = { ...(target.enumLabels ?? {}) };
      mergeDictEntries(merged, dimension.dictMapping, false);
      if (Object.keys(merged).length > 0) {
        target.enumLabels = merged;
        if (!target.enumValues || target.enumValues.length === 0) {
          target.enumValues = Object.keys(merged);
        }
      }
    }
  }

  const actions = (schema.actions ?? [])
    .map(toAction)
    .filter((item): item is CatalogAction => item !== undefined);

  return {
    apiName: objectName,
    displayName: schema.displayName,
    description: schema.description,
    primaryKeyProperty: schema.primaryKeyProperty,
    synonyms: nonEmptyArray(schema.synonyms),
    properties,
    dimensions,
    timeDimensions: (schema.timeDimensions ?? [])
      .map(toDimension)
      .filter((item): item is CatalogDimension => item !== undefined),
    metrics: (schema.metrics ?? [])
      .map(toMetric)
      .filter((item): item is CatalogMetric => item !== undefined),
    links: (schema.links ?? [])
      .map((link) => toLink(objectName, link))
      .filter((item): item is CatalogLink => item !== undefined),
    actions: actions.length > 0 ? actions : undefined,
    queryCapabilities: schema.queryCapabilities,
    datasetBindingMode: schema.datasetBindingMode,
  };
}

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function longestCommonSubstringLength(a: string, b: string): number {
  if (!a || !b) return 0;
  let best = 0;
  let previous = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    const current = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j += 1) {
      if (a[i - 1] === b[j - 1]) {
        current[j] = previous[j - 1]! + 1;
        if (current[j]! > best) best = current[j]!;
      }
    }
    previous = current;
  }
  return best;
}

function scoreText(query: string, candidate: string | undefined): number {
  const q = norm(query);
  const text = norm(candidate);
  if (!q || !text) return 0;
  if (text === q) return 100;
  if (text.startsWith(q)) return 70;
  if (text.includes(q)) return 50;
  // 中文没有空格分词，退化为逐字包含；英文按空白分词。
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const matched = tokens.filter((token) => text.includes(token)).length;
    if (matched > 0) return 20 + (matched / tokens.length) * 20;
  }
  // 长中文短语（如“呆滞物料总数”）很难整段命中指标描述，用最长公共子串
  // 提供部分匹配分，避免“呆滞物料数量”这类近似指标被漏掉。
  const common = longestCommonSubstringLength(q, text);
  if (common >= 2) {
    return Math.min(40, (common / Math.max(q.length, 2)) * 40);
  }
  return 0;
}

function bestScore(query: string, ...values: Array<string | undefined>): number {
  return Math.max(0, ...values.map((value) => scoreText(query, value)));
}

/**
 * 本体 Schema 目录：批量拉取 `/object-types/schemas`，归一化为问数友好的结构，
 * 并把对象/关系注册回 {@link OntologyClient}，让 `RuntimeRepository` 等旧 API 同步可用。
 *
 * 缓存默认 60s；同一实例并发 load 会复用同一个 Promise。
 */
export class SchemaCatalog {
  private objectsByName = new Map<string, CatalogObject>();
  private objectByDisplayName = new Map<string, CatalogObject>();
  private objectBySynonym = new Map<string, CatalogObject>();
  private readonly ttlMs: number;
  private readonly includeComputed: boolean;
  private loadedAt = 0;
  private loading?: Promise<this>;

  constructor(
    readonly client: OntologyClient,
    options: SchemaCatalogOptions = {},
  ) {
    this.ttlMs = options.ttlMs ?? 60_000;
    this.includeComputed = options.includeComputed ?? true;
  }

  get isLoaded(): boolean {
    return this.objectsByName.size > 0;
  }

  get objects(): CatalogObject[] {
    return [...this.objectsByName.values()];
  }

  async load(options: { force?: boolean } = {}): Promise<this> {
    if (!options.force && this.isLoaded && Date.now() - this.loadedAt < this.ttlMs) {
      return this;
    }
    if (this.loading) return this.loading;

    this.loading = this.fetchAndRegister().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  invalidate(): void {
    this.loadedAt = 0;
    this.objectsByName.clear();
    this.objectByDisplayName.clear();
    this.objectBySynonym.clear();
  }

  getObject(nameOrDisplayName: string): CatalogObject | undefined {
    const key = norm(nameOrDisplayName);
    return (
      this.objectsByName.get(key) ??
      this.objectByDisplayName.get(key) ??
      this.objectBySynonym.get(key) ??
      this.objectsByName.get(norm(nameOrDisplayName.replace(/\s+/g, '')))
    );
  }

  requireObject(nameOrDisplayName: string): CatalogObject {
    const object = this.getObject(nameOrDisplayName);
    if (!object) {
      throw new OntologyRuntimeError(
        `未知对象 ${nameOrDisplayName}。可用对象：${this.objects
          .map((item) => item.apiName)
          .join(', ')}`,
      );
    }
    return object;
  }

  resolveProperty(
    objectName: string,
    nameOrDisplayName: string,
  ): CatalogProperty | undefined {
    const object = this.getObject(objectName);
    if (!object) return undefined;
    const key = norm(nameOrDisplayName);
    return object.properties.find(
      (property) =>
        norm(property.apiName) === key ||
        norm(property.displayName) === key ||
        norm(property.apiName.replace(/_/g, '')) === key.replace(/_/g, ''),
    );
  }

  resolveMetric(
    objectName: string,
    nameOrDisplayName: string,
  ): CatalogMetric | undefined {
    const object = this.getObject(objectName);
    if (!object) return undefined;
    const key = norm(nameOrDisplayName);
    return object.metrics.find(
      (metric) =>
        norm(metric.metricApiName) === key ||
        norm(metric.displayName) === key,
    );
  }

  resolveLink(
    objectName: string,
    nameOrDisplayName: string,
  ): CatalogLink | undefined {
    const object = this.getObject(objectName);
    if (!object) return undefined;
    const key = norm(nameOrDisplayName);
    return object.links.find(
      (link) =>
        norm(link.linkName) === key || norm(link.displayName) === key,
    );
  }

  search(
    query: string,
    options: { kinds?: CatalogMatchKind[]; limit?: number } = {},
  ): CatalogMatch[] {
    const kinds = new Set<CatalogMatchKind>(
      options.kinds ?? ['object', 'property', 'metric', 'link'],
    );
    const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
    const matches: CatalogMatch[] = [];

    for (const object of this.objects) {
      if (kinds.has('object')) {
        const score = bestScore(
          query,
          object.apiName,
          object.displayName,
          object.description,
          ...(object.synonyms ?? []),
        );
        if (score > 0 || !query.trim()) {
          matches.push({
            kind: 'object',
            objectName: object.apiName,
            objectDisplayName: object.displayName,
            name: object.apiName,
            displayName: object.displayName,
            description: object.description,
            score,
          });
        }
      }

      if (kinds.has('metric')) {
        for (const metric of object.metrics) {
          const score = bestScore(
            query,
            metric.metricApiName,
            metric.displayName,
            metric.description,
          );
          if (score > 0) {
            matches.push({
              kind: 'metric',
              objectName: object.apiName,
              objectDisplayName: object.displayName,
              name: metric.metricApiName,
              displayName: metric.displayName,
              description: metric.description,
              dataType: metric.unit ? `unit:${metric.unit}` : undefined,
              score,
            });
          }
        }
      }

      if (kinds.has('property')) {
        for (const property of object.properties) {
          const enumSearchTerms = Object.values(property.enumLabels ?? {}).slice(0, 30);
          const score = bestScore(
            query,
            property.apiName,
            property.displayName,
            property.description,
            ...enumSearchTerms,
          );
          if (score > 0) {
            matches.push({
              kind: 'property',
              objectName: object.apiName,
              objectDisplayName: object.displayName,
              name: property.apiName,
              displayName: property.displayName,
              description: property.description,
              dataType: property.dataType,
              score,
            });
          }
        }
      }

      if (kinds.has('link')) {
        for (const link of object.links) {
          const score = bestScore(
            query,
            link.linkName,
            link.displayName,
            link.description,
            link.targetObjectName,
            link.graphLabel,
            link.semanticType,
          );
          if (score > 0) {
            matches.push({
              kind: 'link',
              objectName: object.apiName,
              objectDisplayName: object.displayName,
              name: link.linkName,
              displayName: link.displayName,
              description: link.description,
              dataType: link.targetObjectName,
              score,
            });
          }
        }
      }
    }

    return matches
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  /**
   * 基于内存本体关系图执行 BFS 多跳路径搜索，支持按方向与 semanticType 过滤。
   */
  findPaths(
    fromObjectName: string,
    toObjectName?: string,
    options: FindPathsOptions = {},
  ): CatalogPath[] {
    const startObj = this.getObject(fromObjectName);
    if (!startObj) return [];
    const targetObj = toObjectName ? this.getObject(toObjectName) : undefined;
    if (toObjectName && !targetObj) return [];

    const direction = options.direction ?? 'BOTH';
    const maxDepth = Math.min(Math.max(Math.trunc(options.maxDepth ?? 3), 1), 4);
    const maxPaths = Math.min(
      Math.max(Math.trunc(options.maxPaths ?? (targetObj ? 5 : 15)), 1),
      50,
    );
    const semanticSet =
      options.semanticTypes && options.semanticTypes.length > 0
        ? new Set(options.semanticTypes.map((s) => s.trim().toLowerCase()).filter(Boolean))
        : undefined;

    const adj = new Map<string, CatalogPathStep[]>();
    const edgeSeen = new Set<string>();
    const addEdge = (step: CatalogPathStep) => {
      if (direction !== 'BOTH' && step.direction !== direction) return;
      if (semanticSet) {
        const st = step.semanticType?.trim().toLowerCase();
        if (!st || !semanticSet.has(st)) return;
      }
      const key = `${step.fromObject}|${step.toObject}|${step.linkName}|${step.direction}`;
      if (edgeSeen.has(key)) return;
      edgeSeen.add(key);
      const list = adj.get(step.fromObject) ?? [];
      list.push(step);
      adj.set(step.fromObject, list);
    };

    for (const obj of this.objects) {
      for (const link of obj.links) {
        addEdge({
          fromObject: obj.apiName,
          toObject: link.targetObjectName,
          linkName: link.linkName,
          displayName: link.displayName,
          direction: 'FORWARD',
          semanticType: link.semanticType,
          polarity: link.polarity,
          lag: link.lag,
          causeMeasures: link.causeMeasures,
          effectMeasures: link.effectMeasures,
          hierarchical: link.hierarchical,
        });
        if (direction !== 'FORWARD') {
          addEdge({
            fromObject: link.targetObjectName,
            toObject: obj.apiName,
            linkName: link.linkName,
            displayName: link.displayName,
            direction: 'BACKWARD',
            semanticType: link.semanticType,
            polarity: link.polarity,
            lag: link.lag,
            causeMeasures: link.causeMeasures,
            effectMeasures: link.effectMeasures,
            hierarchical: link.hierarchical,
          });
        }
      }
    }

    const found: CatalogPath[] = [];
    const queue: Array<{
      node: string;
      visited: Set<string>;
      steps: CatalogPathStep[];
    }> = [{ node: startObj.apiName, visited: new Set([startObj.apiName]), steps: [] }];

    while (queue.length > 0 && found.length < maxPaths * 4) {
      const current = queue.shift()!;
      if (current.steps.length >= maxDepth) continue;
      for (const edge of adj.get(current.node) ?? []) {
        if (current.visited.has(edge.toObject)) continue;
        const nextSteps = [...current.steps, edge];
        const pathItem: CatalogPath = {
          fromObject: startObj.apiName,
          toObject: edge.toObject,
          hops: nextSteps.length,
          steps: nextSteps,
          relationNames: nextSteps.map((s) => s.linkName),
        };
        if (!targetObj || edge.toObject === targetObj.apiName) {
          found.push(pathItem);
        }
        if (nextSteps.length < maxDepth && (!targetObj || edge.toObject !== targetObj.apiName)) {
          const nextVisited = new Set(current.visited);
          nextVisited.add(edge.toObject);
          queue.push({ node: edge.toObject, visited: nextVisited, steps: nextSteps });
        }
      }
    }

    const richCount = (path: CatalogPath) =>
      path.steps.filter((s) => Boolean(s.semanticType || s.causeMeasures?.length)).length;

    found.sort(
      (a, b) =>
        a.hops - b.hops ||
        richCount(b) - richCount(a) ||
        a.relationNames.join(',').localeCompare(b.relationNames.join(',')),
    );
    return found.slice(0, maxPaths);
  }

  /**
   * 汇总从起点出发的多跳可达关系名（供 impact_analysis / analyze_root_cause 自动多跳使用）。
   */
  collectReachableRelationPath(
    fromObjectName: string,
    options: FindPathsOptions & { targetObjectName?: string } = {},
  ): string[] {
    const paths = this.findPaths(fromObjectName, options.targetObjectName, {
      ...options,
      maxPaths: options.targetObjectName ? 10 : 30,
    });
    const names = new Set<string>();
    for (const path of paths) {
      for (const name of path.relationNames) {
        names.add(name);
        if (names.size >= 20) return [...names];
      }
    }
    return [...names];
  }

  private async fetchAndRegister(): Promise<this> {
    let rawSchemas: ObjectSchemaRespVo[] | undefined;
    try {
      const { data } = await runtimeRequestJson<ObjectSchemaRespVo[]>(
        this.client.getRequestConfig(),
        'GET',
        `/api/v1/ontology/object-types/schemas?includeComputed=${String(this.includeComputed)}`,
      );
      rawSchemas = data;
    } catch (error) {
      if (error instanceof OntologyRuntimeError) {
        if (error.status === 401) {
          throw new OntologyRuntimeError(
            '访问令牌无效或已过期',
            error.cause,
            error.status,
            error.code,
            error.details,
            error.traceId,
          );
        }
        if (error.status === 403) {
          throw new OntologyRuntimeError(
            '无权访问当前工作空间本体 Schema',
            error.cause,
            error.status,
            error.code,
            error.details,
            error.traceId,
          );
        }
        throw error;
      }
      throw new OntologyRuntimeError(
        '加载本体 Schema 失败',
        error instanceof Error ? error : new Error(String(error)),
      );
    }

    if (!Array.isArray(rawSchemas)) {
      throw new OntologyRuntimeError('加载本体 Schema 失败：响应缺少 data 数组');
    }

    const objectsByName = new Map<string, CatalogObject>();
    const objectByDisplayName = new Map<string, CatalogObject>();
    const objectBySynonym = new Map<string, CatalogObject>();
    for (const schema of rawSchemas) {
      const object = normalizeObject(schema);
      if (!object) continue;
      objectsByName.set(norm(object.apiName), object);
      if (object.displayName) {
        objectByDisplayName.set(norm(object.displayName), object);
      }
      for (const synonym of object.synonyms ?? []) {
        const key = norm(synonym);
        if (key && !objectBySynonym.has(key)) {
          objectBySynonym.set(key, object);
        }
      }
    }

    this.objectsByName = objectsByName;
    this.objectByDisplayName = objectByDisplayName;
    this.objectBySynonym = objectBySynonym;
    this.loadedAt = Date.now();

    for (const object of objectsByName.values()) {
      this.client.registerObjectType({
        objectTypeName: object.apiName,
        apiName: object.apiName,
        displayName: object.displayName,
        primaryKeyPropertyApiName: object.primaryKeyProperty,
      });
      for (const link of object.links) {
        this.client.registerLinkType({
          linkName: link.linkName,
          apiName: link.linkName,
          sourceObjectName: link.sourceObjectName,
          targetObjectName: link.targetObjectName,
        });
      }
      for (const metric of object.metrics) {
        this.client.registerMetricType({
          metricApiName: metric.metricApiName,
          apiName: metric.metricApiName,
          objectTypeName: object.apiName,
          propertyApiName: metric.basePropertyApiName,
          operator: metric.defaultOperator,
        });
      }
    }

    return this;
  }
}
