import { describe, expect, it } from 'vitest';
import {
  LoambaseCache,
  LoambaseTransportError,
  createFixtureTransport,
  createHttpTransport,
  formatMaskedValue,
} from '../index.js';

describe('@loambase/osdk-app-core', () => {
  it('invalidates only subscribed object listeners and global listeners', () => {
    const cache = new LoambaseCache();
    let orderHits = 0;
    let supplierHits = 0;
    let globalHits = 0;

    const unsubOrder = cache.subscribe('sales_order', () => {
      orderHits += 1;
    });
    cache.subscribe('supplier', () => {
      supplierHits += 1;
    });
    cache.subscribeAll(() => {
      globalHits += 1;
    });

    cache.invalidateObjects(['sales_order']);
    expect(orderHits).toBe(1);
    expect(supplierHits).toBe(0);
    expect(globalHits).toBe(1);

    unsubOrder();
    cache.invalidateObjects(['sales_order']);
    expect(orderHits).toBe(1);
    expect(globalHits).toBe(2);
  });

  it('safely formats CLS masked values without producing NaN', () => {
    expect(formatMaskedValue({ phone: '***' }, 'phone', { phone: 'MASK' })).toBe('•••');
    expect(
      formatMaskedValue({ phone: '138****0000' }, 'phone', { phone: 'PARTIAL' }),
    ).toBe('138****0000');
    expect(
      formatMaskedValue({ id_card: 'sha256:abcdef' }, 'id_card', undefined),
    ).toBe('sha256:abcdef');
    expect(
      formatMaskedValue({ amount: 123.45 }, 'amount', undefined, {
        formatter: (v) => `¥${Number(v).toFixed(2)}`,
      }),
    ).toBe('¥123.45');
  });

  it('queries records through createFixtureTransport', async () => {
    const transport = createFixtureTransport({
      objects: {
        order: [
          { id: 'o1', amount: 100, status: 'OPEN' },
          { id: 'o2', amount: 250, status: 'CLOSED' },
        ],
      },
    });
    const res = await transport.query('order', {
      where: { status: 'OPEN' },
    });
    expect(res.records).toHaveLength(1);
    expect(res.records[0]?.id).toBe('o1');

    const err = new LoambaseTransportError(403, 'Forbidden', 'tr-001');
    expect(err.code).toBe(403);
    expect(err.traceId).toBe('tr-001');
  });

  it('normalizes Plan A + Plan B pagination metadata in createHttpTransport and never returns total=-1', async () => {
    let scenario: 'cursor-null' | 'legacy-neg1' | 'exact' = 'cursor-null';
    const mockFetch = (async () => {
      if (scenario === 'cursor-null') {
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              records: [{ id: 'EQ-1' }, { id: 'EQ-2' }],
              page: {
                total: null,
                current: 1,
                size: 2,
                hasExactTotal: false,
                hasMore: true,
                nextCursor: 'cur_2',
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (scenario === 'legacy-neg1') {
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              records: [{ id: 'EQ-1' }],
              page: { total: -1, current: 1, size: 1 },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          code: 200,
          data: {
            records: [{ id: 'EQ-1' }],
            page: {
              total: 1,
              current: 1,
              size: 1,
              hasExactTotal: true,
              hasMore: false,
              nextCursor: null,
            },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const transport = createHttpTransport({
      baseUrl: 'http://127.0.0.1:8080',
      workspaceId: 'ws_test',
      authToken: 'tok',
      fetchImpl: mockFetch,
    });

    scenario = 'cursor-null';
    const cursorRes = await transport.query('tck_equipment', { pageSize: 2, cursor: '' });
    expect(cursorRes.total).toBe(2);
    expect(cursorRes.exactTotal).toBeNull();
    expect(cursorRes.hasExactTotal).toBe(false);
    expect(cursorRes.hasMore).toBe(true);
    expect(cursorRes.nextCursor).toBe('cur_2');

    scenario = 'legacy-neg1';
    const negRes = await transport.query('tck_equipment', { pageSize: 1 });
    expect(negRes.total).toBe(1);
    expect(negRes.exactTotal).toBeNull();
    expect(negRes.hasExactTotal).toBe(false);

    scenario = 'exact';
    const exactRes = await transport.query('tck_equipment', { pageSize: 1 });
    expect(exactRes.total).toBe(1);
    expect(exactRes.exactTotal).toBe(1);
    expect(exactRes.hasExactTotal).toBe(true);
    expect(exactRes.hasMore).toBe(false);
    expect(exactRes.nextCursor).toBeNull();
  });
});
