import { useMemo } from 'react';
import { useHostContext } from './useHostContext.js';

export interface ChartThemePalette {
  theme: 'light' | 'dark';
  isDark: boolean;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  gridLine: string;
  axisLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  surfaceBg: string;
  panelBg: string;
  insetBg: string;
  accentCyan: string;
  accentEmerald: string;
  accentAmber: string;
  accentCrimson: string;
  accentViolet: string;
  palette: [string, string, string, string, string, string];
}

const LIGHT_CHART_THEME: ChartThemePalette = {
  theme: 'light',
  isDark: false,
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',
  gridLine: 'rgba(15, 23, 42, 0.08)',
  axisLine: 'rgba(15, 23, 42, 0.18)',
  tooltipBg: 'rgba(255, 255, 255, 0.96)',
  tooltipBorder: 'rgba(15, 23, 42, 0.14)',
  tooltipText: '#0f172a',
  surfaceBg: '#f2f5f8',
  panelBg: '#ffffff',
  insetBg: '#e8ecf0',
  accentCyan: '#0284c7',
  accentEmerald: '#059669',
  accentAmber: '#d97706',
  accentCrimson: '#dc2626',
  accentViolet: '#7c3aed',
  palette: ['#0284c7', '#0d9488', '#059669', '#d97706', '#7c3aed', '#dc2626'],
};

const DARK_CHART_THEME: ChartThemePalette = {
  theme: 'dark',
  isDark: true,
  textPrimary: '#f1f5f9',
  textSecondary: '#94a3b8',
  textMuted: '#64748b',
  gridLine: 'rgba(148, 163, 184, 0.12)',
  axisLine: 'rgba(148, 163, 184, 0.24)',
  tooltipBg: 'rgba(15, 23, 42, 0.96)',
  tooltipBorder: '#334155',
  tooltipText: '#f1f5f9',
  surfaceBg: '#080c15',
  panelBg: '#0f1624',
  insetBg: '#0a101d',
  accentCyan: '#22d3ee',
  accentEmerald: '#10b981',
  accentAmber: '#f59e0b',
  accentCrimson: '#ef4444',
  accentViolet: '#a78bfa',
  palette: ['#38bdf8', '#2dd4bf', '#34d399', '#fbbf24', '#a78bfa', '#f87171'],
};

/**
 * 跟随宿主明暗主题（`useHostContext().theme`）返回标准化图表色板，供 ECharts 等 Canvas/SVG 可视化组件响应亮/暗无刷新切换。
 */
export function useChartTheme(): ChartThemePalette {
  const { context, theme } = useHostContext();
  const resolvedTheme: 'light' | 'dark' = useMemo(() => {
    if (context?.theme === 'dark' || context?.theme === 'light') {
      return context.theme;
    }
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return theme === 'dark' ? 'dark' : 'light';
  }, [context?.theme, theme]);

  return resolvedTheme === 'dark' ? DARK_CHART_THEME : LIGHT_CHART_THEME;
}
