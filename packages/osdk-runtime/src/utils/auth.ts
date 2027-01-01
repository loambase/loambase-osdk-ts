import { OntologyRuntimeError } from './errors.js';
import { parseStructuredApiError } from './http.js';

export interface ServicePrincipalTokenProviderConfig {
  /** 显式 OAuth2 Token 端点 URL（优先于 baseUrl）。 */
  tokenUrl?: string;
  /** 平台基础 URL，自动拼接 `/api/v1/iam/oauth/token`。 */
  baseUrl?: string;
  /** Service Principal Client ID。 */
  clientId: string;
  /** Service Principal Client Secret。 */
  clientSecret: string;
  /** 可选空格分隔的 scope 列表（如 `"ontology.read ontology.write"`）。 */
  scope?: string;
  /** 可选 audience 声明。 */
  audience?: string;
  /** 可选租户 ID（自动注入 `X-Tenant-Id` 请求头）。 */
  tenantId?: string;
  /** 提前刷新窗口（毫秒，默认 30_000ms）。 */
  refreshSkewMs?: number;
  /** 可选自定义 fetch 实现。 */
  fetch?: typeof globalThis.fetch;
}

interface RawOAuthTokenResponse {
  access_token?: string;
  accessToken?: string;
  token_type?: string;
  expires_in?: number | string;
  expiresIn?: number | string;
  message?: string;
  error?: string | { code?: string | number; message?: string; details?: unknown };
  error_description?: string;
  code?: number | string;
  traceId?: string;
  data?: RawOAuthTokenResponse;
}

/**
 * 创建基于 OAuth2 `client_credentials` 的 Service Principal 访问令牌供给器。
 * 内置内存令牌缓存、过期前自动刷新与并发刷新去重，可直接传入 `OntologyClientConfig.authToken`。
 */
export function createServicePrincipalTokenProvider(
  config: ServicePrincipalTokenProviderConfig,
): () => Promise<string> {
  const tokenUrl =
    config.tokenUrl?.trim() ||
    (config.baseUrl
      ? `${config.baseUrl.replace(/\/+$/, '')}/api/v1/iam/oauth/token`
      : '');
  if (!tokenUrl) {
    throw new OntologyRuntimeError(
      'createServicePrincipalTokenProvider requires either tokenUrl or baseUrl',
    );
  }

  const refreshSkewMs = Math.max(0, config.refreshSkewMs ?? 30_000);
  let cachedToken: string | null = null;
  let expiresAtMs = 0;
  let inFlight: Promise<string> | null = null;

  const fetchToken = async (): Promise<string> => {
    const fetchFn = config.fetch ?? globalThis.fetch;
    if (!fetchFn) {
      throw new OntologyRuntimeError('Global fetch is unavailable in this environment');
    }

    const form = new URLSearchParams();
    form.set('grant_type', 'client_credentials');
    form.set('client_id', config.clientId);
    form.set('client_secret', config.clientSecret);
    if (config.scope) {
      form.set('scope', config.scope);
    }
    if (config.audience) {
      form.set('audience', config.audience);
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    };
    if (config.tenantId) {
      headers['X-Tenant-Id'] = config.tenantId;
    }

    const res = await fetchFn(tokenUrl, {
      method: 'POST',
      headers,
      body: form.toString(),
    });

    const text = await res.text();
    let parsed: RawOAuthTokenResponse | undefined;
    if (text.trim()) {
      try {
        parsed = JSON.parse(text) as RawOAuthTokenResponse;
      } catch {
        parsed = undefined;
      }
    }

    if (!res.ok) {
      const errInfo = parseStructuredApiError(
        parsed,
        res.status,
        res.headers.get('x-trace-id') || undefined,
      );
      const msg =
        parsed?.error_description ||
        (errInfo.message !== `HTTP ${res.status}`
          ? errInfo.message
          : `OAuth token request failed (HTTP ${res.status})`);
      throw new OntologyRuntimeError(
        msg,
        parsed ?? text,
        res.status,
        errInfo.code,
        errInfo.details,
        errInfo.traceId,
      );
    }

    if (
      parsed &&
      parsed.code !== undefined &&
      parsed.code !== 200 &&
      parsed.code !== 202 &&
      parsed.code !== 0
    ) {
      const numeric = typeof parsed.code === 'number' ? parsed.code : res.status;
      const errInfo = parseStructuredApiError(
        parsed,
        numeric,
        res.headers.get('x-trace-id') || undefined,
      );
      throw new OntologyRuntimeError(
        errInfo.message !== `HTTP ${numeric}`
          ? errInfo.message
          : `OAuth token request failed (${String(parsed.code)})`,
        parsed,
        numeric,
        errInfo.code,
        errInfo.details,
        errInfo.traceId,
      );
    }

    const payload =
      parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    const accessToken = payload?.access_token ?? payload?.accessToken;
    if (!accessToken || typeof accessToken !== 'string') {
      throw new OntologyRuntimeError(
        'OAuth token response missing access_token',
        parsed,
        res.status,
      );
    }

    const rawExpires = payload?.expires_in ?? payload?.expiresIn;
    const expiresInSec =
      rawExpires !== undefined && Number.isFinite(Number(rawExpires))
        ? Math.max(0, Number(rawExpires))
        : 3600;

    cachedToken = accessToken;
    expiresAtMs = Date.now() + expiresInSec * 1000;
    return accessToken;
  };

  return async (): Promise<string> => {
    if (cachedToken && Date.now() + refreshSkewMs < expiresAtMs) {
      return cachedToken;
    }
    if (!inFlight) {
      inFlight = fetchToken().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}
