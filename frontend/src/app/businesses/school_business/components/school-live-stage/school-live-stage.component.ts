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
import { SchoolLiveRoomService } from '../../services/school-live-room.service';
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
  imports: [CommonModule, MatIconModule, ScsMediaStreamDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (room(); as active) {
      <section class="flex flex-col bg-slate-950 text-slate-100 rounded-xl border border-slate-800 overflow-hidden shadow-lg">
        <!-- Studio Header Bar -->
        <header class="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 bg-slate-900 border-b border-slate-800">
          <div class="min-w-0">
            <div class="flex items-center gap-2.5 text-sm font-semibold text-white truncate">
              <mat-icon class="!w-5 !h-5 !text-[20px] text-emerald-400">sensors</mat-icon>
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

          <div class="flex items-center gap-2 shrink-0">
            <div class="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
              <button
                type="button"
                (click)="stageTab.set('video')"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0"
                [class]="stageTab() === 'video' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">grid_view</mat-icon>
                <span>Stage Video</span>
              </button>
              <button
                type="button"
                (click)="setWhiteboardTab()"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0"
                [class]="stageTab() === 'whiteboard' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">draw</mat-icon>
                <span>Whiteboard</span>
              </button>
            </div>

            <button
              type="button"
              (click)="leaveSession()"
              class="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">call_end</mat-icon>
              <span>Leave</span>
            </button>
          </div>
        </header>

        <!-- Owner / Principal Stealth Observe Audit Banner -->
        @if (liveService.isStealthObserver()) {
          <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 bg-amber-950/60 border-b border-amber-800/60 text-xs text-amber-200">
            <div class="flex items-center gap-2">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-amber-400">visibility_off</mat-icon>
              <span>
                <strong class="font-semibold text-amber-100">Silent Observe Active:</strong>
                Your camera and mic are locked off and hidden from students & participants.
              </span>
            </div>
            <button
              type="button"
              (click)="requestVisibleCoHost()"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">record_voice_over</mat-icon>
              <span>Join Visibly as Co-Host</span>
            </button>
          </div>
        }

        @if (liveService.mutedAllNotice()) {
          <div class="flex items-center justify-between px-5 py-2 bg-slate-900 border-b border-slate-800 text-xs text-amber-300">
            <span>{{ liveService.mutedAllNotice() }}</span>
            <button type="button" (click)="liveService.mutedAllNotice.set('')" class="text-slate-400 hover:text-white">Dismiss</button>
          </div>
        }

        @if (liveService.connectionError()) {
          <div class="flex items-center gap-2 px-5 py-2 bg-rose-950/50 border-b border-rose-900/60 text-xs text-rose-200">
            <mat-icon class="!w-4 !h-4 !text-[16px] text-rose-400">warning</mat-icon>
            <span>{{ liveService.connectionError() }}</span>
          </div>
        }

        <!-- Main Studio Body -->
        <div class="grid grid-cols-1 lg:grid-cols-12 min-h-[480px]">
          <!-- Primary Media / Whiteboard Viewport -->
          <div class="lg:col-span-9 p-4 flex flex-col gap-3 bg-slate-950">
            @if (stageTab() === 'video') {
              <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 flex-1 auto-rows-fr">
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
                        [class]="liveService.screenSharing() ? '' : '-scale-x-100'"
                      ></video>
                    } @else {
                      <div class="flex flex-col items-center gap-2 text-slate-400">
                        <div class="w-14 h-14 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-semibold text-white">
                          {{ getInitials(context()?.userName || context()?.role || 'You') }}
                        </div>
                        <span class="text-xs text-slate-400">
                          {{ liveService.canPublish() ? 'Camera Off' : 'Listen / View Mode' }}
                        </span>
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
                      <div class="flex flex-col items-center gap-2 text-slate-400">
                        <div class="w-14 h-14 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-semibold text-white">
                          {{ getInitials(peer.userName) }}
                        </div>
                        <span class="text-xs text-slate-400 capitalize">
                          {{ peer.role }} {{ peer.videoEnabled ? '· Connecting stream' : '· Audio / Active' }}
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

                @if (remoteVisiblePeers().length === 0 && liveService.isStealthObserver()) {
                  <div class="col-span-full flex flex-col items-center justify-center py-16 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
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
                  <div class="flex items-center gap-2">
                    <span class="font-medium text-slate-200">Interactive Class Board</span>
                    <span aria-hidden="true" class="text-slate-600">·</span>
                    <span class="text-slate-400">
                      {{ canDrawWhiteboard() ? 'Draw live with mouse or touch' : 'View-only mode' }}
                    </span>
                  </div>
                  @if (canDrawWhiteboard()) {
                    <div class="flex items-center gap-2">
                      @for (c of paletteColors; track c) {
                        <button
                          type="button"
                          (click)="penColor.set(c)"
                          class="w-5 h-5 rounded-full border transition-transform"
                          [style.backgroundColor]="c"
                          [class]="penColor() === c ? 'border-white scale-110' : 'border-slate-700'"
                          [attr.aria-label]="'Color ' + c"
                        ></button>
                      }
                      <button
                        type="button"
                        (click)="clearBoard()"
                        class="flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium whitespace-nowrap"
                      >
                        <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">delete_sweep</mat-icon>
                        <span>Clear</span>
                      </button>
                    </div>
                  }
                </div>
                <div class="relative flex-1 min-h-[360px] rounded-xl overflow-hidden border border-slate-800 bg-white">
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

          <!-- Side Rail: Participants & Live Chat -->
          <aside class="lg:col-span-3 flex flex-col bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800">
            <div class="flex items-center gap-1 p-2 border-b border-slate-800">
              <button
                type="button"
                (click)="sideTab.set('participants')"
                class="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
                [class]="sideTab() === 'participants' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">group</mat-icon>
                <span>Participants ({{ liveService.roster().length }})</span>
              </button>
              <button
                type="button"
                (click)="sideTab.set('chat')"
                class="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
                [class]="sideTab() === 'chat' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">chat</mat-icon>
                <span>Chat ({{ liveService.chatMessages().length }})</span>
              </button>
            </div>

            @if (sideTab() === 'participants') {
              <div class="flex-1 overflow-y-auto p-3 space-y-2 max-h-[430px]">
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
                          class="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-amber-300"
                        >
                          <mat-icon class="!w-4 !h-4 !text-[16px]">mic_off</mat-icon>
                        </button>
                        <button
                          type="button"
                          (click)="liveService.issueHostWsControl('kick_peer', p.peerId)"
                          title="Remove from room"
                          class="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400"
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
              <div class="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[370px]">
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
                  class="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 transition-colors"
                  aria-label="Send message"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">send</mat-icon>
                </button>
              </div>
            }
          </aside>
        </div>

        <!-- Studio Bottom Dock -->
        <footer class="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-slate-900 border-t border-slate-800">
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              (click)="liveService.toggleAudio()"
              [disabled]="liveService.isStealthObserver()"
              class="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              [class]="liveService.audioEnabled() ? 'bg-slate-800 border-slate-700 text-white' : 'bg-rose-950/70 border-rose-800 text-rose-200'"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">{{ liveService.audioEnabled() ? 'mic' : 'mic_off' }}</mat-icon>
              <span>{{ liveService.audioEnabled() ? 'Mute Mic' : 'Unmute Mic' }}</span>
            </button>

            <button
              type="button"
              (click)="liveService.toggleVideo()"
              [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
              class="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              [class]="liveService.videoEnabled() ? 'bg-slate-800 border-slate-700 text-white' : 'bg-rose-950/70 border-rose-800 text-rose-200'"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">{{ liveService.videoEnabled() ? 'videocam' : 'videocam_off' }}</mat-icon>
              <span>{{ liveService.videoEnabled() ? 'Stop Video' : 'Start Video' }}</span>
            </button>

            <button
              type="button"
              (click)="liveService.toggleScreenShare()"
              [disabled]="liveService.isStealthObserver() || !liveService.canPublish()"
              class="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              [class]="liveService.screenSharing() ? 'bg-emerald-700 border-emerald-600 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:text-white'"
            >
              <mat-icon class="!w-4 !h-4 !text-[16px]">present_to_all</mat-icon>
              <span>{{ liveService.screenSharing() ? 'Stop Share' : 'Share Screen' }}</span>
            </button>

            @if (!liveService.isStealthObserver()) {
              <button
                type="button"
                (click)="liveService.toggleHandRaise()"
                class="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0"
                [class]="liveService.handRaised() ? 'bg-amber-600 border-amber-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:text-white'"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">front_hand</mat-icon>
                <span>{{ liveService.handRaised() ? 'Lower Hand' : 'Raise Hand' }}</span>
              </button>
            }
          </div>

          @if (isModerator()) {
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                (click)="onMuteAllStudents()"
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 whitespace-nowrap shrink-0"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">volume_off</mat-icon>
                <span>Mute All Students</span>
              </button>
              <button
                type="button"
                (click)="onCommitAttendance()"
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">fact_check</mat-icon>
                <span>Commit Attendance</span>
              </button>
              <button
                type="button"
                (click)="onEndRoomForAll()"
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-700 hover:bg-rose-600 text-white whitespace-nowrap shrink-0"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">power_settings_new</mat-icon>
                <span>End Room</span>
              </button>
            </div>
          }
        </footer>
      </section>
    }
  `
})
export class SchoolLiveStageComponent implements AfterViewInit, OnDestroy {
  readonly liveService = inject(SchoolLiveRoomService);

  readonly context = input<LiveRequestContext | null>(null);
  readonly switchToVisible = output<LiveRoomRecord>();
  readonly attendanceCommitted = output<{ roomId: string; committedCount: number }>();
  readonly roomClosed = output<void>();

  @ViewChild('wbCanvas') wbCanvasRef?: ElementRef<HTMLCanvasElement>;

  readonly stageTab = signal<'video' | 'whiteboard'>('video');
  readonly sideTab = signal<'participants' | 'chat'>('participants');
  readonly chatDraft = signal<string>('');
  readonly penColor = signal<string>('#0f172a');
  readonly elapsedSeconds = signal<number>(0);
  readonly paletteColors = ['#0f172a', '#2563eb', '#059669', '#dc2626', '#d97706'];

  readonly room = this.liveService.activeRoom;
  readonly remoteStreams = this.liveService.remoteStreams;

  readonly remoteVisiblePeers = computed<LivePeerInfo[]>(() => {
    const selfId = this.liveService.selfPeerId();
    return this.liveService.roster().filter((p) => p.peerId !== selfId);
  });

  readonly isModerator = computed<boolean>(() => {
    const role = String(this.context()?.role || '').toLowerCase();
    return ['owner', 'super_admin', 'client_admin', 'admin', 'principal', 'teacher'].includes(role);
  });

  readonly canDrawWhiteboard = computed<boolean>(() => {
    return this.isModerator() && !this.liveService.isStealthObserver();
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

  constructor() {
    this.clockInterval = setInterval(() => {
      if (this.liveService.activeRoom()) {
        this.elapsedSeconds.update((v) => v + 1);
      }
    }, 1000);

    effect(() => {
      const strokes = this.liveService.whiteboardStrokes();
      if (this.stageTab() === 'whiteboard') {
        queueMicrotask(() => this.redrawWhiteboard(strokes));
      }
    });
  }

  ngAfterViewInit(): void {
    if (this.stageTab() === 'whiteboard') {
      this.redrawWhiteboard(this.liveService.whiteboardStrokes());
    }
  }

  ngOnDestroy(): void {
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
  }

  setWhiteboardTab(): void {
    this.stageTab.set('whiteboard');
    setTimeout(() => this.redrawWhiteboard(this.liveService.whiteboardStrokes()), 20);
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
    this.liveService.issueHostWsControl('end_room');
    await this.liveService.sendRoomControl(ctx, active.id, 'end_room');
    this.liveService.leaveRoom();
    this.roomClosed.emit();
  }

  leaveSession(): void {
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
    this.redrawWhiteboard([...this.liveService.whiteboardStrokes(), preview]);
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

  private redrawWhiteboard(strokes: LiveWhiteboardStroke[]): void {
    const canvas = this.wbCanvasRef?.nativeElement;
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
