/**
 * CLS 脱敏与空值安全格式化工具（零外部依赖，防止 "***" / "sha256:..." 导致图表或 KPI 出现 NaN）。
 */
export function formatMaskedValue(
  row: Record<string, unknown> | null | undefined,
  field: string,
  maskedProperties?: Record<string, string> | null,
  options?: {
    fallback?: string;
    maskedLabel?: string;
    formatter?: (value: unknown) => string;
  },
): string {
  const fallback = options?.fallback ?? '—';
  const maskedLabel = options?.maskedLabel ?? '•••';
  if (!row || typeof row !== 'object') return fallback;
  const value = row[field];
  if (maskedProperties && maskedProperties[field]) {
    if (typeof value === 'string' && value.trim() !== '' && value !== '***') {
      return value;
    }
    return maskedLabel;
  }
  if (value === '***' || (typeof value === 'string' && value.startsWith('sha256:'))) {
    return value === '***' ? maskedLabel : value;
  }
  if (value === null || value === undefined || value === '') return fallback;
  if (options?.formatter) {
    try {
      const formatted = options.formatter(value);
      return formatted === 'NaN' ? fallback : formatted;
    } catch {
      return String(value);
    }
  }
  return String(value);
}
