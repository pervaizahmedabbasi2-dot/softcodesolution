import { AfterViewInit, Directive, ElementRef, OnDestroy, effect, inject, input } from '@angular/core';
import { NotificationService } from '../../../services/notification.service';

const READ_SAFE_PATTERN = /\b(view|print|download|export|csv|pdf|close|cancel|back|return|exit|next|prev|previous|overview|all|filter|search|refresh|watch|silent|whiteboard|roll slip|id card|dmc|marksheet|challan preview|view slip|open statement)\b/i;

const WRITE_SENSITIVE_PATTERN = /\b(save|submit|create|add\s|new\s|edit|delete|remove|approve|reject|collect|pay\b|checkout|mark\s|enroll|passkey|printer\s*&\s*scanner|cloud sync|sync\s*queued|sync\s*state|request certificate|notify|send\b|assign|dispatch|revoke|rsvp|like\b|reply|upload|post\b|issue\b|publish|verify|grant|record\s|confirm|execute|reserve|return book|schedule|broadcast|withdraw|transfer|promote|update|toggle|reset|apply|connect|disconnect|start live|end class|end room|lock\b|unlock\b|mute|raise hand|hand\b|disburse|purge|cleanup|reconcile|flag\b)\b/i;

@Directive({
  selector: '[appOwnerAuditReadOnly]',
  host: {
    '(click)': 'onHostClickCapture($event)',
    '(submit)': 'onHostSubmitCapture($event)',
    '[attr.data-owner-audit-readonly]': 'active() ? "true" : null',
  }
})
export class OwnerAuditReadOnlyDirective implements AfterViewInit, OnDestroy {
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly notification = inject(NotificationService);

  readonly active = input<boolean>(false, { alias: 'appOwnerAuditReadOnly' });

  private observer: MutationObserver | null = null;
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private lastToastAt = 0;

  constructor() {
    effect(() => {
      const enabled = this.active();
      this.scheduleSync(enabled);
    });
  }

