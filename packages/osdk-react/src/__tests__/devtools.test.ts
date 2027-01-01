import { describe, expect, it } from 'vitest';
import { createDevtoolsController } from '../devtools/controller.js';
import { createFixtureTransport, LoambaseTransportError } from '../transport.js';

const FIXTURES = {
  objects: {
    Order: [
      { order_id: 'ORD-1', customer: 'Acme', amount: 1200, secret_margin: 0.42 },
      { order_id: 'ORD-2', customer: 'Boreal', amount: 3400, secret_margin: 0.31 },
    ],
    Alert: [
      { alert_id: 'A-1', lat: 31.23, lng: 121.47, msg: 'Temp high' },
    ],
  },
};

describe('LoambaseDevtoolsController', () => {
  it('traces query, multi-layer views.geo, and runAction calls and detects contract drift', async () => {
    const ctrl = createDevtoolsController();
    ctrl.setManifest({
      contractVersion: '2.2',
      objects: ['Order'],
      objectProperties: { Order: ['order_id', 'customer'] },
      actions: [],
    });

    const wrapped = ctrl.wrapTransport(createFixtureTransport(FIXTURES));
    const q = await wrapped.query('Order', { select: ['order_id', 'amount'], where: { customer: 'Acme' } });
    expect(q.records.length).toBe(1);

    await wrapped.views?.geo({
      layers: [{ layerId: 'alerts', objectName: 'Alert', latField: 'lat', lngField: 'lng', tooltipField: 'msg' }],
    });
    await wrapped.runAction('Order', 'flag_review', { primaryKeyValue: 'ORD-1' });

    expect(ctrl.getCalls().length).toBe(3);
    const diff = ctrl.computeContractDiff();
    expect(diff.hasDrift).toBe(true);
    expect(diff.undeclaredObjects).toEqual(['Alert']);
    expect(diff.undeclaredProperties.Order).toEqual(['amount']);
    expect(diff.undeclaredProperties.Alert).toEqual(['lat', 'lng', 'msg']);
    expect(diff.undeclaredActions).toEqual(['Order.flag_review']);
    expect(diff.patchedManifest.objects).toContain('Alert');
    expect(diff.patchedManifest.objectProperties?.Order).toContain('amount');
  });

  it('rejects undeclared objects and properties with 403 when strictContract is enabled', async () => {
    const ctrl = createDevtoolsController();
    ctrl.setManifest({
      objects: ['Order'],
      objectProperties: { Order: ['order_id'] },
    });
    ctrl.updateSimulation({ strictContract: true });

    const wrapped = ctrl.wrapTransport(createFixtureTransport(FIXTURES));
    await expect(wrapped.query('Order', { select: ['order_id', 'secret_margin'] })).rejects.toMatchObject({
      code: 403,
    });
    await expect(wrapped.query('Order', { select: ['order_id', 'secret_margin'] })).rejects.toBeInstanceOf(
      LoambaseTransportError,
    );
    await expect(wrapped.query('Alert')).rejects.toMatchObject({ code: 403 });
  });

  it('simulates CLS masking, forced STAGED actions, and fixture override', async () => {
    const ctrl = createDevtoolsController();
    const primary = createFixtureTransport({ objects: { Order: [{ order_id: 'LIVE-1', amount: 999 }] } });
    const fallback = createFixtureTransport(FIXTURES);
    const wrapped = ctrl.wrapTransport(primary, fallback);

    ctrl.addMaskedField('Order', 'amount');
    const maskedRes = await wrapped.query<{ order_id: string; amount: unknown }>('Order');
    expect(maskedRes.records[0]?.amount).toBe('***');
    expect(maskedRes.maskedProperties.amount).toBe('MASKED_SIMULATED');

    ctrl.updateSimulation({ forceStageActions: true });
    const act = await wrapped.runAction('Order', 'approve', { primaryKeyValue: 'LIVE-1' });
    expect(act.status).toBe('STAGED');
    expect(act.stage_id).toContain('sim_stage_');

    ctrl.updateSimulation({ transportOverride: 'fixture' });
    const fixtureRes = await wrapped.query<{ order_id: string }>('Order');
    expect(fixtureRes.records[0]?.order_id).toBe('ORD-1');
  });
});
