import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ink: {
        950: '#050507',
        900: '#0B0B10',
        800: '#13131B',
      },
      line: '#22222E',
      text: {
        hi: '#ECECF4',
        mid: '#9A9AB0',
        lo: '#76768E',
      },
      violet: {
        700: '#2E2F8F',
        500: '#5B5FE6',
        300: '#A9ABFF',
      },
      ok: '#3ED6A8',
      warn: '#F2B544',
      fault: '#FF5C6A',
    },
    fontFamily: {
      sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
      mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
    },
    fontSize: {
      '11': ['11px', { lineHeight: '16px' }],
      '13': ['13px', { lineHeight: '18px' }],
      '15': ['15px', { lineHeight: '22px' }],
      '20': ['20px', { lineHeight: '26px' }],
      '28': ['28px', { lineHeight: '34px' }],
      '44': ['44px', { lineHeight: '50px' }],
    },
    borderRadius: {
      none: '0px',
      sm: '4px',
      DEFAULT: '6px',
      full: '9999px',
    },
    extend: {
      backgroundImage: {
        'metallic-violet': 'linear-gradient(115deg, #2E2F8F 0%, #5B5FE6 50%, #A9ABFF 100%)',
      },
      transitionDuration: {
        150: '150ms',
      },
    },
  },
  plugins: [],
};

export default config;