  ngAfterViewInit(): void {
    const el = this.hostEl.nativeElement;
    if (typeof el.addEventListener === 'function') {
      el.addEventListener('click', this.captureClickHandler, true);
      el.addEventListener('submit', this.captureSubmitHandler, true);
      el.addEventListener('change', this.captureFileChangeHandler, true);
    }
    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => {
        if (this.active()) {
          this.scheduleSync(true);
        }
      });
      this.observer.observe(el, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'disabled', 'data-audit-nav']
      });
    }
    this.scheduleSync(this.active());
  }

  ngOnDestroy(): void {
    const el = this.hostEl.nativeElement;
    if (typeof el.removeEventListener === 'function') {
      el.removeEventListener('click', this.captureClickHandler, true);
      el.removeEventListener('submit', this.captureSubmitHandler, true);
      el.removeEventListener('change', this.captureFileChangeHandler, true);
    }
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    this.clearDisabledMarkers();
  }

  onHostClickCapture(_evt: Event): void {
    // Capture listener attached on nativeElement handles early interception before Angular event bindings.
  }

  onHostSubmitCapture(evt: Event): void {
    if (!this.active()) return;
    evt.preventDefault();
    evt.stopImmediatePropagation();
    this.notifyBlocked('Form submission');
  }

  private readonly captureSubmitHandler = (evt: Event): void => {
    if (!this.active()) return;
    evt.preventDefault();
    evt.stopImmediatePropagation();
    this.notifyBlocked('Form submission');
  };

  private readonly captureFileChangeHandler = (evt: Event): void => {
    if (!this.active()) return;
    const target = evt.target as HTMLElement | null;
    if (target instanceof HTMLInputElement && target.type === 'file') {
      evt.preventDefault();
      evt.stopImmediatePropagation();
      target.value = '';
      this.notifyBlocked('File upload');
    }
  };

  private readonly captureClickHandler = (evt: Event): void => {
    if (!this.active()) return;
    const rawTarget = evt.target as HTMLElement | null;
    if (!rawTarget) return;

    if (rawTarget instanceof HTMLInputElement && rawTarget.type === 'file') {
      evt.preventDefault();
      evt.stopImmediatePropagation();
      this.notifyBlocked('File selection');
      return;
    }

    const interactive = rawTarget.closest('button, [role="button"], input[type="submit"]') as HTMLElement | null;
    if (!interactive) return;

    if (this.isControlBlocked(interactive)) {
      evt.preventDefault();
      evt.stopImmediatePropagation();
      const label = this.extractControlLabel(interactive);
      this.notifyBlocked(label || 'This action');
    }
  };

  private notifyBlocked(label: string): void {
    const now = Date.now();
    if (now - this.lastToastAt < 900) return;
    this.lastToastAt = now;
    const clean = String(label || 'This action').replace(/\s+/g, ' ').trim().slice(0, 60);
    this.notification.warning(
      `"${clean}" is disabled while inspecting another role's portal.`,
      'Audit Read-Only Preview'
    );
  }

  private scheduleSync(enabled: boolean): void {
    if (this.scanTimer) clearTimeout(this.scanTimer);
    this.scanTimer = setTimeout(() => {
      this.scanTimer = null;
      if (enabled) {
        this.applyDisabledMarkers();
      } else {
        this.clearDisabledMarkers();
      }
    }, 0);
  }

  private applyDisabledMarkers(): void {
    const root = this.hostEl.nativeElement;
    if (!root) return;
    const controls = root.querySelectorAll('button, [role="button"], input[type="submit"], input[type="file"]');
    controls.forEach((node: Element) => {
      const el = node as HTMLElement;
      const blocked = this.isControlBlocked(el);
      if (blocked) {
        if (el.getAttribute('data-audit-disabled') !== '1') {
          el.setAttribute('data-audit-disabled', '1');
          el.setAttribute('aria-disabled', 'true');
          el.classList.add('opacity-45', 'cursor-not-allowed');
          if (!el.getAttribute('data-audit-prev-title') && el.title) {
            el.setAttribute('data-audit-prev-title', el.title);
          }
          el.title = 'Disabled in Owner Audit Read-Only Preview';
        }
      } else if (el.getAttribute('data-audit-disabled') === '1') {
        this.restoreControl(el);
      }
    });
  }

  private clearDisabledMarkers(): void {
    const root = this.hostEl.nativeElement;
    if (!root) return;
    const marked = root.querySelectorAll('[data-audit-disabled="1"]');
    marked.forEach((node: Element) => this.restoreControl(node as HTMLElement));
  }

  private restoreControl(el: HTMLElement): void {
    el.removeAttribute('data-audit-disabled');
    el.removeAttribute('aria-disabled');
    el.classList.remove('opacity-45', 'cursor-not-allowed');
    const prevTitle = el.getAttribute('data-audit-prev-title');
    if (prevTitle !== null) {
      el.title = prevTitle;
      el.removeAttribute('data-audit-prev-title');
    } else if (el.title === 'Disabled in Owner Audit Read-Only Preview') {
      el.removeAttribute('title');
    }
  }

  private extractControlLabel(el: HTMLElement): string {
    return `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.textContent || ''}`
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isControlBlocked(el: HTMLElement): boolean {
    if (el instanceof HTMLInputElement && el.type === 'file') {
      return true;
    }
    if (el.closest('[data-audit-nav="1"], [data-audit-nav="true"], aside, nav')) {
      return false;
    }
    if (el.hasAttribute('data-audit-allow')) {
      return false;
    }
    if (el instanceof HTMLButtonElement && el.type === 'submit') {
      return true;
    }
    if (el instanceof HTMLInputElement && el.type === 'submit') {
      return true;
    }

    const label = this.extractControlLabel(el);
    if (!label) return false;

    // Never block exit/return/close/print/export/view navigation
    if (/\b(return to school owner|exit to school owner|sign out|return to super admin)\b/i.test(label)) {
      return false;
    }
    if (READ_SAFE_PATTERN.test(label) && !/\b(save|submit|delete|remove|approve|reject|collect|pay\b|enroll|revoke|disburse|passkey|sync)\b/i.test(label)) {
      return false;
    }

    return WRITE_SENSITIVE_PATTERN.test(label);
  }
}
