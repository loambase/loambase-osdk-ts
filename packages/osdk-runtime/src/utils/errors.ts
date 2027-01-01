export interface OntologyErrorExtra {
  retryable?: boolean;
  fixHint?: string;
  suggestedCommand?: string;
  candidates?: string[];
}

export interface AgentErrorDiagnostic {
  name: string;
  message: string;
  status?: number;
  code?: number | string;
  errorCode?: string;
  traceId?: string;
  retryable: boolean;
  fixHint?: string;
  suggestedCommand?: string;
  candidates?: string[];
  details?: unknown;
}

export interface SelfRepairHintContext {
  status?: number;
  code?: number | string;
  message?: string;
  path?: string;
  objectName?: string;
  details?: unknown;
  availableFields?: string[];
}

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 502, 503, 504]);

function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const prev = new Array<number>(t.length + 1);
  const curr = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j += 1) prev[j] = j;
  for (let i = 1; i <= s.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= t.length; j += 1) prev[j] = curr[j]!;
  }
  return prev[t.length]!;
}

/**
 * Finds the nearest candidate identifiers for an unrecognized field/object name
 * so Code Agents can self-repair typos deterministically.
 */
export function findNearestCandidates(
  input: string,
  candidates: readonly string[],
  limit = 3,
): string[] {
  const trimmed = input.trim();
  if (!trimmed || candidates.length === 0) return [];
  const scored = candidates
    .map((cand) => ({
      cand,
      dist: levenshtein(trimmed, cand),
      contains:
        cand.toLowerCase().includes(trimmed.toLowerCase()) ||
        trimmed.toLowerCase().includes(cand.toLowerCase()),
    }))
    .filter((item) => item.contains || item.dist <= Math.max(3, Math.ceil(trimmed.length * 0.5)))
    .sort((a, b) => Number(b.contains) - Number(a.contains) || a.dist - b.dist || a.cand.localeCompare(b.cand));
  return scored.slice(0, limit).map((s) => s.cand);
}

/**
 * Deterministically infers `retryable`, `fixHint`, `suggestedCommand`, and `candidates`
 * from HTTP status, error code, message, and server details.
 */
