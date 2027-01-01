import React, { useState } from 'react';
import {
  useAppStorage,
  useDataInvalidation,
  useHostActions,
  useHostContext,
  useOntologyQuery,
} from '@loambase/osdk-react';

interface OrderRow {
  order_id: string;
  customer: string;
  region: string;
  amount: number;
  status: string;
}

export function App() {
  const [region, setRegion] = useState<string>('');
  const { eventCount } = useDataInvalidation();
  const { context, transportMode } = useHostContext();
  const host = useHostActions();
  const storage = useAppStorage<{ region: string }>({ scope: 'USER', prefix: 'filter:' });
  const isLive = transportMode === 'bridge' || transportMode === 'http';
  const upstreamHost = (() => {
    if (!context?.serverUrl) return '';
    try {
      return new URL(context.serverUrl).host;
    } catch {
      return context.serverUrl;
    }
  })();

  const orders = useOntologyQuery<OrderRow>('Order', {
    where: region ? { region } : undefined,
    pageSize: 20,
  });

  const handleSavePreset = async () => {
    await storage.save('filter:default', { region });
  };

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 880, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>LoamBase Custom App Starter</h1>
          <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 13 }}>
            Data freshness events: {eventCount} · {orders.loading ? 'Loading...' : `${orders.records.length} orders`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span
            data-testid="starter-mode-badge"
            style={{
              fontSize: 12,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 999,
              border: isLive ? '1px solid #10b981' : '1px solid #f59e0b',
              background: isLive ? '#ecfdf5' : '#fffbeb',
              color: isLive ? '#047857' : '#b45309',
            }}
          >
            {isLive
              ? `● LIVE${upstreamHost ? ` · ${upstreamHost}` : ''}${context?.workspaceId ? ` · ${context.workspaceId}` : ''}`
              : '○ Offline Fixture Mode'}
          </span>
          <select value={region} onChange={(e) => setRegion(e.target.value)} style={{ padding: '6px 10px' }}>
            <option value="">All regions</option>
            <option value="East">East</option>
            <option value="North">North</option>
            <option value="South">South</option>
          </select>
          <button type="button" onClick={handleSavePreset} style={{ padding: '6px 12px', cursor: 'pointer' }}>
            Save filter preset
          </button>
        </div>
      </header>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '2px solid #e2e8f0' }}>
            <th style={{ padding: 8 }}>Order ID</th>
            <th style={{ padding: 8 }}>Customer</th>
            <th style={{ padding: 8 }}>Region</th>
            <th style={{ padding: 8 }}>Amount</th>
            <th style={{ padding: 8 }}>Status</th>
            <th style={{ padding: 8 }}>Details</th>
          </tr>
        </thead>
        <tbody>
          {orders.records.map((row) => (
            <tr key={row.order_id} style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: 8, fontFamily: 'monospace' }}>{row.order_id}</td>
              <td style={{ padding: 8 }}>{row.customer}</td>
              <td style={{ padding: 8 }}>{row.region}</td>
              <td style={{ padding: 8 }}>${Number(row.amount).toLocaleString()}</td>
              <td style={{ padding: 8 }}>{row.status}</td>
              <td style={{ padding: 8 }}>
                <button
                  type="button"
                  onClick={() => void host.openObject360('Order', row.order_id)}
                  style={{ cursor: 'pointer' }}
                >
                  Open 360
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
