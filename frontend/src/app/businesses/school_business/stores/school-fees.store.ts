import { Injectable, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { BackendService } from '../../../services/backend.service';
import type { FinanceRecord } from '../models/school-dashboard.models';

export interface FeeReminderScheduleState {
  enabled: boolean;
  channel: 'WHATSAPP' | 'SMS' | 'EMAIL';
  dayOfMonth: number;
  minDueAmount: number;
  cooldownDays: number;
  messageTemplate: string;
}

export interface FeeDefaulterEntry {
  studentId: string;
  name: string;
  grade?: string;
  rollNo?: string;
  guardianName?: string;
  phone?: string;
  email?: string;
  totalDue: number;
}

/**
 * Step 4.2 Domain Signal Store: Fee ledger, defaulters, automated reminder schedule & logs.
 */
@Injectable({ providedIn: 'root' })
export class SchoolFeesStore {
  private readonly backend = inject(BackendService);

  readonly finances = signal<FinanceRecord[]>([]);
  readonly defaulters = signal<FeeDefaulterEntry[]>([]);
  readonly reminderSchedule = signal<FeeReminderScheduleState>({
    enabled: false,
    channel: 'WHATSAPP',
    dayOfMonth: 10,
    minDueAmount: 1,
    cooldownDays: 7,
    messageTemplate:
      'Dear {{guardianName}}, fee balance of {{dueAmount}} for {{studentName}} ({{grade}}) is due at {{schoolName}}.',
  });
  readonly reminderLogs = signal<Record<string, unknown>[]>([]);
  readonly loading = signal<boolean>(false);

  readonly totalCollected = computed(() =>
    this.finances().reduce((sum, f) => {
      const status = String(f.status ?? '').toUpperCase();
      return status === 'PAID' ? sum + Math.max(0, Number(f.amount ?? 0)) : sum;
    }, 0)
  );

  readonly totalPending = computed(() =>
    this.finances().reduce((sum, f) => {
      const status = String(f.status ?? '').toUpperCase();
      return status === 'PENDING' || status === 'OVERDUE' || status === 'PARTIAL'
        ? sum + Math.max(0, Number(f.amount ?? 0))
        : sum;
    }, 0)
  );

  readonly overdueCount = computed(() =>
    this.finances().filter((f) => String(f.status ?? '').toUpperCase() === 'OVERDUE').length
  );

  readonly totalDefaulterArrears = computed(() =>
    this.defaulters().reduce((sum, d) => sum + Math.max(0, Number(d.totalDue ?? 0)), 0)
  );

  syncSnapshot(finances: FinanceRecord[]): void {
    this.finances.set(Array.isArray(finances) ? finances : []);
  }

  async refreshDefaulters(minDue = 1): Promise<FeeDefaulterEntry[]> {
    this.loading.set(true);
    try {
      const res = await this.backend.getSchoolFeeDefaulters({ minDue });
      const rows = Array.isArray(res?.defaulters) ? (res.defaulters as FeeDefaulterEntry[]) : [];
      this.defaulters.set(rows);
      return rows;
    } finally {
      this.loading.set(false);
    }
  }

  async refreshReminderSchedule(): Promise<FeeReminderScheduleState> {
    const res = await this.backend.getSchoolFeeReminderSchedule();
    if (res?.ok && res.schedule) {
      const s = res.schedule as Partial<FeeReminderScheduleState>;
      this.reminderSchedule.update((prev) => ({
        enabled: Boolean(s.enabled ?? prev.enabled),
        channel: (s.channel === 'SMS' || s.channel === 'EMAIL' ? s.channel : 'WHATSAPP'),
        dayOfMonth: Number(s.dayOfMonth ?? prev.dayOfMonth),
        minDueAmount: Number(s.minDueAmount ?? prev.minDueAmount),
        cooldownDays: Number(s.cooldownDays ?? prev.cooldownDays),
        messageTemplate: String(s.messageTemplate ?? prev.messageTemplate),
      }));
    }
    return this.reminderSchedule();
  }

  async saveReminderSchedule(payload: FeeReminderScheduleState) {
    const res = await this.backend.saveSchoolFeeReminderSchedule(payload);
    if (res?.ok) {
      this.reminderSchedule.set(payload);
    }
    return res;
  }

  async refreshReminderLogs(limit = 50): Promise<Record<string, unknown>[]> {
    const res = await this.backend.getSchoolFeeReminderLogs(limit);
    const logs = Array.isArray(res?.logs) ? (res.logs as Record<string, unknown>[]) : [];
    this.reminderLogs.set(logs);
    return logs;
  }

  createReminderScheduleForm(initial?: Partial<FeeReminderScheduleState>) {
    const current = { ...this.reminderSchedule(), ...initial };
    return new FormGroup({
      enabled: new FormControl(current.enabled, { nonNullable: true }),
      channel: new FormControl<'WHATSAPP' | 'SMS' | 'EMAIL'>(current.channel, { nonNullable: true }),
      dayOfMonth: new FormControl(current.dayOfMonth, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(1), Validators.max(28)],
      }),
      minDueAmount: new FormControl(current.minDueAmount, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(0)],
      }),
      cooldownDays: new FormControl(current.cooldownDays, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(1), Validators.max(60)],
      }),
      messageTemplate: new FormControl(current.messageTemplate, {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(10)],
      }),
    });
  }
}
