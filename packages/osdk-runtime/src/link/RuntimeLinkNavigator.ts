import type { QueryResult } from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import { RuntimeObject } from '../object/RuntimeObject.js';
import { buildFilterSpec, getPrimaryKeyPropertyApiName, toPageSpec } from '../utils/filter.js';
import { runtimeRequestJson } from '../utils/http.js';
import type {
  LinkNavigationOptions,
  ObjectProperties,
  PageResult,
  PrimaryKey,
} from '../types/index.js';
import { LinkNavigationError } from '../utils/errors.js';

export class RuntimeLinkNavigator<
  T extends object = ObjectProperties,
  TObj extends RuntimeObject<T> = RuntimeObject<T>,
> {
  constructor(
    readonly client: OntologyClient,
    readonly source: RuntimeObject<any>,
    readonly linkName: string,
    readonly wrap?: (
      obj: RuntimeObject<ObjectProperties>,
    ) => TObj,
  ) {}

  async load(
    options: LinkNavigationOptions = {},
  ): Promise<PageResult<TObj>> {
    try {
      const linkMeta = this.client.getLinkType(this.linkName);
      const targetObjectName = linkMeta?.targetObjectName ?? 'unknown';
      const { data: rawData } = await runtimeRequestJson<QueryResult>(
        this.client.getRequestConfig(),
        'POST',
        '/api/v1/ontology/query',
        {
          objectName: this.source.objectTypeName,
          primaryKeyValue: String(this.source.primaryKey),
          joins: [
            {
              linkName: this.linkName,
              alias: this.linkName,
              projection:
                options.select && options.select.length > 0
                  ? { propertyApiNames: options.select }
                  : { all: true },
              filters: buildFilterSpec(options.filters ?? []),
              page: toPageSpec(options.limit, options.offset),
            },
          ],
        },
      );
      const data = rawData ?? {};
      const records = (data.records ?? []) as Array<Record<string, unknown>>;

      // 精确按 linkName / apiName / targetObjectName 提取 join 结果，
      // 严禁盲目遍历对象全部数组属性（防止 MEDIA_LIST 等数组字段被误当成关联对象）
      const candidateKeys = [
        this.linkName,
        linkMeta?.apiName,
        targetObjectName !== 'unknown' ? targetObjectName : undefined,
      ].filter((k): k is string => Boolean(k));

      const list: Array<Record<string, unknown>> = [];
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
              list.push(item as Record<string, unknown>);
            }
          }
        } else if (joined && typeof joined === 'object' && !Array.isArray(joined)) {
          list.push(joined as Record<string, unknown>);
        }
      }

      const page = data.page ?? { total: list.length, current: 1, size: list.length };
      const total = list.length;
      const pageSize = options.limit ?? page.size ?? list.length;
      const pageOffset = options.offset ?? 0;

      return {
        data: list.map((item) => {
          const itemObjectTypeId =
            (item._objectTypeName as string) ?? targetObjectName;
          const itemPkPropertyId = getPrimaryKeyPropertyApiName(
            this.client,
            itemObjectTypeId,
          );
          const runtimeObj = new RuntimeObject<ObjectProperties>(
            this.client,
            itemObjectTypeId,
            (item[itemPkPropertyId] as PrimaryKey) ?? '',
            item,
          );
          return (this.wrap ? this.wrap(runtimeObj) : runtimeObj) as TObj;
        }),
        total,
        exactTotal: total,
        hasExactTotal: true,
        hasMore: false,
        nextCursor: null,
        pageSize,
        pageOffset,
        maskedProperties: data.maskedProperties,
        warnings: data.warnings,
        semantics: data.semantics,
      };
    } catch (error) {
      throw new LinkNavigationError(
        this.linkName,
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  async toArray(
    options: LinkNavigationOptions = {},
  ): Promise<TObj[]> {
    const { data } = await this.load(options);
    return data;
  }

  async first(
    options: LinkNavigationOptions = {},
  ): Promise<TObj | undefined> {
    const { data } = await this.load({ ...options, limit: 1 });
    return data[0];
  }
}
