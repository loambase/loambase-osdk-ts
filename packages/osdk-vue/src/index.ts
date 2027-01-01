export {
  LoambaseCache,
  LoambaseTransportError,
  createAutoTransport,
  createBridgeTransport,
  createFixtureTransport,
  createHttpTransport,
  formatMaskedValue,
} from '@loambase/osdk-app-core';
export type {
  ActionOptions,
  ActionResponse,
  ActionRunListItem,
  AggregateBucketSpec,
  AggregateOptions,
  AggregateResult,
  AppStateItem,
  BatchQueryEntry,
  BatchQueryResult,
  BridgeLike,
  BusinessDiffKpi,
  BusinessDiffPlan,
  BusinessDiffResult,
  DataInvalidatedEvent,
  DecisionOptions,
  DecisionVerdictResult,
  ExportChangeOrderOptions,
  ExportChangeOrderResponse,
  ExportQueryOptions,
  ExportQueryResult,
  FacetOptions,
  FacetResult,
  FunctionRunResult,
  HostContext,
  HttpTransportConfig,
  ListActionRunsOptions,
  ListActionRunsResponse,
  LoambaseErrorLike,
  LoambaseFixtureSet,
  LoambaseTransport,
  MetricOptions,
  MetricResult,
  MyPermissionsResult,
  ObjectRuntimeMeta,
  OntologyClientLike,
  QueryOptions,
  QueryResult,
  ReasoningApi,
  ReasoningQueryOptions,
  SimulationOptions,
  StageActionPlanOptions,
  StageActionPlanResponse,
  StagedActionDraft,
  TimeSeriesBucket,
  TimeSeriesOptions,
  TimeSeriesPoint,
  TimeSeriesResult,
  TimeSeriesSummary,
  TraverseOptions,
  TraverseResult,
  ViewFilterItem,
  ViewGanttParams,
  ViewGeoLayerParams,
  ViewGeoParams,
  ViewTimelineParams,
  ViewTreeParams,
  WindowFunctionType,
  WorkflowApi,
} from '@loambase/osdk-app-core';

export {
  LOAMBASE_INJECTION_KEY,
  createLoambasePlugin,
  provideLoambase,
  useLoambaseCache,
  useLoambaseContext,
  useLoambaseLastError,
  useLoambaseTransport,
} from './plugin.js';
export type { LoambaseVueContext, LoambaseVueOptions } from './plugin.js';

export type { ReactiveSource } from './composables/_shared.js';

export { useOntologyQuery } from './composables/useOntologyQuery.js';
export type {
  UseOntologyQueryOptions,
  UseOntologyQueryReturn,
} from './composables/useOntologyQuery.js';

export { useOntologyQueryBatch } from './composables/useOntologyQueryBatch.js';
export type {
  UseOntologyQueryBatchOptions,
  UseOntologyQueryBatchReturn,
} from './composables/useOntologyQueryBatch.js';

export { useOntologyAggregate } from './composables/useOntologyAggregate.js';
export type {
  UseOntologyAggregateOptions,
  UseOntologyAggregateReturn,
} from './composables/useOntologyAggregate.js';

export { useOntologyFacets } from './composables/useOntologyFacets.js';
export type {
  UseOntologyFacetsOptions,
  UseOntologyFacetsReturn,
} from './composables/useOntologyFacets.js';

export { useOntologyTraverse } from './composables/useOntologyTraverse.js';
export type {
  UseOntologyTraverseOptions,
  UseOntologyTraverseReturn,
} from './composables/useOntologyTraverse.js';

export { useOntologyMetric } from './composables/useOntologyMetric.js';
export type {
  UseOntologyMetricOptions,
  UseOntologyMetricReturn,
} from './composables/useOntologyMetric.js';

export { useOntologyTimeSeries } from './composables/useOntologyTimeSeries.js';
export type {
  UseOntologyTimeSeriesOptions,
  UseOntologyTimeSeriesReturn,
} from './composables/useOntologyTimeSeries.js';

export { useOntologyAction } from './composables/useOntologyAction.js';
export type {
  ActionValidationResult,
  UseOntologyActionConfig,
  UseOntologyActionReturn,
} from './composables/useOntologyAction.js';

export { useOntologyFunction } from './composables/useOntologyFunction.js';
export type {
  UseOntologyFunctionOptions,
  UseOntologyFunctionReturn,
} from './composables/useOntologyFunction.js';

export { usePermissions } from './composables/usePermissions.js';
export type {
  UsePermissionsOptions,
  UsePermissionsReturn,
} from './composables/usePermissions.js';

export { useObjectSchema } from './composables/useObjectSchema.js';
export type {
  UseObjectSchemaOptions,
  UseObjectSchemaReturn,
} from './composables/useObjectSchema.js';

export { useHostContext, useLaunchParams } from './composables/useHostContext.js';
export type {
  UseHostContextReturn,
  UseLaunchParamsReturn,
} from './composables/useHostContext.js';
