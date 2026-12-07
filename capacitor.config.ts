import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.softcodesolution.app',
  appName: 'SoftCode Solution',
  webDir: 'frontend/dist/softcode-ui/browser',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'ais-pre-37hfgrpy3wllozetqb3m7g-220927620441.asia-northeast1.run.app',
      'ais-dev-37hfgrpy3wllozetqb3m7g-220927620441.asia-northeast1.run.app',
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
