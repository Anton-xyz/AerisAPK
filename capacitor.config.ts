import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.aeris.t2monitor',
  appName: 'AERIS T2',
  webDir: 'dist',
  backgroundColor: '#050507',
  android: {
    backgroundColor: '#050507',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#050507',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#050507',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE',
    },
  },
};

export default config;
