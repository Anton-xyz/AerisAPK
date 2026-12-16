import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.aeris.dashboard',
  appName: 'AERIS Dashboard',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  backgroundColor: '#050507',
  android: {
    backgroundColor: '#050507',
  },
  plugins: {
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ['google.com'],
    },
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
