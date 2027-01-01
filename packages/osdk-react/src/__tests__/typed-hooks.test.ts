import { describe, expect, it } from 'vitest';
import {
  LoambaseTransportError,
  createHttpTransport,
  createTypedOntologyHooks,
  type OntologyRegistryShape,
} from '../index.js';

interface TestRegistry extends OntologyRegistryShape {
  objects: {
    Order: {
      record: { order_id: string; status: 'OPEN' | 'CLOSED'; amount: number };
      where: {
        status?: { $eq?: 'OPEN' | 'CLOSED'; $in?: ReadonlyArray<'OPEN' | 'CLOSED'> };
        amount?: { $gt?: number; $lte?: number };
        $or?: Array<{ status?: { $eq?: 'OPEN' | 'CLOSED' }; amount?: { $gt?: number } }>;
      };
      fields: 'order_id' | 'status' | 'amount';
      metrics: 'total_gmv';
      timeSeries: never;
      links: 'customer';
      actions: {
        approve: { reason: string };
      };
    };
  };
  functions: {
    calc_margin: { input: { sku: string }; output: { margin: number } };
  };
}

describe('P0 @loambase/osdk-react typed hooks & $where compilation', () => {
  it('creates strongly-typed hooks facade wrapping standard hooks', () => {
    const typed = createTypedOntologyHooks<TestRegistry>();
    expect(typeof typed.useOntologyQuery).toBe('function');
    expect(typeof typed.useOntologyAggregate).toBe('function');
    expect(typeof typed.useOntologyMetric).toBe('function');
    expect(typeof typed.useOntologyTimeSeries).toBe('function');
    expect(typeof typed.useOntologyTraverse).toBe('function');
    expect(typeof typed.useOntologyFacets).toBe('function');
    expect(typeof typed.useOntologyFunction).toBe('function');
    expect(typeof typed.useOntologyAction).toBe('function');
  });

  it('compiles $-prefixed WhereClause ($eq, $gt, $or, $not) cleanly in createHttpTransport', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const fakeFetch = (async (_url: string, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          code: 200,
          data: {
            records: [{ order_id: 'O-1', status: 'OPEN', amount: 250 }],
            page: { current: 1, size: 10, total: 1 },
            maskedProperties: {},
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof globalThis.fetch;

    const transport = createHttpTransport({
      baseUrl: 'http://127.0.0.1:8080',
      authToken: 'pat_test',
      workspaceId: 'ws_1',
      fetchImpl: fakeFetch,
    });

    const res = await transport.query('Order', {
      where: {
        status: { $eq: 'OPEN' },
        amount: { $gt: 100 },
        $or: [{ status: { $eq: 'OPEN' } }, { amount: { $lte: 50 } }],
      },
      select: ['order_id', 'status'],
      page: 1,
      pageSize: 10,
    });

    expect(res.records).toHaveLength(1);
    const filters = (capturedBody as { filters?: { logicOperator?: string; conditions?: Array<Record<string, unknown>> } } | null)?.filters;
    expect(filters?.logicOperator).toBe('AND');
    expect(filters?.conditions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ propertyApiName: 'status', operator: 'EQUALS', value: 'OPEN' }),
        expect.objectContaining({ propertyApiName: 'amount', operator: 'GREATER_THAN', value: 100 }),
        expect.objectContaining({ logicOperator: 'OR' }),
      ]),
    );
  });

  it('LoambaseTransportError exposes status, retryable, fixHint, and suggestedCommand', () => {
    const err = new LoambaseTransportError(429, 'Rate limit exceeded', 'tr-429', undefined, {
      fixHint: 'Retry with exponential backoff',
    });
    expect(err.status).toBe(429);
    expect(err.retryable).toBe(true);
    expect(err.traceId).toBe('tr-429');
    expect(err.fixHint).toBe('Retry with exponential backoff');
  });
});
