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

@Directive({
  selector: 'audio[scsAudioStream]'
})
export class ScsAudioStreamDirective {
  private readonly el = inject(ElementRef<HTMLAudioElement>);

  @Input() set scsAudioStream(stream: MediaStream | null | undefined) {
    const audio = this.el.nativeElement;
    audio.autoplay = true;
    audio.muted = false;
    if (audio.srcObject !== (stream || null)) {
      audio.srcObject = stream || null;
      if (stream && stream.getAudioTracks().length > 0) {
        void audio.play().catch(() => {});
      }
    }
  }
}

@Component({
  selector: 'app-school-live-stage',
  imports: [CommonModule, MatIconModule, ScsMediaStreamDirective, ScsAudioStreamDirective, OfflineRecordingsVaultComponent],
  styleUrl: '../../school-dashboard/school-dashboard-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscapePressed()'
  },
  template: `
    @if (room(); as active) {
      <section
        #stageContainer
        aria-label="Live Classroom Stage"
        class="flex flex-col bg-[#0B0F17] text-slate-100 overflow-hidden select-none transition-all duration-200"
        [class]="isFullscreen()
          ? 'fixed inset-0 z-[120] w-screen h-[100dvh] rounded-none border-0'
          : 'relative w-full h-[500px] sm:h-[580px] rounded-2xl border border-slate-800 shadow-lg'"
      >
        <!-- ALWAYS-MOUNTED REMOTE AUDIO OUTPUT (Keeps voices live across Video, Board & Audio-Only modes) -->
        <div class="sr-only" aria-hidden="true">
          @for (entry of remoteStreamEntries(); track entry.peerId) {
            <audio [scsAudioStream]="entry.stream" autoplay playsinline></audio>
          }
        </div>
        <!-- CLEAN SINGLE-ROW CLASSROOM TOP BAR -->
        <header class="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-slate-900/95 backdrop-blur-md border-b border-white/10 min-w-0">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              (click)="toggleFullscreen()"
              [title]="isFullscreen() ? 'Minimize to Dashboard' : 'Open Full Screen Classroom'"
              [attr.aria-label]="isFullscreen() ? 'Minimize to Dashboard' : 'Open Full Screen Classroom'"
              class="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-100 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <mat-icon class="!w-5 !h-5 !text-[20px]">{{ isFullscreen() ? 'close_fullscreen' : 'open_in_full' }}</mat-icon>
              @if (!isFullscreen()) {
                <span class="hidden sm:inline text-xs font-semibold whitespace-nowrap">Full Screen</span>
              }
            </button>

            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 min-w-0">
                <h2 class="text-sm sm:text-base font-semibold text-white truncate tracking-tight">
                  {{ active.title }}
                </h2>
                @if (isRecording()) {
                  <span class="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400 tabular-nums shrink-0">
                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">fiber_manual_record</mat-icon>
                    <span>REC {{ recordingElapsedFormatted() }}</span>
                  </span>
                }
              </div>
              <div class="flex items-center gap-1.5 text-[11px] text-slate-400 truncate tabular-nums">
                <span class="font-mono text-emerald-400 font-semibold">{{ elapsedFormatted() }}</span>
                <span aria-hidden="true">·</span>
                <span class="truncate">{{ active.targetGrade || active.subject || 'Live Class' }}</span>
                <span aria-hidden="true" class="hidden sm:inline">·</span>
                <span class="hidden sm:inline truncate">{{ active.hostName }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ liveService.roster().length }} in room</span>
              </div>
            </div>
          </div>

          <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <!-- Stage Mode Switch (Video / Board) -->
            <div class="flex items-center p-0.5 bg-slate-950 rounded-xl border border-white/10 shrink-0">
              <button
                type="button"
                (click)="setVideoTab()"
                class="min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                [class]="stageTab() === 'video' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">videocam</mat-icon>
                <span class="hidden sm:inline">Video</span>
              </button>
              <button
                type="button"
                (click)="setWhiteboardTab(true)"
                class="min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                [class]="stageTab() === 'whiteboard' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">draw</mat-icon>
                <span class="hidden sm:inline">Board</span>
                @if (liveService.whiteboardStrokes().length > 0) {
                  <span class="text-[10px] font-bold text-emerald-400 tabular-nums">({{ liveService.whiteboardStrokes().length }})</span>
                }
              </button>
            </div>

            <button
              type="button"
              (click)="copyStudentInviteLink(active)"
              title="Copy Invite Link"
              class="hidden md:inline-flex min-h-[38px] items-center gap-1.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400">{{ inviteCopied() ? 'check' : 'link' }}</mat-icon>
              <span>{{ inviteCopied() ? 'Copied' : 'Invite' }}</span>
            </button>

            <button
              type="button"
              (click)="leaveSession()"
              class="min-h-[38px] flex items-center gap-1.5 px-3 sm:px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">call_end</mat-icon>
              <span>Leave</span>
            </button>
          </div>
        </header>

        <!-- SLIM CONTEXT BANNERS (Only shown when actively relevant) -->
        @if (liveService.isStealthObserver()) {
          <div class="shrink-0 flex items-center justify-between gap-3 px-3 sm:px-5 py-2 bg-amber-950/75 border-b border-amber-700/50 text-xs text-amber-100">
            <div class="flex items-center gap-2 min-w-0">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-amber-400 shrink-0">visibility_off</mat-icon>
              <span class="truncate">Silent View Mode — Watching quietly (students cannot see you).</span>
            </div>
            <button
              type="button"
              (click)="requestVisibleCoHost()"
              class="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join With Camera
            </button>
          </div>
        }

        @if (liveService.connectionError()) {
          <div class="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2 bg-rose-950/70 border-b border-rose-800/60 text-xs text-rose-100">
            <div class="flex items-center gap-2 min-w-0">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-rose-400 shrink-0">warning</mat-icon>
              <span class="truncate">{{ liveService.connectionError() }}</span>
            </div>
            <button
              type="button"
              (click)="liveService.reconnectMedia()"
              class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Refresh
            </button>
          </div>
        }

        <!-- MAIN WORKSPACE AREA (VIDEO / BOARD + OPTIONAL SIDE DRAWER ON DESKTOP) -->
        <div class="flex-1 min-h-0 flex relative overflow-hidden bg-[#060910]">
          <!-- CENTER STAGE VIEWPORT -->
          <div class="flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden">

            <!-- Floating Dismissible Toast Alerts (Camera / Muted / Recording Ready) -->
            @if (liveService.mediaNotice() || liveService.mutedAllNotice() || recordingNotice() || liveService.uploadRecordingNotice()) {
              <div class="absolute top-3 inset-x-3 z-30 flex flex-col items-center gap-2 pointer-events-none">
                @if (liveService.mediaNotice()) {
                  <div class="pointer-events-auto max-w-lg w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-900/95 backdrop-blur-md border border-sky-500/40 text-xs text-sky-100 shadow-lg">
                    <span class="truncate">{{ liveService.mediaNotice() }}</span>
                    <div class="flex items-center gap-2 shrink-0">
                      @if ((liveService.canPublish() || liveService.canPublishAudio()) && !liveService.isStealthObserver()) {
                        <button
                          type="button"
                          (click)="liveService.retryMediaCapture()"
                          class="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                        >
                          Retry Mic / Cam
                        </button>
                      }
                      <button type="button" (click)="liveService.mediaNotice.set('')" class="text-slate-400 hover:text-white cursor-pointer" aria-label="Dismiss">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">close</mat-icon>
                      </button>
                    </div>
                  </div>
                }

                @if (liveService.mutedAllNotice()) {
                  <div class="pointer-events-auto max-w-lg w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-900/95 backdrop-blur-md border border-amber-500/40 text-xs text-amber-200 shadow-lg">
                    <span class="truncate">{{ liveService.mutedAllNotice() }}</span>
                    <button type="button" (click)="liveService.mutedAllNotice.set('')" class="text-slate-400 hover:text-white cursor-pointer" aria-label="Dismiss">
                      <mat-icon class="!w-4 !h-4 !text-[16px]">close</mat-icon>
                    </button>
                  </div>
                }

                @if (recordingNotice() || liveService.uploadRecordingNotice()) {
                  <div class="pointer-events-auto max-w-xl w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-emerald-500/40 text-xs text-emerald-100 shadow-lg">
                    <div class="flex items-center gap-2 min-w-0">
                      <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400 shrink-0">{{ liveService.uploadingRecording() ? 'cloud_upload' : 'offline_pin' }}</mat-icon>
                      <span class="truncate">{{ recordingNotice() || liveService.uploadRecordingNotice() }}</span>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      @if (lastSavedOffline(); as saved) {
                        <button
                          type="button"
                          (click)="offlineService.downloadToPhone(saved)"
                          class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                        >
                          Save File
                        </button>
                        @if (isModerator() && !liveService.uploadingRecording()) {
                          <button
                            type="button"
                            (click)="uploadOfflineMetaToCloud(saved)"
                            class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            Save to Library
                          </button>
                        }
                      }
                      <button
                        type="button"
                        (click)="recordingNotice.set(''); lastSavedOffline.set(null); liveService.uploadRecordingNotice.set('')"
                        class="text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Dismiss"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[16px]">close</mat-icon>
                      </button>
                    </div>
                  </div>
                }
              </div>
            }

            <!-- Floating Active Live Poll Card -->
            @if (liveService.activePoll(); as poll) {
              <div class="absolute top-3 left-3 right-3 sm:left-auto sm:right-4 sm:w-80 z-30 p-3.5 rounded-2xl bg-slate-900/95 backdrop-blur-md border border-indigo-500/40 shadow-2xl space-y-2.5 text-xs">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[10px] font-semibold uppercase tracking-wide text-indigo-300">Live Poll · {{ pollTotalVotes() }} votes</div>
                    <div class="font-semibold text-white mt-0.5">{{ poll.question }}</div>
                  </div>
                  @if (isModerator() && !liveService.isStealthObserver()) {
                    <button type="button" (click)="liveService.closePoll()" class="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] text-slate-200 cursor-pointer shrink-0">
                      Close
                    </button>
                  }
                </div>
                <div class="space-y-1.5">
                  @for (opt of poll.options; track opt.id) {
                    <button
                      type="button"
                      (click)="liveService.votePoll(opt.id)"
                      [disabled]="liveService.isStealthObserver()"
                      class="w-full px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-between gap-2"
                      [class]="hasUserVotedOption(opt.voterIds) ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-950/90 border-white/10 text-slate-200 hover:border-indigo-400'"
                    >
                      <span class="truncate font-medium">{{ opt.label }}</span>
                      <span class="tabular-nums text-[11px] shrink-0">{{ opt.voterIds.length }} ({{ getPollOptionPct(opt.voterIds.length) }}%)</span>
                    </button>
                  }
                </div>
              </div>
            }

            <!-- VIDEO STAGE VIEW -->
            @if (stageTab() === 'video') {
              <div #stageVideoGrid class="relative flex-1 min-h-0 w-full h-full p-2 sm:p-3 flex flex-col overflow-hidden">
                <!-- Quick Stage Top-Right Overlay Controls (Grid / Fit Mode / Self PiP Toggle) -->
                <div class="absolute top-4 right-4 z-20 flex items-center gap-1.5">
                  @if (remoteVisiblePeers().length > 0) {
                    <button
                      type="button"
                      (click)="toggleViewLayout()"
                      [title]="viewLayout() === 'speaker' ? 'Switch to Gallery Grid' : 'Switch to Speaker Focus'"
                      class="h-9 px-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-900 backdrop-blur-md border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <mat-icon class="!w-4 !h-4 !text-[16px]">{{ viewLayout() === 'speaker' ? 'grid_view' : 'crop_landscape' }}</mat-icon>
                      <span class="hidden sm:inline">{{ viewLayout() === 'speaker' ? 'Grid' : 'Focus' }}</span>
                    </button>
                  }
                  <button
                    type="button"
                    (click)="toggleVideoFitMode()"
                    [title]="videoFitMode() === 'contain' ? 'Fill Screen' : 'Fit Whole Frame'"
                    class="h-9 px-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-900 backdrop-blur-md border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[16px]">{{ videoFitMode() === 'contain' ? 'fit_screen' : 'aspect_ratio' }}</mat-icon>
                    <span class="hidden sm:inline">{{ videoFitMode() === 'contain' ? 'Fill' : 'Fit' }}</span>
                  </button>
                </div>

                @if (viewLayout() === 'grid' && remoteVisiblePeers().length > 0) {
                  <!-- BALANCED GALLERY GRID VIEW -->
                  <div class="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 auto-rows-fr overflow-y-auto">
                    @if (!liveService.isStealthObserver()) {
                      <div class="relative rounded-2xl bg-slate-900 border border-white/10 overflow-hidden flex items-center justify-center min-h-[180px]">
                        @if (liveService.screenStream() || (liveService.localStream() && liveService.videoEnabled())) {
                          <video
                            [scsMediaStream]="liveService.screenStream() || liveService.localStream()"
                            [muted]="true"
                            playsinline
                            autoplay
                            class="w-full h-full"
                            [class]="(videoFitMode() === 'cover' ? 'object-cover ' : 'object-contain ') + (liveService.screenSharing() || liveService.cameraFacing() === 'environment' ? '' : '-scale-x-100')"
                          ></video>
                        } @else {
                          <div class="flex flex-col items-center gap-2 text-slate-300">
                            <div class="w-14 h-14 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-lg font-bold text-white">
                              {{ getInitials(context()?.userName || context()?.role || 'You') }}
                            </div>
                            <span class="text-xs text-slate-400">Camera Off</span>
                          </div>
                        }
                        <div class="absolute inset-x-0 bottom-0 px-3 py-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between text-xs">
                          <span class="font-medium text-white truncate">{{ context()?.userName || 'You' }} (You)</span>
                          <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="liveService.audioEnabled() ? 'text-emerald-400' : 'text-rose-400'">
                            {{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}
                          </mat-icon>
                        </div>
                      </div>
                    }

                    @for (peer of remoteVisiblePeers(); track peer.peerId) {
                      <div
                        (click)="pinPeer(peer.peerId)"
                        class="relative rounded-2xl bg-slate-900 border border-white/10 hover:border-indigo-400/60 overflow-hidden flex items-center justify-center min-h-[180px] cursor-pointer"
                      >
                        @if (remoteStreams()[peer.peerId]; as rStream) {
                          <video
                            [scsMediaStream]="rStream"
                            [muted]="true"
                            playsinline
                            autoplay
                            class="w-full h-full"
                            [class]="videoFitMode() === 'cover' ? 'object-cover' : 'object-contain'"
                          ></video>
                        } @else {
                          <div class="flex flex-col items-center gap-2 text-slate-300 p-4 text-center">
                            <div class="w-14 h-14 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-lg font-bold text-white">
                              {{ getInitials(peer.userName) }}
                            </div>
                            <span class="text-xs text-slate-400 capitalize">{{ peer.role }} · {{ peer.videoEnabled ? 'Connecting...' : 'Audio Only' }}</span>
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
                  </div>
                } @else {
                  <!-- CINEMA SPEAKER FOCUS VIEW (Clean Primary Frame + Floating Self-View PiP) -->
                  <div class="relative flex-1 min-h-0 rounded-2xl bg-slate-950 border border-white/10 overflow-hidden flex items-center justify-center">
                    @if (primaryRemotePeer(); as mainPeer) {
                      <!-- REMOTE SPEAKER / HOST FULL VIEW -->
                      @if (remoteStreams()[mainPeer.peerId]; as remoteMainStream) {
                        <video
                          [scsMediaStream]="remoteMainStream"
                          [muted]="true"
                          playsinline
                          autoplay
                          class="w-full h-full"
                          [class]="videoFitMode() === 'cover' ? 'object-cover' : 'object-contain'"
                        ></video>
                      } @else {
                        <div class="flex flex-col items-center justify-center gap-3 p-6 text-center">
                          <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-slate-800 border border-white/15 flex items-center justify-center text-2xl sm:text-3xl font-bold text-white shadow-lg">
                            {{ getInitials(mainPeer.userName) }}
                          </div>
                          <div class="space-y-1">
                            <p class="text-base font-semibold text-white">{{ mainPeer.userName }}</p>
                            <p class="text-xs text-slate-400 capitalize">
                              {{ mainPeer.role }} · {{ mainPeer.videoEnabled ? 'Connecting video stream...' : 'Camera off' }}
                            </p>
                          </div>
                        </div>
                      }

                      <div class="absolute left-3 bottom-3 z-20 px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 flex items-center gap-2 text-xs text-white max-w-[65%]">
                        <mat-icon class="!w-4 !h-4 !text-[16px] shrink-0" [class]="mainPeer.audioEnabled ? 'text-emerald-400' : 'text-rose-400'">
                          {{ mainPeer.audioEnabled ? 'mic' : 'mic_off' }}
                        </mat-icon>
                        <span class="truncate font-medium">{{ mainPeer.userName }}</span>
                        <span class="text-slate-400 capitalize shrink-0">· {{ mainPeer.role }}</span>
                      </div>

                      <!-- Extra Peers Thumbnail Strip (Top-Left when 2+ peers connected) -->
                      @if (secondaryRemotePeers().length > 0) {
                        <div class="absolute top-3 left-3 z-20 flex items-center gap-2 max-w-[70%] overflow-x-auto pb-1">
                          @for (subPeer of secondaryRemotePeers(); track subPeer.peerId) {
                            <button
                              type="button"
                              (click)="pinPeer(subPeer.peerId)"
                              class="relative w-20 h-14 sm:w-28 sm:h-20 rounded-xl bg-slate-900 border border-white/20 hover:border-emerald-400 overflow-hidden shrink-0 cursor-pointer flex items-center justify-center shadow-lg"
                            >
                              @if (remoteStreams()[subPeer.peerId]; as subStream) {
                                <video [scsMediaStream]="subStream" [muted]="true" playsinline autoplay class="w-full h-full object-cover"></video>
                              } @else {
                                <span class="text-xs font-bold text-white">{{ getInitials(subPeer.userName) }}</span>
                              }
                              <span class="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/75 text-[10px] text-white truncate">
                                {{ subPeer.userName }}
                              </span>
                            </button>
                          }
                        </div>
                      }
                    } @else if (!liveService.isStealthObserver() && (liveService.screenStream() || (liveService.localStream() && liveService.videoEnabled()))) {
                      <!-- SOLO PRESENTER / HOST OWN CAMERA IN CLEAN FULL VIEW -->
                      <video
                        [scsMediaStream]="liveService.screenStream() || liveService.localStream()"
                        [muted]="true"
                        playsinline
                        autoplay
                        class="w-full h-full"
                        [class]="(videoFitMode() === 'cover' ? 'object-cover ' : 'object-contain ') + (liveService.screenSharing() || liveService.cameraFacing() === 'environment' ? '' : '-scale-x-100')"
                      ></video>

                      <div class="absolute left-3 bottom-3 z-20 px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 flex items-center gap-2 text-xs text-white">
                        <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="liveService.audioEnabled() ? 'text-emerald-400' : 'text-rose-400'">
                          {{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}
                        </mat-icon>
                        <span class="font-medium">{{ context()?.userName || 'You' }}</span>
                        <span class="text-slate-400">· Waiting for class participants</span>
                      </div>
                    } @else {
                      <!-- CLEAN STANDBY STAGE (Zero Giant Dashed Clutter) -->
                      <div class="flex flex-col items-center justify-center gap-4 p-6 text-center max-w-md">
                        <div class="w-20 h-20 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center text-2xl font-bold text-white shadow-inner">
                          {{ getInitials(context()?.userName || active.hostName || 'Classroom') }}
                        </div>
                        <div class="space-y-1">
                          <h3 class="text-base font-semibold text-white">
                            @if (liveService.isStealthObserver()) {
                              Watching Quietly — Waiting for Teacher
                            } @else if (!liveService.canPublish()) {
                              Student View Ready
                            } @else {
                              Camera is Off
                            }
                          </h3>
                          <p class="text-xs text-slate-400 leading-relaxed">
                            @if (liveService.isStealthObserver()) {
                              Live video &amp; whiteboard appear automatically as soon as the host begins.
                            } @else if (!liveService.canPublish()) {
                              Teacher video or whiteboard notes will appear full screen as soon as class starts.
                            } @else {
                              Turn on your camera or open the live whiteboard to start teaching.
                            }
                          </p>
                        </div>

                        @if (!liveService.isStealthObserver()) {
                          <div class="flex flex-wrap items-center justify-center gap-2">
                            @if (liveService.canPublish()) {
                              <button
                                type="button"
                                (click)="liveService.toggleVideo()"
                                class="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <mat-icon class="!w-4 !h-4 !text-[17px]">videocam</mat-icon>
                                <span>Start Camera</span>
                              </button>
                            }
                            <button
                              type="button"
                              (click)="copyStudentInviteLink(active)"
                              class="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400">{{ inviteCopied() ? 'check' : 'link' }}</mat-icon>
                              <span>{{ inviteCopied() ? 'Link Copied' : 'Copy Invite Link' }}</span>
                            </button>
                            @if (isModerator()) {
                              <button
                                type="button"
                                (click)="toggleStudentMirror(active)"
                                class="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <mat-icon class="!w-4 !h-4 !text-[16px] text-sky-400">splitscreen</mat-icon>
                                <span>Student Preview</span>
                              </button>
                            }
                          </div>
                        }
                      </div>
                    }

                    <!-- FLOATING SELF-VIEW PiP CARD (Visible when remote speaker is active & local stream exists) -->
                    @if (primaryRemotePeer() && !liveService.isStealthObserver() && !hideSelfPip()) {
                      <div class="absolute bottom-3 right-3 z-20 w-24 h-32 sm:w-44 sm:h-28 rounded-2xl bg-slate-900 border border-white/25 shadow-2xl overflow-hidden flex items-center justify-center group">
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
                          <div class="flex flex-col items-center gap-1 text-slate-300">
                            <span class="text-sm font-bold text-white">{{ getInitials(context()?.userName || 'You') }}</span>
                            <span class="text-[10px] text-slate-400">You</span>
                          </div>
                        }

                        <div class="absolute top-1.5 right-1.5 flex items-center gap-1">
                          @if (liveService.videoEnabled()) {
                            <button
                              type="button"
                              (click)="liveService.switchCamera()"
                              title="Flip Camera"
                              class="w-7 h-7 rounded-lg bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                            >
                              <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">cameraswitch</mat-icon>
                            </button>
                          }
                          <button
                            type="button"
                            (click)="hideSelfPip.set(true)"
                            title="Hide Self Preview"
                            class="w-7 h-7 rounded-lg bg-black/65 hover:bg-black/85 text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">visibility_off</mat-icon>
                          </button>
                        </div>

                        <div class="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/85 to-transparent flex items-center justify-between text-[10px] text-white">
                          <span class="truncate font-medium">You</span>
                          <mat-icon class="!w-3 !h-3 !text-[13px]" [class]="liveService.audioEnabled() ? 'text-emerald-400' : 'text-rose-400'">
                            {{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}
                          </mat-icon>
                        </div>
                      </div>
                    } @else if (primaryRemotePeer() && !liveService.isStealthObserver() && hideSelfPip()) {
                      <button
                        type="button"
                        (click)="hideSelfPip.set(false)"
                        class="absolute bottom-3 right-3 z-20 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 text-[11px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
                      >
                        <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">visibility</mat-icon>
                        <span>Show Self</span>
                      </button>
                    }
                  </div>
                }
              </div>
            } @else {
              <!-- SCROLLABLE DUAL-INPUT SHARED WHITEBOARD (HAND + KEYBOARD AUTO-SPACE) -->
              <div class="flex-1 min-h-0 flex flex-col p-2 sm:p-3 gap-2 overflow-hidden">
                <!-- Whiteboard Toolbar -->
                <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="font-semibold text-white truncate">
                      {{ canDrawWhiteboard() ? 'Live Whiteboard' : 'Teacher Board (Read-Only)' }}
                    </span>
                    <span class="hidden md:inline text-[11px] text-slate-400 whitespace-nowrap">
                      Scroll freely up or down anytime · Notes saved for 24h
                    </span>
                  </div>

                  <div class="flex items-center gap-1.5 flex-wrap">
                    <!-- Quick Normal Up/Down Scroll Controls (work in Pen & Read-Only modes) -->
                    <div class="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950 border border-white/10">
                      <button
                        type="button"
                        (click)="scrollBoardToTop()"
                        title="Scroll to Top"
                        class="min-h-[34px] px-2 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 flex items-center cursor-pointer"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[15px]">vertical_align_top</mat-icon>
                      </button>
                      <button
                        type="button"
                        (click)="scrollBoardStep(-240)"
                        title="Scroll Up"
                        class="min-h-[34px] px-2 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 flex items-center cursor-pointer"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[15px]">arrow_upward</mat-icon>
                      </button>
                      <button
                        type="button"
                        (click)="scrollBoardStep(240)"
                        title="Scroll Down"
                        class="min-h-[34px] px-2 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 flex items-center cursor-pointer"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[15px]">arrow_downward</mat-icon>
                      </button>
                    </div>
                    @if (canDrawWhiteboard()) {
                      <!-- Tool Switcher: Pen / Eraser / Scroll -->
                      <div class="flex items-center p-0.5 rounded-lg bg-slate-950 border border-white/10">
                        <button
                          type="button"
                          (click)="boardTool.set('pen')"
                          title="Write / Draw with Pen"
                          class="min-h-[34px] px-2.5 rounded-md font-medium flex items-center gap-1 cursor-pointer transition-colors"
                          [class]="boardTool() === 'pen' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[15px]">edit</mat-icon>
                          <span>Pen</span>
                        </button>
                        <button
                          type="button"
                          (click)="boardTool.set('eraser')"
                          title="Erase on Board"
                          class="min-h-[34px] px-2.5 rounded-md font-medium flex items-center gap-1 cursor-pointer transition-colors"
                          [class]="boardTool() === 'eraser' ? 'bg-amber-600 text-white' : 'text-slate-300 hover:text-white'"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[15px]">backspace</mat-icon>
                          <span>Erase</span>
                        </button>
                        <button
                          type="button"
                          (click)="boardTool.set('pan')"
                          title="Scroll Up/Down Without Drawing"
                          class="min-h-[34px] px-2.5 rounded-md font-medium flex items-center gap-1 cursor-pointer transition-colors"
                          [class]="boardTool() === 'pan' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[15px]">pan_tool</mat-icon>
                          <span>Scroll</span>
                        </button>
                      </div>

                      <!-- Color Swatches -->
                      <div class="flex items-center gap-1 px-1">
                        @for (c of paletteColors; track c) {
                          <button
                            type="button"
                            (click)="selectPenColor(c)"
                            class="w-6 h-6 rounded-full border-2 transition-transform cursor-pointer"
                            [style.backgroundColor]="c"
                            [class]="penColor() === c && boardTool() !== 'eraser' ? 'border-white scale-110' : 'border-slate-700'"
                            [attr.aria-label]="'Color ' + c"
                          ></button>
                        }
                      </div>

                      <button
                        type="button"
                        (click)="undoLastBoardItem()"
                        [disabled]="liveService.whiteboardStrokes().length === 0"
                        title="Undo Last Stroke or Note"
                        class="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">undo</mat-icon>
                        <span class="hidden sm:inline">Undo</span>
                      </button>

                      <button
                        type="button"
                        (click)="addBoardSpace()"
                        title="Add Blank Space Below"
                        class="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">add</mat-icon>
                        <span class="hidden sm:inline">Space</span>
                      </button>

                      <button
                        type="button"
                        (click)="clearBoard()"
                        title="Clear Entire Board"
                        class="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-rose-700 text-slate-200 font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">delete_sweep</mat-icon>
                        <span class="hidden sm:inline">Clear</span>
                      </button>
                    }

                    <button
                      type="button"
                      (click)="downloadWhiteboardPng()"
                      class="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">download</mat-icon>
                      <span>Save Notes</span>
                    </button>
                  </div>
                </div>

                <!-- Scrollable Infinite Notebook Canvas Container -->
                <div
                  #wbScrollContainer
                  (scroll)="onBoardScroll()"
                  class="relative flex-1 min-h-0 rounded-2xl overflow-y-auto overflow-x-hidden border border-white/15 bg-white shadow-inner"
                >
                  <canvas
                    #wbCanvas
                    width="960"
                    [attr.height]="boardHeight()"
                    class="w-full h-auto block"
                    [class]="canDrawWhiteboard() && boardTool() !== 'pan' ? 'touch-none cursor-crosshair' : 'touch-pan-y cursor-grab'"
                    (pointerdown)="onBoardPointerDown($event)"
                    (pointermove)="onBoardPointerMove($event)"
                    (pointerup)="onBoardPointerUp()"
                    (pointerleave)="onBoardPointerUp()"
                  ></canvas>

                  @if (hasUnseenBoardNotes()) {
                    <div class="sticky bottom-3 inset-x-0 z-20 flex justify-center pointer-events-none px-3">
                      <button
                        type="button"
                        (click)="scrollBoardToBottom(true)"
                        class="pointer-events-auto px-3.5 py-2 rounded-full bg-slate-900/95 hover:bg-slate-800 text-white text-xs font-semibold shadow-lg flex items-center gap-1.5 cursor-pointer border border-white/20"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-400">arrow_downward</mat-icon>
                        <span>New Writing Below</span>
                      </button>
                    </div>
                  }
                </div>

                <!-- Chat-Style Live Keyboard Writing Bar (Auto-Finds Open Space on Board) -->
                @if (canDrawWhiteboard()) {
                  <div class="shrink-0 flex flex-wrap sm:flex-nowrap items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs">
                    <div class="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950 border border-white/10 shrink-0" title="Text Size on Board">
                      @for (sz of boardTextSizes; track sz.key) {
                        <button
                          type="button"
                          (click)="setBoardTextSize(sz.key)"
                          class="min-w-[30px] h-8 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer"
                          [class]="boardTextSize() === sz.key ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'"
                        >
                          {{ sz.key }}
                        </button>
                      }
                    </div>
                    <input
                      type="text"
                      [value]="boardTextDraft()"
                      (input)="onBoardTextInput($event)"
                      (keydown.enter)="commitBoardText()"
                      placeholder="Type text or formula & press Enter — board auto-places it in open space..."
                      class="flex-1 min-w-[180px] min-h-[42px] bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      (click)="commitBoardText()"
                      [disabled]="!boardTextDraft().trim()"
                      class="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    >
                      <mat-icon class="!w-4 !h-4 !text-[16px]">keyboard_return</mat-icon>
                      <span>Write on Board</span>
                    </button>
                  </div>
                }
              </div>
            }

            <!-- OVERLAY SHEETS: OFFLINE VAULT OR STUDENT PREVIEW -->
            @if (showOfflineVault()) {
              <div class="absolute inset-0 z-40 bg-slate-950/95 backdrop-blur-md flex flex-col overflow-hidden">
                <div class="shrink-0 flex items-center justify-between gap-2 px-4 py-3 bg-slate-900 border-b border-white/10">
                  <span class="text-sm font-semibold text-white">Saved Offline Recordings</span>
                  <button
                    type="button"
                    (click)="showOfflineVault.set(false)"
                    class="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div class="flex-1 overflow-y-auto p-4 bg-slate-100 text-slate-900">
                  <app-offline-recordings-vault [showQualityControls]="false" />
                </div>
              </div>
            }

            @if (studentMirrorOpen()) {
              <div class="absolute inset-0 z-40 bg-slate-950/95 backdrop-blur-md flex flex-col overflow-hidden">
                <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-900 border-b border-white/10 text-xs">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold text-emerald-400">Student Screen Preview</span>
                    <span class="text-slate-400">· Ayesha Khan</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      (click)="mirrorService.toggleHandRaise()"
                      class="px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer"
                      [class]="mirrorService.handRaised() ? 'bg-amber-600 border-amber-500 text-white' : 'bg-slate-800 border-white/10 text-slate-200'"
                    >
                      {{ mirrorService.handRaised() ? 'Lower Hand' : 'Raise Hand' }}
                    </button>
                    <button
                      type="button"
                      (click)="sendMirrorTestChat()"
                      class="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium cursor-pointer"
                    >
                      Send Test Chat
                    </button>
                    <button
                      type="button"
                      (click)="closeStudentMirror()"
                      class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                    >
                      Close Preview
                    </button>
                  </div>
                </div>
                <div class="flex-1 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div class="rounded-2xl bg-slate-900 border border-white/10 overflow-hidden flex flex-col min-h-[200px]">
                    <div class="px-3 py-2 border-b border-white/10 text-xs font-medium text-slate-300 flex items-center justify-between">
                      <span>Student Sees: Teacher Video / Screen</span>
                      <span class="text-emerald-400">{{ mirrorHostStream() ? 'Streaming' : 'Waiting' }}</span>
                    </div>
                    <div class="flex-1 flex items-center justify-center bg-black">
                      @if (mirrorHostStream(); as hStream) {
                        <video [scsMediaStream]="hStream" [muted]="true" playsinline autoplay class="w-full h-full object-contain"></video>
                      } @else {
                        <p class="p-4 text-xs text-slate-400 text-center">Start Camera or Share Screen to preview live feed here.</p>
                      }
                    </div>
                  </div>
                  <div class="rounded-2xl bg-slate-900 border border-white/10 overflow-hidden flex flex-col min-h-[200px]">
                    <div class="px-3 py-2 border-b border-white/10 text-xs font-medium text-slate-300 flex items-center justify-between">
                      <span>Student Sees: Read-Only Whiteboard</span>
                      <span class="text-amber-300 tabular-nums">{{ mirrorService.whiteboardStrokes().length }} items</span>
                    </div>
                    <div class="flex-1 bg-white overflow-y-auto">
                      <canvas #mirrorWbCanvas width="960" [attr.height]="mirrorBoardHeight()" class="w-full h-auto block"></canvas>
                    </div>
                  </div>
                </div>
              </div>
            }
          </div>

          <!-- CLEAN HiOS DOCKED SIDEBAR (Desktop lg+) / BOTTOM SHEET (Mobile <lg) FOR PEOPLE, CHAT & TOOLS -->
          @if (activeDrawer() !== 'none') {
            <aside
              class="z-30 bg-[#F5F5F7]/95 backdrop-blur-xl border-slate-200/90 text-slate-900 flex flex-col overflow-hidden
                     absolute inset-x-0 bottom-0 max-h-[78%] rounded-t-3xl border-t shadow-2xl
                     lg:static lg:inset-auto lg:w-80 xl:w-96 lg:max-h-none lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none"
            >
              <!-- Mobile Drag Affordance + Drawer Header -->
              <div class="lg:hidden flex justify-center pt-2 pb-1">
                <span class="w-10 h-1 rounded-full bg-slate-300"></span>
              </div>

              <div class="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
                <div class="flex items-center gap-1 p-1 bg-slate-200/75 rounded-xl flex-1 min-w-0">
                  <button
                    type="button"
                    (click)="activeDrawer.set('people')"
                    class="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
                    [class]="activeDrawer() === 'people' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                  >
                    People ({{ liveService.roster().length }})
                  </button>
                  <button
                    type="button"
                    (click)="activeDrawer.set('chat')"
                    class="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
                    [class]="activeDrawer() === 'chat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                  >
                    Chat ({{ liveService.chatMessages().length }})
                  </button>
                  <button
                    type="button"
                    (click)="activeDrawer.set('tools')"
                    class="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
                    [class]="activeDrawer() === 'tools' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                  >
                    Tools
                  </button>
                </div>
                <button
                  type="button"
                  (click)="activeDrawer.set('none')"
                  aria-label="Close panel"
                  class="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 border border-slate-200/80 text-slate-600 hover:text-slate-900 flex items-center justify-center shrink-0 cursor-pointer shadow-xs"
                >
                  <mat-icon class="!w-5 !h-5 !text-[20px]">close</mat-icon>
                </button>
              </div>

              <!-- DRAWER BODY: PARTICIPANTS -->
              @if (activeDrawer() === 'people') {
                <div class="flex-1 overflow-y-auto p-3 space-y-2 modal-clean-scroll">
                  @for (p of liveService.roster(); track p.peerId) {
                    <div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-xs text-xs">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <div class="w-8 h-8 rounded-full bg-slate-900 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                          {{ getInitials(p.userName) }}
                        </div>
                        <div class="min-w-0">
                          <div class="font-semibold text-slate-900 truncate">
                            {{ p.userName }}
                            @if (p.peerId === liveService.selfPeerId()) {
                              <span class="text-slate-500 font-medium">(You)</span>
                            }
                          </div>
                          <div class="text-[11px] text-slate-500 capitalize truncate">
                            {{ p.role }}
                            @if (p.handRaised) {
                              <span class="text-amber-600 font-semibold"> · Hand Raised</span>
                            }
                          </div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="p.audioEnabled ? 'text-emerald-600' : 'text-slate-400'">
                          {{ p.audioEnabled ? 'mic' : 'mic_off' }}
                        </mat-icon>
                        @if (isModerator() && p.peerId !== liveService.selfPeerId()) {
                          <button
                            type="button"
                            (click)="liveService.issueHostWsControl(p.isMutedByHost ? 'unmute_peer' : 'mute_peer', p.peerId)"
                            [title]="p.isMutedByHost ? 'Allow Mic' : 'Mute'"
                            class="w-8 h-8 rounded-lg hover:bg-amber-50 text-slate-500 hover:text-amber-700 flex items-center justify-center cursor-pointer"
                          >
                            <mat-icon class="!w-4 !h-4 !text-[16px]">{{ p.isMutedByHost ? 'volume_up' : 'volume_off' }}</mat-icon>
                          </button>
                          <button
                            type="button"
                            (click)="liveService.issueHostWsControl('kick_peer', p.peerId)"
                            title="Remove"
                            class="w-8 h-8 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                          >
                            <mat-icon class="!w-4 !h-4 !text-[16px]">person_remove</mat-icon>
                          </button>
                        }
                      </div>
                    </div>
                  } @empty {
                    <div class="text-xs text-slate-500 text-center py-8">No participants connected yet.</div>
                  }
                </div>
              }

              <!-- DRAWER BODY: CHAT -->
              @if (activeDrawer() === 'chat') {
                <div class="flex-1 overflow-y-auto p-3 space-y-2.5 modal-clean-scroll">
                  @for (msg of liveService.chatMessages(); track msg.id) {
                    <div class="rounded-2xl bg-white border border-slate-200/80 shadow-xs px-3 py-2 text-xs">
                      <div class="text-[11px] font-semibold text-slate-700 mb-0.5">
                        {{ msg.senderName }} · <span class="text-slate-500 capitalize font-medium">{{ msg.senderRole }}</span>
                      </div>
                      <p class="text-slate-900 leading-relaxed break-words">{{ msg.message }}</p>
                    </div>
                  } @empty {
                    <div class="text-xs text-slate-500 text-center py-8">Classroom messages appear here.</div>
                  }
                </div>
                <div class="shrink-0 p-3 bg-white/90 border-t border-slate-200/80 flex items-center gap-2">
                  <input
                    type="text"
                    [value]="chatDraft()"
                    (input)="onChatInput($event)"
                    (keydown.enter)="submitChat()"
                    [disabled]="liveService.isStealthObserver() || !active.allowChat"
                    placeholder="{{ liveService.isStealthObserver() ? 'Read-only audit mode' : 'Message class...' }}"
                    class="flex-1 bg-[#F5F5F7] border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-[#0071E3] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    (click)="submitChat()"
                    [disabled]="liveService.isStealthObserver() || !active.allowChat || !chatDraft().trim()"
                    class="w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0 shadow-xs"
                    aria-label="Send message"
                  >
                    <mat-icon class="!w-4 !h-4 !text-[18px]">send</mat-icon>
                  </button>
                </div>
              }

              <!-- DRAWER BODY: HiOS CLASSROOM TOOLS, RECORDING, POLLS & VIDEO QUALITY -->
              @if (activeDrawer() === 'tools') {
                <div class="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs modal-clean-scroll">
                  <!-- Classroom Actions Card -->
                  <div class="rounded-2xl bg-white border border-slate-200/80 shadow-xs p-3 space-y-2.5">
                    <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Session Actions</div>
                    <div class="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        (click)="copyStudentInviteLink(active)"
                        class="min-h-[42px] px-3 py-2 rounded-xl bg-[#F5F5F7] hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-600">{{ inviteCopied() ? 'check' : 'link' }}</mat-icon>
                        <span class="truncate">{{ inviteCopied() ? 'Copied' : 'Copy Invite' }}</span>
                      </button>

                      <button
                        type="button"
                        (click)="liveService.toggleScreenShare()"
                        [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
                        class="min-h-[42px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-40 transition-colors"
                        [class]="liveService.screenSharing() ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs' : 'bg-[#F5F5F7] hover:bg-slate-100 border-slate-200/80 text-slate-900'"
                      >
                        <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="liveService.screenSharing() ? 'text-white' : 'text-[#0071E3]'">present_to_all</mat-icon>
                        <span class="truncate">{{ liveService.screenSharing() ? 'Stop Share' : 'Share Screen' }}</span>
                      </button>

                      @if (!liveService.isStealthObserver()) {
                        <button
                          type="button"
                          (click)="toggleClassRecording(active)"
                          class="min-h-[42px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                          [class]="isRecording() ? 'bg-rose-600 border-rose-600 text-white shadow-xs' : 'bg-[#F5F5F7] hover:bg-slate-100 border-slate-200/80 text-slate-900'"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="isRecording() ? 'text-white' : 'text-rose-600'">{{ isRecording() ? 'stop_circle' : 'fiber_manual_record' }}</mat-icon>
                          <span class="truncate">{{ isRecording() ? 'Stop Rec' : 'Record Class' }}</span>
                        </button>

                        <button
                          type="button"
                          (click)="showOfflineVault.set(true); activeDrawer.set('none')"
                          class="min-h-[42px] px-3 py-2 rounded-xl bg-[#F5F5F7] hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px] text-[#0071E3]">offline_pin</mat-icon>
                          <span class="truncate">Offline Videos ({{ offlineService.recordings().length }})</span>
                        </button>
                      }
                    </div>
                  </div>

                  <!-- Teacher & Host Controls Card -->
                  @if (isModerator()) {
                    <div class="rounded-2xl bg-white border border-slate-200/80 shadow-xs p-3 space-y-2.5">
                      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Teacher Controls</div>
                      <div class="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          (click)="onCommitAttendance()"
                          class="col-span-2 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[17px]">fact_check</mat-icon>
                          <span>Save Class Attendance</span>
                        </button>

                        @if (!liveService.isStealthObserver()) {
                          <button
                            type="button"
                            (click)="showPollLauncher.set(!showPollLauncher())"
                            class="min-h-[40px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                            [class]="showPollLauncher() ? 'bg-[#0071E3] border-[#0071E3] text-white shadow-xs' : 'bg-[#F5F5F7] hover:bg-slate-100 border-slate-200/80 text-slate-900'"
                          >
                            <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="showPollLauncher() ? 'text-white' : 'text-indigo-600'">poll</mat-icon>
                            <span>Quick Poll</span>
                          </button>
                        }

                        <button
                          type="button"
                          (click)="toggleStudentMirror(active); activeDrawer.set('none')"
                          class="min-h-[40px] px-3 py-2 rounded-xl bg-[#F5F5F7] hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px] text-[#0071E3]">splitscreen</mat-icon>
                          <span>Student Preview</span>
                        </button>

                        <button
                          type="button"
                          (click)="onMuteAllStudents()"
                          class="min-h-[40px] px-3 py-2 rounded-xl bg-[#F5F5F7] hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px] text-slate-600">volume_off</mat-icon>
                          <span>Mute All</span>
                        </button>

                        <button
                          type="button"
                          (click)="toggleRoomLock(active)"
                          class="min-h-[40px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                          [class]="active.isLocked ? 'bg-amber-500 border-amber-500 text-white shadow-xs' : 'bg-[#F5F5F7] hover:bg-slate-100 border-slate-200/80 text-slate-900'"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="active.isLocked ? 'text-white' : 'text-amber-600'">{{ active.isLocked ? 'lock' : 'lock_open' }}</mat-icon>
                          <span>{{ active.isLocked ? 'Unlock Entry' : 'Lock Entry' }}</span>
                        </button>

                        <button
                          type="button"
                          (click)="toggleRoomChat(active)"
                          class="min-h-[40px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                          [class]="active.allowChat ? 'bg-[#F5F5F7] hover:bg-slate-100 border-slate-200/80 text-slate-900' : 'bg-rose-50 border-rose-200 text-rose-700'"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]" [class]="active.allowChat ? 'text-emerald-600' : 'text-rose-600'">{{ active.allowChat ? 'speaker_notes' : 'speaker_notes_off' }}</mat-icon>
                          <span>{{ active.allowChat ? 'Chat Allowed' : 'Chat Paused' }}</span>
                        </button>

                        <button
                          type="button"
                          (click)="onEndRoomForAll()"
                          class="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]">power_settings_new</mat-icon>
                          <span>End Class</span>
                        </button>
                      </div>

                      @if (showPollLauncher() && !liveService.isStealthObserver()) {
                        <div class="p-3 rounded-xl bg-[#F5F5F7] border border-slate-200 space-y-2 mt-2">
                          <div class="font-bold text-slate-900">Ask a Quick Question</div>
                          <div class="flex flex-col gap-1.5">
                            <button type="button" (click)="launchUnderstandingPoll()" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-left cursor-pointer">
                              Did you understand? (Yes / Repeat / Doubt)
                            </button>
                            <button type="button" (click)="launchMcqPoll()" class="px-3 py-2 rounded-lg bg-[#0071E3] hover:bg-[#0077ED] text-white font-semibold text-left cursor-pointer">
                              Quick MCQ Check (A / B / C / D)
                            </button>
                          </div>
                          <div class="flex items-center gap-1.5 pt-1">
                            <input
                              type="text"
                              [value]="customPollQuestion()"
                              (input)="onCustomPollInput($event)"
                              placeholder="Custom Yes/No question..."
                              class="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0071E3]"
                            />
                            <button
                              type="button"
                              (click)="launchCustomYesNoPoll()"
                              [disabled]="!customPollQuestion().trim()"
                              class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold cursor-pointer"
                            >
                              Send
                            </button>
                          </div>
                        </div>
                      }
                    </div>
                  }

                  <!-- Video Quality & Connection Card (HiOS Light Contrast) -->
                  <div class="rounded-2xl bg-white border border-slate-200/80 shadow-xs p-3 space-y-2.5">
                    <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Video Quality &amp; Connection</div>
                    <div class="grid grid-cols-2 gap-2">
                      <label class="space-y-1">
                        <span class="text-[11px] font-semibold text-slate-600 block">Live Video Quality</span>
                        <select
                          [value]="liveService.streamQuality()"
                          (change)="onStreamQualityChange($event)"
                          class="w-full px-2.5 py-2 rounded-xl bg-[#F5F5F7] hover:bg-white border border-slate-200 text-slate-900 font-semibold cursor-pointer focus:outline-none focus:bg-white focus:border-[#0071E3]"
                        >
                          @for (opt of qualityOptions; track opt.value) {
                            <option [value]="opt.value" class="bg-white text-slate-900">{{ opt.label }}</option>
                          }
                        </select>
                      </label>
                      <label class="space-y-1">
                        <span class="text-[11px] font-semibold text-slate-600 block">Saved Video Quality</span>
                        <select
                          [value]="liveService.downloadQuality()"
                          (change)="onDownloadQualityChange($event)"
                          class="w-full px-2.5 py-2 rounded-xl bg-[#F5F5F7] hover:bg-white border border-slate-200 text-slate-900 font-semibold cursor-pointer focus:outline-none focus:bg-white focus:border-[#0071E3]"
                        >
                          @for (opt of qualityOptions; track opt.value) {
                            <option [value]="opt.value" class="bg-white text-slate-900">{{ opt.label }}</option>
                          }
                        </select>
                      </label>
                    </div>
                    <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F5F5F7] border border-slate-200/80 text-[11px]">
                      <span class="text-slate-800 font-medium truncate">{{ liveService.mediaTransportDetail() }}</span>
                      <button
                        type="button"
                        (click)="liveService.reconnectMedia()"
                        class="text-[#0071E3] hover:text-blue-700 font-semibold shrink-0 cursor-pointer"
                      >
                        Refresh Audio/Video
                      </button>
                    </div>
                    <p class="text-[11px] text-slate-500 leading-relaxed">{{ roleCapabilitySummary() }}</p>
                  </div>
                </div>
              }
            </aside>
          }
        </div>

        <!-- CLEAN SINGLE-ROW FLOATING BOTTOM CONTROL DOCK (Fits 360px Mobile & Desktop in 1 Row) -->
        <footer class="shrink-0 px-2 sm:px-5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-slate-950/95 backdrop-blur-md border-t border-white/10">
          <div class="max-w-2xl mx-auto flex items-center justify-around sm:justify-center gap-1.5 sm:gap-3">
            <!-- Mic -->
            <button
              type="button"
              (click)="liveService.toggleAudio()"
              [disabled]="liveService.isStealthObserver()"
              class="min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors disabled:opacity-40 cursor-pointer"
              [class]="liveService.audioEnabled() ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 hover:bg-rose-500 text-white'"
            >
              <mat-icon class="!w-5 !h-5 !text-[20px]">{{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}</mat-icon>
              <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap">{{ liveService.audioEnabled() ? 'Mic' : 'Muted' }}</span>
            </button>

            <!-- Camera -->
            <button
              type="button"
              (click)="liveService.toggleVideo()"
              [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
              class="min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors disabled:opacity-40 cursor-pointer"
              [class]="liveService.videoEnabled() ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 hover:bg-rose-500 text-white'"
            >
              <mat-icon class="!w-5 !h-5 !text-[20px]">{{ liveService.videoEnabled() ? 'videocam' : 'videocam_off' }}</mat-icon>
              <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap">{{ liveService.videoEnabled() ? 'Cam' : 'Cam Off' }}</span>
            </button>

            <!-- Flip Camera (when video is ON) / Screen Share (desktop) -->
            @if (liveService.videoEnabled() && !liveService.isStealthObserver()) {
              <button
                type="button"
                (click)="liveService.switchCamera()"
                class="min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors cursor-pointer"
              >
                <mat-icon class="!w-5 !h-5 !text-[20px]">cameraswitch</mat-icon>
                <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap">Flip</span>
              </button>
            } @else {
              <button
                type="button"
                (click)="liveService.toggleScreenShare()"
                [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
                class="min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors disabled:opacity-40 cursor-pointer"
                [class]="liveService.screenSharing() ? 'bg-emerald-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'"
              >
                <mat-icon class="!w-5 !h-5 !text-[20px]">present_to_all</mat-icon>
                <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap">Share</span>
              </button>
            }

            <!-- Raise Hand -->
            @if (!liveService.isStealthObserver()) {
              <button
                type="button"
                (click)="liveService.toggleHandRaise()"
                class="min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors cursor-pointer"
                [class]="liveService.handRaised() ? 'bg-amber-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'"
              >
                <mat-icon class="!w-5 !h-5 !text-[20px]">front_hand</mat-icon>
                <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap">{{ liveService.handRaised() ? 'Raised' : 'Hand' }}</span>
              </button>
            }

            <!-- People & Chat Drawer Toggle -->
            <button
              type="button"
              (click)="toggleDrawer('chat')"
              class="relative min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors cursor-pointer"
              [class]="(activeDrawer() === 'chat' || activeDrawer() === 'people') ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'"
            >
              <mat-icon class="!w-5 !h-5 !text-[20px]">forum</mat-icon>
              <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap tabular-nums">
                Chat ({{ liveService.chatMessages().length }})
              </span>
            </button>

            <!-- More Tools & Host Console -->
            <button
              type="button"
              (click)="toggleDrawer('tools')"
              class="relative min-w-[48px] min-h-[48px] sm:px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-colors cursor-pointer"
              [class]="activeDrawer() === 'tools' ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'"
            >
              <mat-icon class="!w-5 !h-5 !text-[20px]">tune</mat-icon>
              <span class="text-[10px] sm:text-xs font-medium whitespace-nowrap">Tools</span>
              @if (isRecording()) {
                <span class="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500"></span>
              }
            </button>
          </div>
        </footer>
      </section>
    }
  `
})
export class SchoolLiveStageComponent implements AfterViewInit, OnDestroy {
  readonly liveService = inject(SchoolLiveRoomService);
  readonly offlineService = inject(OfflineLiveRecordingsService);
  readonly mirrorService = new SchoolLiveRoomService();

