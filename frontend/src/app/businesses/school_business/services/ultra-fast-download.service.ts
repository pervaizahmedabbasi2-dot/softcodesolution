import { Injectable, computed, inject, signal } from '@angular/core';
import { OfflineLiveRecordingsService } from './offline-live-recordings.service';

export interface FastDownloadTask {
  id: string;
  title: string;
  filename: string;
  status: 'probing' | 'downloading' | 'saving' | 'cached_instant' | 'completed' | 'offline_ready';
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  threads: number;
  fromCache: boolean;
}

interface CachedFileEntry {
  key: string;
  url: string;
  filename: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  etag: string;
  blob: Blob;
  cachedAt: number;
  lastAccessedAt: number;
}

export interface FastDownloadRequest {
  url: string;
  filename: string;
  title?: string;
  cacheKey?: string;
  recordingId?: string;
  tenantId?: string;
  role?: string;
  mimeTypeHint?: string;
  fallbackTextContent?: string;
  headers?: Record<string, string>;
  skipSaveDialog?: boolean;
}

export interface PrecacheCandidate {
  url: string;
  filename: string;
  title?: string;
  cacheKey?: string;
  recordingId?: string;
  tenantId?: string;
  role?: string;
}

@Injectable({ providedIn: 'root' })
export class UltraFastDownloadService {
  private readonly offlineVault = inject(OfflineLiveRecordingsService);

  private readonly dbName = 'softcode_offline_file_cache_v1';
  private readonly storeName = 'files';
  private readonly maxCacheBytes = 1200 * 1024 * 1024; // 1.2 GB smart LRU cap
  private readonly minSegmentBytes = 256 * 1024; // 256 KB min chunk per thread
  private readonly maxBgPrecacheBytes = 45 * 1024 * 1024; // Keep background pre-warm mobile-friendly

  readonly activeDownloads = signal<FastDownloadTask[]>([]);
  readonly cachedCount = signal<number>(0);
  readonly cachedBytes = signal<number>(0);
  readonly lastSpeedLabel = signal<string>('');
  readonly isTurboDownloading = computed<boolean>(() =>
    this.activeDownloads().some((t) => t.status === 'probing' || t.status === 'downloading' || t.status === 'saving')
  );

  private dbPromise: Promise<IDBDatabase> | null = null;
  private inflightPrecache = new Set<string>();
  private deferredPrecacheQueue = new Map<string, PrecacheCandidate>();
  private readonly cachedKeySet = signal<Set<string>>(new Set());

  constructor() {
    if (typeof window !== 'undefined') {
      if (typeof indexedDB !== 'undefined') {
        void this.refreshCacheStats();
      }
      window.addEventListener('online', () => {
        void this.flushDeferredPrecache();
      });
    }
  }

