import type {
  AggregateSpec,
  DashboardBatchQueryRespVo,
  FilterSpecDto,
  GroupByItem,
  MetricQueryDto,
  QueryResult,
  TimeRangeSpec,
  TimeRangeSpecDto,
} from '../types/wire.js';
import type { OntologyClient } from '../client/OntologyClient.js';
import { buildFilterSpec, getPrimaryKeyPropertyApiName, toBackendOperator } from '../utils/filter.js';
import type {
  FilterCondition,
  FilterConditionLeaf,
  MetricResult,
  PrimaryKey,
} from '../types/index.js';
import { MetricEvaluationError } from '../utils/errors.js';
import { runtimeRequestJson } from '../utils/http.js';

export type MetricAggregateOperator = NonNullable<AggregateSpec['operator']>;

export interface MetricEvaluationOptions {
  objectTypeName?: string;
  /** 可选指标类型提示（如 'DERIVED'；省略时自动从已注册元数据或运行态回退识别）。 */
  metricType?: string;
  /** 可选实例主键：将指标评估范围限定在单个对象实例上。 */
  primaryKey?: PrimaryKey;
  filters?: FilterCondition[];
  /** 支持属性名字符串或带时间粒度的 GroupByItem。 */
  groupBy?: Array<string | GroupByItem>;
  having?: FilterCondition[];
  timeRange?: TimeRangeSpec;
  /** 输出字段别名（默认与 metricApiName 一致）。 */
  alias?: string;
  /**
   * 仅用于即席属性聚合（非已发布本体指标）：显式指定属性与聚合算子。
   * 调用已发布本体 Metric 时请勿传这两个字段，让后端直接解析本体公式（含 DERIVED / RELATION）。
   */
  propertyApiName?: string;
  operator?: MetricAggregateOperator;
}

// 聚合操作符运行时值域（编译期与 SDK 真源互锁：AggregateSpec["operator"]）
const AGGREGATE_OPERATORS = [
  'SUM',
  'COUNT',
  'AVG',
  'MIN',
  'MAX',
  'COUNT_DISTINCT',
  'P50',
  'P90',
  'P95',
  'STDDEV',
] as const satisfies readonly MetricAggregateOperator[];

function isAggregateOperator(v: string | undefined): v is MetricAggregateOperator {
  return !!v && (AGGREGATE_OPERATORS as readonly string[]).includes(v);
}

function normalizeGroupBy(
  groupBy?: Array<string | GroupByItem>,
): GroupByItem[] | undefined {
  if (!groupBy || groupBy.length === 0) return undefined;
  return groupBy.map((item) =>
    typeof item === 'string' ? { propertyApiName: item } : item,
  );
}

function flattenLeafFilters(filters: FilterCondition[]): FilterSpecDto[] {
  const out: FilterSpecDto[] = [];
  for (const item of filters) {
    if ('conditions' in item) {
      out.push(...flattenLeafFilters(item.conditions));
    } else {
      const leaf = item as FilterConditionLeaf;
      const dto: FilterSpecDto = {
        field: leaf.field,
        operator: toBackendOperator(leaf.operator) as FilterSpecDto['operator'],
      };
      if (leaf.value !== undefined) {
        dto.value = leaf.value;
      }
      out.push(dto);
    }
  }
  return out;
}

function toDashboardTimeRange(spec?: TimeRangeSpec): TimeRangeSpecDto | undefined {
  if (!spec) return undefined;
  if (!spec.start && !spec.end && !spec.targetPropertyApiName) return undefined;
  return {
    field: spec.targetPropertyApiName,
    start: spec.start,
    end: spec.end,
  };
}

export class RuntimeMetricInvoker {
  constructor(readonly client: OntologyClient) {}

  private async evaluateViaDashboardEngine(
    objectTypeName: string,
    resolvedMetricApiName: string,
    alias: string,
    filters: FilterCondition[],
    options: MetricEvaluationOptions,
  ): Promise<MetricResult> {
    const groupByFields = options.groupBy
      ?.map((item) => (typeof item === 'string' ? item : item.propertyApiName))
      .filter((v): v is string => Boolean(v));

    const metricQuery: MetricQueryDto = {
      objectName: objectTypeName,
      metricApiName: resolvedMetricApiName,
      groupBy: groupByFields && groupByFields.length > 0 ? groupByFields : undefined,
      filters: filters.length > 0 ? flattenLeafFilters(filters) : undefined,
      timeRange: toDashboardTimeRange(options.timeRange),
    };

    const { data: batchData } = await runtimeRequestJson<DashboardBatchQueryRespVo>(
      this.client.getRequestConfig(),
      'POST',
      '/api/v1/view-runtime/dashboard/query',
      {
        metricQueries: { m: metricQuery },
      },
    );
    if (batchData?.errors && Object.keys(batchData.errors).length > 0) {
      const errMsg = batchData.errors.m ?? Object.values(batchData.errors).join('; ');
      throw new Error(errMsg);
    }

    const bucket = (batchData?.results?.m ?? {}) as {
      rows?: Array<Record<string, unknown>>;
      value?: unknown;
    };
    const rawRows = Array.isArray(bucket.rows) ? bucket.rows : [];
    const normalizedRows = rawRows.map((row) => {
      if (alias in row || resolvedMetricApiName in row) return row;
      if ('value' in row) {
        return { ...row, [alias]: row.value };
      }
      return row;
    });
    const firstRow = normalizedRows[0];
    const value =
      firstRow?.[alias] ??
      firstRow?.[resolvedMetricApiName] ??
      firstRow?.value ??
      bucket.value;

    return {
      value,
      rows: normalizedRows,
    };
  }

