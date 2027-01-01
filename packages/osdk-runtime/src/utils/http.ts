import { OntologyRuntimeError } from './errors.js';

export interface RetryConfig {
  /** Maximum retry attempts after the initial request (default 2; set 0 to disable). */
  maxRetries?: number;
  /** Base exponential backoff delay in milliseconds (default 250). */
  baseDelayMs?: number;
  /** Maximum delay in milliseconds, also capping `Retry-After` (default 5000). */
  maxDelayMs?: number;
  /** Whether to apply random jitter to backoff delays (default true). */
  jitter?: boolean;
}

export interface RuntimeRequestInfo {
  method: string;
  url: string;
  path: string;
  attempt: number;
  headers: Record<string, string>;
}

export interface RuntimeResponseInfo {
  method: string;
  url: string;
  path: string;
  status: number;
  durationMs: number;
  attempt: number;
  traceId?: string;
  retried: boolean;
}

export interface RuntimeErrorInfo {
  method: string;
  url: string;
  path: string;
  status?: number;
  durationMs: number;
  attempt: number;
  error: unknown;
  willRetry: boolean;
}

export interface RuntimeObserver {
  onRequest?: (info: RuntimeRequestInfo) => void;
  onResponse?: (info: RuntimeResponseInfo) => void;
  onError?: (info: RuntimeErrorInfo) => void;
}

export interface RuntimeHttpRequestConfig {
  baseUrl: string;
  authToken?: string | (() => string | Promise<string>);
  workspaceId?: string;
  tenantId?: string;
  getTraceId?: () => string | undefined;
  /** Optional W3C Trace Context provider injecting the `traceparent` request header. */
  getTraceparent?: () => string | undefined;
  headers?: Record<string, string>;
  fetch?: typeof globalThis.fetch;
  /** Safe auto-retry policy for idempotent/read-only requests on 429/502/503/504 or transient network errors. */
  retry?: RetryConfig;
  /** Observability lifecycle hooks for requests, responses, and errors. */
  observer?: RuntimeObserver;
}

export interface RuntimeCallOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export interface RuntimeJsonResult<T> {
  data: T;
  traceId?: string;
}

export interface WorkspaceEventPayload {
  eventType: string;
  objectNames: string[];
  resourceId?: string;
  occurredAt: string;
  metadata?: Record<string, unknown>;
}

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

const SAFE_READ_ONLY_POST_PATTERNS: RegExp[] = [
  /\/query(?:$|:batch$|:facets$|:explain$)/,
  /:query$/,
  /:evaluate(?:-batch)?$/,
  /\/explain$/,
  /\/dashboard\/query$/,
  /\/slices$/,
];

function resolveRetryConfig(retry?: RetryConfig): Required<RetryConfig> {
  return {
    maxRetries: Math.max(0, Math.trunc(retry?.maxRetries ?? 2)),
    baseDelayMs: Math.max(0, retry?.baseDelayMs ?? 250),
    maxDelayMs: Math.max(0, retry?.maxDelayMs ?? 5000),
    jitter: retry?.jitter ?? true,
  };
}

function hasHeaderCaseInsensitive(headers: Record<string, string>, name: string): boolean {
  const lower = name.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

function getHeaderCaseInsensitive(
  headers: Record<string, string>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function extractPathname(urlOrPath: string): string {
  try {
    return new URL(urlOrPath).pathname;
  } catch {
    const qIdx = urlOrPath.indexOf('?');
    return qIdx >= 0 ? urlOrPath.slice(0, qIdx) : urlOrPath;
  }
}

export function isSafeToRetryRequest(
  method: string,
  urlOrPath: string,
  headers: Record<string, string>,
): boolean {
  const upper = method.toUpperCase();
  if (upper === 'GET' || upper === 'HEAD' || upper === 'OPTIONS') {
    return true;
  }
  const idempotencyKey = getHeaderCaseInsensitive(headers, 'Idempotency-Key');
  if (idempotencyKey && idempotencyKey.trim().length > 0) {
    return true;
  }
  if (upper === 'POST') {
    const pathname = extractPathname(urlOrPath);
    return SAFE_READ_ONLY_POST_PATTERNS.some((pattern) => pattern.test(pathname));
  }
  return false;
}

function parseRetryAfterMs(headerValue: string | null, maxDelayMs: number): number | undefined {
  if (headerValue === null || headerValue === undefined) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.round(seconds * 1000), maxDelayMs);
    }
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.min(Math.max(0, parsedDate - Date.now()), maxDelayMs);
  }
  return undefined;
}

