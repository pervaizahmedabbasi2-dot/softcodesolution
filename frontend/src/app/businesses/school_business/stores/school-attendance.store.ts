import { Injectable, computed, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';

export interface DailyAttendanceSummaryItem {
  id?: string;
  studentId?: string;
  status?: string;
  date?: string;
  grade?: string;
}

/**
 * Step 4.2 Domain Signal Store: Attendance metrics & filter state.
 */
@Injectable({ providedIn: 'root' })
export class SchoolAttendanceStore {
  readonly records = signal<DailyAttendanceSummaryItem[]>([]);
  readonly selectedDate = signal<string>('');
  readonly selectedGrade = signal<string>('all');
  readonly pendingOfflineCount = signal<number>(0);

  readonly filteredRecords = computed(() => {
    const date = this.selectedDate();
    const grade = this.selectedGrade();
    return this.records().filter((r) => {
      if (date && r.date && r.date !== date) return false;
      if (grade !== 'all' && r.grade && r.grade !== grade) return false;
      return true;
    });
  });

  readonly presentCount = computed(() =>
    this.filteredRecords().filter((r) => String(r.status ?? '').toLowerCase() === 'present').length
  );

  readonly absentCount = computed(() =>
    this.filteredRecords().filter((r) => String(r.status ?? '').toLowerCase() === 'absent').length
  );

  readonly lateCount = computed(() =>
    this.filteredRecords().filter((r) => String(r.status ?? '').toLowerCase() === 'late').length
  );

  readonly attendanceRatePercent = computed(() => {
    const total = this.filteredRecords().length;
    if (total === 0) return 0;
    return Math.round(((this.presentCount() + this.lateCount()) / total) * 1000) / 10;
  });

  syncSnapshot(records: DailyAttendanceSummaryItem[], pendingOffline = 0): void {
    this.records.set(Array.isArray(records) ? records : []);
    this.pendingOfflineCount.set(Math.max(0, pendingOffline));
  }

  createFilterForm() {
    return new FormGroup({
      date: new FormControl(this.selectedDate(), { nonNullable: true }),
      grade: new FormControl(this.selectedGrade(), { nonNullable: true }),
    });
  }
}
