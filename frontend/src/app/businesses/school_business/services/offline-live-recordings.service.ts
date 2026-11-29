import { Injectable, computed, signal } from '@angular/core';

export interface OfflineLiveRecordingMeta {
  id: string;
  roomId: string;
  roomCode: string;
  title: string;
  subject: string;
  grade: string;
  recordedBy: string;
  role: string;
  mimeType: string;
  fileExt: string;
  qualityLabel?: string;
  durationSeconds: number;
  sizeBytes: number;
  createdAt: string;
}

interface StoredOfflineRecording extends OfflineLiveRecordingMeta {
  blob: Blob;
}

@Injectable({ providedIn: 'root' })
export class OfflineLiveRecordingsService {
  private readonly dbName = 'softcode_offline_live_recordings_v1';
  private readonly storeName = 'recordings';

  readonly recordings = signal<OfflineLiveRecordingMeta[]>([]);
  readonly loading = signal<boolean>(false);
  readonly totalBytes = computed<number>(() =>
    this.recordings().reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0)
  );

  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor() {
    if (typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
      void this.loadAll();
    }
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable in this browser.'));
        return;
      }
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open local offline storage.'));
    });
    return this.dbPromise;
  }

  async loadAll(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    this.loading.set(true);
    try {
      const db = await this.openDb();
      const items = await new Promise<OfflineLiveRecordingMeta[]>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? (req.result as StoredOfflineRecording[]) : [];
          const metas: OfflineLiveRecordingMeta[] = rows
            .map(({ blob: _blob, ...meta }) => meta)
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          resolve(metas);
        };
        req.onerror = () => reject(req.error);
      });
      this.recordings.set(items);
    } catch {
      this.recordings.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  async saveRecording(entry: Omit<OfflineLiveRecordingMeta, 'id' | 'createdAt' | 'sizeBytes'>, blob: Blob): Promise<OfflineLiveRecordingMeta | null> {
    if (!blob || blob.size === 0) return null;
    const item: StoredOfflineRecording = {
      ...entry,
      id: `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sizeBytes: blob.size,
      createdAt: new Date().toISOString(),
      blob
    };
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      const { blob: _blob, ...meta } = item;
      this.recordings.update((prev) => [meta, ...prev]);
      return meta;
    } catch {
      return null;
    }
  }

  async getBlob(id: string): Promise<Blob | null> {
    try {
      const db = await this.openDb();
      return await new Promise<Blob | null>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).get(id);
        req.onsuccess = () => {
          const row = req.result as StoredOfflineRecording | undefined;
          resolve(row?.blob || null);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async downloadToPhone(item: OfflineLiveRecordingMeta): Promise<boolean> {
    const blob = await this.getBlob(item.id);
    if (!blob || typeof document === 'undefined') return false;
    const filename = this.buildFileName(item);
    const picker =
      typeof window !== 'undefined'
        ? (window as unknown as {
            showSaveFilePicker?: (opts: { suggestedName?: string }) => Promise<{
              createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
            }>;
          }).showSaveFilePicker
        : undefined;

    if (typeof picker === 'function' && blob.size > 12 * 1024 * 1024) {
      try {
        const handle = await picker({ suggestedName: filename });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (err) {
        const errName = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
        if (errName === 'AbortError') return false;
      }
    }
    this.triggerBlobDownload(blob, filename);
    return true;
  }

  triggerBlobDownload(blob: Blob, filename: string): void {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { document.body.removeChild(a); } catch {}
      URL.revokeObjectURL(url);
    }, 15000);
  }

  async shareToPhone(item: OfflineLiveRecordingMeta): Promise<'shared' | 'downloaded' | 'failed'> {
    const blob = await this.getBlob(item.id);
    if (!blob) return 'failed';
    const filename = this.buildFileName(item);
    try {
      if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], filename, { type: item.mimeType || blob.type || 'video/webm' });
        const canShareFiles = typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
        if (canShareFiles) {
          await navigator.share({
            title: item.title,
            text: `${item.subject || 'Live Class'} offline recording`,
            files: [file]
          });
          return 'shared';
        }
      }
    } catch {
      // User cancelled share or browser blocked share; fall back to direct download
    }
    this.triggerBlobDownload(blob, filename);
    return 'downloaded';
  }

  async deleteRecording(id: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      this.recordings.update((prev) => prev.filter((r) => r.id !== id));
    } catch {}
  }

  async clearAll(): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      this.recordings.set([]);
    } catch {}
  }

  canUseNativeShare(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  }

  buildFileName(item: Pick<OfflineLiveRecordingMeta, 'roomCode' | 'title' | 'fileExt'>): string {
    const safeTitle = String(item.title || item.roomCode || 'live-class')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const ext = item.fileExt || 'webm';
    return `${safeTitle || 'live-class'}.${ext}`;
  }

  formatBytes(bytes: number): string {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  formatDuration(seconds: number): string {
    const s = Math.max(0, Math.round(Number(seconds || 0)));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m < 10 ? '0' + m : m}:${r < 10 ? '0' + r : r}`;
  }
}