function computeRetryDelayMs(
  attempt: number,
  retryCfg: Required<RetryConfig>,
  retryAfterHeader: string | null,
): number {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader, retryCfg.maxDelayMs);
  if (retryAfterMs !== undefined) {
    return retryAfterMs;
  }
  const expDelay = Math.min(
    retryCfg.baseDelayMs * Math.pow(2, attempt),
    retryCfg.maxDelayMs,
  );
  if (!retryCfg.jitter) {
    return expDelay;
  }
  return Math.round(expDelay * (0.5 + Math.random() * 0.5));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Request aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Request aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

function safeObserve(fn: (() => void) | undefined): void {
  if (!fn) return;
  try {
    fn();
  } catch {
    // Never let user observability callbacks break transport execution
  }
}

function headersInitToRecord(raw?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (raw instanceof Headers) {
    raw.forEach((value, key) => {
      out[key] = value;
    });
  } else if (Array.isArray(raw)) {
    for (const [key, value] of raw) {
      out[key] = value;
    }
  } else {
    for (const [key, value] of Object.entries(raw)) {
      if (value !== undefined) out[key] = String(value);
    }
  }
  return out;
}

export async function resolveRuntimeHeaders(
  config: RuntimeHttpRequestConfig,
  extra?: Record<string, string>,
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    ...(config.headers ?? {}),
    ...(extra ?? {}),
  };
  if (config.workspaceId && !hasHeaderCaseInsensitive(headers, 'X-Workspace-Id')) {
    headers['X-Workspace-Id'] = config.workspaceId;
  }
  if (config.tenantId && !hasHeaderCaseInsensitive(headers, 'X-Tenant-Id')) {
    headers['X-Tenant-Id'] = config.tenantId;
  }
  if (config.authToken && !hasHeaderCaseInsensitive(headers, 'Authorization')) {
    const token =
      typeof config.authToken === 'function'
        ? await config.authToken()
        : config.authToken;
    if (token) {
      headers['Authorization'] = /^bearer\s/i.test(token) ? token : `Bearer ${token}`;
    }
  }
  const traceId = config.getTraceId?.();
  if (traceId && !hasHeaderCaseInsensitive(headers, 'X-Trace-Id')) {
    headers['X-Trace-Id'] = traceId;
  }
  const traceparent = config.getTraceparent?.();
  if (traceparent && !hasHeaderCaseInsensitive(headers, 'traceparent')) {
    headers['traceparent'] = traceparent;
  }
  return headers;
}

function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const rel = path.startsWith('/') ? path : `/${path}`;
  return `${base}${rel}`;
}

async function fetchWithRetryAndObserve(
  fetchFn: typeof globalThis.fetch,
  method: string,
  url: string,
  path: string,
  headers: Record<string, string>,
  initFactory: () => RequestInit,
  signal: AbortSignal | undefined,
  retryCfg: Required<RetryConfig>,
  observer?: RuntimeObserver,
): Promise<{ res: Response; attempt: number; durationMs: number }> {
  const safeToRetry = isSafeToRetryRequest(method, url, headers);

  for (let attempt = 0; ; attempt += 1) {
    const startedAt = Date.now();
    safeObserve(() =>
      observer?.onRequest?.({
        method,
        url,
        path,
        attempt,
        headers: { ...headers },
      }),
    );

    try {
      const res = await fetchFn(url, initFactory());
      const durationMs = Date.now() - startedAt;
      const traceId = res.headers.get('x-trace-id') || undefined;

      if (RETRYABLE_STATUSES.has(res.status) && safeToRetry && attempt < retryCfg.maxRetries) {
        const delayMs = computeRetryDelayMs(
          attempt,
          retryCfg,
          res.headers.get('retry-after'),
        );
        safeObserve(() =>
          observer?.onError?.({
            method,
            url,
            path,
            status: res.status,
            durationMs,
            attempt,
            error: new OntologyRuntimeError(
              `HTTP ${res.status}`,
              undefined,
              res.status,
              res.status,
            ),
            willRetry: true,
          }),
        );
        await sleep(delayMs, signal);
        continue;
      }

      safeObserve(() =>
        observer?.onResponse?.({
          method,
          url,
          path,
          status: res.status,
          durationMs,
          attempt,
          traceId,
          retried: attempt > 0,
        }),
      );
      return { res, attempt, durationMs };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const willRetry =
        !isAbortError(err, signal) && safeToRetry && attempt < retryCfg.maxRetries;
      safeObserve(() =>
        observer?.onError?.({
          method,
          url,
          path,
          durationMs,
          attempt,
          error: err,
          willRetry,
        }),
      );
      if (!willRetry) {
        throw err;
      }
      const delayMs = computeRetryDelayMs(attempt, retryCfg, null);
      await sleep(delayMs, signal);
    }
  }
}