export function inferSelfRepairHint(ctx: SelfRepairHintContext): {
  retryable: boolean;
  fixHint?: string;
  suggestedCommand?: string;
  candidates?: string[];
} {
  const status = ctx.status;
  const msg = String(ctx.message ?? '');
  const lowerMsg = msg.toLowerCase();
  const codeUpper = String(ctx.code ?? '').toUpperCase();
  const retryable = typeof status === 'number' && RETRYABLE_HTTP_STATUSES.has(status);

  const detailsRec =
    ctx.details && typeof ctx.details === 'object' && !Array.isArray(ctx.details)
      ? (ctx.details as Record<string, unknown>)
      : undefined;

  let candidates: string[] | undefined;
  if (Array.isArray(detailsRec?.candidates)) {
    candidates = detailsRec.candidates.map(String).filter(Boolean);
  } else if (ctx.availableFields && ctx.availableFields.length > 0) {
    const fieldMatch = msg.match(/(?:property|field|column|属性|字段)\s*[`'"‘“]?([A-Za-z_][A-Za-z0-9_.-]*)[`'"’”]?/i);
    if (fieldMatch?.[1]) {
      const nearest = findNearestCandidates(fieldMatch[1], ctx.availableFields);
      if (nearest.length > 0) candidates = nearest;
    }
  }

  if (status === 401 || codeUpper === 'UNAUTHORIZED') {
    return {
      retryable: false,
      fixHint: 'Authentication token is missing, invalid, or expired. Refresh PAT/OAuth2 credentials or check LOAMBASE_TOKEN / LOAMBASE_CLIENT_ID.',
      suggestedCommand: 'osdk init',
    };
  }

  if (status === 403 || codeUpper.includes('FORBIDDEN')) {
    const targetObj = ctx.objectName || '<object>';
    return {
      retryable: false,
      fixHint: 'Current principal lacks RBAC/RLS permission for this operation (check workspace membership, object READ/WRITE/EXECUTE policies, and X-Tenant-Id / X-Workspace-Id headers).',
      suggestedCommand: 'osdk permission ls',
      ...(targetObj !== '<object>' ? { candidates: [`osdk permission grant ${targetObj} --action READ`] } : {}),
    };
  }

  if (status === 409 || codeUpper.includes('CONFLICT')) {
    if (/draft|publish|状态不允许|未发布/i.test(msg)) {
      const target = ctx.objectName || '<object>';
      return {
        retryable: false,
        fixHint: 'Target ontology object/resource is still in DRAFT state and must be published before runtime writes.',
        suggestedCommand: `osdk schema publish ${target}`,
      };
    }
    return {
      retryable: false,
      fixHint: 'Write conflict or duplicate idempotency key detected. Re-read the latest object version or pass a fresh Idempotency-Key.',
    };
  }

  if (status === 404 || codeUpper === 'NOT_FOUND') {
    return {
      retryable: false,
      fixHint: 'Target object type, record primary key, action, or function was not found in the active workspace. Verify apiName against .loambase/ontology-manifest.json.',
      suggestedCommand: 'osdk schema ls --json',
      ...(candidates ? { candidates } : {}),
    };
  }

  if (status === 400 || status === 422 || codeUpper.includes('INVALID') || codeUpper.includes('VALIDATION')) {
    if (/readonly|read-only|derived|time_series|只读|派生/i.test(msg)) {
      return {
        retryable: false,
        fixHint: 'Payload attempted to write a read-only, DERIVED, or TIME_SERIES property. Use generated CreateInput / UpdateInput / UpsertInput types.',
      };
    }
    if (/unknown|not found|不存在|未知|property|field|column|enum/i.test(lowerMsg)) {
      return {
        retryable: false,
        fixHint:
          candidates && candidates.length > 0
            ? `Unrecognized field or value. Did you mean: ${candidates.join(', ')}? Verify exact wire apiNames in .loambase/ontology-manifest.json.`
            : 'Invalid field name, enum value, or filter operator. Check exact wire apiNames and allowed enum values in .loambase/ontology-manifest.json.',
        suggestedCommand: 'osdk verify . --json',
        ...(candidates ? { candidates } : {}),
      };
    }
    return {
      retryable: false,
      fixHint: 'Request validation failed. Check required fields, DECIMAL string precision, and input schemas in .loambase/ontology-manifest.json.',
      ...(candidates ? { candidates } : {}),
    };
  }

  if (retryable) {
    return {
      retryable: true,
      fixHint: `Transient HTTP ${status} error. Safe read requests and writes carrying an Idempotency-Key can be retried with exponential backoff.`,
    };
  }

  return { retryable: false, ...(candidates ? { candidates } : {}) };
}

export class OntologyRuntimeError extends Error {
  public readonly errorCode?: string;
  public readonly retryable: boolean;
  public readonly fixHint?: string;
  public readonly suggestedCommand?: string;
  public readonly candidates?: string[];

  constructor(
    message: string,
    public readonly cause?: unknown,
    public readonly status?: number,
    public readonly code?: number | string,
    public readonly details?: unknown,
    public readonly traceId?: string,
    extra?: OntologyErrorExtra,
  ) {
    super(message);
    this.name = 'OntologyRuntimeError';
    if (code !== undefined) {
      this.errorCode = String(code);
    }
    const inferred = inferSelfRepairHint({
      status,
      code,
      message,
      details,
    });
    this.retryable = extra?.retryable ?? inferred.retryable;
    this.fixHint = extra?.fixHint ?? inferred.fixHint;
    this.suggestedCommand = extra?.suggestedCommand ?? inferred.suggestedCommand;
    this.candidates = extra?.candidates ?? inferred.candidates;
  }

  toAgentDiagnostic(): AgentErrorDiagnostic {
    return {
      name: this.name,
      message: this.message,
      ...(this.status !== undefined ? { status: this.status } : {}),
      ...(this.code !== undefined ? { code: this.code } : {}),
      ...(this.errorCode ? { errorCode: this.errorCode } : {}),
      ...(this.traceId ? { traceId: this.traceId } : {}),
      retryable: this.retryable,
      ...(this.fixHint ? { fixHint: this.fixHint } : {}),
      ...(this.suggestedCommand ? { suggestedCommand: this.suggestedCommand } : {}),
      ...(this.candidates && this.candidates.length > 0 ? { candidates: this.candidates } : {}),
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export class SchemaDriftError extends OntologyRuntimeError {
  constructor(
    public readonly expectedFingerprint: string,
    public readonly liveFingerprint: string,
    outputDirHint = './src/generated',
  ) {
    super(
      `Ontology schema drift detected: generated SDK fingerprint (${expectedFingerprint}) does not match live workspace (${liveFingerprint}).`,
      undefined,
      409,
      'SCHEMA_DRIFT',
      { expectedFingerprint, liveFingerprint },
      undefined,
      {
        retryable: false,
        fixHint: 'Regenerate the local OSDK against the live workspace and re-run typecheck/verify before deploying.',
        suggestedCommand: `osdk generate --out ${outputDirHint}`,
      },
    );
    this.name = 'SchemaDriftError';
  }
}

function extractExtraFromCause(cause: unknown): OntologyErrorExtra | undefined {
  if (cause instanceof OntologyRuntimeError) {
    return {
      retryable: cause.retryable,
      fixHint: cause.fixHint,
      suggestedCommand: cause.suggestedCommand,
      candidates: cause.candidates,
    };
  }
  return undefined;
}

export class ObjectNotFoundError extends OntologyRuntimeError {
  constructor(
    objectTypeName: string,
    primaryKey: unknown,
    cause?: unknown,
  ) {
    const status = cause instanceof OntologyRuntimeError ? cause.status : undefined;
    const code = cause instanceof OntologyRuntimeError ? cause.code : undefined;
    const details = cause instanceof OntologyRuntimeError ? cause.details : undefined;
    const traceId = cause instanceof OntologyRuntimeError ? cause.traceId : undefined;
    const inherited = extractExtraFromCause(cause);
    super(
      `Object not found: ${objectTypeName}#${String(primaryKey)}`,
      cause,
      status,
      code,
      details,
      traceId,
      {
        ...inherited,
        fixHint:
          inherited?.fixHint ??
          `Record ${objectTypeName}#${String(primaryKey)} does not exist or is hidden by row-level security (RLS).`,
        suggestedCommand: inherited?.suggestedCommand ?? `osdk data list ${objectTypeName} --limit 10 --json`,
      },
    );
    this.name = 'ObjectNotFoundError';
  }
}

function formatCauseSuffix(cause: unknown): string {
  if (cause instanceof Error && cause.message) {
    return ` — ${cause.message}`;
  }
  return '';
}

export class ActionExecutionError extends OntologyRuntimeError {
  constructor(
    actionApiName: string,
    cause?: unknown,
  ) {
    const status = cause instanceof OntologyRuntimeError ? cause.status : undefined;
    const code = cause instanceof OntologyRuntimeError ? cause.code : undefined;
    const details = cause instanceof OntologyRuntimeError ? cause.details : undefined;
    const traceId = cause instanceof OntologyRuntimeError ? cause.traceId : undefined;
    super(
      `Action execution failed: ${actionApiName}${formatCauseSuffix(cause)}`,
      cause,
      status,
      code,
      details,
      traceId,
      extractExtraFromCause(cause),
    );
    this.name = 'ActionExecutionError';
  }
}

export class MetricEvaluationError extends OntologyRuntimeError {
  constructor(
    metricApiName: string,
    cause?: unknown,
  ) {
    const status = cause instanceof OntologyRuntimeError ? cause.status : undefined;
    const code = cause instanceof OntologyRuntimeError ? cause.code : undefined;
    const details = cause instanceof OntologyRuntimeError ? cause.details : undefined;
    const traceId = cause instanceof OntologyRuntimeError ? cause.traceId : undefined;
    super(
      `Metric evaluation failed: ${metricApiName}${formatCauseSuffix(cause)}`,
      cause,
      status,
      code,
      details,
      traceId,
      extractExtraFromCause(cause),
    );
    this.name = 'MetricEvaluationError';
  }
}

export class LinkNavigationError extends OntologyRuntimeError {
  constructor(
    linkName: string,
    cause?: unknown,
  ) {
    const status = cause instanceof OntologyRuntimeError ? cause.status : undefined;
    const code = cause instanceof OntologyRuntimeError ? cause.code : undefined;
    const details = cause instanceof OntologyRuntimeError ? cause.details : undefined;
    const traceId = cause instanceof OntologyRuntimeError ? cause.traceId : undefined;
    super(
      `Link navigation failed: ${linkName}${formatCauseSuffix(cause)}`,
      cause,
      status,
      code,
      details,
      traceId,
      extractExtraFromCause(cause),
    );
    this.name = 'LinkNavigationError';
  }
}
