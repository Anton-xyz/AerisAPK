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
  navActiveIcon: '#9A96FF',
  navActiveDot: '#635BFF',
  link: '#9A96FF',

  // Semantic & Brand
  info: '#38BDF8',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  offline: '#525666',
  brandPurple: '#635BFF',
  brandBlue: '#4F6EF7',
  modelAccent: '#635BFF',
  modelHighlight: '#9A96FF',

  // Compatibility aliases
  ink950: '#0A0B0E',
  ink900: '#111318',
  ink800: '#1E202B',
  line: '#1E202B',
  borderLo: '#1E202B',
  textHi: '#F3F4F6',
  textMid: '#8A8F9E',
  textLo: '#525666',
  violet700: '#4F6EF7',
  violet500: '#635BFF',
  violet300: '#9A96FF',
  ok: '#10B981',
  warn: '#F59E0B',
  fault: '#EF4444',
} as const;

export const FRESHNESS_THRESHOLDS_MS = {
  freshMaxMs: 10_000,
  staleMaxMs: 60_000,
} as const;