/**
 * Wraps a `fetch` implementation with the client's safe auto-retry and `RuntimeObserver` hooks
 * so custom callers can share the same transport resilience.
 */
export function createResilientFetch(
  getConfig: () => RuntimeHttpRequestConfig,
): typeof globalThis.fetch {
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const cfg = getConfig();
    const baseFetch = cfg.fetch ?? globalThis.fetch;
    if (!baseFetch) {
      throw new OntologyRuntimeError('Global fetch is unavailable in this environment');
    }
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const mergedHeaders: Record<string, string> = {
      ...(input instanceof Request ? headersInitToRecord(input.headers) : {}),
      ...headersInitToRecord(init?.headers),
    };
    const path = extractPathname(url);
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const retryCfg = resolveRetryConfig(cfg.retry);

    // If input is a Request with a body, clone it per attempt so retries can replay the body safely
    const bodyText =
      input instanceof Request && method !== 'GET' && method !== 'HEAD' && init?.body === undefined
        ? await input.clone().text()
        : undefined;

    const { res, attempt, durationMs } = await fetchWithRetryAndObserve(
      baseFetch,
      method,
      url,
      path,
      mergedHeaders,
      () => {
        if (input instanceof Request && init === undefined) {
          return {
            method,
            headers: mergedHeaders,
            body: bodyText && bodyText.length > 0 ? bodyText : undefined,
            signal,
          };
        }
        return {
          ...init,
          method,
          headers: mergedHeaders,
          ...(bodyText !== undefined && init?.body === undefined ? { body: bodyText } : {}),
          signal,
        };
      },
      signal,
      retryCfg,
      cfg.observer,
    );

    if (!res.ok) {
      safeObserve(() =>
        cfg.observer?.onError?.({
          method,
          url,
          path,
          status: res.status,
          durationMs,
          attempt,
          error: new OntologyRuntimeError(`HTTP ${res.status}`, undefined, res.status, res.status),
          willRetry: false,
        }),
      );
    }

    return res;
  }) as typeof globalThis.fetch;
}

export interface ParsedApiErrorFields {
  message: string;
  code: number | string;
  details?: unknown;
  traceId?: string;
}

/**
 * Parses both real backend `ApiErrorResponse` (`{ code: 403, message, error: { code, message, details }, traceId }`)
 * and flat/legacy error payloads (`{ code, message, details }` / OAuth2 `{ error, error_description }`).
 * Prioritizes structured string `body.error.code` over top-level numeric/string `body.code`.
 */
