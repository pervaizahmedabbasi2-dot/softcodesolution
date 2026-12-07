import { Injectable, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Network } from '@capacitor/network';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { clearClientAuthState, getStoredSessionToken } from '../auth_security/session-client';

export type SoftCodeRuntimePlatform = 'android' | 'ios' | 'desktop' | 'pwa' | 'web';

const NATIVE_ORIGIN_STORAGE_KEY = 'scs_native_api_origin';
const DEFAULT_NATIVE_API_ORIGIN = 'https://ais-pre-37hfgrpy3wllozetqb3m7g-220927620441.asia-northeast1.run.app';

let fetchBridgeInstalled = false;
let redirectScheduled = false;

const PUBLIC_AUTH_401_EXEMPT = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/passkey/login-options',
  '/api/auth/passkey/login-verify',
  '/api/auth/challenge',
  '/api/auth/forgot-password',
  '/api/auth/vault/vip-unlock'
]);

const PROTECTED_ROUTE_PREFIXES = [
  '/dashboard',
  '/superadmin',
  '/school',
  '/checkout',
  '/licenses',
  '/security',
  '/team',
  '/billing',
  '/support-desk'
];

function handleUnauthorizedApiResponse(pathname: string): void {
  const cleanPath = pathname.split('?')[0];
  if (PUBLIC_AUTH_401_EXEMPT.has(cleanPath)) return;
  if (cleanPath.startsWith('/api/school/attendance/hardware-punch')) return;

  const hadToken = Boolean(getStoredSessionToken());
  clearClientAuthState();

  if (typeof window === 'undefined' || !hadToken || redirectScheduled) return;
  const currentPath = String(window.location?.pathname || '/').toLowerCase();
  if (currentPath.startsWith('/login') || currentPath.startsWith('/register') || currentPath === '/') {
    return;
  }
  const onProtectedRoute = PROTECTED_ROUTE_PREFIXES.some((prefix) => currentPath.startsWith(prefix));
  if (onProtectedRoute) {
    redirectScheduled = true;
    setTimeout(() => {
      redirectScheduled = false;
      try {
        window.location.assign('/login');
      } catch {}
    }, 50);
  }
}

function isApiPath(pathname: string): boolean {
  return pathname.startsWith('/api/') || pathname === '/api' || pathname.startsWith('/health');
}

function appendAuthHeaderToInit(init?: RequestInit, requestHeaders?: Headers): RequestInit {
  const token = getStoredSessionToken();
  const headers = new Headers(requestHeaders || undefined);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (token && !headers.has('x-scs-session')) {
    headers.set('x-scs-session', token);
  }
  return {
    ...(init || {}),
    credentials: init?.credentials || 'include',
    headers
  };
}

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
  if (typeof window.fetch !== 'function') return;

  fetchBridgeInstalled = true;
  const originalFetch = window.fetch.bind(window);

  const bridgedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let targetInput: RequestInfo | URL = input;
    let nextInit: RequestInit | undefined = init;
    let apiPathname = '';

    try {
      if (typeof input === 'string') {
        const parsed = new URL(input, window.location.origin);
        if (parsed.origin === window.location.origin && isApiPath(parsed.pathname)) {
          apiPathname = parsed.pathname;
          targetInput = isNativeCapacitorRuntime() ? resolveNativeRequestUrl(`${parsed.pathname}${parsed.search}`) : input;
          nextInit = appendAuthHeaderToInit(init);
        }
      } else if (input instanceof URL) {
        if (input.origin === window.location.origin && isApiPath(input.pathname)) {
          apiPathname = input.pathname;
          targetInput = isNativeCapacitorRuntime() ? resolveNativeRequestUrl(`${input.pathname}${input.search}`) : input;
          nextInit = appendAuthHeaderToInit(init);
        }
      } else if (typeof Request !== 'undefined' && input instanceof Request) {
        const parsed = new URL(input.url, window.location.origin);
        if (parsed.origin === window.location.origin && isApiPath(parsed.pathname)) {
          apiPathname = parsed.pathname;
          const targetUrl = isNativeCapacitorRuntime()
            ? resolveNativeRequestUrl(`${parsed.pathname}${parsed.search}`)
            : input.url;
          const mergedInit = appendAuthHeaderToInit(init, input.headers);
          targetInput = new Request(targetUrl, input);
          nextInit = mergedInit;
        }
      }
    } catch {}

    const response = await originalFetch(targetInput, nextInit);
    if (apiPathname && response.status === 401) {
      handleUnauthorizedApiResponse(apiPathname);
    }
    return response;
  };

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (ownDesc && ownDesc.configurable === false) {
      if (ownDesc.writable) {
        window.fetch = bridgedFetch;
      }
      return;
    }
    Object.defineProperty(window, 'fetch', {
      value: bridgedFetch,
      writable: true,
      enumerable: ownDesc ? ownDesc.enumerable : true,
      configurable: true
    });
  } catch {
    try {
      const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
      if (!desc || desc.writable) {
        window.fetch = bridgedFetch;
      }
    } catch {}
  }
}

export const nativeApiInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  let targetReq = req;
  let apiPathname = '';

  try {
    const parsed = new URL(req.url, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    if (isApiPath(parsed.pathname)) {
      apiPathname = parsed.pathname;
      const resolvedUrl = isNativeCapacitorRuntime()
        ? resolveNativeRequestUrl(`${parsed.pathname}${parsed.search}`)
        : req.url;

      const token = getStoredSessionToken();
      const setHeaders: Record<string, string> = {};
      if (token && !req.headers.has('Authorization')) {
        setHeaders['Authorization'] = `Bearer ${token}`;
      }
      if (token && !req.headers.has('x-scs-session')) {
        setHeaders['x-scs-session'] = token;
      }

      targetReq = req.clone({
        ...(resolvedUrl !== req.url ? { url: resolvedUrl } : {}),
        withCredentials: true,
        ...(Object.keys(setHeaders).length > 0 ? { setHeaders } : {})
      });
    }
  } catch {}

  return next(targetReq).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401 && apiPathname) {
        handleUnauthorizedApiResponse(apiPathname);
        const cur = router.url || '/';
        if (!cur.startsWith('/login') && !cur.startsWith('/register') && cur !== '/') {
          void router.navigateByUrl('/login');
        }
      }
      return throwError(() => err);
    })
  );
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
