import type {
  FilterCondition,
  FilterOperator,
  GeoBboxFilter,
  GeoContainsPointFilter,
  GeoIntersectsFilter,
  GeoWithinDistanceFilter,
  TsAggCompareFilter,
  TsFilterWindow,
  TsMatchFilter,
} from '../types/index.js';
import { OntologyRuntimeError } from '../utils/errors.js';

/** Filter operators valid for STRING / RICH_TEXT properties. */
export interface StringFilterOps {
  $eq?: string;
  $ne?: string;
  $in?: ReadonlyArray<string>;
  $notIn?: ReadonlyArray<string>;
  $contains?: string;
  $like?: string;
  $ilike?: string;
  $startsWith?: string;
  $endsWith?: string;
  $isNull?: boolean;
  $isNotNull?: boolean;
  $isEmpty?: boolean;
  $isNotEmpty?: boolean;
}

/** Filter operators valid for enum-constrained STRING properties. */
export interface EnumFilterOps<E extends string> {
  $eq?: E;
  $ne?: E;
  $in?: ReadonlyArray<E>;
  $notIn?: ReadonlyArray<E>;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for INTEGER / LONG / DOUBLE properties. */
export interface NumberFilterOps {
  $eq?: number;
  $ne?: number;
  $gt?: number;
  $gte?: number;
  $lt?: number;
  $lte?: number;
  $in?: ReadonlyArray<number>;
  $notIn?: ReadonlyArray<number>;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for DECIMAL properties (high-precision numeric string or number). */
export interface DecimalFilterOps {
  $eq?: number | string;
  $ne?: number | string;
  $gt?: number | string;
  $gte?: number | string;
  $lt?: number | string;
  $lte?: number | string;
  $in?: ReadonlyArray<number | string>;
  $notIn?: ReadonlyArray<number | string>;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for BOOLEAN properties. */
export interface BooleanFilterOps {
  $eq?: boolean;
  $ne?: boolean;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for DATE / TIMESTAMP properties. */
export interface DateFilterOps {
  $eq?: string | Date;
  $ne?: string | Date;
  $gt?: string | Date;
  $gte?: string | Date;
  $lt?: string | Date;
  $lte?: string | Date;
  $in?: ReadonlyArray<string | Date>;
  $notIn?: ReadonlyArray<string | Date>;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for ARRAY properties. */
export interface ArrayFilterOps<TItem = unknown> {
  $contains?: TItem;
  $isNull?: boolean;
  $isNotNull?: boolean;
  $isEmpty?: boolean;
  $isNotEmpty?: boolean;
}

/** Filter operators valid for STRUCT properties. */
export interface StructFilterOps {
  $contains?: string | Record<string, unknown>;
  $like?: string;
  $ilike?: string;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for GEOPOINT properties. */
export interface GeoPointFilterOps {
  $geoBbox?: GeoBboxFilter;
  $geoWithinDistance?: GeoWithinDistanceFilter;
  $geoIntersects?: GeoIntersectsFilter;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for GEOSHAPE properties. */
export interface GeoShapeFilterOps {
  $geoBbox?: GeoBboxFilter;
  $geoContainsPoint?: GeoContainsPointFilter;
  $geoIntersects?: GeoIntersectsFilter;
  $isNull?: boolean;
  $isNotNull?: boolean;
}

/** Filter operators valid for MEDIA_REF / MEDIA_LIST properties. */
export interface MediaFilterOps {
  $isNull?: boolean;
  $isNotNull?: boolean;
  $isEmpty?: boolean;
  $isNotEmpty?: boolean;
}

/** Payload accepted by `$tsLatestEq`. */
export type TsLatestEqFilter =
  | { value: unknown; window?: TsFilterWindow }
  | number
  | string
  | boolean;

/** Filter operators valid for TIME_SERIES properties. */
export interface TimeSeriesFilterOps {
  $tsHasData?: boolean | TsFilterWindow;
  $tsNoData?: boolean | TsFilterWindow;
  $tsAggCompare?: TsAggCompareFilter;
  $tsLatestEq?: TsLatestEqFilter;
  $tsAnyMatch?: TsMatchFilter;
  $tsMatchCount?: TsMatchFilter;
}

/** Union of all physical-type filter operator builders. */
export type AnyFilterOps =
  | StringFilterOps
  | EnumFilterOps<string>
  | NumberFilterOps
  | DecimalFilterOps
  | BooleanFilterOps
  | DateFilterOps
  | ArrayFilterOps<unknown>
  | StructFilterOps
  | GeoPointFilterOps
  | GeoShapeFilterOps
  | MediaFilterOps
  | TimeSeriesFilterOps;

/** Infer reasonable filter ops from a TS property value type when no generated WhereFieldMap is supplied. */
export type InferFilterOpsForValue<V> = [NonNullable<V>] extends [boolean]
  ? BooleanFilterOps
  : [NonNullable<V>] extends [number]
    ? NumberFilterOps
    : [NonNullable<V>] extends [string]
      ? string extends NonNullable<V>
        ? StringFilterOps | DateFilterOps | DecimalFilterOps | MediaFilterOps
        : EnumFilterOps<Extract<NonNullable<V>, string>>
      : AnyFilterOps;

/** Default WhereFieldMap inferred from an object properties type T. */
export type DefaultWhereFieldMap<T extends object> = string extends keyof T
  ? Record<string, AnyFilterOps>
  : { [K in Extract<keyof T, string>]?: InferFilterOpsForValue<T[K]> };

/**
 * Palantir OSDK v2-style strongly-typed `$where` clause supporting direct field filter ops
 * plus composable `$and`, `$or`, and `$not` boolean logic combinators.
 */
export type WhereClause<TFieldMap extends object = Record<string, AnyFilterOps>> = {
  [K in keyof TFieldMap]?: TFieldMap[K];
} & {
  $and?: ReadonlyArray<WhereClause<TFieldMap>>;
  $or?: ReadonlyArray<WhereClause<TFieldMap>>;
  $not?: WhereClause<TFieldMap>;
};

const DIRECT_OP_MAP: Record<string, FilterOperator> = {
  $eq: 'eq',
  $ne: 'ne',
  $gt: 'gt',
  $gte: 'gte',
  $lt: 'lt',
  $lte: 'lte',
  $in: 'in',
  $notIn: 'nin',
  $nin: 'nin',
  $contains: 'contains',
  $like: 'like',
  $ilike: 'ilike',
  $startsWith: 'startsWith',
  $endsWith: 'endsWith',
  $geoBbox: 'geoBbox',
  $geoWithinDistance: 'geoWithinDistance',
  $geoContainsPoint: 'geoContainsPoint',
  $geoIntersects: 'geoIntersects',
  $tsAggCompare: 'tsAggCompare',
  $tsAnyMatch: 'tsAnyMatch',
  $tsMatchCount: 'tsMatchCount',
};

function normalizeValue(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item instanceof Date ? item.toISOString() : item));
  }
  return value;
}

function collapseClause<TFieldMap extends object>(
  clause: WhereClause<TFieldMap>,
  fieldApiNameMap?: Readonly<Record<string, string>>,
): FilterCondition | undefined {
  const compiled = compileWhereClause(clause, fieldApiNameMap);
  if (compiled.length === 0) return undefined;
  if (compiled.length === 1) return compiled[0];
  return { logicOperator: 'AND', conditions: compiled };
}

/**
 * Runtime type guard distinguishing legacy `FilterCondition` from a `$where` object.
 */
export function isFilterCondition(value: unknown): value is FilterCondition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  if (
    (rec.logicOperator === 'AND' || rec.logicOperator === 'OR' || rec.logicOperator === 'NOT') &&
    Array.isArray(rec.conditions)
  ) {
    return true;
  }
  if (typeof rec.field === 'string' && typeof rec.operator === 'string') {
    return true;
  }
  return false;
}

/**
 * Compiles a Palantir OSDK v2-style `WhereClause` into runtime `FilterCondition[]`,
 * mapping `$eq -> 'eq'`, `$notIn -> 'nin'`, `$geoBbox -> 'geoBbox'`, `$tsAggCompare -> 'tsAggCompare'`, etc.,
 * and optionally translating camelCase property keys to wire `propertyApiName` via `fieldApiNameMap`.
 */
export function compileWhereClause<TFieldMap extends object>(
  where: WhereClause<TFieldMap> | undefined,
  fieldApiNameMap?: Readonly<Record<string, string>>,
): FilterCondition[] {
  if (!where || typeof where !== 'object' || Array.isArray(where)) {
    return [];
  }

  const out: FilterCondition[] = [];

  for (const [key, rawVal] of Object.entries(where as Record<string, unknown>)) {
    if (rawVal === undefined) continue;

    if (key === '$and' || key === '$or') {
      if (!Array.isArray(rawVal)) continue;
      const children = rawVal
        .map((child) => collapseClause(child as WhereClause<TFieldMap>, fieldApiNameMap))
        .filter((c): c is FilterCondition => c !== undefined);
      if (children.length > 0) {
        out.push({
          logicOperator: key === '$and' ? 'AND' : 'OR',
          conditions: children,
        });
      }
      continue;
    }

    if (key === '$not') {
      const child = collapseClause(rawVal as WhereClause<TFieldMap>, fieldApiNameMap);
      if (child) {
        out.push({
          logicOperator: 'NOT',
          conditions: [child],
        });
      }
      continue;
    }

    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) {
      throw new OntologyRuntimeError(
        `Invalid filter ops for field "${key}": expected an operator object (e.g. { $eq: value })`,
      );
    }

    const wireField = fieldApiNameMap?.[key] ?? key;

    for (const [opKey, opVal] of Object.entries(rawVal as Record<string, unknown>)) {
      if (opVal === undefined) continue;

      if (opKey === '$isNull') {
        out.push({ field: wireField, operator: opVal ? 'isNull' : 'isNotNull' });
        continue;
      }
      if (opKey === '$isNotNull') {
        out.push({ field: wireField, operator: opVal ? 'isNotNull' : 'isNull' });
        continue;
      }
      if (opKey === '$isEmpty') {
        out.push({ field: wireField, operator: opVal ? 'isEmpty' : 'isNotEmpty' });
        continue;
      }
      if (opKey === '$isNotEmpty') {
        out.push({ field: wireField, operator: opVal ? 'isNotEmpty' : 'isEmpty' });
        continue;
      }
      if (opKey === '$tsHasData') {
        if (typeof opVal === 'boolean') {
          out.push({ field: wireField, operator: opVal ? 'tsHasData' : 'tsNoData' });
        } else {
          out.push({ field: wireField, operator: 'tsHasData', value: opVal });
        }
        continue;
      }
      if (opKey === '$tsNoData') {
        if (typeof opVal === 'boolean') {
          out.push({ field: wireField, operator: opVal ? 'tsNoData' : 'tsHasData' });
        } else {
          out.push({ field: wireField, operator: 'tsNoData', value: opVal });
        }
        continue;
      }
      if (opKey === '$tsLatestEq') {
        const normalized =
          opVal !== null && typeof opVal === 'object' && !Array.isArray(opVal)
            ? opVal
            : { value: opVal };
        out.push({ field: wireField, operator: 'tsLatestEq', value: normalized });
        continue;
      }

      const mapped = DIRECT_OP_MAP[opKey];
      if (!mapped) {
        throw new OntologyRuntimeError(
          `Unsupported filter operator "${opKey}" on field "${key}"`,
        );
      }
      out.push({
        field: wireField,
        operator: mapped,
        value: normalizeValue(opVal),
      });
    }
  }

  return out;
}
