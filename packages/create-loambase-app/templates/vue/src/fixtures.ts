import type { LoambaseFixtureSet } from '@loambase/osdk-vue';

export const VUE_STARTER_FIXTURES: LoambaseFixtureSet = {
  objects: {
    Order: [
      { order_id: 'ORD-1001', customer: 'Acme Robotics', region: 'East', amount: 128000, status: 'PENDING' },
      { order_id: 'ORD-1002', customer: 'Helios Energy', region: 'North', amount: 86500, status: 'APPROVED' },
      { order_id: 'ORD-1003', customer: 'Boreal ColdChain', region: 'South', amount: 214000, status: 'PENDING' },
      { order_id: 'ORD-1004', customer: 'Meridian Rail', region: 'East', amount: 95200, status: 'FLAGGED' },
    ],
  },
};