export function parseStructuredApiError(
  parsed: unknown,
  httpStatus: number,
  headerTraceId?: string,
): ParsedApiErrorFields {
  const env =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  const nestedError =
    env?.error && typeof env.error === 'object' && !Array.isArray(env.error)
      ? (env.error as Record<string, unknown>)
      : undefined;

  let code: number | string = httpStatus;
  if (typeof nestedError?.code === 'string' && nestedError.code.trim()) {
    code = nestedError.code.trim();
  } else if (typeof env?.code === 'string' && env.code.trim()) {
    code = env.code.trim();
  } else if (typeof nestedError?.code === 'number') {
    code = nestedError.code;
  } else if (typeof env?.code === 'number') {
    code = env.code;
  } else if (typeof env?.error === 'string' && env.error.trim()) {
    code = env.error.trim();
  }

  const message =
    (typeof nestedError?.message === 'string' && nestedError.message) ||
    (typeof env?.message === 'string' && env.message) ||
    (typeof env?.error_description === 'string' && env.error_description) ||
    (typeof env?.error === 'string' && env.error) ||
    `HTTP ${httpStatus}`;

  const details =
    nestedError && nestedError.details !== undefined
      ? nestedError.details
      : env?.details;

  const traceId =
    (typeof env?.traceId === 'string' && env.traceId) ||
    (typeof env?.trace_id === 'string' && env.trace_id) ||
    headerTraceId;

  return { message, code, details, traceId };
}

export async function runtimeRequestJson<T>(
  config: RuntimeHttpRequestConfig,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  options?: RuntimeCallOptions,
): Promise<RuntimeJsonResult<T>> {
  const fetchFn = config.fetch ?? globalThis.fetch;
  if (!fetchFn) {
    throw new OntologyRuntimeError('Global fetch is unavailable in this environment');
  }
  const headers = await resolveRuntimeHeaders(
    config,
    body !== undefined ? { 'Content-Type': 'application/json', ...(options?.headers ?? {}) } : options?.headers,
  );
  const url = joinUrl(config.baseUrl, path);
  const serializedBody = body !== undefined ? JSON.stringify(body) : undefined;
  const retryCfg = resolveRetryConfig(config.retry);

  const { res, attempt, durationMs } = await fetchWithRetryAndObserve(
    fetchFn,
    method,
    url,
    path,
    headers,
    () => ({
      method,
      headers,
      body: serializedBody,
      signal: options?.signal,
    }),
    options?.signal,
    retryCfg,
    config.observer,
  );

  const traceId = res.headers.get('x-trace-id') || undefined;
  let parsed: unknown = null;
  const text = await res.text();
  if (text.trim()) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!res.ok) {
    const errInfo = parseStructuredApiError(parsed, res.status, traceId);
    const err = new OntologyRuntimeError(
      errInfo.message,
      parsed,
      res.status,
      errInfo.code,
      errInfo.details,
      errInfo.traceId,
    );
    safeObserve(() =>
      config.observer?.onError?.({
        method,
        url,
        path,
        status: res.status,
        durationMs,
        attempt,
        error: err,
        willRetry: false,
      }),
    );
    throw err;
  }
  if (parsed && typeof parsed === 'object' && 'code' in parsed) {
    const env = parsed as { code?: number | string; message?: string; data?: T };
    if (
      env.code !== undefined &&
      env.code !== 200 &&
      env.code !== 202 &&
      env.code !== 0
    ) {
      const numeric = typeof env.code === 'number' ? env.code : res.status;
      const errInfo = parseStructuredApiError(parsed, numeric, traceId);
      const err = new OntologyRuntimeError(
        errInfo.message === `HTTP ${numeric}` ? `Request failed (${String(env.code)})` : errInfo.message,
        env,
        numeric,
        errInfo.code,
        errInfo.details,
        errInfo.traceId,
      );
      safeObserve(() =>
        config.observer?.onError?.({
          method,
          url,
          path,
          status: numeric,
          durationMs,
          attempt,
          error: err,
          willRetry: false,
        }),
      );
      throw err;
    }
    return { data: (env.data !== undefined ? env.data : (parsed as T)) as T, traceId };
  }
  return { data: parsed as T, traceId };
}

