export const COLORS = {
  // DESIGN.md §2.1 Surface
  background: '#161616',
  surface: '#1A1A1A',
  surfaceMedia: '#050507',
  surfaceNav: '#0B0B0F',
  outlineNav: '#242434',

  // DESIGN.md §2.1 Text & Icon
  onSurface: '#FFFFFF',
  onSurfaceMuted: '#6D6D7E',
  navActiveLabel: '#D0D0D7',
  navActiveIcon: '#7A7BB8',
  navActiveDot: '#A4A6F8',
  link: '#B0BBFF',

  // DESIGN.md §2.1 Semantic & Brand
  info: '#00ADFF',
  success: '#1EFF00',
  warning: '#FFB300',
  error: '#FF5252',
  offline: '#6D6D7E',
  brandPurple: '#9B04D7',
  brandBlue: '#040FD7',
  modelAccent: '#615EA3',
  modelHighlight: '#E2E0F8',

  // Compatibility aliases mapped to DESIGN.md tokens
  ink950: '#050507',
  ink900: '#1A1A1A',
  ink800: '#242434',
  line: '#242434',
  borderLo: '#242434',
  borderHi: '#242434',
  textHi: '#FFFFFF',
  textMid: '#6D6D7E',
  textLo: '#6D6D7E',
  violet700: '#615EA3',
  violet500: '#615EA3',
  violet300: '#A4A6F8',
  ok: '#1EFF00',
  warn: '#FFB300',
  fault: '#FF5252',
} as const;

export const FRESHNESS_THRESHOLDS_MS = {
  freshMaxMs: 10_000,
  staleMaxMs: 60_000,
} as const;
