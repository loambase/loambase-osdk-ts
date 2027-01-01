<script setup lang="ts">
import { computed, ref } from 'vue';
import { useHostContext, useOntologyQuery } from '@loambase/osdk-vue';

interface OrderRow {
  order_id: string;
  customer: string;
  region: string;
  amount: number;
  status: string;
}

const region = ref('');
const { context, transportMode } = useHostContext();
const isLive = computed(() => transportMode.value === 'bridge' || transportMode.value === 'http');

const orders = useOntologyQuery<OrderRow>(
  'Order',
  computed(() => ({
    where: region.value ? { region: region.value } : undefined,
    pageSize: 20,
  })),
);
</script>

<template>
  <main style="font-family: system-ui, sans-serif; padding: 24px; max-width: 880px; margin: 0 auto">
    <header style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px">
      <div>
        <h1 style="margin: 0; font-size: 22px">LoamBase Vue 3 Starter</h1>
        <p style="margin: 4px 0 0; color: #64748b; font-size: 13px">
          {{ orders.loading.value ? 'Loading...' : `${orders.records.value.length} orders` }}
        </p>
      </div>
      <div style="display: flex; gap: 8px; align-items: center">
        <span
          :style="{
            fontSize: '12px',
            fontWeight: 600,
            padding: '4px 10px',
            borderRadius: '999px',
            border: isLive ? '1px solid #10b981' : '1px solid #f59e0b',
            background: isLive ? '#ecfdf5' : '#fffbeb',
            color: isLive ? '#047857' : '#b45309',
          }"
        >
          {{ isLive ? `● LIVE${context?.workspaceId ? ` · ${context.workspaceId}` : ''}` : '○ Offline Fixture Mode' }}
        </span>
        <select v-model="region" style="padding: 6px 10px">
          <option value="">All regions</option>
          <option value="East">East</option>
          <option value="North">North</option>
          <option value="South">South</option>
        </select>
      </div>
    </header>

    <table style="width: 100%; border-collapse: collapse; font-size: 14px">
      <thead>
        <tr style="text-align: left; border-bottom: 2px solid #e2e8f0">
          <th style="padding: 8px">Order ID</th>
          <th style="padding: 8px">Customer</th>
          <th style="padding: 8px">Region</th>
          <th style="padding: 8px">Amount</th>
          <th style="padding: 8px">Status</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in orders.records.value"
          :key="row.order_id"
          style="border-bottom: 1px solid #f1f5f9"
        >
          <td style="padding: 8px; font-family: monospace">{{ row.order_id }}</td>
          <td style="padding: 8px">{{ row.customer }}</td>
          <td style="padding: 8px">{{ row.region }}</td>
          <td style="padding: 8px">${{ Number(row.amount).toLocaleString() }}</td>
          <td style="padding: 8px">{{ row.status }}</td>
        </tr>
      </tbody>
    </table>
  </main>
</template>
