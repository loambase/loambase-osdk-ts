import React, { useEffect, useMemo, useState } from 'react';
import { useLoambaseContext } from '../provider.js';
import { createFixtureTransport, type HostContext } from '../transport.js';
import {
  createDevtoolsController,
  type LoambaseDevtoolsController,
} from './controller.js';

export interface LoambaseDevtoolsProps {
  /** Optional custom controller instance for programmatic inspection or tests. */
  controller?: LoambaseDevtoolsController;
  /** URL to load the app contract manifest for Contract Diff checks. */
  manifestUrl?: string;
  /** Start panel expanded (default false). */
  defaultOpen?: boolean;
}

type DevtoolsTab = 'overview' | 'calls' | 'contract' | 'simulate';

export function LoambaseDevtools({
  controller: externalController,
  manifestUrl = './loambase.app.json',
  defaultOpen = false,
}: LoambaseDevtoolsProps): React.ReactElement {
  const ctx = useLoambaseContext();
  const controller = useMemo(
    () => externalController ?? createDevtoolsController(),
    [externalController],
  );

  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<DevtoolsTab>('overview');
  const [tick, setTick] = useState(0);
  const [maskInput, setMaskInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [hostCtx, setHostCtx] = useState<HostContext | null>(null);

  const fixtureTransport = useMemo(
    () => (ctx.fixtures ? createFixtureTransport(ctx.fixtures) : undefined),
    [ctx.fixtures],
  );

  useEffect(() => {
    const unsub = controller.subscribe(() => setTick((t) => t + 1));
    void controller.loadManifest(manifestUrl);
    ctx.setTransportWrapper((base) => controller.wrapTransport(base, fixtureTransport));
    return () => {
      unsub();
      ctx.setTransportWrapper(null);
    };
  }, [controller, ctx.setTransportWrapper, fixtureTransport, manifestUrl]);

  useEffect(() => {
    let alive = true;
    void ctx.transport
      .getContext()
      .then((c) => {
        if (alive) setHostCtx(c);
      })
      .catch(() => {
        // ignore
      });
    const unsubCtx = ctx.transport.onContextChange((c) => {
      if (alive) setHostCtx(c);
    });
    return () => {
      alive = false;
      unsubCtx();
    };
  }, [ctx.transport]);

  // Trigger re-computation on controller store updates
  void tick;
  const calls = controller.getCalls();
  const sim = controller.getSimulation();
  const diff = controller.computeContractDiff();
  const mode = controller.getTransportMode();
  const isLive = mode === 'bridge' || mode === 'http';
  const upstreamHost = useMemo(() => {
    if (!hostCtx?.serverUrl) return '';
    try {
      return new URL(hostCtx.serverUrl).host;
    } catch {
      return hostCtx.serverUrl;
    }
  }, [hostCtx?.serverUrl]);
  const avgDurationMs = useMemo(() => {
    if (calls.length === 0) return 0;
    return Math.round(calls.reduce((sum, c) => sum + (c.durationMs || 0), 0) / calls.length);
  }, [calls]);

  const applyAndInvalidate = (fn: () => void) => {
    fn();
    ctx.cache.invalidateAll();
  };

  const handleCopyManifest = async () => {
    const text = JSON.stringify(diff.patchedManifest, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadManifest = () => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([JSON.stringify(diff.patchedManifest, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'loambase.app.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAddMask = () => {
    const parts = maskInput.split('.');
    if (parts.length !== 2) return;
    const [obj, col] = parts;
    if (!obj || !col) return;
    applyAndInvalidate(() => controller.addMaskedField(obj, col));
    setMaskInput('');
  };

  const pillStyle: React.CSSProperties = {
    position: 'fixed',
    right: 16,
    bottom: 16,
    zIndex: 99998,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '7px 12px',
    borderRadius: 999,
    border: '1px solid rgba(148, 163, 184, 0.35)',
    background: 'rgba(15, 23, 42, 0.94)',
    color: '#f8fafc',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 12,
    cursor: 'pointer',
    boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
  };

  if (!open) {
    const pillLabel = isLive
      ? `LIVE · ${upstreamHost || hostCtx?.workspaceId || mode}`
      : 'Fixture · 离线示例';
    return (
      <button
        type="button"
        style={{
          ...pillStyle,
          borderColor: diff.hasDrift
            ? 'rgba(244, 63, 94, 0.65)'
            : isLive
              ? 'rgba(16, 185, 129, 0.55)'
              : 'rgba(245, 158, 11, 0.55)',
        }}
        onClick={() => setOpen(true)}
        data-testid="loambase-devtools-toggle"
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: diff.hasDrift ? '#f43f5e' : isLive ? '#22c55e' : '#f59e0b',
          }}
        />
        <span style={{ color: isLive ? '#6ee7b7' : '#fcd34d', fontWeight: 600 }}>{pillLabel}</span>
        <span style={{ color: '#94a3b8' }}>({calls.length})</span>
      </button>
    );
  }

  return (
    <div
      data-testid="loambase-devtools-panel"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 16,
        width: 440,
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '62vh',
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 12,
        border: '1px solid rgba(148, 163, 184, 0.35)',
        background: '#0f172a',
        color: '#e2e8f0',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 12,
        boxShadow: '0 18px 48px rgba(0,0,0,0.55)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
          background: '#020617',
        }}
      >
        <strong style={{ fontSize: 12 }}>Loambase Devtools · {mode}</strong>
        <button
          type="button"
          onClick={() => setOpen(false)}
          style={{
            background: 'transparent',
            border: 'none',
            color: '#94a3b8',
            cursor: 'pointer',
            fontSize: 15,
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          gap: 4,
          padding: '6px 10px',
          borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
          background: '#0b1220',
        }}
      >
        {(['overview', 'calls', 'contract', 'simulate'] as DevtoolsTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            style={{
              padding: '4px 9px',
              borderRadius: 6,
              border: '1px solid transparent',
              background: tab === t ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
              color: tab === t ? '#7dd3fc' : '#94a3b8',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            {t === 'overview' && 'Overview'}
            {t === 'calls' && `Calls (${calls.length})`}
            {t === 'contract' && `Contract Diff${diff.hasDrift ? ' •' : ''}`}
            {t === 'simulate' && 'Simulate'}
          </button>
        ))}
      </div>

      <div style={{ padding: 12, overflowY: 'auto', flex: 1 }}>
        {tab === 'overview' && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: isLive ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)',
                background: isLive ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                color: isLive ? '#6ee7b7' : '#fcd34d',
                fontWeight: 600,
              }}
            >
              {isLive
                ? `LIVE Remote API${upstreamHost ? ` · ${upstreamHost}` : ''}`
                : 'Local In-Memory Fixture (离线模拟数据)'}
            </div>
            <div>Transport mode: <code>{mode}</code></div>
            {hostCtx?.serverUrl && <div>Upstream: <code>{hostCtx.serverUrl}</code></div>}
            {hostCtx?.workspaceId && <div>Workspace: <code>{hostCtx.workspaceId}</code></div>}
            {hostCtx?.tenantId && <div>Tenant: <code>{hostCtx.tenantId}</code></div>}
            <div>
              Access:{' '}
              <code>{hostCtx?.user?.demoGuest ? 'Demo Guest (Read-Only)' : isLive ? 'Authenticated' : 'Offline'}</code>
            </div>
            <div>Calls: <code>{calls.length}</code> (avg <code>{avgDurationMs}ms</code>)</div>
            <div>Manifest loaded: <code>{diff.hasManifest ? (controller.getManifestUrl() || 'yes') : 'no'}</code></div>
            <div>SSE invalidations: <code>{ctx.invalidationCount}</code></div>
            <div>Last error: <code>{ctx.lastError ? `${ctx.lastError.code ?? ''} ${ctx.lastError.message}` : 'none'}</code></div>
            {hostCtx?.user?.demoGuest && (
              <a
                href="https://loambase.com/zh/signup"
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 2,
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: '#10b981',
                  color: '#022c22',
                  textDecoration: 'none',
                  fontWeight: 700,
                  fontSize: 11,
                }}
              >
                免费注册开辟可写空间 →
              </a>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button type="button" onClick={() => controller.clearCalls()}>Clear Calls</button>
              <button type="button" onClick={() => ctx.cache.invalidateAll()}>Invalidate Cache</button>
              <button type="button" onClick={() => void controller.loadManifest(manifestUrl)}>Reload Contract</button>
            </div>
          </div>
        )}

        {tab === 'calls' && (
          <div style={{ display: 'grid', gap: 6 }}>
            {calls.length === 0 && <div style={{ color: '#64748b' }}>No transport calls recorded yet.</div>}
            {calls.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  background: 'rgba(15, 23, 42, 0.6)',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: 11,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: c.status === 'ok' ? '#34d399' : '#fb7185' }}>
                    {c.status.toUpperCase()} {c.method} {c.objectName || ''}
                  </span>
                  <span style={{ color: '#94a3b8' }}>
                    {c.durationMs}ms{c.rowCount !== undefined ? ` · ${c.rowCount}r` : ''}
                  </span>
                </div>
                {c.errorMessage && <div style={{ color: '#fda4af', marginTop: 3 }}>{c.errorMessage}</div>}
                {c.simulated && <div style={{ color: '#fbbf24', marginTop: 2 }}>simulated</div>}
              </div>
            ))}
          </div>
        )}

        {tab === 'contract' && (
          <div style={{ display: 'grid', gap: 8 }}>
            {!diff.hasManifest && (
              <div style={{ color: '#fbbf24' }}>
                Could not load <code>{manifestUrl}</code>. Showing observed objects only.
              </div>
            )}
            {diff.hasDrift ? (
              <div style={{ color: '#fb7185' }}>
                {diff.undeclaredObjects.length > 0 && (
                  <div>Undeclared objects: {diff.undeclaredObjects.join(', ')}</div>
                )}
                {Object.entries(diff.undeclaredProperties).map(([obj, cols]) => (
                  <div key={obj}>
                    Undeclared <code>{obj}</code> cols: {cols.join(', ')}
                  </div>
                ))}
                {diff.undeclaredActions.length > 0 && (
                  <div>Undeclared actions: {diff.undeclaredActions.join(', ')}</div>
                )}
              </div>
            ) : (
              <div style={{ color: '#34d399' }}>No contract drift detected.</div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => void handleCopyManifest()}>
                {copied ? 'Copied!' : 'Copy Patched loambase.app.json'}
              </button>
              <button type="button" onClick={handleDownloadManifest}>Download JSON</button>
            </div>
          </div>
        )}

        {tab === 'simulate' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={sim.transportOverride === 'fixture'}
                disabled={!fixtureTransport}
                onChange={(e) =>
                  applyAndInvalidate(() =>
                    controller.updateSimulation({
                      transportOverride: e.target.checked ? 'fixture' : 'auto',
                    }),
                  )
                }
              />
              <span>Force offline fixture transport {!fixtureTransport ? '(no fixtures provided)' : ''}</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={sim.strictContract}
                onChange={(e) =>
                  applyAndInvalidate(() =>
                    controller.updateSimulation({ strictContract: e.target.checked }),
                  )
                }
              />
              <span>Strict contract mode (403 on undeclared object/property)</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={sim.forceStageActions}
                onChange={(e) =>
                  controller.updateSimulation({ forceStageActions: e.target.checked })
                }
              />
              <span>Force runAction() to return STAGED approval</span>
            </label>

            <div>
              <div style={{ marginBottom: 4, color: '#94a3b8' }}>Simulate CLS masked field (Object.field):</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  value={maskInput}
                  placeholder="Order.amount"
                  onChange={(e) => setMaskInput(e.target.value)}
                  style={{ flex: 1, padding: '4px 6px' }}
                />
                <button type="button" onClick={handleAddMask}>Add</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {Object.entries(sim.maskedFields).flatMap(([obj, fields]) =>
                  fields.map((f) => (
                    <button
                      key={`${obj}.${f}`}
                      type="button"
                      onClick={() => applyAndInvalidate(() => controller.removeMaskedField(obj, f))}
                      style={{ fontSize: 11, padding: '2px 6px' }}
                    >
                      {obj}.{f} ×
                    </button>
                  )),
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