  readonly context = input<LiveRequestContext | null>(null);
  readonly readOnlyAudit = input<boolean>(false);
  readonly switchToVisible = output<LiveRoomRecord>();
  readonly attendanceCommitted = output<{ roomId: string; committedCount: number }>();
  readonly recordingArchived = output<void>();
  readonly roomClosed = output<void>();

  @ViewChild('wbCanvas') wbCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('wbScrollContainer') wbScrollContainerRef?: ElementRef<HTMLElement>;
  @ViewChild('mirrorWbCanvas') mirrorWbCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('stageVideoGrid') stageVideoGridRef?: ElementRef<HTMLElement>;
  @ViewChild('stageContainer') stageContainerRef?: ElementRef<HTMLElement>;

  readonly stageTab = signal<'video' | 'whiteboard'>('video');
  readonly sideTab = signal<'participants' | 'chat'>('participants');
  readonly isFullscreen = signal<boolean>(true);
  readonly viewLayout = signal<'speaker' | 'grid'>('speaker');
  readonly videoFitMode = signal<'contain' | 'cover'>('contain');
  readonly hideSelfPip = signal<boolean>(false);
  readonly activeDrawer = signal<'none' | 'people' | 'chat' | 'tools'>('none');
  readonly pinnedPeerId = signal<string>('');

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
  readonly boardTool = signal<'pen' | 'eraser' | 'pan'>('pen');
  readonly boardTextDraft = signal<string>('');
  readonly boardTextSize = signal<'S' | 'M' | 'L'>('M');
  readonly extraBoardHeight = signal<number>(0);
  readonly boardScrolledUp = signal<boolean>(false);
  readonly hasUnseenBoardNotes = signal<boolean>(false);
  readonly elapsedSeconds = signal<number>(0);
  readonly paletteColors = ['#0f172a', '#2563eb', '#059669', '#dc2626', '#d97706'];
  readonly boardTextSizes: ReadonlyArray<{ key: 'S' | 'M' | 'L'; fontSize: number; lineHeight: number }> = [
    { key: 'S', fontSize: 18, lineHeight: 26 },
    { key: 'M', fontSize: 24, lineHeight: 34 },
    { key: 'L', fontSize: 34, lineHeight: 46 }
  ];
  readonly qualityOptions = LIVE_QUALITY_OPTIONS;

