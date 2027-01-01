import type {
  ExplainPlan,
  QueryResult,
  QuerySpec,
  TimeRangeSpec,
} from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import { RuntimeObject } from '../object/RuntimeObject.js';
import { explainQuerySpec } from './executeQuerySpec.js';
import {
  buildFilterSpec,
  buildSortRules,
  getPrimaryKeyPropertyApiName,
  toPageSpec,
} from '../utils/filter.js';
import { runtimeRequestJson } from '../utils/http.js';
import type {
  FilterCondition,
  ObjectProperties,
  PageResult,
  PrimaryKey,
  QueryOperator,
  SortClause,
  SortDirection,
} from '../types/index.js';
import {
  compileWhereClause,
  isFilterCondition,
  type DefaultWhereFieldMap,
  type WhereClause,
} from './TypedFilter.js';

export interface RawPageMetaPayload {
  total?: number | null;
  current?: number | null;
  size?: number | null;
  hasExactTotal?: boolean | null;
  hasMore?: boolean | null;
  nextCursor?: string | null;
}

export interface NormalizedPageMeta {
  total: number;
  exactTotal: number | null;
  hasExactTotal: boolean;
  hasMore: boolean | null;
  nextCursor: string | null;
  pageSize: number;
  pageOffset: number;
}

export function normalizePageMeta(
  rawPage: RawPageMetaPayload | undefined,
  itemCount: number,
  fallbackSize?: number,
  fallbackOffset?: number,
): NormalizedPageMeta {
  const pageSize =
    typeof rawPage?.size === 'number' && rawPage.size >= 0
      ? rawPage.size
      : (fallbackSize ?? itemCount);
  const current =
    typeof rawPage?.current === 'number' && rawPage.current > 0 ? rawPage.current : 1;
  const pageOffset =
    rawPage?.current !== undefined && rawPage?.current !== null
      ? (current - 1) * pageSize
      : (fallbackOffset ?? 0);

  const hasExactTotal =
    rawPage?.hasExactTotal === false
      ? false
      : typeof rawPage?.total === 'number' && rawPage.total >= 0;
  const exactTotal =
    hasExactTotal && typeof rawPage?.total === 'number' && rawPage.total >= 0
      ? rawPage.total
      : null;
  const total = exactTotal ?? itemCount;
  const nextCursor =
    typeof rawPage?.nextCursor === 'string' && rawPage.nextCursor.length > 0
      ? rawPage.nextCursor
      : null;
  const hasMore =
    typeof rawPage?.hasMore === 'boolean'
      ? rawPage.hasMore
      : rawPage?.hasMore === null
        ? null
        : nextCursor
          ? true
          : hasExactTotal
            ? pageOffset + itemCount < total
            : null;

  return {
    total,
    exactTotal,
    hasExactTotal,
    hasMore,
    nextCursor,
    pageSize,
    pageOffset,
  };
}

export class RuntimeQuery<
  T extends object = ObjectProperties,
  TWhere extends object = DefaultWhereFieldMap<T>,
