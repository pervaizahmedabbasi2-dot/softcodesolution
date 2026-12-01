import { Injectable, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { HttpInterceptorFn } from '@angular/common/http';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Network } from '@capacitor/network';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export type SoftCodeRuntimePlatform = 'android' | 'ios' | 'desktop' | 'pwa' | 'web';

const NATIVE_ORIGIN_STORAGE_KEY = 'scs_native_api_origin';
const DEFAULT_NATIVE_API_ORIGIN = 'https://ais-pre-ij23t4gexgx4vqhbj5wlue-668630991727.asia-northeast1.run.app';

let fetchBridgeInstalled = false;

export function isNativeCapacitorRuntime(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function validateBackendOrigin(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    if (proto === 'https:') {
      return `${parsed.protocol}//${parsed.host}`;
    }
    if (proto === 'http:') {
      const isLocalOrLan =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host);
      if (isLocalOrLan) {
        return `${parsed.protocol}//${parsed.host}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getNativeApiOrigin(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = validateBackendOrigin(localStorage.getItem(NATIVE_ORIGIN_STORAGE_KEY) || '');
    if (stored) return stored;
  } catch {}
  const globalOverride = (window as unknown as { __SCS_NATIVE_API_ORIGIN__?: string }).__SCS_NATIVE_API_ORIGIN__;
  const validGlobal = validateBackendOrigin(globalOverride || '');
  if (validGlobal) return validGlobal;
  return DEFAULT_NATIVE_API_ORIGIN;
}

export function resolveNativeRequestUrl(inputUrl: string): string {
  if (!isNativeCapacitorRuntime()) return inputUrl;
  const trimmed = String(inputUrl || '');
  if (!trimmed.startsWith('/api/') && trimmed !== '/api' && !trimmed.startsWith('/health')) {
    return inputUrl;
  }
  const base = getNativeApiOrigin();
  return base ? `${base}${trimmed}` : inputUrl;
}

export function resolveNativeWebSocketUrl(wsPath: string, queryToken?: string): string {
  if (typeof window === 'undefined') return '';
  const cleanPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  const query = queryToken ? `?token=${encodeURIComponent(queryToken)}` : '';
  if (isNativeCapacitorRuntime()) {
    try {
      const parsed = new URL(getNativeApiOrigin());
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}${cleanPath}${query}`;
    } catch {}
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${cleanPath}${query}`;
}

export function installNativeRuntimeBridge(): void {
  if (typeof window === 'undefined' || fetchBridgeInstalled) return;
  if (!isNativeCapacitorRuntime()) return;

  fetchBridgeInstalled = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      if (typeof input === 'string') {
        const target = resolveNativeRequestUrl(input);
        return originalFetch(target, init);
      }
      if (input instanceof URL) {
        if (input.origin === window.location.origin && (input.pathname.startsWith('/api/') || input.pathname === '/health')) {
          const target = resolveNativeRequestUrl(`${input.pathname}${input.search}`);
          return originalFetch(target, init);
        }
        return originalFetch(input, init);
      }
      if (typeof Request !== 'undefined' && input instanceof Request) {
        const parsed = new URL(input.url, window.location.origin);
        if (parsed.origin === window.location.origin && (parsed.pathname.startsWith('/api/') || parsed.pathname === '/health')) {
          const target = resolveNativeRequestUrl(`${parsed.pathname}${parsed.search}`);
          const cloned = new Request(target, input);
          return originalFetch(cloned, init);
        }
      }
    } catch {}
    return originalFetch(input, init);
  };
}

export const nativeApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isNativeCapacitorRuntime()) {
    return next(req);
  }
  const resolved = resolveNativeRequestUrl(req.url);
  if (resolved !== req.url) {
    return next(req.clone({ url: resolved }));
  }
  return next(req);
};

@Injectable({
  providedIn: 'root'
})
export class NativeRuntimeService {
  private readonly location = inject(Location);
  private initialized = false;

  readonly isNative = signal<boolean>(isNativeCapacitorRuntime());
  readonly platform = signal<SoftCodeRuntimePlatform>(this.detectPlatform());
  readonly isOnline = signal<boolean>(typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
  readonly serverOrigin = signal<string>(
    typeof window !== 'undefined' && isNativeCapacitorRuntime() ? getNativeApiOrigin() : ''
  );

  private detectPlatform(): SoftCodeRuntimePlatform {
    if (typeof window === 'undefined') return 'web';
    try {
      if (Capacitor.isNativePlatform()) {
        const p = Capacitor.getPlatform();
        if (p === 'android') return 'android';
        if (p === 'ios') return 'ios';
      }
      const w = window as unknown as { runtime?: unknown; go?: unknown };
      if (w.runtime || w.go) return 'desktop';
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      if (standalone) return 'pwa';
    } catch {}
    return 'web';
  }

  async initNativeLifecycle(): Promise<void> {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    const currentPlatform = this.detectPlatform();
    this.platform.set(currentPlatform);
    this.isNative.set(currentPlatform === 'android' || currentPlatform === 'ios');

    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.dataset['scsPlatform'] = currentPlatform;
      if (currentPlatform === 'android' || currentPlatform === 'ios') {
        root.classList.add('scs-native-app', `scs-native-${currentPlatform}`);
      }
    }

    if (!this.isNative()) return;

    try {
      await StatusBar.setStyle({ style: Style.Dark });
      if (currentPlatform === 'android') {
        await StatusBar.setBackgroundColor({ color: '#0f172a' });
      }
    } catch {}

    try {
      await SplashScreen.hide();
    } catch {}

    try {
      const status = await Network.getStatus();
      this.isOnline.set(status.connected);
      await Network.addListener('networkStatusChange', (nextStatus) => {
        this.isOnline.set(nextStatus.connected);
      });
    } catch {}

    if (currentPlatform === 'android') {
      try {
        await App.addListener('backButton', ({ canGoBack }) => {
          const currentPath = this.location.path() || '/';
          if (canGoBack && currentPath !== '/' && currentPath !== '') {
            this.location.back();
          } else {
            App.exitApp().catch(() => {});
          }
        });
      } catch {}
    }
  }

  setServerOrigin(rawUrl: string): boolean {
    const valid = validateBackendOrigin(rawUrl);
    if (!valid) return false;
    try {
      localStorage.setItem(NATIVE_ORIGIN_STORAGE_KEY, valid);
      this.serverOrigin.set(valid);
      return true;
    } catch {
      return false;
    }
  }

  resetServerOrigin(): void {
    try {
      localStorage.removeItem(NATIVE_ORIGIN_STORAGE_KEY);
    } catch {}
    this.serverOrigin.set(DEFAULT_NATIVE_API_ORIGIN);
  }

  async triggerHaptic(level: 'light' | 'medium' | 'heavy' = 'light'): Promise<void> {
    if (!this.isNative()) return;
    try {
      const style =
        level === 'heavy'
          ? ImpactStyle.Heavy
          : level === 'medium'
            ? ImpactStyle.Medium
            : ImpactStyle.Light;
      await Haptics.impact({ style });
    } catch {}
  }
}
