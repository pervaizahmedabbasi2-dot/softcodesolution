import {
  AfterViewInit,
  Directive,
  ElementRef,
  OnDestroy,
  inject,
  input
} from '@angular/core';
import { RecordDetailsService } from './record-details.service';

const ACTION_HEADER_NAMES = new Set([
  'actions',
  'action',
  'quick actions',
  'manage',
  'receipt',
  'official voucher',
  'verification',
  'verify',
  'print slip',
  'view',
  'dmc card'
]);

@Directive({
  selector: 'table:not([appSchoolTable]):not([data-scs-no-details])'
})
export class TableRecordDetailsDirective implements AfterViewInit, OnDestroy {
  private readonly elRef = inject<ElementRef<HTMLTableElement>>(ElementRef);
  private readonly detailsService = inject(RecordDetailsService);

  readonly tableTitle = input<string>('');

  private observer: MutationObserver | null = null;
  private readonly boundRows = new WeakSet<HTMLTableRowElement>();
  private isApplying = false;
  private rafScheduled = false;

  ngAfterViewInit(): void {
    const tableEl = this.elRef.nativeElement;
    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => {
        if (!this.isApplying) {
          this.scheduleApply();
        }
      });
      this.observer.observe(tableEl, {
        childList: true,
        subtree: true
      });
    }
    this.scheduleApply();
  }

  ngOnDestroy(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  private scheduleApply(): void {
    if (this.rafScheduled || typeof document === 'undefined') return;
    this.rafScheduled = true;
    const run = () => {
      this.rafScheduled = false;
      this.applyActions();
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 0);
    }
  }

  private resolveTableTitle(tableEl: HTMLTableElement): string {
    const explicit = (this.tableTitle() || '').trim();
    if (explicit) return explicit;

    let cursor: HTMLElement | null = tableEl.parentElement;
    for (let depth = 0; depth < 4 && cursor; depth++) {
      const heading = cursor.querySelector('h2, h3, h4');
      const txt = (heading?.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length <= 80) {
        return txt;
      }
      cursor = cursor.parentElement;
    }
    return 'Record Details';
  }

  private applyActions(): void {
    if (this.isApplying || typeof document === 'undefined') return;
    const tableEl = this.elRef.nativeElement;
    if (!tableEl) return;

    this.isApplying = true;
    if (this.observer) {
      this.observer.disconnect();
    }

    try {
      const headerRow = tableEl.querySelector('thead tr') as HTMLTableRowElement | null;
      if (!headerRow) return;

      // Remove any previously auto-injected Actions <th>
      Array.from(headerRow.children).forEach((child) => {
        if ((child as HTMLElement).hasAttribute('data-scs-rd-auto-actions')) {
          headerRow.removeChild(child);
        }
      });

      const builtInThs = Array.from(headerRow.children) as HTMLElement[];
      if (builtInThs.length === 0) return;

      let actionsColIndex = -1;
      builtInThs.forEach((th, idx) => {
        const label = (th.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (idx === builtInThs.length - 1 && ACTION_HEADER_NAMES.has(label)) {
          actionsColIndex = idx;
        }
      });

      const needsAutoActions = false;

      const effectiveTitle = this.resolveTableTitle(tableEl);
      const tbodies = Array.from(tableEl.querySelectorAll('tbody'));

      tbodies.forEach((tbody) => {
        const rows = Array.from(tbody.children).filter(
          (el) => el.tagName === 'TR'
        ) as HTMLTableRowElement[];

        rows.forEach((tr) => {
          // Clean previous injections on this row
          Array.from(tr.children).forEach((child) => {
            if ((child as HTMLElement).hasAttribute('data-scs-rd-auto-actions')) {
              tr.removeChild(child);
            }
          });
          tr.querySelectorAll('[data-scs-rd-btn-wrap]').forEach((el) => el.remove());

          const tds = Array.from(tr.children) as HTMLTableCellElement[];
          if (
            tds.length === 1 &&
            (tds[0].hasAttribute('colspan') || tds[0].hasAttribute('data-scs-rd-empty'))
          ) {
            tds[0].setAttribute('data-scs-rd-empty', '1');
            tds[0].setAttribute(
              'colspan',
              String(Math.max(1, builtInThs.length + (needsAutoActions ? 1 : 0)))
            );
            return;
          }

          tr.setAttribute('data-scs-rd-actions-idx', String(actionsColIndex));
          this.bindRowClick(tr);
        });
      });
    } finally {
      if (this.observer) {
        this.observer.observe(tableEl, {
          childList: true,
          subtree: true
        });
      }
      this.isApplying = false;
    }
  }

  private bindRowClick(tr: HTMLTableRowElement): void {
    tr.classList.add('cursor-pointer', 'hover:bg-emerald-50/30', 'transition-colors');
    if (!tr.title) {
      tr.title = 'Click row for details popup';
    }

    if (!this.boundRows.has(tr)) {
      this.boundRows.add(tr);
      tr.addEventListener('click', (ev: MouseEvent) => {
        const target = ev.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('button, a, input, select, textarea, label, [data-scs-rd-ignore]')) {
          return;
        }
        const tableEl = tr.closest('table');
        const headerRow = tableEl?.querySelector('thead tr') as HTMLTableRowElement | null;
        if (!headerRow || !tableEl) return;
        const idxAttr = Number(tr.getAttribute('data-scs-rd-actions-idx'));
        const actionsColIndex = Number.isFinite(idxAttr) ? idxAttr : -1;
        this.openRowPopup(this.resolveTableTitle(tableEl), headerRow, tr, actionsColIndex);
      });
    }
  }


  private extractCellValue(td: HTMLElement): string {
    const inputEl = td.querySelector('input, select, textarea') as
      | HTMLInputElement
      | HTMLSelectElement
      | HTMLTextAreaElement
      | null;
    if (inputEl) {
      if (inputEl instanceof HTMLSelectElement) {
        return inputEl.options[inputEl.selectedIndex]?.text || inputEl.value || '—';
      }
      if (inputEl instanceof HTMLInputElement && inputEl.type === 'checkbox') {
        return inputEl.checked ? 'Yes' : 'No';
      }
      if (inputEl.value) return inputEl.value;
    }

    const clone = td.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-scs-rd-ignore]').forEach((n) => n.remove());
    clone.querySelectorAll('div, span').forEach((el) => {
      const cls = el.className || '';
      if (typeof cls === 'string' && /\bw-(?:6|7|8|9|10)\b/.test(cls) && /\bh-(?:6|7|8|9|10)\b/.test(cls)) {
        const rawTxt = (el.textContent || '').trim();
        if (rawTxt.length <= 3 && el.children.length === 0) {
          el.remove();
        }
      }
    });

    const chunks: string[] = [];
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) chunks.push(t);
      node = walker.nextNode();
    }
    return chunks.join(' ').replace(/\s+/g, ' ').trim() || '—';
  }

  private openRowPopup(
    tableTitle: string,
    headerRow: HTMLTableRowElement,
    sourceTr: HTMLTableRowElement,
    actionsColIndex: number
  ): void {
    const ths = Array.from(headerRow.children) as HTMLElement[];
    const tds = Array.from(sourceTr.children) as HTMLElement[];
    const count = Math.min(ths.length, tds.length);

    const headers: string[] = [];
    const values: string[] = [];

    for (let i = 0; i < count; i++) {
      const th = ths[i];
      const td = tds[i];
      if (
        !th ||
        !td ||
        th.hasAttribute('data-scs-rd-auto-actions') ||
        td.hasAttribute('data-scs-rd-auto-actions') ||
        (actionsColIndex >= 0 && i === actionsColIndex)
      ) {
        continue;
      }

      const label = (th.textContent || '').replace(/\s+/g, ' ').trim();
      const lower = label.toLowerCase();
      if (ACTION_HEADER_NAMES.has(lower)) continue;

      headers.push(label || `Field ${i + 1}`);
      values.push(this.extractCellValue(td));
    }

    if (headers.length === 0) return;

    this.detailsService.openRecordDetails({
      title: tableTitle,
      subtitle: 'Full Table Row Breakdown',
      headers,
      values
    });
  }
}