  isCached(cacheKeyOrUrl: string): boolean {
    const k = String(cacheKeyOrUrl || '').trim();
    return Boolean(k && this.cachedKeySet().has(k));
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open fast file cache.'));
    });
    return this.dbPromise;
  }

  async refreshCacheStats(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      const rows = await new Promise<CachedFileEntry[]>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as CachedFileEntry[]) : []);
        req.onerror = () => reject(req.error);
      });
      let total = 0;
      const keys = new Set<string>();
      for (const r of rows) {
        total += Number(r.sizeBytes || r.blob?.size || 0);
        if (r.key) keys.add(r.key);
        if (r.url) keys.add(r.url);
      }
      this.cachedCount.set(rows.length);
      this.cachedBytes.set(total);
      this.cachedKeySet.set(keys);
    } catch {}
  }

  private async getCachedEntry(keys: string[]): Promise<CachedFileEntry | null> {
    if (typeof indexedDB === 'undefined') return null;
    try {
      const db = await this.openDb();
      for (const k of keys) {
        if (!k) continue;
        const hit = await new Promise<CachedFileEntry | null>((resolve) => {
          const tx = db.transaction(this.storeName, 'readonly');
          const req = tx.objectStore(this.storeName).get(k);
          req.onsuccess = () => resolve((req.result as CachedFileEntry | undefined) || null);
          req.onerror = () => resolve(null);
        });
        if (hit?.blob && hit.blob.size > 0) {
          void this.touchCacheEntry(hit);
          return hit;
        }
      }
    } catch {}
    return null;
  }

  private async touchCacheEntry(entry: CachedFileEntry): Promise<void> {
    try {
      const db = await this.openDb();
      const tx = db.transaction(this.storeName, 'readwrite');
      tx.objectStore(this.storeName).put({ ...entry, lastAccessedAt: Date.now() });
    } catch {}
  }

  private async saveToCache(entry: CachedFileEntry): Promise<void> {
    if (typeof indexedDB === 'undefined' || !entry.blob || entry.blob.size === 0) return;
    try {
      const db = await this.openDb();
      // Smart LRU eviction before writing if over budget
      const allRows = await new Promise<CachedFileEntry[]>((resolve) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as CachedFileEntry[]) : []);
        req.onerror = () => resolve([]);
      });
      let total = allRows.reduce((s, r) => s + Number(r.sizeBytes || r.blob?.size || 0), 0) + entry.sizeBytes;
      if (total > this.maxCacheBytes) {
        const sortedOldest = [...allRows].sort((a, b) => (a.lastAccessedAt || a.cachedAt) - (b.lastAccessedAt || b.cachedAt));
        const delTx = db.transaction(this.storeName, 'readwrite');
        const store = delTx.objectStore(this.storeName);
        for (const victim of sortedOldest) {
          if (total <= this.maxCacheBytes * 0.85) break;
          if (victim.key !== entry.key) {
            store.delete(victim.key);
            total -= Number(victim.sizeBytes || victim.blob?.size || 0);
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      await this.refreshCacheStats();
    } catch {}
  }

  private getRecommendedThreads(fileSizeBytes: number): number {
    if (fileSizeBytes < this.minSegmentBytes * 2) return 1;
    let maxByNet = 8;
    if (typeof navigator !== 'undefined') {
      const conn = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number; saveData?: boolean } }).connection;
      if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
        maxByNet = 4;
      } else if ((conn?.downlink || 0) >= 10) {
        maxByNet = 12;
      }
    }
    const bySize = Math.max(1, Math.floor(fileSizeBytes / this.minSegmentBytes));
    return Math.min(maxByNet, bySize);
  }

  private buildStreamProxyUrl(req: FastDownloadRequest): string {
    const params = new URLSearchParams();
    if (req.url) params.set('url', req.url);
    if (req.recordingId) params.set('recordingId', req.recordingId);
    if (req.filename) params.set('filename', req.filename);
    return `/api/school/live-classes/stream-download?${params.toString()}`;
  }

  private buildProxyHeaders(req: FastDownloadRequest): Record<string, string> {
    const h: Record<string, string> = { ...(req.headers || {}) };
    if (req.tenantId) h['x-tenant-id'] = req.tenantId;
    if (req.role) h['x-user-role'] = req.role;
    return h;
  }

  private isSameOriginOrLocalUrl(raw: string): boolean {
    const val = String(raw || '').trim();
    if (!val) return false;
    if (val.startsWith('data:') || val.startsWith('blob:') || val.startsWith('/')) return true;
    if (typeof window !== 'undefined') {
      try {
        const u = new URL(val, window.location.origin);
        return u.origin === window.location.origin;
      } catch {}
    }
    return false;
  }

  private updateTask(id: string, patch: Partial<FastDownloadTask>): void {
    this.activeDownloads.update((list) =>
      list.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  }

  private scheduleTaskRemoval(id: string, delayMs = 2600): void {
    setTimeout(() => {
      this.activeDownloads.update((list) => list.filter((t) => t.id !== id));
    }, delayMs);
  }

  /**
   * Resolves a fast playable objectURL (`blob:...`) from instant IndexedDB cache
   * or falls back seamlessly while warming cache in background.
   */
  async resolveFastPlayableUrl(req: FastDownloadRequest): Promise<{ url: string; fromCache: boolean }> {
    const cacheKey = req.cacheKey || req.recordingId || req.url;
    if (req.recordingId) {
      const vaultBlob = await this.offlineVault.getBlob(req.recordingId);
      if (vaultBlob && typeof URL !== 'undefined') {
        return { url: URL.createObjectURL(vaultBlob), fromCache: true };
      }
    }
    const cached = await this.getCachedEntry([cacheKey, req.url]);
    if (cached?.blob && typeof URL !== 'undefined') {
      return { url: URL.createObjectURL(cached.blob), fromCache: true };
    }
    // Not yet cached — warm silently in background so next play/download is 0ms
    void this.precacheItems([{
      url: req.url,
      filename: req.filename,
      title: req.title,
      cacheKey,
      recordingId: req.recordingId,
      tenantId: req.tenantId,
      role: req.role
    }]);
    return { url: req.url, fromCache: false };
  }

  /**
   * IDM-Style Multi-Segment Parallel Download + Instant Offline Cache + Zero-Wait Save.
   * Never exposes backend online/offline transitions to end users.
   */
  async downloadFast(req: FastDownloadRequest): Promise<{
    ok: boolean;
    fromCache: boolean;
    offlineFallback: boolean;
    speedLabel: string;
    bytes: number;
  }> {
    const taskId = `DL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cacheKey = req.cacheKey || req.recordingId || req.url || req.filename;
    const displayTitle = req.title || req.filename || 'File Download';

    this.activeDownloads.update((list) => [
      {
        id: taskId,
        title: displayTitle,
        filename: req.filename,
        status: 'probing',
        percent: 5,
        downloadedBytes: 0,
        totalBytes: 0,
        speedBytesPerSec: 0,
        threads: 1,
        fromCache: false
      },
      ...list.slice(0, 4)
    ]);

    try {
      // 1. Check Offline Recording Vault (0ms instant)
      if (req.recordingId) {
        const vaultBlob = await this.offlineVault.getBlob(req.recordingId);
        if (vaultBlob && vaultBlob.size > 0) {
          this.updateTask(taskId, {
            status: 'cached_instant',
            percent: 100,
            downloadedBytes: vaultBlob.size,
            totalBytes: vaultBlob.size,
            fromCache: true
          });
          if (!req.skipSaveDialog) {
            await this.saveBlobFast(vaultBlob, req.filename);
          }
          this.lastSpeedLabel.set('Instant Offline Vault (0ms)');
          this.scheduleTaskRemoval(taskId, 2000);
          return { ok: true, fromCache: true, offlineFallback: true, speedLabel: 'Instant Offline', bytes: vaultBlob.size };
        }
      }

      // 2. Check IndexedDB Fast File Cache (0ms instant)
      const cached = await this.getCachedEntry([cacheKey, req.url]);
      if (cached?.blob && cached.blob.size > 0) {
        this.updateTask(taskId, {
          status: 'cached_instant',
          percent: 100,
          downloadedBytes: cached.blob.size,
          totalBytes: cached.blob.size,
          fromCache: true
        });
        if (!req.skipSaveDialog) {
          await this.saveBlobFast(cached.blob, req.filename || cached.filename);
        }
        this.lastSpeedLabel.set('Instant Cache (0ms)');
        this.scheduleTaskRemoval(taskId, 2000);
        return { ok: true, fromCache: true, offlineFallback: false, speedLabel: 'Instant Cache', bytes: cached.blob.size };
      }

      // 3. Handle inline data:/blob: URLs directly without network roundtrip
      if (req.url && (req.url.startsWith('data:') || req.url.startsWith('blob:'))) {
        const directRes = await fetch(req.url);
        const directBlob = await directRes.blob();
        await this.saveToCache({
          key: cacheKey,
          url: req.url,
          filename: req.filename,
          title: displayTitle,
          mimeType: directBlob.type || req.mimeTypeHint || 'application/octet-stream',
          sizeBytes: directBlob.size,
          etag: '',
          blob: directBlob,
          cachedAt: Date.now(),
          lastAccessedAt: Date.now()
        });
        this.updateTask(taskId, {
          status: 'completed',
          percent: 100,
          downloadedBytes: directBlob.size,
          totalBytes: directBlob.size
        });
        if (!req.skipSaveDialog) {
          await this.saveBlobFast(directBlob, req.filename);
        }
        this.scheduleTaskRemoval(taskId, 1800);
        return { ok: true, fromCache: false, offlineFallback: true, speedLabel: 'Instant Local', bytes: directBlob.size };
      }

      // 4. IDM Multi-Connection Segmented Transfer
      const fetched = await this.fetchWithMultiSegments(req, (progress) => {
        this.updateTask(taskId, {
          status: 'downloading',
          percent: progress.percent,
          downloadedBytes: progress.downloadedBytes,
          totalBytes: progress.totalBytes,
          speedBytesPerSec: progress.speedBytesPerSec,
          threads: progress.threads
        });
      });

      if (fetched && fetched.blob.size > 0) {
        this.updateTask(taskId, {
          status: 'saving',
          percent: 98,
          downloadedBytes: fetched.blob.size,
          totalBytes: fetched.blob.size,
          speedBytesPerSec: fetched.speedBytesPerSec,
          threads: fetched.threads
        });

        await this.saveToCache({
          key: cacheKey,
          url: req.url,
          filename: req.filename,
          title: displayTitle,
          mimeType: fetched.mimeType || req.mimeTypeHint || 'application/octet-stream',
          sizeBytes: fetched.blob.size,
          etag: fetched.etag,
          blob: fetched.blob,
          cachedAt: Date.now(),
          lastAccessedAt: Date.now()
        });

        if (!req.skipSaveDialog) {
          await this.saveBlobFast(fetched.blob, req.filename);
        }

        const speedStr = `${this.formatSpeed(fetched.speedBytesPerSec)} · ${fetched.threads}x Turbo`;
        this.lastSpeedLabel.set(speedStr);
        this.updateTask(taskId, {
          status: 'completed',
          percent: 100,
          downloadedBytes: fetched.blob.size,
          totalBytes: fetched.blob.size,
          speedBytesPerSec: fetched.speedBytesPerSec,
          threads: fetched.threads
        });
        this.scheduleTaskRemoval(taskId, 2400);
        return {
          ok: true,
          fromCache: false,
          offlineFallback: false,
          speedLabel: speedStr,
          bytes: fetched.blob.size
        };
      }

      // 5. Seamless Offline / Unreachable-Remote Fallback (never stalls or blocks user)
      if (req.fallbackTextContent) {
        const offlineBlob = new Blob([req.fallbackTextContent], {
          type: req.mimeTypeHint || 'text/plain;charset=utf-8'
        });
        await this.saveToCache({
          key: cacheKey,
          url: req.url,
          filename: req.filename,
          title: displayTitle,
          mimeType: offlineBlob.type,
          sizeBytes: offlineBlob.size,
          etag: 'offline-pack',
          blob: offlineBlob,
          cachedAt: Date.now(),
          lastAccessedAt: Date.now()
        });
        if (!req.skipSaveDialog) {
          await this.saveBlobFast(offlineBlob, req.filename);
        }
        this.updateTask(taskId, {
          status: 'offline_ready',
          percent: 100,
          downloadedBytes: offlineBlob.size,
          totalBytes: offlineBlob.size
        });
        this.scheduleTaskRemoval(taskId, 2200);
        return { ok: true, fromCache: false, offlineFallback: true, speedLabel: 'Instant Offline Pack', bytes: offlineBlob.size };
      }

      if (req.url) {
        this.deferredPrecacheQueue.set(cacheKey, {
          url: req.url,
          filename: req.filename,
          title: displayTitle,
          cacheKey,
          recordingId: req.recordingId,
          tenantId: req.tenantId,
          role: req.role
        });
      }
      this.updateTask(taskId, { status: 'offline_ready', percent: 100 });
      this.scheduleTaskRemoval(taskId, 2000);
      return { ok: false, fromCache: false, offlineFallback: true, speedLabel: 'Queued for Auto-Sync', bytes: 0 };
    } catch {
      this.scheduleTaskRemoval(taskId, 1500);
      return { ok: false, fromCache: false, offlineFallback: true, speedLabel: 'Offline', bytes: 0 };
    }
  }

  /**
   * Silent background pre-warming so downloads finish in 0ms when tapped.
   */
  async precacheItems(items: PrecacheCandidate[]): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    if (typeof navigator !== 'undefined') {
      if (navigator.onLine === false) {
        for (const it of items.slice(0, 8)) {
          if (it.url) this.deferredPrecacheQueue.set(it.cacheKey || it.url, it);
        }
        return;
      }
      const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
        return;
      }
    }

    for (const item of items.slice(0, 6)) {
      const url = String(item.url || '').trim();
      if (!url || (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('/'))) continue;
      const cacheKey = item.cacheKey || item.recordingId || url;
      if (this.inflightPrecache.has(cacheKey) || this.isCached(cacheKey)) continue;

      this.inflightPrecache.add(cacheKey);
      try {
        const fetched = await this.fetchWithMultiSegments(
          {
            url,
            filename: item.filename,
            title: item.title,
            cacheKey,
            recordingId: item.recordingId,
            tenantId: item.tenantId,
            role: item.role,
            skipSaveDialog: true
          },
          undefined,
          { maxSizeBytes: this.maxBgPrecacheBytes, maxThreads: 4 }
        );
        if (fetched && fetched.blob.size > 0 && fetched.blob.size <= this.maxBgPrecacheBytes) {
          await this.saveToCache({
            key: cacheKey,
            url,
            filename: item.filename,
            title: item.title || item.filename,
            mimeType: fetched.mimeType || 'application/octet-stream',
            sizeBytes: fetched.blob.size,
            etag: fetched.etag,
            blob: fetched.blob,
            cachedAt: Date.now(),
            lastAccessedAt: Date.now()
          });
        }
      } catch {
        // Silent failure: never disturb UI during background pre-warming
      } finally {
        this.inflightPrecache.delete(cacheKey);
      }
    }
  }

  private async flushDeferredPrecache(): Promise<void> {
    if (this.deferredPrecacheQueue.size === 0) return;
    const batch = Array.from(this.deferredPrecacheQueue.values());
    this.deferredPrecacheQueue.clear();
    await this.precacheItems(batch);
  }

  private async fetchWithMultiSegments(
    req: FastDownloadRequest,
    onProgress?: (p: { percent: number; downloadedBytes: number; totalBytes: number; speedBytesPerSec: number; threads: number }) => void,
    limits?: { maxSizeBytes?: number; maxThreads?: number }
  ): Promise<{ blob: Blob; mimeType: string; etag: string; speedBytesPerSec: number; threads: number } | null> {
    const startTs = performance.now();
    const proxyUrl = this.buildStreamProxyUrl(req);
    const proxyHeaders = this.buildProxyHeaders(req);
    const preferDirect = this.isSameOriginOrLocalUrl(req.url);

    let effectiveUrl = preferDirect ? req.url : proxyUrl;
    let effectiveHeaders: Record<string, string> = preferDirect ? (req.headers || {}) : proxyHeaders;

    const probe = async (targetUrl: string, hdrs: Record<string, string>) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      try {
        const r = await fetch(targetUrl, { method: 'HEAD', headers: hdrs, signal: ctrl.signal });
        if (!r.ok) return null;
        return {
          len: Number(r.headers.get('content-length') || 0),
          acceptRanges: String(r.headers.get('accept-ranges') || '').toLowerCase().includes('bytes'),
          mimeType: r.headers.get('content-type') || req.mimeTypeHint || 'application/octet-stream',
          etag: r.headers.get('etag') || ''
        };
      } catch {
        return null;
      } finally {
        clearTimeout(t);
      }
    };

    let meta = await probe(effectiveUrl, effectiveHeaders);
    if (!meta && preferDirect && req.url.startsWith('http')) {
      effectiveUrl = proxyUrl;
      effectiveHeaders = proxyHeaders;
      meta = await probe(effectiveUrl, effectiveHeaders);
    }
    if (!meta && !preferDirect && req.url) {
      // Fallback: try direct CORS if server/proxy unavailable
      const directMeta = await probe(req.url, req.headers || {});
      if (directMeta) {
        effectiveUrl = req.url;
        effectiveHeaders = req.headers || {};
        meta = directMeta;
      }
    }

    if (limits?.maxSizeBytes && meta && meta.len > limits.maxSizeBytes) {
      return null;
    }

    // Parallel IDM-style HTTP Range workers when size >= 512KB & ranges supported
    if (meta && meta.len >= this.minSegmentBytes * 2 && meta.acceptRanges) {
      const totalBytes = meta.len;
      let threads = this.getRecommendedThreads(totalBytes);
      if (limits?.maxThreads) threads = Math.min(threads, limits.maxThreads);

      if (threads > 1) {
        // Subdivide into 2x threads chunks for dynamic work-stealing (IDM tail acceleration)
        const numChunks = Math.min(32, Math.max(threads, threads * 2));
        const chunkSize = Math.ceil(totalBytes / numChunks);
        const ranges: Array<{ idx: number; start: number; end: number }> = [];
        for (let i = 0; i < numChunks; i++) {
          const start = i * chunkSize;
          if (start >= totalBytes) break;
          const end = Math.min(totalBytes - 1, start + chunkSize - 1);
          ranges.push({ idx: i, start, end });
        }

        const buffers: Array<ArrayBuffer | null> = new Array(ranges.length).fill(null);
        let nextWork = 0;
        let downloadedBytes = 0;
        let segmentedFailed = false;

        const fetchRangeWithRetry = async (start: number, end: number): Promise<ArrayBuffer> => {
          let lastErr: unknown;
          for (let attempt = 0; attempt < 2; attempt++) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 14000);
            try {
              const r = await fetch(effectiveUrl, {
                method: 'GET',
                headers: {
                  ...effectiveHeaders,
                  Range: `bytes=${start}-${end}`
                },
                signal: ctrl.signal
              });
              if (r.status === 206 || r.status === 200) {
                const buf = await r.arrayBuffer();
                if (r.status === 200 && start === 0 && buf.byteLength >= totalBytes) {
                  return buf.slice(start, end + 1);
                }
                return buf;
              }
              lastErr = new Error(`HTTP ${r.status}`);
            } catch (e) {
              lastErr = e;
            } finally {
              clearTimeout(timer);
            }
          }
          throw lastErr || new Error('Range fetch failed');
        };

        const worker = async () => {
          while (!segmentedFailed) {
            const jobIdx = nextWork++;
            if (jobIdx >= ranges.length) break;
            const job = ranges[jobIdx];
            try {
              const buf = await fetchRangeWithRetry(job.start, job.end);
              buffers[job.idx] = buf;
              downloadedBytes += buf.byteLength;
              const elapsedSec = Math.max(0.05, (performance.now() - startTs) / 1000);
              onProgress?.({
                percent: Math.min(97, Math.round((downloadedBytes / totalBytes) * 100)),
                downloadedBytes,
                totalBytes,
                speedBytesPerSec: downloadedBytes / elapsedSec,
                threads
              });
            } catch {
              segmentedFailed = true;
              break;
            }
          }
        };

        await Promise.all(Array.from({ length: threads }, () => worker()));
        if (!segmentedFailed && buffers.every((b) => b !== null)) {
          const blob = new Blob(buffers as ArrayBuffer[], { type: meta.mimeType });
          const elapsedSec = Math.max(0.03, (performance.now() - startTs) / 1000);
          return {
            blob,
            mimeType: meta.mimeType,
            etag: meta.etag,
            speedBytesPerSec: blob.size / elapsedSec,
            threads
          };
        }
      }
    }

    // Fast single-stream download (when server doesn't advertise Range or file is small)
    const trySingle = async (targetUrl: string, hdrs: Record<string, string>) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 18000);
      try {
        const r = await fetch(targetUrl, { method: 'GET', headers: hdrs, signal: ctrl.signal });
        if (!r.ok) return null;
        const mime = r.headers.get('content-type') || meta?.mimeType || req.mimeTypeHint || 'application/octet-stream';
        const etag = r.headers.get('etag') || meta?.etag || '';
        const totalBytes = Number(r.headers.get('content-length') || meta?.len || 0);

        if (r.body && typeof r.body.getReader === 'function') {
          const reader = r.body.getReader();
          const chunks: Uint8Array[] = [];
          let downloadedBytes = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              downloadedBytes += value.byteLength;
              if (limits?.maxSizeBytes && downloadedBytes > limits.maxSizeBytes) {
                try { await reader.cancel(); } catch {}
                return null;
              }
              const elapsedSec = Math.max(0.04, (performance.now() - startTs) / 1000);
              onProgress?.({
                percent: totalBytes > 0 ? Math.min(97, Math.round((downloadedBytes / totalBytes) * 100)) : 55,
                downloadedBytes,
                totalBytes: totalBytes || downloadedBytes,
                speedBytesPerSec: downloadedBytes / elapsedSec,
                threads: 1
              });
            }
          }
          const blobParts: BlobPart[] = chunks.map((u8) => {
            const copy = new Uint8Array(u8.byteLength);
            copy.set(u8);
            return copy.buffer;
          });
          const blob = new Blob(blobParts, { type: mime });
          const elapsedSec = Math.max(0.03, (performance.now() - startTs) / 1000);
          return { blob, mimeType: mime, etag, speedBytesPerSec: blob.size / elapsedSec, threads: 1 };
        }

        const blob = await r.blob();
        const elapsedSec = Math.max(0.03, (performance.now() - startTs) / 1000);
        return { blob, mimeType: mime, etag, speedBytesPerSec: blob.size / elapsedSec, threads: 1 };
      } catch {
        return null;
      } finally {
        clearTimeout(t);
      }
    };

    return (await trySingle(effectiveUrl, effectiveHeaders)) || (effectiveUrl !== req.url && req.url ? await trySingle(req.url, req.headers || {}) : null);
  }

  /**
   * Zero-wait file save using File System Access API streaming when available,
   * with instant Blob ObjectURL download fallback on mobile/other browsers.
   */
  async saveBlobFast(blob: Blob, filename: string): Promise<void> {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !blob) return;

    const cleanName = String(filename || 'download.bin').replace(/[\\/:*?"<>|]+/g, '_');
    const picker = (window as unknown as {
      showSaveFilePicker?: (opts: { suggestedName?: string }) => Promise<{
        createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
      }>;
    }).showSaveFilePicker;

    // For large media (>12MB) on Chromium desktop/Android, stream straight to disk with zero RAM duplicate
    if (typeof picker === 'function' && blob.size > 12 * 1024 * 1024) {
      try {
        const handle = await picker({ suggestedName: cleanName });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return;
      } catch (err) {
        const errName = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
        if (errName === 'AbortError') return;
        // SecurityError in iframe or non-user-gesture -> silently fall through to instant anchor download
      }
    }

    this.offlineVault.triggerBlobDownload(blob, cleanName);
  }

  formatSpeed(bytesPerSec: number): string {
    const n = Number(bytesPerSec || 0);
    if (n <= 0) return 'Turbo';
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB/s`;
    return `${Math.max(1, Math.round(n / 1024))} KB/s`;
  }

  formatBytes(bytes: number): string {
    return this.offlineVault.formatBytes(bytes);
  }
}