  async evaluate(
    metricApiName: string,
    options: MetricEvaluationOptions = {},
  ): Promise<MetricResult> {
    try {
      const metric = this.client.getMetricType(metricApiName);
      const objectTypeName = options.objectTypeName ?? metric?.objectTypeName ?? metricApiName;
      const resolvedMetricApiName = metric?.metricApiName ?? metricApiName;
      const alias = options.alias ?? metricApiName;

      const filters: FilterCondition[] = [...(options.filters ?? [])];
      if (options.primaryKey !== undefined) {
        const pkProp = getPrimaryKeyPropertyApiName(this.client, objectTypeName);
        filters.push({
          field: pkProp,
          operator: 'eq',
          value: options.primaryKey,
        });
      }

      const effectiveMetricType = (options.metricType ?? metric?.metricType)?.toUpperCase();
      if (!options.propertyApiName && effectiveMetricType === 'DERIVED') {
        return await this.evaluateViaDashboardEngine(
          objectTypeName,
          resolvedMetricApiName,
          alias,
          filters,
          options,
        );
      }

      const aggregation: AggregateSpec = options.propertyApiName
        ? {
            propertyApiName: options.propertyApiName,
            operator: isAggregateOperator(options.operator)
              ? options.operator
              : isAggregateOperator(metric?.operator)
                ? metric.operator
                : 'COUNT',
            alias,
          }
        : {
            // 直走后端已发布本体指标定义（不附加 operator，避免按属性聚合覆写指标默认口径）
            metricApiName: resolvedMetricApiName,
            alias,
          };

      let data: QueryResult | undefined;
      try {
        const res = await runtimeRequestJson<QueryResult>(
          this.client.getRequestConfig(),
          'POST',
          '/api/v1/ontology/query',
          {
            objectName: objectTypeName,
            filters: buildFilterSpec(filters),
            timeRange: options.timeRange,
            groupBy: normalizeGroupBy(options.groupBy),
            having: buildFilterSpec(options.having ?? []),
            aggregations: [aggregation],
          },
        );
        data = res.data;
      } catch (unifiedError) {
        // 若调用方未在客户端预先注册 metricType='DERIVED'，统一查询拒绝派生指标时自动回退至 MetricExecutionEngine
        const msg = unifiedError instanceof Error ? unifiedError.message : String(unifiedError);
        if (
          !options.propertyApiName &&
          /derived|派生|expression|COMPOSITE/i.test(msg)
        ) {
          return await this.evaluateViaDashboardEngine(
            objectTypeName,
            resolvedMetricApiName,
            alias,
            filters,
            options,
          );
        }
        throw unifiedError;
      }

      // 后端统一查询的聚合结果落在 data.records（旧版/部分场景为 data.aggregations），两者兼容读取
      const rows = (
        data?.aggregations && data.aggregations.length > 0
          ? data.aggregations
          : data?.records ?? []
      ) as Array<Record<string, unknown>>;
      const firstRow = rows[0];
      const value = firstRow?.[alias] ?? firstRow?.[metricApiName] ?? firstRow;

      return {
        value,
        rows,
        maskedProperties: data?.maskedProperties,
        warnings: data?.warnings,
      };
    } catch (error) {
      throw new MetricEvaluationError(
        metricApiName,
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  /** 对单个属性执行即席聚合（支持全部 10 种聚合算子含 P50/P90/P95/STDDEV）。 */
  async evaluateProperty(
    objectTypeName: string,
    propertyApiName: string,
    operator: MetricAggregateOperator,
    options: Omit<MetricEvaluationOptions, 'objectTypeName' | 'propertyApiName' | 'operator'> = {},
  ): Promise<MetricResult> {
    const alias = options.alias ?? `${operator.toLowerCase()}_${propertyApiName}`;
    return this.evaluate(alias, {
      ...options,
      objectTypeName,
      propertyApiName,
      operator,
      alias,
    });
  }
}