> {
  private filters: FilterCondition[] = [];
  private sort: SortClause[] = [];
  private selectedFields: string[] = [];
  private _limit?: number;
  private _offset?: number;
  private _keyword?: string;
  private _timeRange?: TimeRangeSpec;
  private _empty = false;

  constructor(
    readonly client: OntologyClient,
    readonly objectTypeName: string,
    protected readonly fieldApiNameMap?: Readonly<Record<string, string>>,
  ) {}

  filter(condition: FilterCondition): this {
    this.filters.push(condition);
    return this;
  }

  where(whereObj: WhereClause<TWhere>): this;
  where(condition: FilterCondition): this;
  where<K extends Extract<keyof T, string>>(
    field: K,
    operator: QueryOperator,
    value?: T[K] | ReadonlyArray<T[K]> | unknown,
  ): this;
  where(
    field: string,
    operator: QueryOperator,
    value?: unknown,
  ): this;
  where(
    fieldOrWhere: string | FilterCondition | WhereClause<TWhere>,
    operator?: QueryOperator,
    value?: unknown,
  ): this {
    if (typeof fieldOrWhere === 'string') {
      return this.filter({ field: fieldOrWhere, operator: operator!, value });
    }
    if (isFilterCondition(fieldOrWhere)) {
      return this.filter(fieldOrWhere);
    }
    const compiled = compileWhereClause(fieldOrWhere, this.fieldApiNameMap);
    for (const condition of compiled) {
      this.filter(condition);
    }
    return this;
  }

  orderBy<K extends Extract<keyof T, string>>(
    field: K,
    direction?: SortDirection,
  ): this;
  orderBy(
    field: string,
    direction?: SortDirection,
  ): this;
  orderBy(
    field: string,
    direction: SortDirection = 'asc',
  ): this {
    this.sort.push({ field, direction });
    return this;
  }

  limit(n: number): this {
    this._limit = n;
    return this;
  }

  offset(n: number): this {
    this._offset = n;
    return this;
  }

  keyword(kw: string): this {
    this._keyword = kw;
    return this;
  }

  timeRange(spec: TimeRangeSpec): this {
    this._timeRange = spec;
    return this;
  }

  select(...fields: Array<(keyof T & string) | string>): this {
    this.selectedFields.push(...fields);
    return this;
  }

  /**
   * Copies filter/sort/pagination/empty-short-circuit state from another query instance.
   * Useful for typed query subclasses constructed from `searchAround(...)` or `clone()`.
   */
  copyStateFrom(other: RuntimeQuery<any, any>): this {
    this.filters = [...other.filters];
    this.sort = [...other.sort];
    this.selectedFields = [...other.selectedFields];
    this._limit = other._limit;
    this._offset = other._offset;
    this._keyword = other._keyword;
    this._timeRange = other._timeRange;
    this._empty = other._empty;
    return this;
  }

  clone(): RuntimeQuery<T, TWhere> {
    const q = new RuntimeQuery<T, TWhere>(
      this.client,
      this.objectTypeName,
      this.fieldApiNameMap,
    );
    return q.copyStateFrom(this);
  }

  /**
   * Builds the canonical backend `QuerySpec` payload for this query (useful for debugging & `explain()`).
   */
  buildQuerySpec(): QuerySpec {
    return {
      objectName: this.objectTypeName,
      filters: buildFilterSpec(this.filters),
      sorts: buildSortRules(this.sort),
      keyword: this._keyword,
      timeRange: this._timeRange,
      projection:
        this.selectedFields.length > 0
          ? { propertyApiNames: this.selectedFields }
          : undefined,
      page: toPageSpec(this._limit, this._offset),
    };
  }

  /**
   * Explains the query execution plan on the server without running the full query.
   */
  async explain(): Promise<ExplainPlan> {
    return explainQuerySpec(this.client, this.buildQuerySpec());
  }

  private async executeRaw(): Promise<PageResult<RuntimeObject<T>>> {
    if (this._empty) {
      return {
        data: [],
        total: 0,
        exactTotal: 0,
        hasExactTotal: true,
        hasMore: false,
        nextCursor: null,
        pageSize: this._limit ?? 0,
        pageOffset: this._offset ?? 0,
        semantics: 'EMPTY',
      };
    }

    const pkPropertyId = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
    const { data: rawData } = await runtimeRequestJson<QueryResult>(
      this.client.getRequestConfig(),
      'POST',
      '/api/v1/ontology/query',
      this.buildQuerySpec(),
    );
    const data = rawData ?? {};
    const list = (data.records ?? []) as Array<Record<string, unknown>>;
    const meta = normalizePageMeta(
      data.page as RawPageMetaPayload | undefined,
      list.length,
      this._limit,
      this._offset,
    );

    return {
      data: list.map(
        (item) =>
          new RuntimeObject<T>(
            this.client,
            this.objectTypeName,
            (item[pkPropertyId] as string | number) ?? '',
            item as Partial<T>,
          ),
      ),
      total: meta.total,
      exactTotal: meta.exactTotal,
      hasExactTotal: meta.hasExactTotal,
      hasMore: meta.hasMore,
      nextCursor: meta.nextCursor,
      pageSize: meta.pageSize,
      pageOffset: meta.pageOffset,
      maskedProperties: data.maskedProperties,
      warnings: data.warnings,
      semantics: data.semantics,
    };
  }

  async execute(): Promise<PageResult<RuntimeObject<T>>> {
    return this.executeRaw();
  }

  async first(): Promise<RuntimeObject<T> | undefined> {
    if (this._empty) return undefined;
    const { data } = await this.clone().limit(1).execute();
    return data[0];
  }

  async count(): Promise<number> {
    if (this._empty) return 0;
    const { total } = await this.clone().limit(0).execute();
    return total;
  }

  async toArray(): Promise<RuntimeObject<T>[]> {
    if (this._empty) return [];
    const { data } = await this.execute();
    return data;
  }

  /**
   * Lazily streams matching objects page-by-page without loading the entire result set into memory.
   */
  async *iterate(pageSize = 200): AsyncIterable<RuntimeObject<T>> {
    if (this._empty) {
      return;
    }
    const requestedSize = Math.max(1, Math.trunc(pageSize));
    const maxItems = this._limit;
    if (maxItems !== undefined && maxItems <= 0) {
      return;
    }
    const effectivePageSize =
      maxItems !== undefined ? Math.max(1, Math.min(requestedSize, maxItems)) : requestedSize;

    let currentOffset = this._offset ?? 0;
    let yielded = 0;

    while (true) {
      const pageQuery = new RuntimeQuery<T, TWhere>(
        this.client,
        this.objectTypeName,
        this.fieldApiNameMap,
      )
        .copyStateFrom(this)
        .offset(currentOffset)
        .limit(effectivePageSize);

      const page = await pageQuery.executeRaw();
      if (page.data.length === 0) {
        break;
      }

      for (const item of page.data) {
        yield item;
        yielded += 1;
        if (maxItems !== undefined && yielded >= maxItems) {
          return;
        }
      }

      currentOffset += page.data.length;
      if (page.hasMore === false) {
        break;
      }
      if (page.data.length < effectivePageSize) {
        break;
      }
      if (page.hasExactTotal !== false && page.total > 0 && currentOffset >= page.total) {
        break;
      }
    }
  }

  /**
   * Traverses a link across the current filtered object set and returns a new `RuntimeQuery<TTarget>`
   * scoped to the unique linked target primary keys (`targetPkPropertyApiName IN [...]`).
   * If zero target primary keys match, the returned query short-circuits to empty without an extra network round-trip.
   */
  async searchAround<
    TTarget extends object = ObjectProperties,
    TTargetWhere extends object = DefaultWhereFieldMap<TTarget>,
  >(
    linkName: string,
    targetObjectTypeName: string,
    targetPkPropertyApiName?: string,
  ): Promise<RuntimeQuery<TTarget, TTargetWhere>> {
    const resolvedTargetPk =
      targetPkPropertyApiName ?? getPrimaryKeyPropertyApiName(this.client, targetObjectTypeName);
    const targetQuery = new RuntimeQuery<TTarget, TTargetWhere>(
      this.client,
      targetObjectTypeName,
    );

    if (this._empty) {
      targetQuery._empty = true;
      return targetQuery;
    }

    const linkMeta = this.client.getLinkType(linkName);
    const { data: queryData } = await runtimeRequestJson<QueryResult>(
      this.client.getRequestConfig(),
      'POST',
      '/api/v1/ontology/query',
      {
        objectName: this.objectTypeName,
        filters: buildFilterSpec(this.filters),
        keyword: this._keyword,
        timeRange: this._timeRange,
        page: toPageSpec(this._limit, this._offset),
        joins: [
          {
            linkName,
            alias: linkName,
            projection: { propertyApiNames: [resolvedTargetPk] },
          },
        ],
      },
    );
    const records = (queryData?.records ?? []) as Array<Record<string, unknown>>;
    const candidateKeys = [
      linkName,
      linkMeta?.apiName,
      targetObjectTypeName,
    ].filter((k): k is string => Boolean(k));

    const targetPks: PrimaryKey[] = [];
    const seen = new Set<string>();
    const collectPk = (item: Record<string, unknown>) => {
      const pk = item[resolvedTargetPk];
      if (pk !== undefined && pk !== null && pk !== '') {
        const dedupKey = `${typeof pk}:${String(pk)}`;
        if (!seen.has(dedupKey)) {
          seen.add(dedupKey);
          targetPks.push(pk as PrimaryKey);
        }
      }
    };

    for (const record of records) {
      let joined: unknown;
      for (const key of candidateKeys) {
        if (key in record && record[key] !== undefined) {
          joined = record[key];
          break;
        }
      }
      if (Array.isArray(joined)) {
        for (const item of joined) {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            collectPk(item as Record<string, unknown>);
          }
        }
      } else if (joined && typeof joined === 'object' && !Array.isArray(joined)) {
        collectPk(joined as Record<string, unknown>);
      }
    }

    if (targetPks.length === 0) {
      targetQuery._empty = true;
      return targetQuery;
    }

    targetQuery.filter({
      field: resolvedTargetPk,
      operator: 'in',
      value: targetPks,
    });
    return targetQuery;
  }
}
