import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.findock.app',
  appName: 'FinDock',
  webDir: 'dist/renderer',
  android: {
    allowMixedContent: false,
    backgroundColor: '#f5f6f8',
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    StatusBar: {
      overlaysWebView: false,
    },
  },
};

export default config;
