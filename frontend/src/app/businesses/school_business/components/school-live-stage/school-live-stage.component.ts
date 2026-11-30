import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  LIVE_QUALITY_OPTIONS,
  LiveQualityPreset,
  SchoolLiveRoomService
} from '../../services/school-live-room.service';
import {
  OfflineLiveRecordingMeta,
  OfflineLiveRecordingsService
} from '../../services/offline-live-recordings.service';
import { OfflineRecordingsVaultComponent } from '../offline-recordings-vault/offline-recordings-vault.component';
import {
  LivePeerInfo,
  LiveRequestContext,
  LiveRoomRecord,
  LiveWhiteboardStroke
} from '../../models/school-live-class.models';

@Directive({
  selector: 'video[scsMediaStream]'
})
export class ScsMediaStreamDirective {
  private readonly el = inject(ElementRef<HTMLVideoElement>);

  @Input() set scsMediaStream(stream: MediaStream | null | undefined) {
    const video = this.el.nativeElement;
    video.playsInline = true;
    if (video.srcObject !== (stream || null)) {
      video.srcObject = stream || null;
      if (stream) {
        void video.play().catch(() => {});
      }
    }
  }
}

@Component({
  selector: 'app-school-live-stage',
  imports: [CommonModule, MatIconModule, ScsMediaStreamDirective, OfflineRecordingsVaultComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (room(); as active) {
      <section class="flex flex-col bg-slate-950 text-slate-100 rounded-xl border border-slate-800 overflow-hidden shadow-lg">
        <!-- Studio Header Bar -->
        <header class="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-slate-900 border-b border-slate-800">
          <div class="min-w-0">
            <div class="flex items-center gap-2 text-sm font-semibold text-white truncate">
              <mat-icon class="!w-5 !h-5 !text-[20px] text-emerald-400 shrink-0">sensors</mat-icon>
              <span class="truncate">{{ active.title }}</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5 tabular-nums">
              <span>{{ active.roomCode }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ active.subject || 'Executive Session' }}</span>
              @if (active.targetGrade) {
                <span aria-hidden="true">·</span>
                <span>{{ active.targetGrade }} {{ active.targetSection }}</span>
              }
              <span aria-hidden="true">·</span>
              <span>Host: {{ active.hostName }}</span>
              <span aria-hidden="true">·</span>
              <span class="font-mono text-slate-300">{{ elapsedFormatted() }}</span>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              (click)="copyStudentInviteLink(active)"
              class="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border bg-slate-950 border-slate-800 text-slate-200 hover:border-emerald-500 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400">{{ inviteCopied() ? 'check' : 'link' }}</mat-icon>
              <span>{{ inviteCopied() ? 'Link Copied!' : 'Copy Invite Link' }}</span>
            </button>

            @if (isModerator()) {
              <button
                type="button"
                (click)="toggleStudentMirror(active)"
                class="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                [class]="studentMirrorOpen() ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-slate-950 border-slate-700 text-emerald-300 hover:bg-slate-800'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">splitscreen</mat-icon>
                <span>{{ studentMirrorOpen() ? 'Close 2-Way Test' : 'Test 2-Way Class' }}</span>
              </button>
            }

            <button
              type="button"
              (click)="showGuide.set(!showGuide())"
              class="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              [class]="showGuide() ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">help_outline</mat-icon>
              <span>How Class Works</span>
            </button>

            <div class="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
              <button
                type="button"
                (click)="setVideoTab()"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                [class]="stageTab() === 'video' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">grid_view</mat-icon>
                <span>Stage Video</span>
              </button>
              <button
                type="button"
                (click)="setWhiteboardTab(true)"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                [class]="stageTab() === 'whiteboard' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">draw</mat-icon>
                <span>Whiteboard</span>
                @if (liveService.whiteboardStrokes().length > 0) {
                  <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span>{{ liveService.whiteboardStrokes().length }}</span>
                  </span>
                }
              </button>
            </div>

            <button
              type="button"
              (click)="leaveSession()"
              class="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">call_end</mat-icon>
              <span>Leave</span>
            </button>
          </div>
        </header>

        <!-- Active Role Status & Per-User Adaptive Quality Control Bar -->
        <div class="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5 bg-slate-900/70 border-b border-slate-800/90 text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <span class="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 font-semibold uppercase text-[10px] shrink-0">
              {{ context()?.role || 'viewer' }} View
            </span>
            <span class="text-slate-300 truncate">{{ roleCapabilitySummary() }}</span>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <span class="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px] font-medium inline-flex items-center gap-1"
              [class]="liveService.activeMediaTransport() === 'livekit' ? 'text-sky-300' : (liveService.turnConfigured() ? 'text-emerald-300' : 'text-amber-300')">
              <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">{{ liveService.activeMediaTransport() === 'livekit' ? 'hub' : 'router' }}</mat-icon>
              <span>{{ liveService.mediaTransportDetail() }}</span>
            </span>

            <button
              type="button"
              (click)="liveService.reconnectMedia()"
              title="Refresh NAT / ICE / SFU Media Connection"
              class="px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-sky-400">sync</mat-icon>
              <span>Reconnect Media</span>
            </button>

            <span class="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px] text-emerald-300 font-medium inline-flex items-center gap-1">
              <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">hd</mat-icon>
              <span>{{ liveService.streamQuality() === 'auto' ? liveService.networkSummary() : liveService.effectiveStreamSpec().shortLabel }}</span>
            </span>

            <label class="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
              <span class="font-medium">Live Quality:</span>
              <select
                [value]="liveService.streamQuality()"
                (change)="onStreamQualityChange($event)"
                class="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                @for (opt of qualityOptions; track opt.value) {
                  <option [value]="opt.value">{{ opt.label }}</option>
                }
              </select>
            </label>

            <label class="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
              <span class="font-medium">Rec / Download:</span>
              <select
                [value]="liveService.downloadQuality()"
                (change)="onDownloadQualityChange($event)"
                class="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                @for (opt of qualityOptions; track opt.value) {
                  <option [value]="opt.value">{{ opt.label }}</option>
                }
              </select>
            </label>
          </div>
        </div>

        <!-- Expandable Classroom Workflow & Role Capabilities Guide -->
        @if (showGuide()) {
          <div class="px-4 sm:px-5 py-3.5 bg-slate-900/95 border-b border-indigo-800/50 text-xs space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <strong class="text-white font-semibold">Live Classroom Workflow — Kis Ko Kya Dikhta Hai</strong>
              <button type="button" (click)="showGuide.set(false)" class="text-slate-400 hover:text-white cursor-pointer">Close</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div class="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                <div class="font-semibold text-emerald-300">1. Teacher / Host</div>
                <p class="text-slate-400 leading-relaxed">Mic/Camera ON karein, Screen Share karein, <b>Whiteboard</b> par draw karein (students ko live dikhega), aur <b>Commit Attendance</b> dabakar haazri save karein.</p>
              </div>
              <div class="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                <div class="font-semibold text-sky-300">2. Student &amp; Mutual Grid</div>
                <p class="text-slate-400 leading-relaxed">Teacher aur saare students jab apna camera ON karte hain to Stage Grid mein <b>sab ek doosre ko live dekhte hain</b>. Whiteboard sirf Teacher likhta hai, students view-only dekhte hain.</p>
              </div>
              <div class="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                <div class="font-semibold text-amber-300">3. Akelay Test Kaise Karein?</div>
                <p class="text-slate-400 leading-relaxed">Upar <b>Test 2-Way Class</b> dabayein (isi screen ke neeche live Student session khul jayega) ya <b>Copy Invite Link</b> doosre mobile/tab par kholein.</p>
              </div>
              <div class="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                <div class="font-semibold text-purple-300">4. Camera Issue Fix</div>
                <p class="text-slate-400 leading-relaxed">Agar AI Studio frame mein browser camera block kare to <b>Start Video</b> / <b>Retry Camera</b> dabayein ya app ka Shared URL Chrome/Safari mein kholein.</p>
              </div>
            </div>
          </div>
        }

        <!-- Camera / Microphone Diagnostic Banner -->
        @if (liveService.mediaNotice()) {
          <div class="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 bg-sky-950/70 border-b border-sky-800/70 text-xs text-sky-100">
            <div class="flex items-center gap-2 min-w-0">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-sky-300 shrink-0">videocam</mat-icon>
              <span>{{ liveService.mediaNotice() }}</span>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              @if (liveService.canPublish() && !liveService.isStealthObserver()) {
                <button
                  type="button"
                  (click)="liveService.retryMediaCapture()"
                  class="px-2.5 py-1 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
                >
                  Retry Camera &amp; Mic
                </button>
              }
              <button type="button" (click)="liveService.mediaNotice.set('')" class="text-sky-300 hover:text-white cursor-pointer">Dismiss</button>
            </div>
          </div>
        }

        <!-- Owner / Principal Stealth Observe Audit Banner -->
        @if (liveService.isStealthObserver()) {
          <div class="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-2.5 bg-amber-950/60 border-b border-amber-800/60 text-xs text-amber-200">
            <div class="flex items-center gap-2">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-amber-400 shrink-0">visibility_off</mat-icon>
              <span>
                <strong class="font-semibold text-amber-100">Silent Observe Active:</strong>
                Your camera and mic are locked off and hidden from students &amp; participants.
              </span>
            </div>
            <button
              type="button"
              (click)="requestVisibleCoHost()"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">record_voice_over</mat-icon>
              <span>Join Visibly as Co-Host</span>
            </button>
          </div>
        }

        @if (liveService.mutedAllNotice()) {
          <div class="flex items-center justify-between px-4 sm:px-5 py-2 bg-slate-900 border-b border-slate-800 text-xs text-amber-300">
            <span>{{ liveService.mutedAllNotice() }}</span>
            <button type="button" (click)="liveService.mutedAllNotice.set('')" class="text-slate-400 hover:text-white cursor-pointer">Dismiss</button>
          </div>
        }

        @if (liveService.connectionError()) {
          <div class="flex items-center gap-2 px-4 sm:px-5 py-2 bg-rose-950/50 border-b border-rose-900/60 text-xs text-rose-200">
            <mat-icon class="!w-4 !h-4 !text-[16px] text-rose-400">warning</mat-icon>
            <span>{{ liveService.connectionError() }}</span>
          </div>
        }

        @if (recordingNotice() || liveService.uploadRecordingNotice()) {
          <div class="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 bg-emerald-950/80 border-b border-emerald-800/70 text-xs text-emerald-100">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400 shrink-0">{{ liveService.uploadingRecording() ? 'cloud_upload' : 'offline_pin' }}</mat-icon>
              <span>{{ recordingNotice() }}</span>
              @if (liveService.uploadRecordingNotice()) {
                <span class="px-2 py-0.5 rounded bg-slate-950/80 border border-emerald-700/60 text-emerald-200 text-[11px]">
                  {{ liveService.uploadRecordingNotice() }}
                </span>
              }
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              @if (lastSavedOffline(); as saved) {
                @if (isModerator() && !liveService.uploadingRecording()) {
                  <button
                    type="button"
                    (click)="uploadOfflineMetaToCloud(saved)"
                    class="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                  >
                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">cloud_upload</mat-icon>
                    <span>Upload to Student Vault</span>
                  </button>
                }
                <button
                  type="button"
                  (click)="offlineService.downloadToPhone(saved)"
                  class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">download</mat-icon>
                  <span>Save File ({{ saved.fileExt.toUpperCase() }})</span>
                </button>
                @if (offlineService.canUseNativeShare()) {
                  <button
                    type="button"
                    (click)="offlineService.shareToPhone(saved)"
                    class="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                  >
                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">ios_share</mat-icon>
                    <span>Share / Phone Gallery</span>
                  </button>
                }
                <button
                  type="button"
                  (click)="showOfflineVault.set(true)"
                  class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold cursor-pointer"
                >
                  Open Offline Library
                </button>
              }
              <button type="button" (click)="recordingNotice.set(''); lastSavedOffline.set(null); liveService.uploadRecordingNotice.set('')" class="text-emerald-300 hover:text-white cursor-pointer">Dismiss</button>
            </div>
          </div>
        }

        @if (showPollLauncher() && isModerator() && !liveService.isStealthObserver()) {
          <div class="px-4 sm:px-5 py-3 bg-slate-900 border-b border-indigo-700/60 text-xs space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <strong class="text-white">Launch Live Classroom Poll (Students See Instantly)</strong>
              <button type="button" (click)="showPollLauncher.set(false)" class="text-slate-400 hover:text-white cursor-pointer">Close</button>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" (click)="launchUnderstandingPoll()" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer">
                Quick Check: Samajh Aa Gaya? (Yes / Repeat / Doubt)
              </button>
              <button type="button" (click)="launchMcqPoll()" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer">
                Quick MCQ Check (Option A / B / C / D)
              </button>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                [value]="customPollQuestion()"
                (input)="onCustomPollInput($event)"
                placeholder="Or type custom question (Yes / No)..."
                class="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
              <button
                type="button"
                (click)="launchCustomYesNoPoll()"
                [disabled]="!customPollQuestion().trim()"
                class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-semibold cursor-pointer"
              >
                Send Poll
              </button>
            </div>
          </div>
        }

        @if (liveService.activePoll(); as poll) {
          <div class="px-4 sm:px-5 py-3 bg-indigo-950/60 border-b border-indigo-700/60 text-xs space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <mat-icon class="!w-4 !h-4 !text-[16px] text-indigo-300">poll</mat-icon>
                <strong class="text-white">Live Poll: {{ poll.question }}</strong>
                <span class="text-indigo-300">({{ pollTotalVotes() }} vote{{ pollTotalVotes() === 1 ? '' : 's' }})</span>
              </div>
              @if (isModerator() && !liveService.isStealthObserver()) {
                <button type="button" (click)="liveService.closePoll()" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer">
                  Close Poll
                </button>
              }
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              @for (opt of poll.options; track opt.id) {
                <button
                  type="button"
                  (click)="liveService.votePoll(opt.id)"
                  [disabled]="liveService.isStealthObserver()"
                  class="px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50"
                  [class]="hasUserVotedOption(opt.voterIds) ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-950/90 border-slate-800 text-slate-200 hover:border-indigo-500'"
                >
                  <div class="flex items-center justify-between gap-2 font-semibold">
                    <span class="truncate">{{ opt.label }}</span>
                    <span>{{ opt.voterIds.length }} ({{ getPollOptionPct(opt.voterIds.length) }}%)</span>
                  </div>
                </button>
              }
            </div>
          </div>
        }

        <!-- Main Studio Body -->
        <div class="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
          <!-- Primary Media / Whiteboard Viewport + Immediate Controls Dock -->
          <div class="lg:col-span-9 flex flex-col bg-slate-950">
            <div class="p-4 flex flex-col gap-3 flex-1">
              @if (stageTab() === 'video' && liveService.whiteboardStrokes().length > 0) {
                <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-100">
                  <div class="flex items-center gap-2">
                    <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
                    <span>Host has live notes on the Whiteboard ({{ liveService.whiteboardStrokes().length }} strokes).</span>
                  </div>
                  <button
                    type="button"
                    (click)="setWhiteboardTab(true)"
                    class="px-3 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer"
                  >
                    Open Live Whiteboard
                  </button>
                </div>
              }

              @if (stageTab() === 'video') {
                <div #stageVideoGrid class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 flex-1 auto-rows-fr">
                  <!-- Local Tile (Hidden if Stealth Observer) -->
                  @if (!liveService.isStealthObserver()) {
                    <div class="relative rounded-xl bg-slate-900 border border-slate-800 overflow-hidden min-h-[210px] flex items-center justify-center">
                      @if (liveService.screenStream() || (liveService.localStream() && liveService.videoEnabled())) {
                        <video
                          [scsMediaStream]="liveService.screenStream() || liveService.localStream()"
                          [muted]="true"
                          playsinline
                          autoplay
                          class="w-full h-full object-cover"
                          [class]="liveService.screenSharing() || liveService.cameraFacing() === 'environment' ? '' : '-scale-x-100'"
                        ></video>
                      } @else {
                        <div class="flex flex-col items-center gap-2.5 text-slate-400 p-4 text-center">
                          <div class="w-14 h-14 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-semibold text-white">
                            {{ getInitials(context()?.userName || context()?.role || 'You') }}
                          </div>
                          <span class="text-xs text-slate-300">
                            {{ liveService.canPublish() ? 'Camera Off — tap Start Video below to open camera' : 'Student View-Only Camera (locked by host)' }}
                          </span>
                          @if (liveService.canPublish()) {
                            <button
                              type="button"
                              (click)="liveService.toggleVideo()"
                              class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <mat-icon class="!w-4 !h-4 !text-[16px]">videocam</mat-icon>
                              <span>Open My Camera</span>
                            </button>
                          }
                        </div>
                      }
                      <div class="absolute inset-x-0 bottom-0 px-3 py-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between text-xs">
                        <span class="font-medium text-white truncate">
                          {{ context()?.userName || 'You' }} (You · {{ context()?.role | titlecase }})
                        </span>
                        <div class="flex items-center gap-1.5 shrink-0">
                          @if (liveService.handRaised()) {
                            <mat-icon class="!w-4 !h-4 !text-[16px] text-amber-400">front_hand</mat-icon>
                          }
                          <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="liveService.audioEnabled() ? 'text-emerald-400' : 'text-rose-400'">
                            {{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}
                          </mat-icon>
                        </div>
                      </div>
                    </div>
                  }

                  <!-- Remote Participant Tiles -->
                  @for (peer of remoteVisiblePeers(); track peer.peerId) {
                    <div class="relative rounded-xl bg-slate-900 border border-slate-800 overflow-hidden min-h-[210px] flex items-center justify-center">
                      @if (remoteStreams()[peer.peerId]; as rStream) {
                        <video
                          [scsMediaStream]="rStream"
                          playsinline
                          autoplay
                          class="w-full h-full object-cover"
                        ></video>
                      } @else {
                        <div class="flex flex-col items-center gap-2 text-slate-400 p-4 text-center">
                          <div class="w-14 h-14 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-semibold text-white">
                            {{ getInitials(peer.userName) }}
                          </div>
                          <span class="text-xs text-slate-300 capitalize">
                            {{ peer.role }} {{ peer.videoEnabled ? '· Connecting video...' : '· Connected (Camera Off)' }}
                          </span>
                        </div>
                      }

                      <div class="absolute inset-x-0 bottom-0 px-3 py-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between text-xs">
                        <span class="font-medium text-white truncate">{{ peer.userName }} · {{ peer.role | titlecase }}</span>
                        <div class="flex items-center gap-1.5 shrink-0">
                          @if (peer.handRaised) {
                            <mat-icon class="!w-4 !h-4 !text-[16px] text-amber-400">front_hand</mat-icon>
                          }
                          <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="peer.audioEnabled ? 'text-emerald-400' : 'text-slate-400'">
                            {{ peer.audioEnabled ? 'mic' : 'mic_off' }}
                          </mat-icon>
                        </div>
                      </div>
                    </div>
                  }

                  @if (remoteVisiblePeers().length === 0 && !liveService.isStealthObserver()) {
                    <div class="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-5 flex flex-col items-center justify-center text-center gap-2.5 min-h-[210px]">
                      <mat-icon class="!w-8 !h-8 !text-[32px] text-slate-500">groups</mat-icon>
                      <div class="text-xs font-semibold text-slate-200">Abhi class mein koi doosra student/peer join nahi hua</div>
                      <p class="text-[11px] text-slate-400 max-w-xs leading-relaxed">
                        Akelay test karne ke liye <b>Test 2-Way Class</b> dabayein ya <b>Copy Invite Link</b> doosre mobile/tab par kholein — har join karne wale ki tile yahin grid mein dikhegi.
                      </p>
                      <div class="flex flex-wrap justify-center gap-2">
                        @if (isModerator()) {
                          <button
                            type="button"
                            (click)="toggleStudentMirror(active)"
                            class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            Test 2-Way Class
                          </button>
                        }
                        <button
                          type="button"
                          (click)="copyStudentInviteLink(active)"
                          class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          {{ inviteCopied() ? 'Invite Link Copied!' : 'Copy Student Link' }}
                        </button>
                      </div>
                    </div>
                  }

                  @if (remoteVisiblePeers().length === 0 && liveService.isStealthObserver()) {
                    <div class="col-span-full flex flex-col items-center justify-center py-14 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
                      <mat-icon class="!w-10 !h-10 !text-[40px] text-slate-600 mb-2">sensors</mat-icon>
                      <p class="text-sm font-medium text-slate-300">Waiting for Host or Students to enter the room</p>
                      <p class="text-xs text-slate-500 mt-1">Live feeds appear here automatically without alerting participants.</p>
                    </div>
                  }
                </div>
              } @else {
                <!-- Interactive Shared Whiteboard -->
                <div class="flex flex-col gap-2.5 flex-1">
                  <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-medium text-slate-100">
                        {{ canDrawWhiteboard() ? 'Host Interactive Whiteboard' : 'Student View-Only Whiteboard' }}
                      </span>
                      <span aria-hidden="true" class="text-slate-600">·</span>
                      <span class="text-slate-400">
                        {{ canDrawWhiteboard()
                          ? 'Draw live with touch or mouse — broadcasts immediately to all students'
                          : 'Watch teacher writing in real time (only Teacher/Host can draw)' }}
                      </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        (click)="downloadWhiteboardPng()"
                        class="flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-medium whitespace-nowrap cursor-pointer"
                      >
                        <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">download</mat-icon>
                        <span>Save Notes (PNG)</span>
                      </button>
                      @if (canDrawWhiteboard()) {
                        @for (c of paletteColors; track c) {
                          <button
                            type="button"
                            (click)="penColor.set(c)"
                            class="w-5 h-5 rounded-full border transition-transform cursor-pointer"
                            [style.backgroundColor]="c"
                            [class]="penColor() === c ? 'border-white scale-110' : 'border-slate-700'"
                            [attr.aria-label]="'Color ' + c"
                          ></button>
                        }
                        <button
                          type="button"
                          (click)="clearBoard()"
                          class="flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium whitespace-nowrap cursor-pointer"
                        >
                          <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">delete_sweep</mat-icon>
                          <span>Clear</span>
                        </button>
                      }
                    </div>
                  </div>
                  <div class="relative flex-1 min-h-[320px] sm:min-h-[360px] rounded-xl overflow-hidden border border-slate-800 bg-white">
                    <canvas
                      #wbCanvas
                      width="960"
                      height="520"
                      class="w-full h-full touch-none"
                      [class]="canDrawWhiteboard() ? 'cursor-crosshair' : 'cursor-default'"
                      (pointerdown)="onBoardPointerDown($event)"
                      (pointermove)="onBoardPointerMove($event)"
                      (pointerup)="onBoardPointerUp()"
                      (pointerleave)="onBoardPointerUp()"
                    ></canvas>
                  </div>
                </div>
              }
            </div>

            <!-- Studio Action Dock (Placed directly under Media/Whiteboard so always visible on Mobile & Desktop) -->
            <footer class="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 bg-slate-900 border-t border-slate-800">
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  (click)="liveService.toggleAudio()"
                  [disabled]="liveService.isStealthObserver()"
                  class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
                  [class]="liveService.audioEnabled() ? 'bg-slate-800 border-slate-700 text-white' : 'bg-rose-950/70 border-rose-800 text-rose-200'"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">{{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}</mat-icon>
                  <span>{{ liveService.audioEnabled() ? 'Mute Mic' : 'Unmute Mic' }}</span>
                </button>

                <button
                  type="button"
                  (click)="liveService.toggleVideo()"
                  [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
                  class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
                  [class]="liveService.videoEnabled() ? 'bg-slate-800 border-slate-700 text-white' : 'bg-rose-950/70 border-rose-800 text-rose-200'"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">{{ liveService.videoEnabled() ? 'videocam' : 'videocam_off' }}</mat-icon>
                  <span>{{ liveService.videoEnabled() ? 'Stop Video' : 'Start Video' }}</span>
                </button>

                @if (liveService.videoEnabled() && !liveService.isStealthObserver()) {
                  <button
                    type="button"
                    (click)="liveService.switchCamera()"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border bg-slate-800 border-slate-700 text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">cameraswitch</mat-icon>
                    <span>Flip Cam</span>
                  </button>
                }

                <button
                  type="button"
                  (click)="liveService.toggleScreenShare()"
                  [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
                  class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
                  [class]="liveService.screenSharing() ? 'bg-emerald-700 border-emerald-600 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:text-white'"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">present_to_all</mat-icon>
                  <span>{{ liveService.screenSharing() ? 'Stop Share' : 'Share Screen' }}</span>
                </button>

                @if (!liveService.isStealthObserver()) {
                  <button
                    type="button"
                    (click)="liveService.toggleHandRaise()"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    [class]="liveService.handRaised() ? 'bg-amber-600 border-amber-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:text-white'"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">front_hand</mat-icon>
                    <span>{{ liveService.handRaised() ? 'Lower Hand' : 'Raise Hand' }}</span>
                  </button>

                  <button
                    type="button"
                    (click)="toggleClassRecording(active)"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    [class]="isRecording() ? 'bg-rose-600 border-rose-500 text-white animate-pulse' : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200 hover:text-white'"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">{{ isRecording() ? 'stop_circle' : 'fiber_manual_record' }}</mat-icon>
                    <span>{{ isRecording() ? 'Stop & Save (' + recordingElapsedFormatted() + ')' : 'Record Offline' }}</span>
                  </button>

                  <button
                    type="button"
                    (click)="showOfflineVault.set(!showOfflineVault())"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    [class]="showOfflineVault() ? 'bg-emerald-700 border-emerald-500 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200 hover:text-white'"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">offline_pin</mat-icon>
                    <span>Saved Offline ({{ offlineService.recordings().length }})</span>
                  </button>
                }
              </div>

              @if (isModerator()) {
                <div class="flex flex-wrap items-center gap-2">
                  @if (!liveService.isStealthObserver()) {
                    <button
                      type="button"
                      (click)="showPollLauncher.set(!showPollLauncher())"
                      class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      [class]="showPollLauncher() ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'"
                    >
                      <mat-icon class="!w-4 !h-4 !text-[16px]">poll</mat-icon>
                      <span>Quick Poll</span>
                    </button>
                  }
                  <button
                    type="button"
                    (click)="toggleRoomLock(active)"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    [class]="active.isLocked ? 'bg-amber-600 border-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">{{ active.isLocked ? 'lock' : 'lock_open' }}</mat-icon>
                    <span>{{ active.isLocked ? 'Locked' : 'Lock' }}</span>
                  </button>
                  <button
                    type="button"
                    (click)="toggleRoomChat(active)"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    [class]="active.allowChat ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200' : 'bg-rose-950/70 border-rose-800 text-rose-200'"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">{{ active.allowChat ? 'speaker_notes' : 'speaker_notes_off' }}</mat-icon>
                    <span>{{ active.allowChat ? 'Chat On' : 'Chat Off' }}</span>
                  </button>
                  <button
                    type="button"
                    (click)="onMuteAllStudents()"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">volume_off</mat-icon>
                    <span>Mute All</span>
                  </button>
                  <button
                    type="button"
                    (click)="onCommitAttendance()"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">fact_check</mat-icon>
                    <span>Commit Attendance</span>
                  </button>
                  <button
                    type="button"
                    (click)="onEndRoomForAll()"
                    class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-700 hover:bg-rose-600 text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">power_settings_new</mat-icon>
                    <span>End Room</span>
                  </button>
                </div>
              }
            </footer>
          </div>

          <!-- Side Rail: Participants & Live Chat -->
          <aside class="lg:col-span-3 flex flex-col bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800">
            <div class="flex items-center gap-1 p-2 border-b border-slate-800">
              <button
                type="button"
                (click)="sideTab.set('participants')"
                class="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                [class]="sideTab() === 'participants' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">group</mat-icon>
                <span>Participants ({{ liveService.roster().length }})</span>
              </button>
              <button
                type="button"
                (click)="sideTab.set('chat')"
                class="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                [class]="sideTab() === 'chat' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">chat</mat-icon>
                <span>Chat ({{ liveService.chatMessages().length }})</span>
              </button>
            </div>

            @if (sideTab() === 'participants') {
              <div class="flex-1 overflow-y-auto p-3 space-y-2 max-h-[360px]">
                @for (p of liveService.roster(); track p.peerId) {
                  <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800/80 text-xs">
                    <div class="min-w-0">
                      <div class="font-medium text-slate-100 truncate">
                        {{ p.userName }}
                        @if (p.peerId === liveService.selfPeerId()) {
                          <span class="text-slate-400">(You)</span>
                        }
                      </div>
                      <div class="text-[11px] text-slate-400 capitalize">
                        {{ p.role }}
                        @if (p.handRaised) {
                          <span class="text-amber-400"> · Hand Raised</span>
                        }
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      @if (isModerator() && p.peerId !== liveService.selfPeerId()) {
                        <button
                          type="button"
                          (click)="liveService.issueHostWsControl('mute_peer', p.peerId)"
                          title="Mute participant"
                          class="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-amber-300 cursor-pointer"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]">mic_off</mat-icon>
                        </button>
                        <button
                          type="button"
                          (click)="liveService.issueHostWsControl('kick_peer', p.peerId)"
                          title="Remove from room"
                          class="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]">person_remove</mat-icon>
                        </button>
                      }
                    </div>
                  </div>
                } @empty {
                  <div class="text-xs text-slate-500 text-center py-8">No visible participants connected yet.</div>
                }
              </div>
            } @else {
              <div class="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[320px]">
                @for (msg of liveService.chatMessages(); track msg.id) {
                  <div class="rounded-lg bg-slate-950/80 border border-slate-800/80 px-3 py-2 text-xs">
                    <div class="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-0.5">
                      <span class="font-semibold text-slate-200">{{ msg.senderName }} · {{ msg.senderRole | titlecase }}</span>
                    </div>
                    <p class="text-slate-200 leading-relaxed break-words">{{ msg.message }}</p>
                  </div>
                } @empty {
                  <div class="text-xs text-slate-500 text-center py-8">Classroom chat messages will appear here.</div>
                }
              </div>

              <div class="p-3 border-t border-slate-800 flex items-center gap-2">
                <input
                  type="text"
                  [value]="chatDraft()"
                  (input)="onChatInput($event)"
                  (keydown.enter)="submitChat()"
                  [disabled]="liveService.isStealthObserver() || !active.allowChat"
                  placeholder="{{ liveService.isStealthObserver() ? 'Read-only in Silent Observe' : 'Send class message...' }}"
                  class="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                />
                <button
                  type="button"
                  (click)="submitChat()"
                  [disabled]="liveService.isStealthObserver() || !active.allowChat || !chatDraft().trim()"
                  class="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 transition-colors cursor-pointer"
                  aria-label="Send message"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">send</mat-icon>
                </button>
              </div>
            }
          </aside>
        </div>

        <!-- In-Stage Offline Saved Library (Local Phone / Browser Storage — Zero Online Storage Used) -->
        @if (showOfflineVault()) {
          <div class="p-4 bg-slate-100 text-slate-900 border-t border-slate-800">
            <div class="flex items-center justify-between gap-2 mb-3">
              <span class="text-xs font-black text-slate-700 uppercase tracking-wider">Saved Offline on Your Phone / Device</span>
              <button type="button" (click)="showOfflineVault.set(false)" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer">
                Hide Library
              </button>
            </div>
            <app-offline-recordings-vault [showQualityControls]="false" />
          </div>
        }

        <!-- REAL 2-Way Live Student Split-Test Panel (Real WebSocket + WebRTC Peer on same page) -->
        @if (studentMirrorOpen()) {
          <div class="border-t-2 border-emerald-500/50 bg-slate-900/95 p-4 sm:p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-xs">
                <span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold uppercase text-[10px]">
                  Live Student Screen (Real 2nd WebSocket Peer)
                </span>
                <span class="text-slate-200 font-semibold">Ayesha Khan · Student View</span>
              </div>
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  (click)="mirrorService.toggleHandRaise()"
                  class="px-2.5 py-1 rounded-lg border font-semibold cursor-pointer inline-flex items-center gap-1"
                  [class]="mirrorService.handRaised() ? 'bg-amber-600 border-amber-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-200'"
                >
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">front_hand</mat-icon>
                  <span>{{ mirrorService.handRaised() ? 'Student Lower Hand' : 'Student Raise Hand' }}</span>
                </button>
                <button
                  type="button"
                  (click)="sendMirrorTestChat()"
                  class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
                >
                  Send Student Question
                </button>
                <button
                  type="button"
                  (click)="closeStudentMirror()"
                  class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Leave Test Student
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <!-- What Student Sees: Teacher's Real WebRTC Stream -->
              <div class="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden min-h-[190px] flex flex-col">
                <div class="px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                  <span>What Student Sees: Teacher Video / Screen</span>
                  <span class="text-emerald-400">{{ mirrorHostStream() ? 'WebRTC Live Stream' : 'Waiting for Host Camera' }}</span>
                </div>
                <div class="relative flex-1 flex items-center justify-center min-h-[160px]">
                  @if (mirrorHostStream(); as hStream) {
                    <video
                      [scsMediaStream]="hStream"
                      [muted]="true"
                      playsinline
                      autoplay
                      class="w-full h-full max-h-[240px] object-cover"
                    ></video>
                  } @else {
                    <div class="p-4 text-center text-xs text-slate-400 space-y-1">
                      <mat-icon class="!w-7 !h-7 !text-[28px] text-slate-600">cast_for_education</mat-icon>
                      <div>Open <b>Start Video</b> or <b>Share Screen</b> above to see Teacher's live stream appear here for Students.</div>
                    </div>
                  }
                </div>
              </div>

              <!-- What Student Sees: View-Only Whiteboard Synced Over WebSocket -->
              <div class="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden min-h-[190px] flex flex-col">
                <div class="px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                  <span>What Student Sees: View-Only Whiteboard</span>
                  <span class="text-amber-300">{{ mirrorService.whiteboardStrokes().length }} strokes synced</span>
                </div>
                <div class="relative flex-1 bg-white flex items-center justify-center min-h-[160px]">
                  <canvas #mirrorWbCanvas width="960" height="520" class="w-full h-full max-h-[240px] object-contain"></canvas>
                </div>
              </div>
            </div>
          </div>
        }
      </section>
    }
  `
})
export class SchoolLiveStageComponent implements AfterViewInit, OnDestroy {
  readonly liveService = inject(SchoolLiveRoomService);
  readonly offlineService = inject(OfflineLiveRecordingsService);
  readonly mirrorService = new SchoolLiveRoomService();

  readonly context = input<LiveRequestContext | null>(null);
  readonly switchToVisible = output<LiveRoomRecord>();
  readonly attendanceCommitted = output<{ roomId: string; committedCount: number }>();
  readonly recordingArchived = output<void>();
  readonly roomClosed = output<void>();

  @ViewChild('wbCanvas') wbCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('mirrorWbCanvas') mirrorWbCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('stageVideoGrid') stageVideoGridRef?: ElementRef<HTMLElement>;

  readonly stageTab = signal<'video' | 'whiteboard'>('video');
  readonly sideTab = signal<'participants' | 'chat'>('participants');
  readonly showGuide = signal<boolean>(false);
  readonly showPollLauncher = signal<boolean>(false);
  readonly showOfflineVault = signal<boolean>(false);
  readonly customPollQuestion = signal<string>('');
  readonly isRecording = signal<boolean>(false);
  readonly recordingSeconds = signal<number>(0);
  readonly recordingNotice = signal<string>('');
  readonly autoUploadRecording = signal<boolean>(true);
  readonly lastSavedOffline = signal<OfflineLiveRecordingMeta | null>(null);
  readonly inviteCopied = signal<boolean>(false);
  readonly studentMirrorOpen = signal<boolean>(false);
  readonly chatDraft = signal<string>('');
  readonly penColor = signal<string>('#0f172a');
  readonly elapsedSeconds = signal<number>(0);
  readonly paletteColors = ['#0f172a', '#2563eb', '#059669', '#dc2626', '#d97706'];
  readonly qualityOptions = LIVE_QUALITY_OPTIONS;

  readonly recordingElapsedFormatted = computed<string>(() =>
    this.offlineService.formatDuration(this.recordingSeconds())
  );

  readonly pollTotalVotes = computed<number>(() => {
    const poll = this.liveService.activePoll();
    if (!poll) return 0;
    return poll.options.reduce((sum, opt) => sum + (opt.voterIds?.length || 0), 0);
  });

  readonly room = this.liveService.activeRoom;
  readonly remoteStreams = this.liveService.remoteStreams;

  readonly remoteVisiblePeers = computed<LivePeerInfo[]>(() => {
    const selfId = this.liveService.selfPeerId();
    return this.liveService.roster().filter((p) => p.peerId !== selfId);
  });

  readonly mirrorHostStream = computed<MediaStream | null>(() => {
    const map = this.mirrorService.remoteStreams();
    const hostPeer = this.mirrorService.roster().find((p) => p.peerId !== this.mirrorService.selfPeerId());
    if (hostPeer && map[hostPeer.peerId]) return map[hostPeer.peerId];
    const firstKey = Object.keys(map)[0];
    return firstKey ? map[firstKey] : null;
  });

  readonly isModerator = computed<boolean>(() => {
    const role = String(this.context()?.role || '').toLowerCase();
    return ['owner', 'super_admin', 'client_admin', 'admin', 'principal', 'teacher'].includes(role);
  });

  readonly canDrawWhiteboard = computed<boolean>(() => {
    return this.isModerator() && !this.liveService.isStealthObserver();
  });

  readonly roleCapabilitySummary = computed<string>(() => {
    const role = String(this.context()?.role || 'viewer').toLowerCase();
    if (this.liveService.isStealthObserver()) {
      return 'Silent Audit mode: hidden from students/participants, audio & chat locked read-only.';
    }
    if (role === 'teacher') {
      return 'Host Teacher: Share camera/screen, draw live on Whiteboard, mute students & commit attendance.';
    }
    if (role === 'student') {
      return 'Student: Watch teacher video/screen & live view-only Whiteboard, raise hand & chat.';
    }
    if (role === 'parent') {
      return 'Parent: Join Townhall/PTM discussions with audio/chat when enabled by host.';
    }
    if (role === 'principal') {
      return 'Principal: Supervise class live, draw on board, moderate peers or assign substitute.';
    }
    return 'School Owner: Full host override, whiteboard broadcast, mute/kick, attendance & end room.';
  });

  readonly elapsedFormatted = computed<string>(() => {
    const total = this.elapsedSeconds();
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    const mStr = mins < 10 ? `0${mins}` : `${mins}`;
    const sStr = secs < 10 ? `0${secs}` : `${secs}`;
    return `${mStr}:${sStr}`;
  });

  private clockInterval: ReturnType<typeof setInterval> | null = null;
  private isDrawing = false;
  private currentStrokePoints: [number, number][] = [];
  private hasAutoOpenedBoard = false;
  private userPinnedVideo = false;
  private lastRoomId = '';
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingStartTime = 0;
  private recRenderInterval: ReturnType<typeof setInterval> | null = null;
  private recCanvasStream: MediaStream | null = null;
  private recAudioCtx: AudioContext | null = null;
  private recActiveMime = 'video/webm';
  private recActiveExt = 'webm';

  constructor() {
    this.clockInterval = setInterval(() => {
      if (this.liveService.activeRoom()) {
        this.elapsedSeconds.update((v) => v + 1);
      }
    }, 1000);

    effect(() => {
      const activeId = this.liveService.activeRoom()?.id || '';
      if (activeId !== this.lastRoomId) {
        this.lastRoomId = activeId;
        this.hasAutoOpenedBoard = false;
        this.userPinnedVideo = false;
        this.stageTab.set('video');
        if (this.studentMirrorOpen()) {
          this.closeStudentMirror();
        }
      }
    });

    effect(() => {
      const strokes = this.liveService.whiteboardStrokes();
      if (strokes.length === 0) {
        this.hasAutoOpenedBoard = false;
      } else if (
        (!this.canDrawWhiteboard() || this.liveService.isStealthObserver()) &&
        !this.hasAutoOpenedBoard &&
        !this.userPinnedVideo &&
        this.stageTab() === 'video'
      ) {
        this.hasAutoOpenedBoard = true;
        this.stageTab.set('whiteboard');
      }

      if (this.stageTab() === 'whiteboard') {
        queueMicrotask(() => this.redrawWhiteboard(strokes, this.wbCanvasRef?.nativeElement));
      }
    });

    effect(() => {
      const mirrorStrokes = this.mirrorService.whiteboardStrokes();
      if (this.studentMirrorOpen()) {
        queueMicrotask(() => this.redrawWhiteboard(mirrorStrokes, this.mirrorWbCanvasRef?.nativeElement));
      }
    });
  }

  ngAfterViewInit(): void {
    if (this.stageTab() === 'whiteboard') {
      this.redrawWhiteboard(this.liveService.whiteboardStrokes(), this.wbCanvasRef?.nativeElement);
    }
  }

  ngOnDestroy(): void {
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try { this.mediaRecorder.stop(); } catch {}
    }
    this.cleanupRecordingResources();
    this.mirrorService.leaveRoom();
  }

  setVideoTab(): void {
    this.userPinnedVideo = true;
    this.stageTab.set('video');
  }

  setWhiteboardTab(manual = false): void {
    if (manual) {
      this.userPinnedVideo = false;
    }
    this.hasAutoOpenedBoard = true;
    this.stageTab.set('whiteboard');
    setTimeout(() => this.redrawWhiteboard(this.liveService.whiteboardStrokes(), this.wbCanvasRef?.nativeElement), 20);
  }

  copyStudentInviteLink(active: LiveRoomRecord): void {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/dashboard?tab=live_classes&liveRoom=${encodeURIComponent(active.id)}&liveRole=student`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).catch(() => {});
    }
    this.inviteCopied.set(true);
    setTimeout(() => this.inviteCopied.set(false), 2500);
  }

  async toggleStudentMirror(active: LiveRoomRecord): Promise<void> {
    if (this.studentMirrorOpen()) {
      this.closeStudentMirror();
      return;
    }
    const base = this.context();
    const studentCtx: LiveRequestContext = {
      tenantId: base?.tenantId || 'tenant-root-platform',
      role: 'student',
      userId: 'ST-LIVE-TEST',
      userName: 'Ayesha Khan (Test Student)',
      branchId: base?.branchId,
      wingId: base?.wingId,
      studentGrade: active.targetGrade || 'Class 10'
    };
    this.studentMirrorOpen.set(true);
    await this.mirrorService.joinRoom(studentCtx, active.id, 'visible', { skipLocalMedia: true });
    setTimeout(() => this.redrawWhiteboard(this.mirrorService.whiteboardStrokes(), this.mirrorWbCanvasRef?.nativeElement), 50);
  }

  closeStudentMirror(): void {
    this.mirrorService.leaveRoom();
    this.studentMirrorOpen.set(false);
  }

  sendMirrorTestChat(): void {
    this.mirrorService.sendChatMessage('Assalam-o-Alaikum Teacher, Whiteboard aur Voice clear aa rahi hai!');
  }

  getInitials(name: string): string {
    const parts = String(name || 'U').trim().split(' ').filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  onChatInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    this.chatDraft.set(target?.value || '');
  }

  submitChat(): void {
    const text = this.chatDraft().trim();
    if (!text) return;
    this.liveService.sendChatMessage(text);
    this.chatDraft.set('');
  }

  requestVisibleCoHost(): void {
    const active = this.room();
    if (active) {
      this.switchToVisible.emit(active);
    }
  }

  onCustomPollInput(evt: Event): void {
    const input = evt.target as HTMLInputElement | null;
    this.customPollQuestion.set(input?.value || '');
  }

  launchUnderstandingPoll(): void {
    this.liveService.launchPoll('Topic Samajh Aa Gaya?', ['Yes, Clear Hai', 'Thora Repeat Karein', 'Sawal Puchna Hai']);
    this.showPollLauncher.set(false);
  }

  launchMcqPoll(): void {
    this.liveService.launchPoll('Quick MCQ Check — Sahi Option Chunein', ['Option A', 'Option B', 'Option C', 'Option D']);
    this.showPollLauncher.set(false);
  }

  launchCustomYesNoPoll(): void {
    const q = this.customPollQuestion().trim();
    if (!q) return;
    this.liveService.launchPoll(q, ['Yes', 'No']);
    this.customPollQuestion.set('');
    this.showPollLauncher.set(false);
  }

  hasUserVotedOption(voterIds: string[]): boolean {
    const uid = String(this.context()?.userId || this.liveService.selfPeerId() || '');
    return voterIds.includes(uid);
  }

  getPollOptionPct(count: number): number {
    const total = this.pollTotalVotes();
    if (!total) return 0;
    return Math.round((count / total) * 100);
  }

  downloadWhiteboardPng(): void {
    const canvas = this.wbCanvasRef?.nativeElement;
    if (!canvas || typeof document === 'undefined') return;
    const active = this.room();
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `whiteboard-${active?.roomCode || 'notes'}.png`;
    link.click();
  }

  async toggleRoomLock(active: LiveRoomRecord): Promise<void> {
    const ctx = this.context();
    if (!ctx) return;
    const action = active.isLocked ? 'unlock' : 'lock';
    const res = await this.liveService.sendRoomControl(ctx, active.id, action);
    if (res.ok) {
      this.liveService.syncRoomFlags({ isLocked: !active.isLocked });
    }
  }

  async toggleRoomChat(active: LiveRoomRecord): Promise<void> {
    const ctx = this.context();
    if (!ctx) return;
    const res = await this.liveService.sendRoomControl(ctx, active.id, 'toggle_chat');
    if (res.ok) {
      this.liveService.syncRoomFlags({ allowChat: !active.allowChat });
    }
  }

  onStreamQualityChange(evt: Event): void {
    const sel = evt.target as HTMLSelectElement | null;
    const preset = (sel?.value || 'auto') as LiveQualityPreset;
    void this.liveService.setStreamQuality(preset);
  }

  onDownloadQualityChange(evt: Event): void {
    const sel = evt.target as HTMLSelectElement | null;
    const preset = (sel?.value || 'auto') as LiveQualityPreset;
    this.liveService.setDownloadQuality(preset);
  }

  toggleClassRecording(active: LiveRoomRecord): void {
    if (this.isRecording()) {
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        try { this.mediaRecorder.stop(); } catch {}
      }
      this.isRecording.set(false);
      return;
    }

    if (typeof MediaRecorder === 'undefined' || typeof document === 'undefined') {
      this.recordingNotice.set('Offline MediaRecorder is not supported in this browser.');
      return;
    }

    const picked = this.pickSupportedRecordingFormat();
    this.recActiveMime = picked.mimeType;
    this.recActiveExt = picked.ext;

    // Resolve user-chosen recording/download resolution (Auto / 360p / 480p / 720p HD / 1080p FHD / 2K / 4K)
    const dlSpec = this.liveService.effectiveDownloadSpec();
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = dlSpec.width;
    compositeCanvas.height = dlSpec.height;
    const compCtx = compositeCanvas.getContext('2d');
    if (compCtx) {
      compCtx.imageSmoothingEnabled = true;
      compCtx.imageSmoothingQuality = 'high';
    }
    const headerH = Math.max(36, Math.round(dlSpec.height * 0.06));
    const headerFontPx = Math.max(13, Math.round(headerH * 0.4));

    const drawComposite = () => {
      if (!compCtx) return;
      compCtx.fillStyle = '#0f172a';
      compCtx.fillRect(0, 0, compositeCanvas.width, compositeCanvas.height);

      // 1. Capture crisp vector Whiteboard when active (scales cleanly to 1080p / 2K / 4K)
      if (this.stageTab() === 'whiteboard') {
        const areaH = compositeCanvas.height - headerH;
        compCtx.fillStyle = '#ffffff';
        compCtx.fillRect(0, headerH, compositeCanvas.width, areaH);
        const wbNative = this.wbCanvasRef?.nativeElement;
        const baseW = wbNative?.width || 960;
        const baseH = wbNative?.height || 520;
        const scaleX = compositeCanvas.width / baseW;
        const scaleY = areaH / baseH;
        for (const stroke of this.liveService.whiteboardStrokes()) {
          if (!stroke.points?.length) continue;
          compCtx.beginPath();
          compCtx.strokeStyle = stroke.color || '#0f172a';
          compCtx.lineWidth = (stroke.width || 3) * Math.min(scaleX, scaleY);
          compCtx.lineCap = 'round';
          compCtx.lineJoin = 'round';
          compCtx.moveTo(stroke.points[0][0] * scaleX, headerH + stroke.points[0][1] * scaleY);
          for (let i = 1; i < stroke.points.length; i++) {
            compCtx.lineTo(stroke.points[i][0] * scaleX, headerH + stroke.points[i][1] * scaleY);
          }
          compCtx.stroke();
        }
      } else {
        // 2. Capture active stage <video> tiles at full chosen resolution
        const gridEl = this.stageVideoGridRef?.nativeElement;
        const videoEls = gridEl
          ? Array.from(gridEl.querySelectorAll('video')).filter((v) => v.readyState >= 2 && v.videoWidth > 0)
          : [];
        const areaH = compositeCanvas.height - headerH;

        if (videoEls.length === 1) {
          compCtx.drawImage(videoEls[0], 0, headerH, compositeCanvas.width, areaH);
        } else if (videoEls.length > 1) {
          const cols = Math.min(2, videoEls.length);
          const rows = Math.ceil(Math.min(4, videoEls.length) / cols);
          const cellW = compositeCanvas.width / cols;
          const cellH = areaH / rows;
          videoEls.slice(0, 4).forEach((vid, idx) => {
            const x = (idx % cols) * cellW;
            const y = headerH + Math.floor(idx / cols) * cellH;
            compCtx.drawImage(vid, x, y, cellW, cellH);
          });
        } else {
          // Audio / Lecture Slate fallback scaled cleanly to chosen resolution
          compCtx.fillStyle = '#1e293b';
          compCtx.fillRect(
            Math.round(compositeCanvas.width * 0.04),
            headerH + Math.round(areaH * 0.08),
            Math.round(compositeCanvas.width * 0.92),
            Math.round(areaH * 0.84)
          );
          compCtx.fillStyle = '#f8fafc';
          compCtx.font = `bold ${Math.round(dlSpec.height * 0.048)}px sans-serif`;
          compCtx.textAlign = 'center';
          compCtx.fillText(active.title || 'Live Class Recording', compositeCanvas.width / 2, Math.round(dlSpec.height * 0.45));
          compCtx.fillStyle = '#94a3b8';
          compCtx.font = `${Math.round(dlSpec.height * 0.03)}px sans-serif`;
          compCtx.fillText(
            `${active.subject || 'Session'} · Host: ${active.hostName || 'Teacher'} (${dlSpec.shortLabel} Offline Audio + Notes)`,
            compositeCanvas.width / 2,
            Math.round(dlSpec.height * 0.54)
          );
          compCtx.textAlign = 'start';
        }
      }

      // Header strip overlay with class info + active quality badge
      compCtx.fillStyle = 'rgba(2, 6, 23, 0.9)';
      compCtx.fillRect(0, 0, compositeCanvas.width, headerH);
      compCtx.fillStyle = '#10b981';
      compCtx.beginPath();
      compCtx.arc(Math.round(headerH * 0.55), Math.round(headerH / 2), Math.max(5, Math.round(headerH * 0.16)), 0, Math.PI * 2);
      compCtx.fill();
      compCtx.fillStyle = '#ffffff';
      compCtx.font = `bold ${headerFontPx}px sans-serif`;
      compCtx.fillText(
        `${active.title} · ${active.subject || 'Class'} · ${dlSpec.shortLabel} · ${this.recordingElapsedFormatted()}`,
        Math.round(headerH * 0.95),
        Math.round(headerH * 0.65)
      );
    };

    drawComposite();
    const targetFps = Math.min(30, Math.max(15, dlSpec.fps));
    const canvasStream = compositeCanvas.captureStream ? compositeCanvas.captureStream(targetFps) : null;
    this.recCanvasStream = canvasStream;

    const mixedTracks: MediaStreamTrack[] = [];
    if (canvasStream) {
      mixedTracks.push(...canvasStream.getVideoTracks());
    }

    // Mix remote audio (Teacher/Host) + local mic audio into a single audio track
    const audioSources: MediaStream[] = [];
    for (const stream of Object.values(this.remoteStreams())) {
      if (stream && stream.getAudioTracks().length > 0) {
        audioSources.push(stream);
      }
    }
    const localAudioStream = this.liveService.screenStream() || this.liveService.localStream();
    if (localAudioStream && localAudioStream.getAudioTracks().length > 0) {
      audioSources.push(localAudioStream);
    }

    if (audioSources.length > 0 && typeof AudioContext !== 'undefined') {
      try {
        const audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        for (const srcStream of audioSources) {
          const srcNode = audioCtx.createMediaStreamSource(srcStream);
          srcNode.connect(dest);
        }
        this.recAudioCtx = audioCtx;
        mixedTracks.push(...dest.stream.getAudioTracks());
      } catch {
        // Fallback: attach first raw audio track if AudioContext is restricted
        mixedTracks.push(audioSources[0].getAudioTracks()[0]);
      }
    }

    if (mixedTracks.length === 0) {
      this.cleanupRecordingResources();
      this.recordingNotice.set('Could not initialize local capture tracks in this browser.');
      return;
    }

    const recStream = new MediaStream(mixedTracks);
    this.recordedChunks = [];
    this.recordingStartTime = Date.now();
    this.recordingSeconds.set(0);
    this.lastSavedOffline.set(null);

    this.recRenderInterval = setInterval(() => {
      drawComposite();
      this.recordingSeconds.set(Math.max(0, Math.floor((Date.now() - this.recordingStartTime) / 1000)));
    }, Math.max(33, Math.round(1000 / targetFps)));

    try {
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: dlSpec.maxBitrate,
        audioBitsPerSecond: 128_000
      };
      if (this.recActiveMime) {
        options.mimeType = this.recActiveMime;
      }
      const recorder = new MediaRecorder(recStream, options);
      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          this.recordedChunks.push(evt.data);
        }
      };
      recorder.onstop = () => {
        this.cleanupRecordingResources();
        const mime = this.recActiveMime || 'video/webm';
        const ext = this.recActiveExt || 'webm';
        const blob = new Blob(this.recordedChunks, { type: mime });
        const durationSeconds = Math.max(1, Math.round((Date.now() - this.recordingStartTime) / 1000));
        const ctx = this.context();
        const recTitle = `${active.title} (${new Date().toLocaleDateString()})`;

        // 1. Save locally inside browser/phone IndexedDB for instant offline playback
        void this.offlineService
          .saveRecording(
            {
              roomId: active.id,
              roomCode: active.roomCode || 'LIVE',
              title: recTitle,
              subject: active.subject || 'Live Lecture',
              grade: active.targetGrade || 'All',
              recordedBy: ctx?.userName || 'You',
              role: ctx?.role || 'viewer',
              mimeType: mime,
              fileExt: ext,
              qualityLabel: dlSpec.shortLabel,
              durationSeconds
            },
            blob
          )
          .then(async (savedMeta) => {
            if (savedMeta) {
              this.lastSavedOffline.set(savedMeta);
              this.recordingNotice.set(
                `Saved in ${dlSpec.shortLabel} (${this.offlineService.formatBytes(savedMeta.sizeBytes)}, .${ext})`
              );
            } else {
              const fallbackName = `${active.roomCode || 'lecture'}-${dlSpec.key}-${Date.now()}.${ext}`;
              this.offlineService.triggerBlobDownload(blob, fallbackName);
              this.recordingNotice.set(`Recording downloaded in ${dlSpec.shortLabel} (.${ext}) directly to your device.`);
            }

            // 2. Auto-upload recording to School Replay Vault if enabled by Owner Policy & user toggle
            if (ctx && this.isModerator() && this.autoUploadRecording()) {
              if (!this.liveService.autoUploadEnabled()) {
                this.liveService.uploadRecordingNotice.set('Saved locally on your device (Server auto-upload is paused by Owner storage policy).');
              } else {
                const upRes = await this.liveService.uploadRecordingBlob(
                  ctx,
                  {
                    roomId: active.id,
                    title: recTitle,
                    grade: active.targetGrade || '',
                    subject: active.subject || 'Live Lecture',
                    teacherName: ctx.userName || active.hostName || 'Teacher',
                    durationSeconds
                  },
                  blob
                );
                if (upRes.ok) {
                  this.recordingArchived.emit();
                }
              }
            }
          });
      };

      recorder.start(1000);
      this.mediaRecorder = recorder;
      this.isRecording.set(true);
      this.recordingNotice.set(`Recording at ${dlSpec.shortLabel} (${dlSpec.width}x${dlSpec.height}) — auto-syncs to Replay Vault on stop.`);
    } catch {
      this.cleanupRecordingResources();
      this.recordingNotice.set('Unable to start offline recording on this browser stream.');
    }
  }

  async uploadOfflineMetaToCloud(item: OfflineLiveRecordingMeta): Promise<void> {
    const ctx = this.context();
    if (!ctx || !item) return;
    const blob = await this.offlineService.getBlob(item.id);
    if (!blob) {
      this.liveService.uploadRecordingNotice.set('Local video blob not found on this device.');
      return;
    }
    const upRes = await this.liveService.uploadRecordingBlob(
      ctx,
      {
        roomId: item.roomId,
        title: item.title,
        grade: item.grade,
        subject: item.subject,
        teacherName: item.recordedBy || ctx.userName || 'Teacher',
        durationSeconds: item.durationSeconds
      },
      blob
    );
    if (upRes.ok) {
      this.recordingArchived.emit();
    }
  }

  private pickSupportedRecordingFormat(): { mimeType: string; ext: string } {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return { mimeType: '', ext: 'webm' };
    }
    const candidates: Array<{ mimeType: string; ext: string }> = [
      { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/mp4', ext: 'mp4' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mimeType: 'video/webm', ext: 'webm' }
    ];
    for (const c of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
      } catch {}
    }
    return { mimeType: '', ext: 'webm' };
  }

  private cleanupRecordingResources(): void {
    if (this.recRenderInterval) {
      clearInterval(this.recRenderInterval);
      this.recRenderInterval = null;
    }
    if (this.recCanvasStream) {
      for (const t of this.recCanvasStream.getTracks()) {
        try { t.stop(); } catch {}
      }
      this.recCanvasStream = null;
    }
    if (this.recAudioCtx) {
      try { void this.recAudioCtx.close(); } catch {}
      this.recAudioCtx = null;
    }
  }

  async onMuteAllStudents(): Promise<void> {
    const ctx = this.context();
    const active = this.room();
    if (!ctx || !active) return;
    this.liveService.issueHostWsControl('mute_all');
    await this.liveService.sendRoomControl(ctx, active.id, 'mute_all');
  }

  async onCommitAttendance(): Promise<void> {
    const ctx = this.context();
    const active = this.room();
    if (!ctx || !active) return;
    const res = await this.liveService.commitAttendance(ctx, active.id);
    if (res.ok) {
      this.attendanceCommitted.emit({ roomId: active.id, committedCount: Number(res.committedCount || 0) });
    }
  }

  async onEndRoomForAll(): Promise<void> {
    const ctx = this.context();
    const active = this.room();
    if (!ctx || !active) return;
    if (this.isRecording() && this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try { this.mediaRecorder.stop(); } catch {}
      this.isRecording.set(false);
    }
    this.closeStudentMirror();
    this.liveService.issueHostWsControl('end_room');
    await this.liveService.sendRoomControl(ctx, active.id, 'end_room');
    this.liveService.leaveRoom();
    this.roomClosed.emit();
  }

  leaveSession(): void {
    if (this.isRecording() && this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try { this.mediaRecorder.stop(); } catch {}
      this.isRecording.set(false);
    }
    this.closeStudentMirror();
    this.liveService.leaveRoom();
    this.elapsedSeconds.set(0);
    this.roomClosed.emit();
  }

  onBoardPointerDown(evt: PointerEvent): void {
    if (!this.canDrawWhiteboard()) return;
    const pt = this.getCanvasPoint(evt);
    if (!pt) return;
    this.isDrawing = true;
    this.currentStrokePoints = [pt];
  }

  onBoardPointerMove(evt: PointerEvent): void {
    if (!this.isDrawing || !this.canDrawWhiteboard()) return;
    const pt = this.getCanvasPoint(evt);
    if (!pt) return;
    this.currentStrokePoints.push(pt);
    const preview: LiveWhiteboardStroke = {
      id: 'preview',
      points: this.currentStrokePoints,
      color: this.penColor(),
      width: 3
    };
    this.redrawWhiteboard([...this.liveService.whiteboardStrokes(), preview], this.wbCanvasRef?.nativeElement);
  }

  onBoardPointerUp(): void {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    if (this.currentStrokePoints.length > 0) {
      const stroke: LiveWhiteboardStroke = {
        id: `WB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        points: [...this.currentStrokePoints],
        color: this.penColor(),
        width: 3,
        authorName: this.context()?.userName || 'Host'
      };
      this.liveService.pushWhiteboardStroke(stroke);
    }
    this.currentStrokePoints = [];
  }

  clearBoard(): void {
    if (!this.canDrawWhiteboard()) return;
    this.liveService.clearWhiteboard();
  }

  private getCanvasPoint(evt: PointerEvent): [number, number] | null {
    const canvas = this.wbCanvasRef?.nativeElement;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.round(((evt.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.round(((evt.clientY - rect.top) / rect.height) * canvas.height);
    return [x, y];
  }

  private redrawWhiteboard(strokes: LiveWhiteboardStroke[], canvas: HTMLCanvasElement | undefined): void {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const stroke of strokes) {
      if (!stroke.points?.length) continue;
      ctx.beginPath();
      ctx.strokeStyle = stroke.color || '#0f172a';
      ctx.lineWidth = stroke.width || 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.moveTo(stroke.points[0][0], stroke.points[0][1]);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i][0], stroke.points[i][1]);
      }
      ctx.stroke();
    }
  }
}
