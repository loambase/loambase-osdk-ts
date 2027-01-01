import { describe, expect, it } from 'vitest';
import { OntologyClient } from '../client/OntologyClient.js';
import { SchemaCatalog } from '../schema/SchemaCatalog.js';

function makeSchemaFetch(schemas: unknown[]): typeof fetch {
  return (async (input: string | URL | Request) => {
    expect(String(input)).toContain('/api/v1/ontology/object-types/schemas?includeComputed=true');
    return new Response(JSON.stringify({ code: 200, data: schemas }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

describe('SchemaCatalog 元数据无损透传与检索', () => {
  it('无损解析 synonyms、enumLabels、Link 因果字段、actions 与 Metric 表达式并支持检索', async () => {
    const client = new OntologyClient({
      baseUrl: 'http://localhost:8080',
      authToken: 'token',
      fetch: makeSchemaFetch([
        {
          name: 'FactoryMaterial',
          displayName: '工厂物料',
          description: '工厂物料库存与呆滞状态',
          primaryKeyProperty: 'id',
          synonyms: ['物料库存', '库存主档', ''],
          properties: [
            {
              propertyApiName: 'id',
              displayName: '主键',
              dataType: 'STRING',
            },
            {
              propertyApiName: 'material_type',
              displayName: '物料类型',
              dataType: 'STRING',
              isGroupable: true,
              propertyKind: 'STORED',
              enumDictMapping: {
                ROH: '原材料',
                FERT: '成品(旧)',
              },
              metaConfigJson: {
                semantics: {
                  semanticType: 'CATEGORY',
                  dictMapping: {
                    HALB: '半成品',
                    ROH: '原料(低优)',
                  },
                },
                enumConfig: {
                  values: [
                    { key: 'FERT', displayName: '成品' },
                    { key: 'ROH', displayName: '原材料' },
                  ],
                },
              },
            },
            {
              propertyApiName: 'risk_score',
              displayName: '风险分',
              dataType: 'DOUBLE',
              propertyKind: 'DERIVED',
              computeConfigJson: { formula: 'slow_days / 90' },
              dependencySpecJson: { deps: ['slow_days'] },
              lineageSpecJson: { source: 'computed' },
            },
          ],
          dimensions: [
            {
              propertyApiName: 'material_type',
              displayName: '物料类型',
              dataType: 'STRING',
              dictMapping: {
                VERP: '包装物',
                FERT: '不应覆盖成品',
              },
            },
          ],
          metrics: [
            {
              metricApiName: 'slow_moving_rate',
              displayName: '呆滞率',
              description: '呆滞金额占比',
              metricType: 'DERIVED',
              expression: 'slow_value / total_value',
              relationPath: 'material_to_stock',
              unit: '%',
              format: { precision: 2 },
            },
          ],
          links: [
            {
              linkName: 'affected_by_change',
              displayName: '受变更影响',
              description: '工程变更影响物料库存',
              targetObjectName: 'ChangeDocument',
              direction: 'BACKWARD',
              cardinality: 'MANY_TO_MANY',
              semanticType: 'CAUSAL',
              causeMeasures: ['change_count'],
              effectMeasures: ['slow_moving_rate'],
              polarity: 'POSITIVE',
              graphLabel: '变更引发',
              weight: 0.85,
              lag: '7d',
              joinConditionJson: {
                hierarchical: true,
                sourceRole: 'affected_material',
                targetRole: 'root_change',
              },
            },
          ],
          actions: [
            {
              actionId: 'act-1',
              apiName: 'mark_clearance',
              displayName: '发起呆滞清理',
              bindingType: 'OBJECT',
              type: 'WORKFLOW',
            },
          ],
        },
      ]),
    });
    const catalog = new SchemaCatalog(client);
    await catalog.load();

    const bySynonym = catalog.getObject('物料库存');
    expect(bySynonym?.apiName).toBe('FactoryMaterial');
    expect(bySynonym?.synonyms).toEqual(['物料库存', '库存主档']);

    const objSearch = catalog.search('库存主档', { kinds: ['object'] });
    expect(objSearch[0]?.objectName).toBe('FactoryMaterial');

    const matType = bySynonym?.properties.find((p) => p.apiName === 'material_type');
    expect(matType?.enumLabels).toEqual({
      HALB: '半成品',
      ROH: '原材料',
      FERT: '成品',
      VERP: '包装物',
    });
    expect(matType?.enumValues).toEqual(['FERT', 'ROH']);

    const propSearch = catalog.search('包装物', { kinds: ['property'] });
    expect(propSearch[0]?.name).toBe('material_type');

    const riskScore = bySynonym?.properties.find((p) => p.apiName === 'risk_score');
    expect(riskScore?.computeConfigJson).toEqual({ formula: 'slow_days / 90' });
    expect(riskScore?.dependencySpecJson).toEqual({ deps: ['slow_days'] });
    expect(riskScore?.lineageSpecJson).toEqual({ source: 'computed' });

    expect(bySynonym?.metrics[0]?.format).toEqual({ precision: 2 });
    expect(bySynonym?.metrics[0]?.expression).toBe('slow_value / total_value');

    const link = bySynonym?.links[0];
    expect(link).toMatchObject({
      linkName: 'affected_by_change',
      semanticType: 'CAUSAL',
      causeMeasures: ['change_count'],
      effectMeasures: ['slow_moving_rate'],
      polarity: 'POSITIVE',
      graphLabel: '变更引发',
      weight: 0.85,
      lag: '7d',
      hierarchical: true,
      sourceRole: 'affected_material',
      targetRole: 'root_change',
    });
    const linkSearch = catalog.search('变更引发', { kinds: ['link'] });
    expect(linkSearch[0]?.name).toBe('affected_by_change');

    expect(bySynonym?.actions).toEqual([
      {
        actionId: 'act-1',
        apiName: 'mark_clearance',
        displayName: '发起呆滞清理',
        bindingType: 'OBJECT',
        type: 'WORKFLOW',
      },
    ]);
  });

  it('支持多跳路径规划 findPaths（正向/反向/semanticTypes）与 collectReachableRelationPath', async () => {
    const client = new OntologyClient({
      baseUrl: 'http://localhost:8080',
      authToken: 'token',
      fetch: makeSchemaFetch([
        {
          name: 'ChangeDocument',
          displayName: '变更单',
          links: [
            {
              linkName: 'change_to_bom',
              targetObjectName: 'PlantBomItem',
              semanticType: 'IMPACT',
            },
          ],
        },
        {
          name: 'PlantBomItem',
          displayName: '工厂BOM行',
          links: [
            {
              linkName: 'bom_impacts_material',
              targetObjectName: 'FactoryMaterial',
              semanticType: 'CAUSAL',
              polarity: 'POSITIVE',
            },
            {
              linkName: 'bom_owner',
              targetObjectName: 'Employee',
              semanticType: 'OWNERSHIP',
            },
          ],
        },
        {
          name: 'FactoryMaterial',
          displayName: '工厂物料',
          synonyms: ['物料主档'],
          links: [],
        },
        {
          name: 'Employee',
          displayName: '负责人',
          links: [],
        },
      ]),
    });
    const catalog = new SchemaCatalog(client);
    await catalog.load();

    const paths = catalog.findPaths('ChangeDocument', '物料主档', { maxDepth: 3 });
    expect(paths).toHaveLength(1);
    expect(paths[0]).toMatchObject({
      fromObject: 'ChangeDocument',
      toObject: 'FactoryMaterial',
      hops: 2,
      relationNames: ['change_to_bom', 'bom_impacts_material'],
    });

    const filtered = catalog.findPaths('ChangeDocument', undefined, {
      maxDepth: 2,
      semanticTypes: ['CAUSAL', 'IMPACT'],
    });
    expect(filtered.map((p) => p.toObject)).toEqual(['PlantBomItem', 'FactoryMaterial']);

    const backward = catalog.findPaths('FactoryMaterial', 'ChangeDocument', {
      direction: 'BACKWARD',
      maxDepth: 2,
    });
    expect(backward).toHaveLength(1);
    expect(backward[0]?.steps.every((s) => s.direction === 'BACKWARD')).toBe(true);

    const rels = catalog.collectReachableRelationPath('ChangeDocument', {
      maxDepth: 2,
      semanticTypes: ['IMPACT', 'CAUSAL'],
    });
    expect(rels).toEqual(['change_to_bom', 'bom_impacts_material']);
  });
});
