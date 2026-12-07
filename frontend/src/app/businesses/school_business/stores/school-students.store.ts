import { Injectable, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { BackendService } from '../../../services/backend.service';
import type { AdmissionRecord, StudentRecord } from '../models/school-dashboard.models';

export interface AcademicRolloverBatchSummary {
  id: string;
  fromSession: string;
  toSession: string;
  action: 'promote' | 'retain' | 'graduate';
  fromGrade?: string;
  toGrade?: string;
  toSection?: string;
  studentsCount: number;
  totalCarriedDue: number;
  createdAt?: string;
}

/**
 * Step 4.2 Domain Signal Store: Student directory, admissions & academic rollover state.
 * Provides signal-based derived selectors and a typed Angular Reactive Form factory.
 */
@Injectable({ providedIn: 'root' })
export class SchoolStudentsStore {
  private readonly backend = inject(BackendService);

  readonly students = signal<StudentRecord[]>([]);
  readonly admissions = signal<AdmissionRecord[]>([]);
  readonly promotionHistory = signal<AcademicRolloverBatchSummary[]>([]);
  readonly searchQuery = signal<string>('');
  readonly gradeFilter = signal<string>('all');
  readonly loading = signal<boolean>(false);

  readonly activeStudents = computed(() =>
    this.students().filter((s) => {
      const status = String((s as { status?: string }).status ?? 'active').toLowerCase();
      return status !== 'alumni' && status !== 'withdrawn' && status !== 'archived';
    })
  );

  readonly filteredStudents = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const grade = this.gradeFilter();
    return this.activeStudents().filter((s) => {
      if (grade !== 'all' && String(s.grade ?? '') !== grade) return false;
      if (!q) return true;
      const name = String(s.name ?? '').toLowerCase();
      const roll = String((s as { rollNo?: string }).rollNo ?? '').toLowerCase();
      const father = String((s as { fatherName?: string; guardianName?: string }).fatherName ?? (s as { guardianName?: string }).guardianName ?? '').toLowerCase();
      return name.includes(q) || roll.includes(q) || father.includes(q);
    });
  });

  readonly totalActiveCount = computed(() => this.activeStudents().length);

  readonly totalPendingAdmissions = computed(() =>
    this.admissions().filter((a) => String(a.status ?? '').toLowerCase() === 'pending').length
  );

  readonly totalDueBakaya = computed(() =>
    this.activeStudents().reduce((sum, s) => sum + Math.max(0, Number((s as { dueBakaya?: number }).dueBakaya ?? 0)), 0)
  );

  syncSnapshot(students: StudentRecord[], admissions: AdmissionRecord[] = []): void {
    this.students.set(Array.isArray(students) ? students : []);
    if (admissions.length > 0 || this.admissions().length === 0) {
      this.admissions.set(Array.isArray(admissions) ? admissions : []);
    }
  }

  async refreshPromotionHistory(batchId?: string): Promise<AcademicRolloverBatchSummary[]> {
    this.loading.set(true);
    try {
      const res = await this.backend.getSchoolPromotionHistory(batchId);
      const batches = Array.isArray(res?.batches) ? (res.batches as AcademicRolloverBatchSummary[]) : [];
      this.promotionHistory.set(batches);
      return batches;
    } finally {
      this.loading.set(false);
    }
  }

  createRolloverForm(defaults?: { fromSession?: string; toSession?: string }) {
    return new FormGroup({
      fromSession: new FormControl(defaults?.fromSession ?? '2025-2026', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(4)],
      }),
      toSession: new FormControl(defaults?.toSession ?? '2026-2027', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(4)],
      }),
      action: new FormControl<'promote' | 'retain' | 'graduate'>('promote', { nonNullable: true }),
      fromGrade: new FormControl('', { nonNullable: true }),
      toGrade: new FormControl('', { nonNullable: true }),
      toSection: new FormControl('', { nonNullable: true }),
      carryForwardDueBakaya: new FormControl(true, { nonNullable: true }),
      newMonthlyFee: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
      dryRun: new FormControl(true, { nonNullable: true }),
    });
  }
}
