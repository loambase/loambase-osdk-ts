# `@loambase/osdk-vue`

Vue 3 composables, plugin, and isomorphic transport runtime for Loambase Foundry custom apps.

- **Peer dependency**: `vue >= 3.4.0`
- **Isomorphic transport**: automatically uses `BridgeTransport` inside hosted Loambase iframes / `osdk app dev`, `HttpTransport` for standalone apps, or `FixtureTransport` for offline sandbox development.
- **Automatic object-level cache invalidation**: executing an Action or receiving host `onDataInvalidated` events automatically invalidates matching objects in `LoambaseCache` and refetches active queries.
- **CLS-safe formatting**: re-exports `formatMaskedValue` so masked (`"***"` / `"sha256:..."`) fields never break KPIs or charts with `NaN`.

## Installation

```bash
pnpm add @loambase/osdk-vue
```

## Setup

### App Plugin (`main.ts`)

```ts
import { createApp } from 'vue';
import { createLoambasePlugin } from '@loambase/osdk-vue';
import App from './App.vue';

const app = createApp(App);

app.use(
  createLoambasePlugin({
    // Optional offline sandbox fixtures (ignored inside hosted iframes)
    fixtures: {
      objects: {
        Order: [{ id: 'o1', status: 'OPEN', amount: 1200, cost: '***' }],
      },
      maskedProperties: {
        Order: { cost: 'REDACT' },
      },
    },
    onError(err) {
      console.error('[Loambase]', err.message, err.traceId);
    },
  }),
);

app.mount('#app');
```

### Composition API Provider (`provideLoambase`)

```ts
import { provideLoambase, createHttpTransport } from '@loambase/osdk-vue';

// Inside <script setup> or an effectScope():
provideLoambase({
  transport: createHttpTransport({
    baseUrl: import.meta.env.VITE_LOAMBASE_URL,
  }),
});
```

## Reactive Queries & Actions

All query/read composables accept `MaybeRefOrGetter` (plain values, `ref`, `computed`, or getter functions) and clean up in-flight `AbortController` requests and cache listeners automatically on `onScopeDispose`.

```vue
<script setup lang="ts">
import { ref } from 'vue';
import {
  useOntologyQuery,
  useOntologyAction,
  formatMaskedValue,
} from '@loambase/osdk-vue';

const status = ref<'OPEN' | 'CLOSED'>('OPEN');

const { records, total, maskedProperties, loading, error } = useOntologyQuery<{
  id: string;
  status: string;
  amount: number;
  cost: string;
}>('Order', () => ({
  where: { status: status.value },
  pageSize: 20,
}));

const action = useOntologyAction();

async function approveOrder(id: string) {
  const check = await action.validate('Order', 'approve_order', {
    primaryKeyValue: id,
  });
  if (!check.valid) return;

  // Automatically invalidates 'Order' in LoambaseCache and refetches `useOntologyQuery('Order')`
  await action.execute('Order', 'approve_order', {
    primaryKeyValue: id,
    input: { status: 'CLOSED' },
  });
}
</script>

<template>
  <p v-if="loading">Loading...</p>
  <p v-else-if="error">{{ error.message }} ({{ error.traceId }})</p>
  <ul v-else>
    <li v-for="row in records" :key="row.id">
      {{ row.id }} — Cost: {{ formatMaskedValue(row, 'cost', maskedProperties) }}
      <button :disabled="action.submitting.value" @click="approveOrder(row.id)">
        Approve
      </button>
    </li>
  </ul>
</template>
```

## Available Composables

| Composable | Purpose |
| --- | --- |
| `useOntologyQuery` | Reactive paginated object queries with `where`, `orderBy`, `keyword`, `semanticSearch` |
| `useOntologyQueryBatch` | Multi-query batching with `recordsOf(key)` / `maskedOf(key)` helpers |
| `useOntologyAggregate` | Group-by, bucketed, and window-function aggregations |
| `useOntologyFacets` | Distinct value facets with `bucketsOf(propertyApiName)` |
| `useOntologyTraverse` | Multi-hop ontology graph traversal (`nodes`, `edges`) |
| `useOntologyMetric` | Base, derived, and time-compare metric evaluation |
| `useOntologyTimeSeries` | Platform `TIME_SERIES` property points and summary statistics |
| `useOntologyAction` | `validate`, `dryRun`, `execute` / `run`, `stage`, `stagePlan`, auto cache invalidation |
| `useOntologyFunction` | Published Python/TS functions (`execute`, `simulate`, `diagnose`, async SSE + polling) |
| `usePermissions` | Current user grants and `can(resourceType, resourceKey, permission)` helper |
| `useObjectSchema` | Runtime object metadata and property/mask definitions |
| `useHostContext` / `useLaunchParams` | Reactive host theme, locale, `embed`, `shadowMode`, `launchParams` |
| `useLoambaseContext` / `useLoambaseTransport` / `useLoambaseCache` / `useLoambaseLastError` | Direct access to injected runtime services and global error state |
