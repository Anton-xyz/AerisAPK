export const COLORS = {
  ink950: '#050507',
  ink900: '#0B0B10',
  ink800: '#13131B',
  line: '#22222E',
  textHi: '#ECECF4',
  textMid: '#9A9AB0',
  textLo: '#76768E',
  violet700: '#2E2F8F',
  violet500: '#5B5FE6',
  violet300: '#A9ABFF',
  ok: '#3ED6A8',
  warn: '#F2B544',
  fault: '#FF5C6A',
} as const;

export const FRESHNESS_THRESHOLDS_MS = {
  freshMaxMs: 10_000,
  staleMaxMs: 60_000,
} as const;
