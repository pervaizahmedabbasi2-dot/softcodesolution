import { Injectable, computed, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import type {
  ExamRecord,
  TeacherHomeworkRecord,
  TeacherStudyMaterialRecord,
  TimetableRecord,
} from '../models/school-dashboard.models';

/**
 * Step 4.2 Domain Signal Store: Exams, homework, study materials & timetable state.
 */
@Injectable({ providedIn: 'root' })
export class SchoolAcademicsStore {
  readonly exams = signal<ExamRecord[]>([]);
  readonly homework = signal<TeacherHomeworkRecord[]>([]);
  readonly studyMaterials = signal<TeacherStudyMaterialRecord[]>([]);
  readonly timetables = signal<TimetableRecord[]>([]);
  readonly gradeFilter = signal<string>('all');

  readonly activeExamsCount = computed(() => this.exams().length);

  readonly filteredHomework = computed(() => {
    const grade = this.gradeFilter();
    if (grade === 'all') return this.homework();
    return this.homework().filter((h) => String((h as { grade?: string; className?: string }).grade ?? (h as { className?: string }).className ?? '') === grade);
  });

  readonly filteredTimetables = computed(() => {
    const grade = this.gradeFilter();
    if (grade === 'all') return this.timetables();
    return this.timetables().filter((t) => String((t as { grade?: string }).grade ?? '') === grade);
  });

  syncSnapshot(payload: {
    exams?: ExamRecord[];
    homework?: TeacherHomeworkRecord[];
    studyMaterials?: TeacherStudyMaterialRecord[];
    timetables?: TimetableRecord[];
  }): void {
    if (Array.isArray(payload.exams)) this.exams.set(payload.exams);
    if (Array.isArray(payload.homework)) this.homework.set(payload.homework);
    if (Array.isArray(payload.studyMaterials)) this.studyMaterials.set(payload.studyMaterials);
    if (Array.isArray(payload.timetables)) this.timetables.set(payload.timetables);
  }

  createExamForm() {
    return new FormGroup({
      title: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
      grade: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      subject: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      totalMarks: new FormControl(100, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }),
    });
  }
}
