import type {
  ConditionSpec,
  FilterSpec,
  PageSpec,
  SortSpec,
} from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import type {
  FilterCondition,
  FilterConditionGroup,
  FilterConditionLeaf,
  FilterOperator,
  SortClause,
} from '../types/index.js';

/**
 * 后端规范过滤操作符（覆盖全部 27 个 FilterOperatorEnum：常规 17 + 空间 4 + 时序 6）。
 */
export type BackendFilterOperator =
  | NonNullable<ConditionSpec['operator']>
  | 'GEO_WITHIN_DISTANCE'
  | 'GEO_BBOX'
  | 'GEO_CONTAINS_POINT'
  | 'GEO_INTERSECTS'
  | 'TS_AGG_COMPARE'
  | 'TS_LATEST_EQ'
  | 'TS_ANY_MATCH'
  | 'TS_MATCH_COUNT'
  | 'TS_HAS_DATA'
  | 'TS_NO_DATA';

/**
 * 对外形状保持小写短名（eq/ne/nin/...，miniapp 消费的客户端 API 契约，勿改）；
 * 序列化目标 = 后端 FilterOperatorEnum 全部 27 个大写规范名。
 *
 * 注：contains/startsWith/endsWith 直映射后端原生操作符——通配符包裹与
 * 转义由后端 translator（LIKE ? ESCAPE）完成，客户端不再手工拼 %。
 */
const OPERATOR_MAP: Record<FilterOperator, BackendFilterOperator> = {
  eq: 'EQUALS',
  ne: 'NOT_EQUALS',
  gt: 'GREATER_THAN',
  gte: 'GREATER_OR_EQUALS',
  lt: 'LESS_THAN',
  lte: 'LESS_OR_EQUALS',
  in: 'IN',
  nin: 'NOT_IN',
  contains: 'CONTAINS',
  startsWith: 'STARTS_WITH',
  endsWith: 'ENDS_WITH',
  isNull: 'IS_NULL',
  isNotNull: 'IS_NOT_NULL',
  like: 'LIKE',
  ilike: 'ILIKE',
  isEmpty: 'IS_EMPTY',
  isNotEmpty: 'IS_NOT_EMPTY',
  geoWithinDistance: 'GEO_WITHIN_DISTANCE',
  geoBbox: 'GEO_BBOX',
  geoContainsPoint: 'GEO_CONTAINS_POINT',
  geoIntersects: 'GEO_INTERSECTS',
  tsAggCompare: 'TS_AGG_COMPARE',
  tsLatestEq: 'TS_LATEST_EQ',
  tsAnyMatch: 'TS_ANY_MATCH',
  tsMatchCount: 'TS_MATCH_COUNT',
  tsHasData: 'TS_HAS_DATA',
  tsNoData: 'TS_NO_DATA',
};

const OMIT_VALUE_WHEN_UNDEFINED = new Set<FilterOperator>([
  'isNull',
  'isNotNull',
  'isEmpty',
  'isNotEmpty',
  'tsHasData',
  'tsNoData',
]);

export function toBackendOperator(operator: FilterOperator): BackendFilterOperator {
  return OPERATOR_MAP[operator];
}

function isFilterGroup(condition: FilterCondition): condition is FilterConditionGroup {
  return 'conditions' in condition;
}

function toBackendCondition(condition: FilterCondition): FilterSpec | undefined {
  if (isFilterGroup(condition)) {
    return buildFilterSpec(condition.conditions, condition.logicOperator);
  }

  const leaf = condition as FilterConditionLeaf;
  const backendOp = toBackendOperator(leaf.operator);
  if (leaf.value === undefined && OMIT_VALUE_WHEN_UNDEFINED.has(leaf.operator)) {
    return {
      propertyApiName: leaf.field,
      operator: backendOp,
    } as unknown as FilterSpec;
  }
  return {
    propertyApiName: leaf.field,
    operator: backendOp,
    value: leaf.value,
  } as unknown as FilterSpec;
}

export function buildFilterSpec(
  filters: FilterCondition[],
  logicOperator: 'AND' | 'OR' | 'NOT' = 'AND',
): FilterSpec | undefined {
  if (filters.length === 0) return undefined;

  if (filters.length === 1 && isFilterGroup(filters[0]!)) {
    return buildFilterSpec(filters[0].conditions, filters[0].logicOperator);
  }

  const conditions = filters
    .map((condition) => toBackendCondition(condition))
    .filter((c): c is FilterSpec => c !== undefined) as FilterSpec[];

  return {
    logicOperator,
    conditions,
  };
}

export function buildSortRules(sort: SortClause[]): SortSpec[] {
  return sort.map((s) => ({
    propertyApiName: s.field,
    direction: s.direction.toUpperCase() as 'ASC' | 'DESC',
  }));
}

export function toPageSpec(
  limit?: number,
  offset?: number,
): PageSpec | undefined {
  if (limit === undefined && offset === undefined) return undefined;
  if (limit === 0) return { current: 1, size: 1, countTotal: true };
  const size = limit ?? 20;
  const current = offset === undefined ? 1 : Math.floor(offset / size) + 1;
  return { current, size };
}

export function getPrimaryKeyPropertyApiName(
  client: OntologyClient,
  objectTypeName: string,
): string {
  return client.getObjectType(objectTypeName)?.primaryKeyPropertyApiName ?? 'id';
}
