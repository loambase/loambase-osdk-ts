import type {
  ExplainPlan,
  QueryResult,
  QuerySpec,
} from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import { OntologyRuntimeError } from '../utils/errors.js';
import { runtimeRequestJson } from '../utils/http.js';

/**
 * 执行统一 QuerySpec，并解包业务响应。
 *
 * 与 RuntimeQuery 的区别：直接透传 groupBy/aggregations/having/joins 等完整能力，
 * 不做客户端 DSL 翻译。用于问数等需要后端聚合语义的场景。
 */
export async function executeQuerySpec(
  client: OntologyClient,
  spec: QuerySpec,
): Promise<QueryResult> {
  try {
    const { data } = await runtimeRequestJson<QueryResult>(
      client.getRequestConfig(),
      'POST',
      '/api/v1/ontology/query',
      spec,
    );
    return data ?? {};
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
          `无权查询 ${spec.objectName ?? ''}`,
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
      `查询 ${spec.objectName ?? ''} 失败`,
      error instanceof Error ? error : new Error(String(error)),
    );
  }
}

/** 解释 QuerySpec 的执行计划（字段脱敏、下推、告警），不执行数据查询。 */
export async function explainQuerySpec(
  client: OntologyClient,
  spec: QuerySpec,
): Promise<ExplainPlan> {
  try {
    const { data } = await runtimeRequestJson<ExplainPlan>(
      client.getRequestConfig(),
      'POST',
      '/api/v1/ontology/query/explain',
      spec,
    );
    return data ?? {};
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
          `无权解释查询 ${spec.objectName ?? ''}`,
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
      `解释查询 ${spec.objectName ?? ''} 失败`,
      error instanceof Error ? error : new Error(String(error)),
    );
  }
}