  readonly boardHeight = computed<number>(() =>
    this.computeRequiredBoardHeight(this.liveService.whiteboardStrokes(), this.extraBoardHeight())
  );

  readonly mirrorBoardHeight = computed<number>(() =>
    this.computeRequiredBoardHeight(this.mirrorService.whiteboardStrokes(), 0)
  );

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
  readonly remoteStreamEntries = computed<Array<{ peerId: string; stream: MediaStream }>>(() =>
    Object.entries(this.remoteStreams()).map(([peerId, stream]) => ({ peerId, stream }))
  );

  readonly remoteVisiblePeers = computed<LivePeerInfo[]>(() => {
    const selfId = this.liveService.selfPeerId();
    return this.liveService.roster().filter((p) => p.peerId !== selfId);
  });

  readonly primaryRemotePeer = computed<LivePeerInfo | null>(() => {
    const peers = this.remoteVisiblePeers();
    if (peers.length === 0) return null;
    const pinned = this.pinnedPeerId();
    if (pinned) {
      const match = peers.find((p) => p.peerId === pinned);
      if (match) return match;
    }
    const streams = this.remoteStreams();
    return (
      peers.find((p) => Boolean(streams[p.peerId]) && ['teacher', 'principal', 'owner'].includes(String(p.role || '').toLowerCase())) ||
      peers.find((p) => Boolean(streams[p.peerId])) ||
      peers.find((p) => ['teacher', 'principal', 'owner'].includes(String(p.role || '').toLowerCase())) ||
      peers[0]
    );
  });

