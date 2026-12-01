import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.softcodesolution.app',
  appName: 'SoftCode Solution',
  webDir: 'frontend/dist/softcode-ui/browser',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'ais-pre-ij23t4gexgx4vqhbj5wlue-668630991727.asia-northeast1.run.app',
      'ais-dev-ij23t4gexgx4vqhbj5wlue-668630991727.asia-northeast1.run.app',
      '*.run.app',
      '*.firebaseapp.com',
      '*.googleapis.com'
    ]
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      launchAutoHide: true,
      backgroundColor: '#0f172a',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0f172a',
      overlaysWebView: false
    }
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  ios: {
    contentInset: 'automatic',
    allowsLinkPreview: false,
    scrollEnabled: true
  }
};

export default config;
