import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { SharedBarcodeComponent, SharedQrCodeComponent, buildCode128SvgMarkup } from '../hardware/barcode.component';
import { buildQrCodeSvgMarkup } from '../hardware/qr-code.util';
import { downloadPrintableHtmlFile, printHtmlInHiddenFrame } from '../hardware/thermal-print.util';
import { RecordDetailsService } from './record-details.service';

type RecordPopupMode = 'details' | '80mm' | '58mm' | 'whatsapp';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Component({
  selector: 'app-record-details-modal',
  imports: [MatIconModule, SharedBarcodeComponent, SharedQrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown.escape)': 'handleEscape()'
  },
  template: `
    @if (payload(); as data) {
      <div
        class="fixed inset-0 z-[10055] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5 backdrop-blur-md animate-fade-in"
        (click)="close()"
      >
        <div
          class="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/80 bg-white shadow-[0_30px_70px_-15px_rgba(15,23,42,0.28)] animate-scale-up"
          (click)="$event.stopPropagation()"
        >
          <div #previewViewport class="flex-1 min-h-0 overflow-y-auto custom-scroll">
            <!-- Frosted Emerald-Glass Header (Matches Client Overview & School Statement Popup) -->
            <div class="relative border-b border-slate-200/80 bg-gradient-to-br from-white/95 via-emerald-50/40 to-slate-50/90 px-5 py-4 sm:px-6 sm:py-5">
              <div class="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-200/35 blur-2xl"></div>

              <div class="relative z-10 flex items-start justify-between gap-3">
                <div class="flex min-w-0 items-center gap-3.5 sm:gap-4">
                  <div class="relative shrink-0">
                    <div class="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/40 bg-gradient-to-br from-emerald-600 via-teal-600 to-slate-800 text-base font-black uppercase text-white shadow-md shadow-emerald-600/20 sm:h-14 sm:w-14 sm:text-lg">
                      {{ monogramText() }}
                    </div>
                    <span class="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-emerald-500 shadow-xs">
                      <span class="h-1.5 w-1.5 rounded-full bg-white"></span>
                    </span>
                  </div>

                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-700">
                        {{ data.badgeText || 'Verified Record' }}
                      </span>
                      <span class="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 truncate max-w-[200px]">
                        {{ data.title }}
                      </span>
                      <span class="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500">
                        {{ data.refCode }}
                      </span>
                    </div>

                    <h2 class="mt-1 truncate text-lg font-black tracking-tight text-slate-900 sm:text-xl">
                      {{ data.recordTitle }}
                    </h2>

                    <p class="mt-0.5 truncate text-xs font-semibold text-slate-500 sm:text-sm">
                      {{ data.subtitle || 'Printable Record Slip' }} · {{ data.fields.length }} Field(s)
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  (click)="close()"
                  title="Close"
                  aria-label="Close popup"
                  class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white/90 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <mat-icon class="!text-[18px] !w-[18px] !h-[18px]">close</mat-icon>
                </button>
              </div>

              <!-- iOS Segmented Tab Bar -->
              <div class="relative z-10 mt-4 inline-flex w-full sm:w-auto max-w-full items-center gap-1 rounded-2xl bg-slate-200/60 p-1 overflow-x-auto custom-scroll">
                <button
                  type="button"
                  (click)="selectMode('details')"
                  class="rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  [class]="activeMode() === 'details' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                >
                  <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">description</mat-icon>
                  <span>A4 Slip</span>
                </button>
                <button
                  type="button"
                  (click)="selectMode('80mm')"
                  class="rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  [class]="activeMode() === '80mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                >
                  <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">receipt</mat-icon>
                  <span>80mm Slip</span>
                </button>
                <button
                  type="button"
                  (click)="selectMode('58mm')"
                  class="rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  [class]="activeMode() === '58mm' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                >
                  <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">receipt_long</mat-icon>
                  <span>58mm Roll</span>
                </button>
                <button
                  type="button"
                  (click)="selectMode('whatsapp')"
                  class="rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  [class]="activeMode() === 'whatsapp' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                >
                  <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">chat</mat-icon>
                  <span>WhatsApp</span>
                </button>
              </div>
            </div>

            @if (feedbackMessage()) {
              <div class="border-b border-emerald-200 bg-emerald-50 px-5 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <mat-icon class="!text-[16px] !w-4 !h-4 shrink-0">check_circle</mat-icon>
                  <span class="truncate">{{ feedbackMessage() }}</span>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  @if (offerHtmlDownload()) {
                    <button
                      type="button"
                      (click)="downloadLastHtml()"
                      class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <mat-icon class="!text-[13px] !w-3.5 !h-3.5">download</mat-icon>
                      <span>Save Print File</span>
                    </button>
                  }
                  <button type="button" (click)="feedbackMessage.set('')" class="opacity-60 hover:opacity-100 cursor-pointer" aria-label="Dismiss message">
                    <mat-icon class="!text-[15px] !w-4 !h-4">close</mat-icon>
                  </button>
                </div>
              </div>
            }

            <main class="bg-white p-4 sm:p-6">
              @if (activeMode() === 'details') {
                <section class="grid gap-5 lg:grid-cols-[1fr_290px]">
                  <!-- Left Panel: All Row Fields -->
                  <div class="rounded-2xl bg-white p-5 shadow-xs border border-slate-200/70">
                    <div class="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                      <div class="min-w-0">
                        <p class="text-[10px] font-black uppercase tracking-widest text-emerald-600">
                          Printable Record Slip
                        </p>
                        <h3 class="text-base font-black text-slate-900 truncate">{{ data.title }}</h3>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <span class="rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600 border border-slate-200/70 tabular-nums">
                          {{ data.fields.length }} Fields
                        </span>
                        <span class="rounded-lg bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700 border border-emerald-200/70">
                          {{ data.badgeText || 'Verified' }}
                        </span>
                      </div>
                    </div>

                    <div class="mt-4 grid gap-3 sm:grid-cols-2">
                      @for (fld of data.fields; track $index) {
                        <div
                          class="rounded-xl bg-slate-50/70 hover:bg-white border border-slate-200/80 p-3.5 transition-colors"
                          [class.sm:col-span-2]="isLongText(fld.value)"
                        >
                          <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {{ fld.label }}
                          </p>
                          @if (fld.isStatus) {
                            <div class="mt-1.5">
                              <span [class]="getStatusPillClass(fld.value)">{{ fld.value }}</span>
                            </div>
                          } @else {
                            <p
                              class="mt-1 text-sm break-words leading-snug"
                              [class]="fld.value === '—' ? 'font-semibold text-slate-400' : (fld.isAmount ? 'font-mono font-black text-emerald-700' : 'font-bold text-slate-900')"
                            >
                              {{ fld.value }}
                            </p>
                          }
                        </div>
                      }
                    </div>

                    @if (highlightAmountField(); as amt) {
                      <div class="mt-4 rounded-xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white border border-emerald-200/70 p-3.5 flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <p class="text-[10px] font-black uppercase tracking-wider text-emerald-700">{{ amt.label }}</p>
                          <p class="text-xs font-semibold text-slate-500 mt-0.5">{{ data.openedAt }}</p>
                        </div>
                        <span class="text-lg font-mono font-black text-emerald-700">{{ amt.value }}</span>
                      </div>
                    }
                  </div>

                  <!-- Right Panel: QR Verification, Print & Export Actions -->
                  <div class="rounded-2xl bg-white p-5 shadow-xs border border-slate-200/70 flex flex-col justify-between gap-4">
                    <div class="space-y-3.5">
                      <div>
                        <p class="text-[10px] font-black uppercase tracking-widest text-slate-400">Print &amp; Verification</p>
                        <h3 class="text-base font-black text-slate-900">Quick Actions</h3>
                      </div>

                      <div class="rounded-xl bg-slate-50/80 border border-slate-200/80 p-3 flex flex-col items-center gap-2 text-center">
                        <app-shared-qr-code [value]="qrPayload()" [size]="84" />
                        <app-shared-barcode [value]="data.refCode || 'SCS-REC'" [height]="22" [barWidth]="0.95" [showText]="false" />
                        <span class="font-mono text-[10px] font-bold text-slate-500">{{ data.refCode }}</span>
                      </div>

                      <div class="space-y-2">
                        <button
                          type="button"
                          (click)="printCurrentView()"
                          [disabled]="isPrinting()"
                          class="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2.5 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <mat-icon class="!text-[16px] !w-4 !h-4">print</mat-icon>
                          <span>{{ isPrinting() ? 'Printing...' : 'Print A4 Slip' }}</span>
                        </button>

                        <div class="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            (click)="selectMode('80mm')"
                            class="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <mat-icon class="!text-[16px] !w-4 !h-4">receipt</mat-icon>
                            <span>80mm Slip</span>
                          </button>
                          <button
                            type="button"
                            (click)="selectMode('58mm')"
                            class="w-full rounded-xl bg-teal-600 hover:bg-teal-700 px-3 py-2.5 text-xs font-bold text-white shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <mat-icon class="!text-[16px] !w-4 !h-4">receipt_long</mat-icon>
                            <span>58mm Roll</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          (click)="selectMode('whatsapp')"
                          class="w-full rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <mat-icon class="!text-[16px] !w-4 !h-4">chat</mat-icon>
                          <span>WhatsApp Share</span>
                        </button>
                      </div>
                    </div>

                    <div class="pt-3 border-t border-slate-100 space-y-2">
                      <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Export Record</p>
                      <div class="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          (click)="downloadCsv()"
                          class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <mat-icon class="!text-[15px] !w-[15px] !h-[15px] text-emerald-600">download</mat-icon>
                          <span>CSV</span>
                        </button>
                        <button
                          type="button"
                          (click)="copySummary()"
                          class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <mat-icon class="!text-[15px] !w-[15px] !h-[15px] text-slate-600">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
                          <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              } @else if (activeMode() === '80mm' || activeMode() === '58mm') {
                <section class="flex flex-col items-center gap-4">
                  <div class="w-full rounded-2xl bg-slate-50/75 border border-slate-200/70 p-4 sm:p-6 flex flex-col items-center gap-3">
                    <div
                      class="p-4 sm:p-5 rounded-2xl bg-white flex flex-col justify-between text-slate-900 space-y-3 scs-tile-3d border border-slate-200/90 tabular-nums font-sans"
                      [class]="activeMode() === '58mm' ? 'w-full max-w-[276px] text-[10px]' : 'w-full max-w-[356px] text-[11px]'"
                    >
                      <div class="text-center space-y-1 border-b border-slate-100 pb-2.5">
                        <span class="inline-block px-2.5 py-0.5 rounded-md bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-[9.5px] uppercase tracking-wide">
                          {{ data.title }}
                        </span>
                        <div class="font-black text-[13px] text-slate-950 pt-1">{{ data.recordTitle }}</div>
                        <div class="text-[9.5px] font-mono text-slate-500">{{ data.refCode }} · {{ data.openedAt }}</div>
                      </div>

                      <div class="space-y-1.5">
                        @for (fld of data.fields; track $index) {
                          <div class="flex justify-between items-baseline gap-3 text-[11px] border-b border-slate-100/80 pb-1 last:border-b-0">
                            <span class="text-slate-500 font-bold shrink-0">{{ fld.label }}:</span>
                            <span class="font-bold text-slate-950 text-right break-words">{{ fld.value }}</span>
                          </div>
                        }
                      </div>

                      <div class="border-t border-slate-100 pt-2.5 flex flex-col items-center gap-2 text-center">
                        <app-shared-barcode [value]="data.refCode || 'SCS-REC'" [label]="data.refCode || ''" [height]="28" [barWidth]="1.1" />
                        <app-shared-qr-code [value]="qrPayload()" [size]="52" [label]="'SCAN TO VERIFY'" />
                      </div>
                    </div>
                  </div>
                </section>
              } @else {
                <section class="mx-auto max-w-xl rounded-2xl bg-white p-5 shadow-xs border border-slate-200/70 space-y-4">
                  <div class="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div>
                      <p class="text-[10px] font-black uppercase tracking-widest text-emerald-600">Direct Share</p>
                      <h3 class="text-base font-black text-slate-900">WhatsApp Dispatch</h3>
                      <p class="text-xs font-medium text-slate-500 mt-0.5">Copy or share full record details via WhatsApp.</p>
                    </div>
                    <button
                      type="button"
                      (click)="copySummary()"
                      class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 shrink-0 shadow-xs"
                    >
                      <mat-icon class="!text-[15px] !w-3.5 !h-3.5">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
                      <span>{{ copied() ? 'Copied!' : 'Copy' }}</span>
                    </button>
                  </div>

                  <pre class="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200/80 text-xs font-mono text-slate-900 whitespace-pre-wrap break-words max-h-[320px] overflow-y-auto leading-relaxed">{{ summaryText() }}</pre>
                </section>
              }
            </main>
          </div>

          <!-- Clean Sticky Footer -->
          <footer class="shrink-0 border-t border-slate-200/80 bg-white px-5 py-3.5 sm:px-6 flex items-center justify-between gap-3">
            @if (activeMode() !== 'details') {
              <button
                type="button"
                (click)="selectMode('details')"
                class="rounded-xl bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-bold text-slate-800 transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">arrow_back</mat-icon>
                <span>Back to A4 Slip</span>
              </button>
            } @else {
              <button
                type="button"
                (click)="close()"
                class="rounded-xl bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-bold text-slate-800 transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">close</mat-icon>
                <span>Close</span>
              </button>
            }

            <div class="flex items-center gap-2">
              @if (activeMode() === 'whatsapp') {
                <button
                  type="button"
                  (click)="sendWhatsApp()"
                  class="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
                >
                  <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">chat</mat-icon>
                  <span>Send WhatsApp</span>
                </button>
              } @else {
                <button
                  type="button"
                  (click)="printCurrentView()"
                  [disabled]="isPrinting()"
                  class="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 px-5 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
                >
                  <mat-icon class="!text-[15px] !w-[15px] !h-[15px]">print</mat-icon>
                  <span>{{ isPrinting() ? 'Printing...' : primaryPrintLabel() }}</span>
                </button>
              }
            </div>
          </footer>
        </div>
      </div>
    }
  `
})
export class RecordDetailsModalComponent {
  private readonly service = inject(RecordDetailsService);
  private readonly previewViewport = viewChild<ElementRef<HTMLElement>>('previewViewport');

