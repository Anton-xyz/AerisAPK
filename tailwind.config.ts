import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      bg: '#0A0B0E',
      surface: '#111318',
      'surface-media': '#0A0B0E',
      'surface-nav': '#0A0B0E',
      'outline-nav': '#1E202B',
      'on-surface': '#F3F4F6',
      'on-surface-muted': '#525666',
      'nav-active-label': '#8A8F9E',
      'nav-active-icon': '#93C5FD',
      'nav-active-dot': '#2563EB',
      link: '#93C5FD',
      info: '#38BDF8',
      success: '#10B981',
      warning: '#F59E0B',
      error: '#EF4444',
      'brand-purple': '#2563EB',
      'brand-blue': '#1E3A8A',
      // Compatibility aliases mapped to Minimal Hardware Console tokens
      ink: {
        950: '#0A0B0E',
        900: '#111318',
        800: '#1E202B',
      },
      line: '#1E202B',
      borderLo: '#1E202B',
      borderHi: '#2D3142',
      text: {
        hi: '#F3F4F6',
        mid: '#8A8F9E',
        lo: '#525666',
      },
      violet: {
        700: '#1E3A8A',
        500: '#2563EB',
        300: '#93C5FD',
      },
      ok: '#10B981',
      warn: '#F59E0B',
      fault: '#EF4444',
    },
    fontFamily: {
      sans: ['"Poppins"', 'Inter', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
      mono: ['"Poppins"', 'Inter', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
    },
    fontSize: {
      '10': ['10px', { lineHeight: '14px' }],
      '11': ['11px', { lineHeight: '16px' }],
      '12': ['12px', { lineHeight: '16px' }],
      '13': ['13px', { lineHeight: '18px' }],
      '15': ['15px', { lineHeight: '22px' }],
      '20': ['20px', { lineHeight: '28px' }],
      '28': ['28px', { lineHeight: '34px' }],
      '40': ['40px', { lineHeight: '44px' }],
      '44': ['44px', { lineHeight: '48px' }],
      '48': ['48px', { lineHeight: '52px' }],
    },
    borderRadius: {
      none: '0px',
      sm: '8px',
      DEFAULT: '8px',
      card: '8px',
      full: '9999px',
    },
    extend: {
      backgroundImage: {
        'metallic-violet': 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 100%)',
      },
      transitionDuration: {
        150: '150ms',
        200: '200ms',
      },
    },
  },
  plugins: [],
};

export default config;
