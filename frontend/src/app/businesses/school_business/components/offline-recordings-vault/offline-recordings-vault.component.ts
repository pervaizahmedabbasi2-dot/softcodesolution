import { ChangeDetectionStrategy, Component, OnDestroy, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  OfflineLiveRecordingMeta,
  OfflineLiveRecordingsService
} from '../../services/offline-live-recordings.service';
import {
  LIVE_QUALITY_OPTIONS,
  LiveQualityPreset,
  SchoolLiveRoomService
} from '../../services/school-live-room.service';
import { UltraFastDownloadService } from '../../services/ultra-fast-download.service';

@Component({
  selector: 'app-offline-recordings-vault',
  imports: [CommonModule, MatIconModule],
  styleUrl: '../../school-dashboard/school-dashboard-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="apple-card scs-surface-3d rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0">
            <mat-icon class="!w-5 !h-5 !text-[20px] text-emerald-700">offline_pin</mat-icon>
          </div>
          <div class="min-w-0">
            <h4 class="text-sm font-black text-slate-900 truncate tabular-nums">
              My Phone / Device Offline Recordings ({{ offlineService.recordings().length }})
            </h4>
            <p class="text-[11px] text-slate-500 tabular-nums">
              Saved locally inside your mobile/browser only ({{ offlineService.formatBytes(offlineService.totalBytes() + fastDownload.cachedBytes()) }}) · Instant 0ms offline &amp; Turbo multi-thread save
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          @if (showQualityControls()) {
            <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 shadow-xs">
              <span>Live:</span>
              <select
                [value]="liveService.streamQuality()"
                (change)="onStreamQualityChange($event)"
                class="bg-white text-slate-900 font-black cursor-pointer focus:outline-none"
              >
                @for (opt of qualityOptions; track opt.value) {
                  <option [value]="opt.value" class="bg-white text-slate-900">{{ opt.label }}</option>
                }
              </select>
            </label>
            <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 shadow-xs">
              <span>Save / Download:</span>
              <select
                [value]="liveService.downloadQuality()"
                (change)="onDownloadQualityChange($event)"
                class="bg-white text-slate-900 font-black cursor-pointer focus:outline-none"
              >
                @for (opt of qualityOptions; track opt.value) {
                  <option [value]="opt.value" class="bg-white text-slate-900">{{ opt.label }}</option>
                }
              </select>
            </label>
          }
          <button
            type="button"
            (click)="offlineService.loadAll()"
            class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
          >
            <mat-icon class="!w-4 !h-4 !text-[16px]">refresh</mat-icon>
            <span>Refresh</span>
          </button>
          @if (offlineService.recordings().length > 0) {
            <button
              type="button"
              (click)="clearAllOffline()"
              class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">delete_sweep</mat-icon>
              <span>Free Space</span>
            </button>
          }
        </div>
      </div>

      @if (fastDownload.activeDownloads().length > 0) {
        <div class="space-y-2">
          @for (dl of fastDownload.activeDownloads(); track dl.id) {
            <div class="rounded-xl bg-slate-900 text-white p-3 space-y-1.5 text-xs">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0 font-bold">
                  <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400">bolt</mat-icon>
                  <span class="truncate">{{ dl.title }}</span>
                </div>
                <span class="text-[11px] font-mono text-emerald-300 shrink-0">
                  @if (dl.fromCache) {
                    Instant Cache (0ms)
                  } @else if (dl.status === 'offline_ready') {
                    Offline Saved
                  } @else {
                    {{ dl.threads }}x · {{ fastDownload.formatSpeed(dl.speedBytesPerSec) }} · {{ dl.percent }}%
                  }
                </span>
              </div>
              <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div class="h-full bg-emerald-400 transition-all duration-150" [style.width.%]="dl.percent"></div>
              </div>
            </div>
          }
        </div>
      }

      @if (activePlayerUrl(); as playerUrl) {
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 text-white font-semibold truncate">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400">play_circle</mat-icon>
              <span class="truncate">Offline Playback: {{ activePlayerTitle() }}</span>
            </div>
            <button
              type="button"
              (click)="closePlayer()"
              class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer inline-flex items-center gap-1"
            >
              <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">close</mat-icon>
              <span>Close</span>
            </button>
          </div>
          <video
            [src]="playerUrl"
            controls
            playsinline
            autoplay
            class="w-full max-h-[340px] rounded-lg bg-black"
          ></video>
        </div>
      }

      @if (offlineService.recordings().length > 0) {
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          @for (item of offlineService.recordings(); track item.id) {
            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2.5 text-xs">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <span class="text-[10px] font-black uppercase text-emerald-700">
                    {{ item.subject || 'Live Lecture' }} · {{ item.fileExt.toUpperCase() }}@if (item.qualityLabel) { · {{ item.qualityLabel }} }
                  </span>
                  <div class="font-black text-slate-900 truncate">{{ item.title }}</div>
                  <div class="text-[11px] text-slate-500 truncate">
                    {{ offlineService.formatDuration(item.durationSeconds) }} · {{ offlineService.formatBytes(item.sizeBytes) }} · {{ item.role | titlecase }}
                  </div>
                </div>
                <button
                  type="button"
                  (click)="deleteItem(item.id)"
                  title="Delete from device"
                  class="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 cursor-pointer shrink-0"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">delete</mat-icon>
                </button>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  (click)="playItem(item)"
                  class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">play_arrow</mat-icon>
                  <span>Play</span>
                </button>
                <button
                  type="button"
                  (click)="offlineService.downloadToPhone(item)"
                  class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">download</mat-icon>
                  <span>Save File</span>
                </button>
                @if (offlineService.canUseNativeShare()) {
                  <button
                    type="button"
                    (click)="offlineService.shareToPhone(item)"
                    class="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">ios_share</mat-icon>
                    <span>Share</span>
                  </button>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="p-5 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500">
          No offline recordings saved on this device yet. Inside any live class, tap <b>Record Offline</b> — your recording saves directly to your phone/browser without using online cloud storage.
        </div>
      }
    </div>
  `
})
export class OfflineRecordingsVaultComponent implements OnDestroy {
  readonly offlineService = inject(OfflineLiveRecordingsService);
  readonly liveService = inject(SchoolLiveRoomService);
  readonly fastDownload = inject(UltraFastDownloadService);
  readonly qualityOptions = LIVE_QUALITY_OPTIONS;

  readonly showQualityControls = input<boolean>(true);
  readonly activePlayerUrl = signal<string>('');
  readonly activePlayerTitle = signal<string>('');

  onStreamQualityChange(evt: Event): void {
    const sel = evt.target as HTMLSelectElement | null;
    void this.liveService.setStreamQuality((sel?.value || 'auto') as LiveQualityPreset);
  }

  onDownloadQualityChange(evt: Event): void {
    const sel = evt.target as HTMLSelectElement | null;
    this.liveService.setDownloadQuality((sel?.value || 'auto') as LiveQualityPreset);
  }

  ngOnDestroy(): void {
    this.closePlayer();
  }

  async playItem(item: OfflineLiveRecordingMeta): Promise<void> {
    this.closePlayer();
    const blob = await this.offlineService.getBlob(item.id);
    if (!blob || typeof URL === 'undefined') return;
    this.activePlayerUrl.set(URL.createObjectURL(blob));
    this.activePlayerTitle.set(item.title);
  }

  closePlayer(): void {
    const prev = this.activePlayerUrl();
    if (prev && typeof URL !== 'undefined') {
      URL.revokeObjectURL(prev);
    }
    this.activePlayerUrl.set('');
    this.activePlayerTitle.set('');
  }

  async deleteItem(id: string): Promise<void> {
    this.closePlayer();
    await this.offlineService.deleteRecording(id);
  }

  async clearAllOffline(): Promise<void> {
    this.closePlayer();
    await this.offlineService.clearAll();
  }
}