  readonly payload = this.service.modalState;
  readonly activeMode = signal<RecordPopupMode>('details');
  readonly isPrinting = signal<boolean>(false);
  readonly copied = signal<boolean>(false);
  readonly feedbackMessage = signal<string>('');
  readonly offerHtmlDownload = signal<boolean>(false);

  private lastHtml = '';
  private lastFilename = 'record_details.html';
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      if (this.payload()) {
        this.activeMode.set('details');
        this.isPrinting.set(false);
        this.copied.set(false);
        this.feedbackMessage.set('');
        this.offerHtmlDownload.set(false);
        setTimeout(() => {
          const el = this.previewViewport()?.nativeElement;
          if (el) el.scrollTop = 0;
        }, 0);
      }
    });
  }

  readonly monogramText = computed(() => {
    const title = (this.payload()?.recordTitle || this.payload()?.title || 'SD').trim();
    const parts = title.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0] || 'S'}${parts[1][0] || 'D'}`.toUpperCase();
    }
    return title.slice(0, 2).toUpperCase() || 'SD';
  });

  readonly highlightAmountField = computed(() => {
    const fields = this.payload()?.fields || [];
    return fields.find((f) => f.isAmount && f.value !== '—') || null;
  });

  readonly qrPayload = computed(() => {
    const d = this.payload();
    if (!d) return 'SCS-RECORD';
    return `${d.refCode || 'REC'}|${d.title}|${d.recordTitle}|FIELDS:${d.fields.length}`;
  });

  readonly summaryText = computed(() => {
    const d = this.payload();
    if (!d) return '';
    const lines = [
      `*${d.title}*`,
      `Record: *${d.recordTitle}* (${d.refCode})`,
      `Status: ${d.badgeText || 'Verified'}`,
      '────────────────────────',
      ...d.fields.map((f) => `• *${f.label}:* ${f.value}`),
      '────────────────────────',
      `Generated: ${d.openedAt}`
    ];
    return lines.join('\n');
  });

  readonly primaryPrintLabel = computed(() => {
    const mode = this.activeMode();
    if (mode === '80mm') return 'Print 80mm Slip';
    if (mode === '58mm') return 'Print 58mm Roll';
    return 'Print A4 Slip';
  });

  isLongText(val: string): boolean {
    return String(val || '').trim().length > 42;
  }

  getStatusPillClass(val: string): string {
    const v = String(val || '').toLowerCase();
    if (/overdue|absent|fail|reject|cancel|locked|out of stock|critical|high|disabled|unpaid/.test(v)) {
      return 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-50 text-rose-700 border border-rose-200';
    }
    if (/pending|late|low|waiting|warning|review|scheduled|in_progress|progress/.test(v)) {
      return 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-50 text-amber-800 border border-amber-200';
    }
    return 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200';
  }

  selectMode(mode: RecordPopupMode): void {
    this.activeMode.set(mode);
    this.feedbackMessage.set('');
    setTimeout(() => {
      const el = this.previewViewport()?.nativeElement;
      if (el) el.scrollTop = 0;
    }, 0);
  }

  handleEscape(): void {
    if (this.payload()) {
      this.close();
    }
  }

  close(): void {
    this.service.close();
  }

  copySummary(): void {
    const text = this.summaryText();
    if (!text) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        this.copied.set(true);
        this.feedbackMessage.set('Full record details copied to clipboard.');
        if (this.copyTimer) clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
      });
    }
  }

  downloadCsv(): void {
    const d = this.payload();
    if (!d || typeof document === 'undefined') return;
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [d.headers.map(esc).join(','), d.values.map(esc).join(',')].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(d.refCode || 'record').toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.feedbackMessage.set('Record CSV downloaded.');
  }

  sendWhatsApp(): void {
    const text = this.summaryText();
    if (!text || typeof window === 'undefined') return;
    this.copySummary();
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async printCurrentView(): Promise<void> {
    const d = this.payload();
    if (!d || this.isPrinting()) return;
    this.isPrinting.set(true);
    const mode = this.activeMode();
    const html = this.buildPrintableHtml(mode === '80mm' || mode === '58mm' ? mode : 'a4');
    this.lastHtml = html;
    this.lastFilename = `${(d.refCode || 'record').toLowerCase()}_${mode}.html`;

    try {
      const printed = await printHtmlInHiddenFrame(html);
      if (!printed) {
        this.offerHtmlDownload.set(true);
        this.feedbackMessage.set('Browser print dialog could not open. Save the print file instead.');
      } else {
        this.offerHtmlDownload.set(false);
        this.feedbackMessage.set('Print dialog opened cleanly.');
      }
    } finally {
      this.isPrinting.set(false);
    }
  }

  downloadLastHtml(): void {
    if (!this.lastHtml) return;
    downloadPrintableHtmlFile(this.lastHtml, this.lastFilename);
  }

  private buildPrintableHtml(paper: 'a4' | '80mm' | '58mm'): string {
    const d = this.payload();
    if (!d) return '';
    const barcodeSvg = buildCode128SvgMarkup(d.refCode || 'SCS-REC', 30);
    const qrSvg = buildQrCodeSvgMarkup(this.qrPayload(), 86);

    if (paper === '80mm' || paper === '58mm') {
      const widthMm = paper === '58mm' ? '58mm' : '80mm';
      const rowsHtml = d.fields
        .map(
          (f) =>
            `<div class="row"><span class="lbl">${escapeHtml(f.label)}:</span><span class="val">${escapeHtml(f.value)}</span></div>`
        )
        .join('');
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(d.recordTitle)}</title>
        <style>
          @page { size: ${widthMm} auto; margin: 3mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 6px; font-size: 10px; }
          .head { text-align: center; border-bottom: 1px dashed #cbd5e1; padding-bottom: 6px; margin-bottom: 6px; }
          .title { font-size: 12px; font-weight: 800; }
          .sub { font-size: 9px; color: #475569; margin-top: 2px; }
          .row { display: flex; justify-content: space-between; gap: 8px; padding: 3px 0; border-bottom: 1px dotted #e2e8f0; }
          .lbl { color: #475569; font-weight: 700; }
          .val { font-weight: 800; text-align: right; word-break: break-word; }
          .codes { text-align: center; margin-top: 8px; padding-top: 6px; border-top: 1px dashed #cbd5e1; }
        </style></head><body>
          <div class="head"><div class="title">${escapeHtml(d.recordTitle)}</div><div class="sub">${escapeHtml(d.title)} · ${escapeHtml(d.refCode)}</div></div>
          ${rowsHtml}
          <div class="codes">${barcodeSvg}<div style="margin-top:6px;">${qrSvg}</div></div>
        </body></html>`;
    }

    const cardsHtml = d.fields
      .map(
        (f) =>
          `<div class="card"><div class="lbl">${escapeHtml(f.label)}</div><div class="val">${escapeHtml(f.value)}</div></div>`
      )
      .join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(d.recordTitle)}</title>
      <style>
        @page { size: A4; margin: 14mm; }
        body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
        .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #10b981; padding-bottom: 12px; margin-bottom: 16px; }
        .badge { display: inline-block; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; padding: 3px 8px; border-radius: 6px; font-size: 10px; font-weight: 800; text-transform: uppercase; }
        h1 { margin: 6px 0 2px; font-size: 20px; }
        .meta { color: #64748b; font-size: 12px; }
        .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .card { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 10px; padding: 10px 12px; break-inside: avoid; }
        .lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 3px; }
        .val { font-size: 13px; font-weight: 700; color: #0f172a; word-break: break-word; }
      </style></head><body>
        <div class="top">
          <div>
            <span class="badge">${escapeHtml(d.badgeText || 'Verified Record')}</span>
            <h1>${escapeHtml(d.recordTitle)}</h1>
            <div class="meta">${escapeHtml(d.title)} · Ref: ${escapeHtml(d.refCode)} · ${escapeHtml(d.openedAt)}</div>
          </div>
          <div style="text-align:right;">${qrSvg}</div>
        </div>
        <div class="grid">${cardsHtml}</div>
      </body></html>`;
  }
}
