import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewChild,
  computed,
  effect,
  input,
  output
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { LiveRoomRecord, LiveWhiteboardStroke } from '../../models/school-live-class.models';
import {
  computeRequiredWhiteboardHeight,
  renderWhiteboardStrokesToCanvas
} from '../../utils/live-whiteboard-canvas.util';

@Component({
  selector: 'app-saved-whiteboard-modal',
  imports: [CommonModule, MatIconModule],
  styleUrl: '../../school-dashboard/school-dashboard-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape()'
  },
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-[1200] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        (click)="onBackdropClick($event)"
      >
        <div
          class="w-full max-w-4xl max-h-[92vh] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
          (click)="$event.stopPropagation()"
        >
          <!-- Modal Header -->
          <div class="shrink-0 px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span class="font-semibold text-indigo-700">{{ room()?.subject || 'Class Notes' }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ room()?.targetGrade || 'All Classes' }}{{ room()?.targetSection ? ' (' + room()?.targetSection + ')' : '' }}</span>
                @if (locationLabel()) {
                  <span aria-hidden="true">·</span>
                  <span>{{ locationLabel() }}</span>
                }
              </div>
              <h3 class="text-base sm:text-lg font-bold text-slate-900 truncate">
                {{ room()?.title || 'Saved Classroom Whiteboard' }}
              </h3>
              <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Teacher: <strong class="text-slate-800">{{ room()?.substituteTeacherName || room()?.hostName || updatedBy() || 'Faculty' }}</strong></span>
                <span aria-hidden="true">·</span>
                <span>{{ timeSummaryLabel() }}</span>
                @if (expiryCountdownLabel()) {
                  <span aria-hidden="true">·</span>
                  <span class="text-amber-700 font-semibold">{{ expiryCountdownLabel() }}</span>
                }
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              @if (strokes().length > 0 && !loading()) {
                <button
                  type="button"
                  (click)="downloadNotesPng()"
                  class="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <mat-icon class="!w-4 !h-4 !text-[16px]">download</mat-icon>
                  <span>Download PNG</span>
                </button>
              }
              <button
                type="button"
                (click)="closed.emit()"
                aria-label="Close Whiteboard Notes"
                class="min-h-[38px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <mat-icon class="!w-4 !h-4 !text-[16px]">close</mat-icon>
                <span>Close</span>
              </button>
            </div>
          </div>

          <!-- Normal Scrollable Board Body -->
          <div class="flex-1 min-h-0 overflow-y-auto bg-slate-100 p-3 sm:p-5">
            @if (loading()) {
              <div class="py-16 text-center text-sm text-slate-500">
                Loading saved whiteboard notes...
              </div>
            } @else if (error()) {
              <div class="p-6 rounded-xl bg-rose-50 border border-rose-200 text-center text-xs text-rose-800 font-medium">
                {{ error() }}
              </div>
            } @else if (strokes().length === 0) {
              <div class="py-16 px-4 rounded-xl bg-white border border-slate-200 text-center space-y-2">
                <mat-icon class="!w-10 !h-10 !text-[40px] text-slate-300 mx-auto">edit_note</mat-icon>
                <p class="text-sm font-semibold text-slate-700">No saved whiteboard notes available for this class.</p>
                <p class="text-xs text-slate-500 max-w-md mx-auto">
                  Notes written by teachers during live class stay saved here for 24 hours so students can scroll and revise anytime.
                </p>
              </div>
            } @else {
              <div class="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <canvas
                  #savedWbCanvas
                  width="960"
                  [attr.height]="canvasHeight()"
                  class="w-full h-auto block"
                ></canvas>
              </div>
            }
          </div>

          <!-- Quiet Footer -->
          <div class="shrink-0 px-4 sm:px-6 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>Scroll up or down freely to read all notes written during this session.</span>
            <span class="tabular-nums">{{ strokes().length }} board item(s) saved for 24 hours</span>
          </div>
        </div>
      </div>
    }
  `
})
export class SavedWhiteboardModalComponent {
  readonly open = input<boolean>(false);
  readonly loading = input<boolean>(false);
  readonly error = input<string>('');
  readonly room = input<LiveRoomRecord | null>(null);
  readonly strokes = input<LiveWhiteboardStroke[]>([]);
  readonly expiresAt = input<string>('');
  readonly updatedBy = input<string>('');
  readonly closed = output<void>();

  @ViewChild('savedWbCanvas') savedWbCanvasRef?: ElementRef<HTMLCanvasElement>;

  readonly canvasHeight = computed<number>(() =>
    computeRequiredWhiteboardHeight(this.strokes(), 0)
  );

  readonly locationLabel = computed<string>(() => {
    const r = this.room();
    if (!r) return '';
    const branch = r.branchName || r.branchId || '';
    const wing = r.wingName || r.wingId || '';
    if (branch && wing) return `${branch} · ${wing}`;
    return branch || wing;
  });

  readonly timeSummaryLabel = computed<string>(() => {
    const r = this.room();
    if (!r) return '';
    const dateStr = r.scheduledDate || '';
    const start = r.startTime || '';
    const end = r.endTime || '';
    const range = start && end ? `${start} - ${end}` : start;
    return [dateStr, range].filter(Boolean).join(' · ');
  });

  readonly expiryCountdownLabel = computed<string>(() => {
    const raw = this.expiresAt();
    if (!raw) return '';
    const diffMs = new Date(raw).getTime() - Date.now();
    if (Number.isNaN(diffMs) || diffMs <= 0) return 'Expires soon';
    const hrs = Math.floor(diffMs / 3_600_000);
    const mins = Math.floor((diffMs % 3_600_000) / 60_000);
    if (hrs > 0) return `Saved for ${hrs}h ${mins}m more`;
    return `Saved for ${Math.max(1, mins)}m more`;
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const list = this.strokes();
      const h = this.canvasHeight();
      const isLoading = this.loading();
      if (isOpen && !isLoading && list.length > 0) {
        setTimeout(() => {
          renderWhiteboardStrokesToCanvas(list, this.savedWbCanvasRef?.nativeElement, h);
        }, 15);
      }
    });
  }

  onEscape(): void {
    if (this.open()) {
      this.closed.emit();
    }
  }

  onBackdropClick(evt: MouseEvent): void {
    if (evt.target === evt.currentTarget) {
      this.closed.emit();
    }
  }

  downloadNotesPng(): void {
    const canvas = this.savedWbCanvasRef?.nativeElement;
    if (!canvas || typeof document === 'undefined') return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `class-notes-${this.room()?.roomCode || 'whiteboard'}.png`;
    link.click();
  }
}