export async function runtimeRequestBinary(
  config: RuntimeHttpRequestConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  options?: RuntimeCallOptions,
): Promise<{ buffer: ArrayBuffer; headers: Headers; traceId?: string }> {
  const fetchFn = config.fetch ?? globalThis.fetch;
  if (!fetchFn) {
    throw new OntologyRuntimeError('Global fetch is unavailable in this environment');
  }
  const headers = await resolveRuntimeHeaders(
    config,
    body !== undefined ? { 'Content-Type': 'application/json', ...(options?.headers ?? {}) } : options?.headers,
  );
  const url = joinUrl(config.baseUrl, path);
  const serializedBody = body !== undefined ? JSON.stringify(body) : undefined;
  const retryCfg = resolveRetryConfig(config.retry);

  const { res, attempt, durationMs } = await fetchWithRetryAndObserve(
    fetchFn,
    method,
    url,
    path,
    headers,
    () => ({
      method,
      headers,
      body: serializedBody,
      signal: options?.signal,
    }),
    options?.signal,
    retryCfg,
    config.observer,
  );

  const traceId = res.headers.get('x-trace-id') || undefined;
  if (!res.ok) {
    const err = new OntologyRuntimeError(
      `Binary request failed (HTTP ${res.status})`,
      undefined,
      res.status,
      res.status,
    );
    safeObserve(() =>
      config.observer?.onError?.({
        method,
        url,
        path,
        status: res.status,
        durationMs,
        attempt,
        error: err,
        willRetry: false,
      }),
    );
    throw err;
  }
  return { buffer: await res.arrayBuffer(), headers: res.headers, traceId };
}

/**
 * Subscribe to tenant+workspace isolated SSE stream (`GET /api/v1/events/stream`)
 * using authenticated fetch streaming (works in browsers and Node 20+).
 */
export function openWorkspaceEventStream(
  config: RuntimeHttpRequestConfig,
  onEvent: (event: WorkspaceEventPayload) => void,
  options?: {
    eventTypes?: string[];
    objectNames?: string[];
    reconnectDelayMs?: number;
    onError?: (err: unknown) => void;
  },
): () => void {
  let closed = false;
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const reconnectDelayMs = Math.max(500, options?.reconnectDelayMs ?? 3000);

  const qs = new URLSearchParams();
  if (options?.eventTypes && options.eventTypes.length > 0) {
    qs.set('eventTypes', options.eventTypes.join(','));
  }
  if (options?.objectNames && options.objectNames.length > 0) {
    qs.set('objectNames', options.objectNames.join(','));
  }
  const streamPath = `/api/v1/events/stream${qs.toString() ? `?${qs.toString()}` : ''}`;

  const connect = async () => {
    if (closed) return;
    const fetchFn = config.fetch ?? globalThis.fetch;
    if (!fetchFn) return;
    controller = new AbortController();
    try {
      const headers = await resolveRuntimeHeaders(config, { Accept: 'text/event-stream' });
      const res = await fetchFn(joinUrl(config.baseUrl, streamPath), {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new OntologyRuntimeError(`SSE stream connection failed (HTTP ${res.status})`, undefined, res.status);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let currentEventName = '';
      let dataLines: string[] = [];

      const flushFrame = () => {
        if (dataLines.length === 0) {
          currentEventName = '';
          return;
        }
        const raw = dataLines.join('\n').trim();
        const evtName = currentEventName;
        currentEventName = '';
        dataLines = [];
        if (!raw || evtName === 'connected') return;
        try {
          const parsed = JSON.parse(raw) as WorkspaceEventPayload;
          if (parsed && typeof parsed === 'object' && typeof parsed.eventType === 'string') {
            onEvent({
              eventType: parsed.eventType,
              objectNames: Array.isArray(parsed.objectNames) ? parsed.objectNames : [],
              resourceId: parsed.resourceId,
              occurredAt: parsed.occurredAt || new Date().toISOString(),
              metadata: parsed.metadata,
            });
          }
        } catch {
          // ignore non-JSON keepalive payloads
        }
      };

      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (line === '') {
            flushFrame();
          } else if (line.startsWith(':')) {
            // SSE comment/keepalive
          } else if (line.startsWith('event:')) {
            currentEventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
      }
      flushFrame();
    } catch (err) {
      if (!closed) {
        options?.onError?.(err);
      }
    } finally {
      if (!closed) {
        retryTimer = setTimeout(() => {
          void connect();
        }, reconnectDelayMs);
      }
    }
  };

  void connect();

  return () => {
    closed = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    controller?.abort();
    controller = null;
  };
}
