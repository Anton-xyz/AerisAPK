export const COLORS = {
  // Minimal Hardware Console — Metallic Black & Violet Metallic Blue
  background: '#0A0B0E',
  surface: '#111318',
  surfaceMedia: '#0A0B0E',
  surfaceNav: '#0A0B0E',
  outlineNav: '#1E202B',
  borderHi: '#2D3142',

  // Text & Icon
  onSurface: '#F3F4F6',
  onSurfaceMuted: '#525666',
  navActiveLabel: '#8A8F9E',
  navActiveIcon: '#93C5FD',
  navActiveDot: '#2563EB',
  link: '#93C5FD',

  // Semantic & Brand
  info: '#38BDF8',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  offline: '#525666',
  brandPurple: '#2563EB',
  brandBlue: '#1E3A8A',
  modelAccent: '#2563EB',
  modelHighlight: '#93C5FD',

  // Compatibility aliases
  ink950: '#0A0B0E',
  ink900: '#111318',
  ink800: '#1E202B',
  line: '#1E202B',
  borderLo: '#1E202B',
  textHi: '#F3F4F6',
  textMid: '#8A8F9E',
  textLo: '#525666',
  violet700: '#1E3A8A',
  violet500: '#2563EB',
  violet300: '#93C5FD',
  ok: '#10B981',
  warn: '#F59E0B',
  fault: '#EF4444',
} as const;

export const FRESHNESS_THRESHOLDS_MS = {
  freshMaxMs: 10_000,
  staleMaxMs: 60_000,
} as const;
