import type {
  OntologyCreateReqDto,
  OntologyUpdateByPkReqDto,
  OntologyUpsertReqDto,
  QueryResult,
} from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import { ObjectNotFoundError, OntologyRuntimeError } from '../utils/errors.js';
import {
  buildFilterSpec,
  getPrimaryKeyPropertyApiName,
  toPageSpec,
} from '../utils/filter.js';
import { runtimeRequestJson, type RuntimeCallOptions } from '../utils/http.js';
import { RuntimeObject } from './RuntimeObject.js';
import {
  RuntimeQuery,
  normalizePageMeta,
  type RawPageMetaPayload,
} from '../query/RuntimeQuery.js';
import type {
  BatchDeleteOptions,
  BatchWriteOptions,
  BatchWriteRequest,
  BatchWriteResult,
  DeleteOptions,
  MutationOptions,
  MutationResult,
  ObjectProperties,
  PageResult,
  PrimaryKey,
} from '../types/index.js';

function normalizeError(error: unknown): Error {
  if (error instanceof Error) return error;
  return new Error(String(error));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unwrapMutationSnapshot(
  objectTypeName: string,
  data: { snapshot?: Record<string, unknown> } | undefined,
  fallback: Record<string, unknown>,
): Record<string, unknown> {
  const snapshot = data?.snapshot;
  if (!isPlainObject(snapshot)) {
    return fallback;
  }
  const nested = snapshot[objectTypeName] ?? snapshot['default'];
  if (isPlainObject(nested)) {
    return nested;
  }
  return Object.keys(snapshot).length > 0 ? snapshot : fallback;
}

function buildMutationHeaders(
  options?: MutationOptions,
): Record<string, string> | undefined {
  if (!options?.headers && !options?.idempotencyKey) {
    return undefined;
  }
  return {
    ...(options.headers ?? {}),
    ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
  };
}

function toRuntimeCallOptions(
  options?: MutationOptions,
): RuntimeCallOptions | undefined {
  const headers = buildMutationHeaders(options);
  if (!headers && !options?.signal) {
    return undefined;
  }
  return {
    ...(options?.signal ? { signal: options.signal } : {}),
    ...(headers ? { headers } : {}),
  };
}

export class RuntimeRepository<T extends object = ObjectProperties> {
  constructor(
    readonly client: OntologyClient,
    readonly objectTypeName: string,
  ) {}

  async get(primaryKey: PrimaryKey): Promise<RuntimeObject<T>> {
    try {
      const pkPropertyApiName = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
      const { data } = await runtimeRequestJson<QueryResult>(
        this.client.getRequestConfig(),
        'POST',
        '/api/v1/ontology/query',
        {
          objectName: this.objectTypeName,
          primaryKeyValue: String(primaryKey),
          page: toPageSpec(1, 0),
        },
      );
      const list = (data?.records ?? []) as Array<Record<string, unknown>>;

      if (list.length === 0) {
        throw new ObjectNotFoundError(this.objectTypeName, primaryKey);
      }

      const first = list[0]!;
      return new RuntimeObject<T>(
        this.client,
        this.objectTypeName,
        (first[pkPropertyApiName] as PrimaryKey) ?? primaryKey,
        first as Partial<T>,
      );
    } catch (error) {
      if (error instanceof ObjectNotFoundError || error instanceof OntologyRuntimeError) {
        throw error;
      }
      const err = normalizeError(error);
      throw new OntologyRuntimeError(
        `读取 ${this.objectTypeName}#${String(primaryKey)} 失败`,
        err,
      );
    }
  }

  query(): RuntimeQuery<T> {
    return new RuntimeQuery<T>(this.client, this.objectTypeName);
  }

  async create(
    properties: Partial<T> | Record<string, unknown>,
    options?: MutationOptions,
  ): Promise<RuntimeObject<T>> {
    const rawProps = properties as Record<string, unknown>;
    const payload: OntologyCreateReqDto = {
      objectName: this.objectTypeName,
      propertiesByPropertyApiName: rawProps,
    };
    const { data } = await runtimeRequestJson<{ snapshot?: Record<string, unknown> }>(
      this.client.getRequestConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}`,
      payload,
      toRuntimeCallOptions(options),
    );
    const pkPropertyApiName = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
    const created = unwrapMutationSnapshot(
      this.objectTypeName,
      data,
      rawProps,
    );
    const primaryKey =
      (created[pkPropertyApiName] as PrimaryKey) ??
      (rawProps[pkPropertyApiName] as PrimaryKey) ??
      '';

    return new RuntimeObject<T>(
      this.client,
      this.objectTypeName,
      primaryKey,
      created as Partial<T>,
    );
  }

  async update(
    primaryKey: PrimaryKey,
    changes: Partial<T> | Record<string, unknown>,
    options?: MutationOptions,
  ): Promise<RuntimeObject<T>> {
    const rawChanges = changes as Record<string, unknown>;
    const payload: OntologyUpdateByPkReqDto = {
      objectName: this.objectTypeName,
      primaryKeyValue: String(primaryKey),
      updatesByPropertyApiName: rawChanges,
    };
    const { data } = await runtimeRequestJson<{ snapshot?: Record<string, unknown> }>(
      this.client.getRequestConfig(),
      'PUT',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}/${encodeURIComponent(String(primaryKey))}`,
      payload,
      toRuntimeCallOptions(options),
    );
    const updated = unwrapMutationSnapshot(
      this.objectTypeName,
      data,
      rawChanges,
    );

    return new RuntimeObject<T>(
      this.client,
      this.objectTypeName,
      primaryKey,
      updated as Partial<T>,
    );
  }

  async upsert(
    properties: Partial<T> | Record<string, unknown>,
    options?: MutationOptions,
  ): Promise<RuntimeObject<T>> {
    const rawProps = properties as Record<string, unknown>;
    const pkPropertyApiName = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
    const rawPk = rawProps[pkPropertyApiName];
    const payload: OntologyUpsertReqDto = {
      objectName: this.objectTypeName,
      primaryKeyValue: rawPk !== undefined && rawPk !== null ? String(rawPk) : '',
      propertiesByPropertyApiName: rawProps,
    };
    const { data } = await runtimeRequestJson<{ snapshot?: Record<string, unknown> }>(
      this.client.getRequestConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}/upsert`,
      payload,
      toRuntimeCallOptions(options),
    );
    const saved = unwrapMutationSnapshot(
      this.objectTypeName,
      data,
      rawProps,
    );

    return new RuntimeObject<T>(
      this.client,
      this.objectTypeName,
      (saved[pkPropertyApiName] as PrimaryKey) ??
        (rawProps[pkPropertyApiName] as PrimaryKey) ??
        '',
      saved as Partial<T>,
    );
  }

  async delete(primaryKey: PrimaryKey, options?: DeleteOptions): Promise<void> {
    const body =
      options?.hardDelete !== undefined
        ? {
            objectName: this.objectTypeName,
            primaryKeyValue: String(primaryKey),
            hardDelete: options.hardDelete,
          }
        : undefined;
    await runtimeRequestJson<MutationResult<T> | null>(
      this.client.getRequestConfig(),
      'DELETE',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}/${encodeURIComponent(String(primaryKey))}`,
      body,
      toRuntimeCallOptions(options),
    );
  }

  async link(
    sourcePrimaryKey: PrimaryKey,
    linkName: string,
    targetPrimaryKey: PrimaryKey,
    options?: RuntimeCallOptions,
  ): Promise<MutationResult> {
    const { data, traceId } = await runtimeRequestJson<MutationResult>(
      this.client.getRequestConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}/${encodeURIComponent(String(sourcePrimaryKey))}/links/${encodeURIComponent(linkName)}`,
      { targetPrimaryKey: String(targetPrimaryKey) },
      options,
    );
    return { ...(data ?? {}), traceId };
  }

  async unlink(
    sourcePrimaryKey: PrimaryKey,
    linkName: string,
    targetPrimaryKey: PrimaryKey,
    options?: RuntimeCallOptions,
  ): Promise<MutationResult> {
    const { data, traceId } = await runtimeRequestJson<MutationResult>(
      this.client.getRequestConfig(),
      'DELETE',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}/${encodeURIComponent(String(sourcePrimaryKey))}/links/${encodeURIComponent(linkName)}`,
      { targetPrimaryKey: String(targetPrimaryKey) },
      options,
    );
    return { ...(data ?? {}), traceId };
  }

  async batchWrite<TResult = T>(
    request: BatchWriteRequest,
    options?: MutationOptions,
  ): Promise<BatchWriteResult<TResult>> {
    const { data, traceId } = await runtimeRequestJson<BatchWriteResult<TResult>>(
      this.client.getRequestConfig(),
      'POST',
      `/api/v1/ontology/objects/${encodeURIComponent(this.objectTypeName)}:batch-write`,
      {
        objectName: this.objectTypeName,
        mode: request.mode,
        atomic: request.atomic ?? true,
        ...(request.hardDelete !== undefined ? { hardDelete: request.hardDelete } : {}),
        items: request.items,
      },
      toRuntimeCallOptions(options),
    );
    const results = Array.isArray(data?.results)
      ? data.results.map((item) => ({
          ...item,
          ...(item.snapshot !== undefined && item.snapshot !== null
            ? {
                snapshot: unwrapMutationSnapshot(
                  this.objectTypeName,
                  { snapshot: item.snapshot as Record<string, unknown> },
                  item.snapshot as Record<string, unknown>,
                ) as Partial<TResult> & Record<string, unknown>,
              }
            : {}),
        }))
      : [];
    return {
      mode: data?.mode ?? request.mode,
      atomic: data?.atomic ?? (request.atomic ?? true),
      totalCount: data?.totalCount ?? request.items.length,
      succeededCount: data?.succeededCount ?? results.filter((r) => r.ok).length,
      failedCount: data?.failedCount ?? results.filter((r) => !r.ok).length,
      results,
      traceId,
    };
  }

  async batchCreate(
    items: Array<Partial<T> | Record<string, unknown>>,
    options?: BatchWriteOptions,
  ): Promise<BatchWriteResult<T>> {
    const pkPropertyApiName = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
    return this.batchWrite<T>(
      {
        mode: 'CREATE',
        atomic: options?.atomic,
        items: items.map((item) => {
          const raw = item as Record<string, unknown>;
          const pkVal = raw[pkPropertyApiName];
          return {
            ...(pkVal !== undefined && pkVal !== null ? { primaryKeyValue: String(pkVal) } : {}),
            propertiesByPropertyApiName: raw,
          };
        }),
      },
      options,
    );
  }

  async batchUpsert(
    items: Array<Partial<T> | Record<string, unknown>>,
    options?: BatchWriteOptions,
  ): Promise<BatchWriteResult<T>> {
    const pkPropertyApiName = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
    return this.batchWrite<T>(
      {
        mode: 'UPSERT',
        atomic: options?.atomic,
        items: items.map((item) => {
          const raw = item as Record<string, unknown>;
          const pkVal = raw[pkPropertyApiName];
          return {
            ...(pkVal !== undefined && pkVal !== null ? { primaryKeyValue: String(pkVal) } : {}),
            propertiesByPropertyApiName: raw,
          };
        }),
      },
      options,
    );
  }

  async batchUpdate(
    items: Array<{ primaryKey: PrimaryKey; changes: Partial<T> | Record<string, unknown> }>,
    options?: BatchWriteOptions,
  ): Promise<BatchWriteResult<T>> {
    return this.batchWrite<T>(
      {
        mode: 'UPDATE',
        atomic: options?.atomic,
        items: items.map(({ primaryKey, changes }) => ({
          primaryKeyValue: String(primaryKey),
          propertiesByPropertyApiName: changes as Record<string, unknown>,
        })),
      },
      options,
    );
  }

  async batchDelete(
    primaryKeys: PrimaryKey[],
    options?: BatchDeleteOptions,
  ): Promise<BatchWriteResult<T>> {
    return this.batchWrite<T>(
      {
        mode: 'DELETE',
        atomic: options?.atomic,
        hardDelete: options?.hardDelete,
        items: primaryKeys.map((pk) => ({
          primaryKeyValue: String(pk),
        })),
      },
      options,
    );
  }

  async save(object: RuntimeObject<T>, options?: MutationOptions): Promise<RuntimeObject<T>> {
    return this.update(object.primaryKey, object.properties as Partial<T>, options);
  }

  async findMany(
    primaryKeys: PrimaryKey[],
  ): Promise<PageResult<RuntimeObject<T>>> {
    const pkPropertyApiName = getPrimaryKeyPropertyApiName(this.client, this.objectTypeName);
    const { data: rawData } = await runtimeRequestJson<QueryResult>(
      this.client.getRequestConfig(),
      'POST',
      '/api/v1/ontology/query',
      {
        objectName: this.objectTypeName,
        filters: buildFilterSpec([
          { field: pkPropertyApiName, operator: 'in', value: primaryKeys },
        ]),
      },
    );
    const data = rawData ?? {};
    const list = (data.records ?? []) as Array<Record<string, unknown>>;
    const meta = normalizePageMeta(
      data.page as RawPageMetaPayload | undefined,
      list.length,
    );

    return {
      data: list.map(
        (item) =>
          new RuntimeObject<T>(
            this.client,
            this.objectTypeName,
            (item[pkPropertyApiName] as PrimaryKey) ?? '',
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
}