  readonly secondaryRemotePeers = computed<LivePeerInfo[]>(() => {
    const main = this.primaryRemotePeer();
    if (!main) return [];
    return this.remoteVisiblePeers().filter((p) => p.peerId !== main.peerId);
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
    return this.isModerator() && !this.liveService.isStealthObserver() && !this.readOnlyAudit();
  });

  readonly roleCapabilitySummary = computed<string>(() => {
    const role = String(this.context()?.role || 'viewer').toLowerCase();
    if (this.readOnlyAudit() || this.liveService.isStealthObserver()) {
      return 'Watching quietly in Audit Read-Only Preview: students cannot see you and your mic, camera, chat & board controls stay off.';
    }
    if (role === 'teacher') {
      return 'Teacher: Turn on mic/camera, write or type notes on the Whiteboard, and save attendance.';
    }
    if (role === 'student') {
      return 'Student: Watch teacher video & live scrolling Whiteboard notes, raise hand, or ask doubts in chat.';
    }
    if (role === 'parent') {
      return 'Parent: Join Parent-Teacher meetings and ask questions via mic or chat when enabled.';
    }
    if (role === 'principal') {
      return 'Principal: Monitor class live, write on board, mute students, or assign a substitute teacher.';
    }
    return 'School Owner: Full classroom control — video, whiteboard, mute/remove, attendance, and end class.';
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
  private lastStrokeCount = 0;
  private measureCanvasCtx: CanvasRenderingContext2D | null = null;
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
        this.lastStrokeCount = 0;
        this.extraBoardHeight.set(0);
        this.boardScrolledUp.set(false);
        this.hasUnseenBoardNotes.set(false);
        this.boardTextDraft.set('');
        this.stageTab.set('video');
        this.isFullscreen.set(true);
        this.activeDrawer.set('none');
        this.pinnedPeerId.set('');
        if (this.studentMirrorOpen()) {
          this.closeStudentMirror();
        }
      }
    });

    effect(() => {
      const strokes = this.liveService.whiteboardStrokes();
      const draft = this.boardTextDraft();
      const targetH = this.boardHeight();
      const prevCount = this.lastStrokeCount;
      this.lastStrokeCount = strokes.length;

      if (strokes.length === 0) {
        this.hasAutoOpenedBoard = false;
        this.boardScrolledUp.set(false);
        this.hasUnseenBoardNotes.set(false);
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
        queueMicrotask(() => {
          this.redrawWhiteboard(
            strokes,
            this.wbCanvasRef?.nativeElement,
            targetH,
            this.canDrawWhiteboard() ? draft : ''
          );
          if (strokes.length > prevCount && this.isBoardScrolledAwayFromBottom()) {
            this.hasUnseenBoardNotes.set(true);
          }
        });
      }
    });

    effect(() => {
      const mirrorStrokes = this.mirrorService.whiteboardStrokes();
      const targetH = this.mirrorBoardHeight();
      if (this.studentMirrorOpen()) {
        queueMicrotask(() =>
          this.redrawWhiteboard(mirrorStrokes, this.mirrorWbCanvasRef?.nativeElement, targetH, '')
        );
      }
    });
  }

  ngAfterViewInit(): void {
    if (this.stageTab() === 'whiteboard') {
      this.redrawWhiteboard(
        this.liveService.whiteboardStrokes(),
        this.wbCanvasRef?.nativeElement,
        this.boardHeight(),
        this.canDrawWhiteboard() ? this.boardTextDraft() : ''
      );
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

  toggleFullscreen(): void {
    this.isFullscreen.update((v) => !v);
  }

  onEscapePressed(): void {
    if (this.showOfflineVault()) {
      this.showOfflineVault.set(false);
      return;
    }
    if (this.studentMirrorOpen()) {
      this.closeStudentMirror();
      return;
    }
    if (this.activeDrawer() !== 'none') {
      this.activeDrawer.set('none');
      return;
    }
    if (this.isFullscreen()) {
      this.isFullscreen.set(false);
    }
  }

  toggleViewLayout(): void {
    this.viewLayout.update((v) => (v === 'speaker' ? 'grid' : 'speaker'));
  }

  toggleVideoFitMode(): void {
    this.videoFitMode.update((v) => (v === 'contain' ? 'cover' : 'contain'));
  }

  toggleDrawer(target: 'people' | 'chat' | 'tools'): void {
    if (target === 'chat' || target === 'people') {
      const cur = this.activeDrawer();
      if (cur === 'chat' || cur === 'people') {
        this.activeDrawer.set('none');
      } else {
        this.activeDrawer.set(target);
      }
      return;
    }
    this.activeDrawer.update((cur) => (cur === target ? 'none' : target));
  }

  pinPeer(peerId: string): void {
    this.pinnedPeerId.set(peerId);
    this.viewLayout.set('speaker');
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
    setTimeout(() => {
      this.redrawWhiteboard(
        this.liveService.whiteboardStrokes(),
        this.wbCanvasRef?.nativeElement,
        this.boardHeight(),
        this.canDrawWhiteboard() ? this.boardTextDraft() : ''
      );
    }, 20);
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
    if (this.readOnlyAudit()) return;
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
    setTimeout(
      () =>
        this.redrawWhiteboard(
          this.mirrorService.whiteboardStrokes(),
          this.mirrorWbCanvasRef?.nativeElement,
          this.mirrorBoardHeight(),
          ''
        ),
      50
    );
  }

  closeStudentMirror(): void {
    this.mirrorService.leaveRoom();
    this.studentMirrorOpen.set(false);
  }

  sendMirrorTestChat(): void {
    if (this.readOnlyAudit()) return;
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
    if (this.readOnlyAudit()) return;
    const text = this.chatDraft().trim();
    if (!text) return;
    this.liveService.sendChatMessage(text);
    this.chatDraft.set('');
  }

  requestVisibleCoHost(): void {
    if (this.readOnlyAudit()) return;
    const active = this.room();
    if (active) {
      this.switchToVisible.emit(active);
    }
  }

  onCustomPollInput(evt: Event): void {
    const target = evt.target as HTMLInputElement | null;
    this.customPollQuestion.set(target?.value || '');
  }

  launchUnderstandingPoll(): void {
    if (this.readOnlyAudit()) return;
    this.liveService.launchPoll('Topic Samajh Aa Gaya?', ['Yes, Clear Hai', 'Thora Repeat Karein', 'Sawal Puchna Hai']);
    this.showPollLauncher.set(false);
    this.activeDrawer.set('none');
  }

  launchMcqPoll(): void {
    if (this.readOnlyAudit()) return;
    this.liveService.launchPoll('Quick MCQ Check — Sahi Option Chunein', ['Option A', 'Option B', 'Option C', 'Option D']);
    this.showPollLauncher.set(false);
    this.activeDrawer.set('none');
  }

  launchCustomYesNoPoll(): void {
    if (this.readOnlyAudit()) return;
    const q = this.customPollQuestion().trim();
    if (!q) return;
    this.liveService.launchPoll(q, ['Yes', 'No']);
    this.customPollQuestion.set('');
    this.showPollLauncher.set(false);
    this.activeDrawer.set('none');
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
    if (this.readOnlyAudit()) return;
    const ctx = this.context();
    if (!ctx) return;
    const action = active.isLocked ? 'unlock' : 'lock';
    const res = await this.liveService.sendRoomControl(ctx, active.id, action);
    if (res.ok) {
      this.liveService.syncRoomFlags({ isLocked: !active.isLocked });
    }
  }

  async toggleRoomChat(active: LiveRoomRecord): Promise<void> {
    if (this.readOnlyAudit()) return;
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
    if (this.readOnlyAudit()) return;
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

      if (this.stageTab() === 'whiteboard') {
        const areaH = compositeCanvas.height - headerH;
        compCtx.fillStyle = '#ffffff';
        compCtx.fillRect(0, headerH, compositeCanvas.width, areaH);
        const wbNative = this.wbCanvasRef?.nativeElement;
        if (wbNative && wbNative.width > 0 && wbNative.height > 0) {
          const srcW = wbNative.width;
          const aspectH = Math.min(wbNative.height, Math.round(srcW * (areaH / compositeCanvas.width)));
          const maxContentY = this.computeMaxContentY(this.liveService.whiteboardStrokes());
          const scroller = this.wbScrollContainerRef?.nativeElement;
          let srcY = Math.max(0, maxContentY + 80 - aspectH);
          if (scroller && scroller.scrollHeight > 0) {
            const logicalScrollY = Math.round((scroller.scrollTop / scroller.scrollHeight) * wbNative.height);
            srcY = Math.max(0, Math.min(wbNative.height - aspectH, logicalScrollY));
          } else {
            srcY = Math.max(0, Math.min(wbNative.height - aspectH, srcY));
          }
          compCtx.drawImage(wbNative, 0, srcY, srcW, aspectH, 0, headerH, compositeCanvas.width, areaH);
        }
      } else {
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
      this.activeDrawer.set('none');
      this.recordingNotice.set(`Recording at ${dlSpec.shortLabel} (${dlSpec.width}x${dlSpec.height})`);
    } catch {
      this.cleanupRecordingResources();
      this.recordingNotice.set('Unable to start offline recording on this browser stream.');
    }
  }

  async uploadOfflineMetaToCloud(item: OfflineLiveRecordingMeta): Promise<void> {
    if (this.readOnlyAudit()) return;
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
    if (this.readOnlyAudit()) return;
    const ctx = this.context();
    const active = this.room();
    if (!ctx || !active) return;
    this.liveService.issueHostWsControl('mute_all');
    await this.liveService.sendRoomControl(ctx, active.id, 'mute_all');
  }

  async onCommitAttendance(): Promise<void> {
    if (this.readOnlyAudit()) return;
    const ctx = this.context();
    const active = this.room();
    if (!ctx || !active) return;
    const res = await this.liveService.commitAttendance(ctx, active.id);
    if (res.ok) {
      this.attendanceCommitted.emit({ roomId: active.id, committedCount: Number(res.committedCount || 0) });
      this.activeDrawer.set('none');
    }
  }

  async onEndRoomForAll(): Promise<void> {
    if (this.readOnlyAudit()) return;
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

  selectPenColor(color: string): void {
    this.penColor.set(color);
    if (this.boardTool() !== 'pen') {
      this.boardTool.set('pen');
    }
  }

  setBoardTextSize(size: 'S' | 'M' | 'L'): void {
    this.boardTextSize.set(size);
  }

  onBoardTextInput(evt: Event): void {
    const target = evt.target as HTMLInputElement | null;
    this.boardTextDraft.set(target?.value || '');
  }

  commitBoardText(): void {
    if (!this.canDrawWhiteboard()) return;
    const text = this.boardTextDraft().trim();
    if (!text) return;

    const spec = this.boardTextSizes.find((s) => s.key === this.boardTextSize()) || this.boardTextSizes[1];
    const strokes = this.liveService.whiteboardStrokes();
    const ctx = this.getMeasureContext();
    const placement = this.computeSmartTextPlacement(text, spec.fontSize, spec.lineHeight, strokes, ctx);

    const textStroke: LiveWhiteboardStroke = {
      id: `WBT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'text',
      points: [[placement.x, placement.y]],
      color: this.boardTool() === 'eraser' ? '#0f172a' : this.penColor(),
      width: 2,
      authorName: this.context()?.userName || 'Host',
      text,
      x: placement.x,
      y: placement.y,
      fontSize: spec.fontSize,
      maxWidth: placement.maxWidth,
      lineHeight: spec.lineHeight,
      createdAt: Date.now()
    };

    this.boardTextDraft.set('');
    this.liveService.pushWhiteboardStroke(textStroke);
    if (this.isBoardScrolledAwayFromBottom()) {
      this.hasUnseenBoardNotes.set(true);
    }
  }

  addBoardSpace(): void {
    if (!this.canDrawWhiteboard()) return;
    this.extraBoardHeight.update((h) => h + 360);
  }

  undoLastBoardItem(): void {
    if (!this.canDrawWhiteboard()) return;
    this.liveService.undoWhiteboardStroke();
  }

  private isBoardScrolledAwayFromBottom(): boolean {
    const el = this.wbScrollContainerRef?.nativeElement;
    if (!el) return false;
    return el.scrollHeight - el.scrollTop - el.clientHeight > 100;
  }

  onBoardScroll(): void {
    const scrolledAway = this.isBoardScrolledAwayFromBottom();
    this.boardScrolledUp.set(scrolledAway);
    if (!scrolledAway) {
      this.hasUnseenBoardNotes.set(false);
    }
  }

  scrollBoardToTop(): void {
    const el = this.wbScrollContainerRef?.nativeElement;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      el.scrollTop = 0;
    }
  }

  scrollBoardStep(deltaY: number): void {
    const el = this.wbScrollContainerRef?.nativeElement;
    if (!el) return;
    const nextTop = Math.max(0, el.scrollTop + deltaY);
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: nextTop, behavior: 'smooth' });
    } else {
      el.scrollTop = nextTop;
    }
  }

  scrollBoardToBottom(smooth = true): void {
    const el = this.wbScrollContainerRef?.nativeElement;
    if (!el) return;
    this.boardScrolledUp.set(false);
    this.hasUnseenBoardNotes.set(false);
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }

  onBoardPointerDown(evt: PointerEvent): void {
    if (!this.canDrawWhiteboard() || this.boardTool() === 'pan') return;
    const pt = this.getCanvasPoint(evt);
    if (!pt) return;
    this.isDrawing = true;
    this.currentStrokePoints = [pt];
    const isErase = this.boardTool() === 'eraser';
    const preview: LiveWhiteboardStroke = {
      id: 'preview',
      kind: isErase ? 'eraser' : 'stroke',
      points: this.currentStrokePoints,
      color: isErase ? '#ffffff' : this.penColor(),
      width: isErase ? 26 : 3
    };
    this.redrawWhiteboard(
      [...this.liveService.whiteboardStrokes(), preview],
      this.wbCanvasRef?.nativeElement,
      this.boardHeight(),
      ''
    );
  }

  onBoardPointerMove(evt: PointerEvent): void {
    if (!this.isDrawing || !this.canDrawWhiteboard() || this.boardTool() === 'pan') return;
    const pt = this.getCanvasPoint(evt);
    if (!pt) return;
    this.currentStrokePoints.push(pt);
    const isErase = this.boardTool() === 'eraser';
    const preview: LiveWhiteboardStroke = {
      id: 'preview',
      kind: isErase ? 'eraser' : 'stroke',
      points: this.currentStrokePoints,
      color: isErase ? '#ffffff' : this.penColor(),
      width: isErase ? 26 : 3
    };
    this.redrawWhiteboard(
      [...this.liveService.whiteboardStrokes(), preview],
      this.wbCanvasRef?.nativeElement,
      this.boardHeight(),
      ''
    );
  }

  onBoardPointerUp(): void {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    if (this.currentStrokePoints.length > 0) {
      const isErase = this.boardTool() === 'eraser';
      const stroke: LiveWhiteboardStroke = {
        id: `WB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: isErase ? 'eraser' : 'stroke',
        points: [...this.currentStrokePoints],
        color: isErase ? '#ffffff' : this.penColor(),
        width: isErase ? 26 : 3,
        authorName: this.context()?.userName || 'Host',
        createdAt: Date.now()
      };
      this.liveService.pushWhiteboardStroke(stroke);
    }
    this.currentStrokePoints = [];
  }

  clearBoard(): void {
    if (!this.canDrawWhiteboard()) return;
    this.extraBoardHeight.set(0);
    this.boardScrolledUp.set(false);
    this.hasUnseenBoardNotes.set(false);
    this.liveService.clearWhiteboard();
    this.scrollBoardToTop();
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

  private getMeasureContext(): CanvasRenderingContext2D | null {
    const liveCtx = this.wbCanvasRef?.nativeElement?.getContext('2d');
    if (liveCtx) return liveCtx;
    if (this.measureCanvasCtx) return this.measureCanvasCtx;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 100;
      this.measureCanvasCtx = c.getContext('2d');
      return this.measureCanvasCtx;
    }
    return null;
  }

  private wrapTextLines(
    ctx: CanvasRenderingContext2D | null,
    text: string,
    fontSize: number,
    maxWidth: number
  ): string[] {
    const raw = String(text || '').trim();
    if (!raw) return [];
    const safeMaxW = Math.max(120, maxWidth);
    const measure = (str: string): number => {
      if (!ctx) return str.length * fontSize * 0.56;
      return ctx.measureText(str).width;
    };
    if (ctx) {
      ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    }

    const paragraphs = raw.split(/\r?\n/);
    const lines: string[] = [];
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        lines.push('');
        continue;
      }
      let currentLine = '';
      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        if (measure(candidate) <= safeMaxW) {
          currentLine = candidate;
        } else {
          if (currentLine) lines.push(currentLine);
          if (measure(word) <= safeMaxW) {
            currentLine = word;
          } else {
            // Break extra-long word/formula across lines cleanly
            let chunk = '';
            for (const ch of word) {
              if (measure(chunk + ch) > safeMaxW && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            currentLine = chunk;
          }
        }
      }
      if (currentLine) lines.push(currentLine);
    }
    return lines.length > 0 ? lines : [raw];
  }

  private getItemBoundingBox(
    item: LiveWhiteboardStroke,
    ctx: CanvasRenderingContext2D | null
  ): { minX: number; minY: number; maxX: number; maxY: number; isText: boolean } | null {
    if (item.kind === 'eraser') return null;
    if (item.kind === 'text' && item.text) {
      const fontSize = item.fontSize || 24;
      const lineH = item.lineHeight || Math.round(fontSize * 1.4);
      const maxW = item.maxWidth || 872;
      const x = item.x ?? item.points?.[0]?.[0] ?? 44;
      const y = item.y ?? item.points?.[0]?.[1] ?? 48;
      const lines = this.wrapTextLines(ctx, item.text, fontSize, maxW);
      let measuredMaxW = 0;
      if (ctx) {
        ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
        for (const l of lines) {
          measuredMaxW = Math.max(measuredMaxW, ctx.measureText(l).width);
        }
      } else {
        measuredMaxW = Math.min(maxW, (item.text.length || 8) * fontSize * 0.56);
      }
      return {
        minX: x,
        minY: y,
        maxX: x + Math.max(24, measuredMaxW),
        maxY: y + Math.max(lineH, lines.length * lineH),
        isText: true
      };
    }
    if (!item.points?.length) return null;
    const pad = Math.max(4, Math.ceil((item.width || 3) / 2));
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of item.points) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
      isText: false
    };
  }

  private boxesIntersect(
    a: { minX: number; minY: number; maxX: number; maxY: number },
    b: { minX: number; minY: number; maxX: number; maxY: number },
    margin = 10
  ): boolean {
    return !(
      a.maxX + margin <= b.minX ||
      a.minX - margin >= b.maxX ||
      a.maxY + margin <= b.minY ||
      a.minY - margin >= b.maxY
    );
  }

  private computeSmartTextPlacement(
    text: string,
    fontSize: number,
    lineHeight: number,
    strokes: LiveWhiteboardStroke[],
    ctx: CanvasRenderingContext2D | null
  ): { x: number; y: number; maxWidth: number; lines: string[]; boxWidth: number; boxHeight: number } {
    const leftX = 44;
    const rightEdge = 916;
    const fullWidth = rightEdge - leftX;
    const boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number; isText: boolean }> = [];
    for (const s of strokes) {
      const box = this.getItemBoundingBox(s, ctx);
      if (box) boxes.push(box);
    }

    const fullLines = this.wrapTextLines(ctx, text, fontSize, fullWidth);
    const fullBlockH = Math.max(lineHeight, fullLines.length * lineHeight);
    let singleLineW = text.length * fontSize * 0.56;
    if (ctx) {
      ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      singleLineW = ctx.measureText(text).width;
    }

    if (boxes.length === 0) {
      return {
        x: leftX,
        y: 48,
        maxWidth: fullWidth,
        lines: fullLines,
        boxWidth: Math.min(fullWidth, Math.max(40, singleLineW)),
        boxHeight: fullBlockH
      };
    }

    const lastBox = boxes[boxes.length - 1];

    // If teacher just sketched on the left half and typed a concise note/label, place cleanly in open right space
    if (!lastBox.isText && singleLineW <= 390) {
      let bandMaxX = lastBox.maxX;
      for (const b of boxes) {
        if (!(b.maxY < lastBox.minY || b.minY > lastBox.maxY)) {
          bandMaxX = Math.max(bandMaxX, b.maxX);
        }
      }
      if (bandMaxX <= 460) {
        const sideX = Math.max(480, Math.ceil(bandMaxX + 28));
        const sideMaxW = rightEdge - sideX;
        const sideY = Math.max(48, Math.round(lastBox.minY));
        const sideLines = this.wrapTextLines(ctx, text, fontSize, sideMaxW);
        const sideH = Math.max(lineHeight, sideLines.length * lineHeight);
        const sideW = Math.min(sideMaxW, Math.max(40, singleLineW));
        const candidateRect = { minX: sideX, minY: sideY, maxX: sideX + sideW, maxY: sideY + sideH };
        if (sideMaxW >= 220 && !boxes.some((b) => this.boxesIntersect(candidateRect, b, 10))) {
          return {
            x: sideX,
            y: sideY,
            maxWidth: sideMaxW,
            lines: sideLines,
            boxWidth: sideW,
            boxHeight: sideH
          };
        }
      }
    }

    // Default chat-style downward flow: stack cleanly below prior text or drawing without overlapping any ink
    let maxTextBottom = 0;
    for (const b of boxes) {
      if (b.isText && b.maxY > maxTextBottom) {
        maxTextBottom = b.maxY;
      }
    }
    let y = Math.max(48, Math.round(Math.max(lastBox.maxY, maxTextBottom) + 16));
    const estW = Math.min(fullWidth, Math.max(40, singleLineW));
    for (let guard = 0; guard < 80; guard++) {
      const rect = { minX: leftX, minY: y, maxX: leftX + estW, maxY: y + fullBlockH };
      const hit = boxes.filter((b) => this.boxesIntersect(rect, b, 10));
      if (hit.length === 0) break;
      let nextY = y + lineHeight;
      for (const h of hit) {
        if (h.maxY + 14 > nextY) nextY = Math.ceil(h.maxY + 14);
      }
      y = nextY;
    }

    return {
      x: leftX,
      y,
      maxWidth: fullWidth,
      lines: fullLines,
      boxWidth: estW,
      boxHeight: fullBlockH
    };
  }

  private computeMaxContentY(strokes: LiveWhiteboardStroke[]): number {
    const ctx = this.getMeasureContext();
    let maxY = 0;
    for (const s of strokes) {
      if (s.kind === 'text' && s.text) {
        const fontSize = s.fontSize || 24;
        const lineH = s.lineHeight || Math.round(fontSize * 1.4);
        const y = s.y ?? s.points?.[0]?.[1] ?? 48;
        const lines = this.wrapTextLines(ctx, s.text, fontSize, s.maxWidth || 872);
        const bottom = y + Math.max(lineH, lines.length * lineH);
        if (bottom > maxY) maxY = bottom;
      } else if (s.points?.length) {
        for (const pt of s.points) {
          if (pt[1] > maxY) maxY = pt[1];
        }
      }
    }
    return maxY;
  }

  private computeRequiredBoardHeight(strokes: LiveWhiteboardStroke[], extraHeight: number): number {
    const contentBottom = this.computeMaxContentY(strokes);
    const dynamicMin = contentBottom > 0 ? Math.ceil((contentBottom + 240) / 360) * 360 : 640;
    return Math.max(640, dynamicMin, 640 + extraHeight);
  }

  private redrawWhiteboard(
    strokes: LiveWhiteboardStroke[],
    canvas: HTMLCanvasElement | undefined,
    targetHeight?: number,
    ghostDraftText = ''
  ): void {
    if (!canvas) return;
    const isMainBoard = canvas === this.wbCanvasRef?.nativeElement;
    const scroller = isMainBoard ? this.wbScrollContainerRef?.nativeElement : undefined;
    const savedScrollTop = scroller ? scroller.scrollTop : 0;

    const h = targetHeight ?? this.computeRequiredBoardHeight(strokes, 0);
    const heightChanged = canvas.height !== h;
    if (heightChanged) {
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle ruled notebook grid lines so vertical scrolling feels structured
    ctx.save();
    ctx.lineWidth = 1;
    for (let gy = 60; gy < canvas.height; gy += 60) {
      ctx.beginPath();
      ctx.strokeStyle = gy % 720 === 0 ? '#e2e8f0' : '#f1f5f9';
      ctx.moveTo(24, gy);
      ctx.lineTo(canvas.width - 24, gy);
      ctx.stroke();
    }
    ctx.restore();

    for (const stroke of strokes) {
      if (stroke.kind === 'text' && stroke.text) {
        const fontSize = stroke.fontSize || 24;
        const lineHeight = stroke.lineHeight || Math.round(fontSize * 1.4);
        const x = stroke.x ?? stroke.points?.[0]?.[0] ?? 44;
        const y = stroke.y ?? stroke.points?.[0]?.[1] ?? 48;
        const maxWidth = stroke.maxWidth || 872;
        const lines = this.wrapTextLines(ctx, stroke.text, fontSize, maxWidth);

        ctx.save();
        ctx.fillStyle = stroke.color || '#0f172a';
        ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
        ctx.textBaseline = 'top';
        lines.forEach((line, idx) => {
          ctx.fillText(line, x, y + idx * lineHeight);
        });
        ctx.restore();
        continue;
      }

      if (!stroke.points?.length) continue;
      const strokeColor = stroke.kind === 'eraser' ? '#ffffff' : stroke.color || '#0f172a';
      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.fillStyle = strokeColor;
        ctx.arc(stroke.points[0][0], stroke.points[0][1], Math.max(1.5, (stroke.width || 3) / 2), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = stroke.width || 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.moveTo(stroke.points[0][0], stroke.points[0][1]);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i][0], stroke.points[i][1]);
      }
      ctx.stroke();
    }

    // Live auto-space preview outline while teacher is typing on keyboard
    const trimmedDraft = ghostDraftText.trim();
    if (trimmedDraft) {
      const spec = this.boardTextSizes.find((s) => s.key === this.boardTextSize()) || this.boardTextSizes[1];
      const placement = this.computeSmartTextPlacement(trimmedDraft, spec.fontSize, spec.lineHeight, strokes, ctx);
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.7)';
      ctx.fillStyle = 'rgba(240, 249, 255, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(placement.x - 8, placement.y - 6, placement.boxWidth + 16, placement.boxHeight + 12);
      ctx.strokeRect(placement.x - 8, placement.y - 6, placement.boxWidth + 16, placement.boxHeight + 12);
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = this.boardTool() === 'eraser' ? '#0f172a' : this.penColor();
      ctx.font = `600 ${spec.fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = 'top';
      placement.lines.forEach((line, idx) => {
        ctx.fillText(line, placement.x, placement.y + idx * spec.lineHeight);
      });
      ctx.restore();
    }

    if (heightChanged && scroller && Math.abs(scroller.scrollTop - savedScrollTop) > 1) {
      scroller.scrollTop = savedScrollTop;
    }
  }
}
