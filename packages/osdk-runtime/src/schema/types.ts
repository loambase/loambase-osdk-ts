import type {
  BoundActionVo,
  LinkSchema,
  MetricSchema,
  ObjectSchemaRespVo,
  PropertySchema,
  QueryCapabilities,
} from '../types/wire.js';

export type CatalogPropertyType = NonNullable<
  NonNullable<ObjectSchemaRespVo['properties']>[number]['dataType']
>;

export interface CatalogAction {
  actionId?: string;
  apiName: string;
  displayName?: string;
  bindingType?: string;
  type?: string;
}

export interface CatalogProperty {
  apiName: string;
  displayName?: string;
  description?: string;
  dataType?: CatalogPropertyType;
  isSearchable?: boolean;
  isSortable?: boolean;
  isGroupable?: boolean;
  isTitleProperty?: boolean;
  isPii?: boolean;
  propertyKind?: string;
  semanticType?: string;
  /** 枚举值（API 值）。 */
  enumValues?: string[];
  /** API 值 → 展示文案。 */
  enumLabels?: Record<string, string>;
  computeConfigJson?: PropertySchema['computeConfigJson'];
  dependencySpecJson?: PropertySchema['dependencySpecJson'];
  lineageSpecJson?: PropertySchema['lineageSpecJson'];
}

export interface CatalogDimension {
  propertyApiName: string;
  displayName?: string;
  description?: string;
  dataType?: CatalogPropertyType;
  dictMapping?: Record<string, string>;
}

export interface CatalogMetric {
  metricApiName: string;
  displayName?: string;
  description?: string;
  metricType?: string;
  defaultOperator?: string;
  basePropertyApiName?: string;
  expression?: string;
  relationPath?: string;
  unit?: string;
  format?: MetricSchema['format'];
}

export interface CatalogLink {
  linkName: string;
  displayName?: string;
  description?: string;
  sourceObjectName: string;
  targetObjectName: string;
  direction?: string;
  cardinality?: LinkSchema['cardinality'];
  semanticType?: string;
  causeMeasures?: string[];
  effectMeasures?: string[];
  polarity?: string;
  graphLabel?: string;
  weight?: number;
  lag?: string;
  hierarchical?: boolean;
  sourceRole?: string;
  targetRole?: string;
}

export interface CatalogObject {
  apiName: string;
  displayName?: string;
  description?: string;
  primaryKeyProperty?: string;
  synonyms?: string[];
  properties: CatalogProperty[];
  dimensions: CatalogDimension[];
  timeDimensions: CatalogDimension[];
  metrics: CatalogMetric[];
  links: CatalogLink[];
  actions?: CatalogAction[];
  queryCapabilities?: QueryCapabilities;
  /** 是否绑定数据集（EXTERNAL/MANAGED）。 */
  datasetBindingMode?: string;
}

export type { BoundActionVo };

export type CatalogMatchKind = 'object' | 'property' | 'metric' | 'link';

export interface CatalogMatch {
  kind: CatalogMatchKind;
  objectName: string;
  objectDisplayName?: string;
  name: string;
  displayName?: string;
  description?: string;
  dataType?: string;
  score: number;
}

export interface CatalogPathStep {
  fromObject: string;
  toObject: string;
  linkName: string;
  displayName?: string;
  direction: 'FORWARD' | 'BACKWARD';
  semanticType?: string;
  polarity?: string;
  lag?: string;
  causeMeasures?: string[];
  effectMeasures?: string[];
  hierarchical?: boolean;
}

export interface CatalogPath {
  fromObject: string;
  toObject: string;
  hops: number;
  steps: CatalogPathStep[];
  relationNames: string[];
}

export interface FindPathsOptions {
  maxDepth?: number;
  direction?: 'FORWARD' | 'BACKWARD' | 'BOTH';
  semanticTypes?: string[];
  maxPaths?: number;
}
