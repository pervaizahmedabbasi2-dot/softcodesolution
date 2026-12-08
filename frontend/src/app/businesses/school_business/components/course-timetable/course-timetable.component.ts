import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { LiveCampusOperatingMode, LiveRoomRecord } from '../../models/school-live-class.models';

export interface CourseTimetableSlot {
  id: string;
  period: string;
  time: string;
  subject: string;
  teacher: string;
  room: string;
  grade: string;
  day?: string;
  teacherId?: string;
  topic?: string;
  deliveryMode?: 'auto' | 'physical' | 'hybrid' | 'online';
  lastHeldDate?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export type TimetableDeliveryViewMode = 'merged' | 'physical' | 'online';
export type TimetableLayoutMode = 'class_wise' | 'matrix' | 'agenda';
export type EffectiveDeliveryMode = 'physical' | 'hybrid' | 'online';
export type TimetableStageFilter = 'all' | 'early_years' | 'junior' | 'middle' | 'senior';

export interface EnrichedCourseSlot {
  slot: CourseTimetableSlot;
  effectiveMode: EffectiveDeliveryMode;
  modeLabel: string;
  normalizedDay: string;
  dayTags: string[];
  compactPeriod: string;
  sortMinutes: number;
  baseClassName: string;
  stageKey: Exclude<TimetableStageFilter, 'all'>;
  stageLabel: string;
  liveRoom?: LiveRoomRecord;
  isLiveNow: boolean;
  isLiveScheduled: boolean;
  isHeldToday: boolean;
  physicalLocation: string;
  virtualLocation: string;
  campusLabel: string;
}

interface TimeBandRow {
  key: string;
  periodLabel: string;
  timeLabel: string;
  sortMinutes: number;
  cells: Record<string, EnrichedCourseSlot[]>;
}

interface ClassDirectoryChip {
  className: string;
  stageKey: Exclude<TimetableStageFilter, 'all'>;
  count: number;
  liveCount: number;
}

interface ClassWiseGroup {
  className: string;
  stageKey: Exclude<TimetableStageFilter, 'all'>;
  stageLabel: string;
  items: EnrichedCourseSlot[];
  teachersSummary: string;
  campusSummary: string;
  liveCount: number;
}

const WEEKDAYS: readonly string[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

const DEFAULT_SCHOOL_CLASSES: readonly string[] = [
  'Nursery',
  'KG',
  'Class 1',
  'Class 2',
  'Class 3',
  'Class 4',
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10'
];

@Component({
  selector: 'app-course-timetable',
  imports: [CommonModule, MatIconModule],
  styleUrl: '../../school-dashboard/school-dashboard-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="apple-card scs-surface-3d rounded-2xl p-5 sm:p-6 space-y-5 border border-slate-200/90"
      aria-label="Course Timetable">
      <!-- Top Header & Primary Actions -->
      <header class="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div class="min-w-0 space-y-1">
          <div class="flex items-center gap-2.5 flex-wrap">
            <div class="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <mat-icon class="!w-5 !h-5 !text-[20px]">calendar_month</mat-icon>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                  {{ title() }}
                </h3>
                @if (campusScopeLabel()) {
                  <span class="text-xs font-semibold text-indigo-700 truncate">
                    · {{ campusScopeLabel() }}
                  </span>
                }
              </div>
              <p class="text-xs text-slate-500 font-medium truncate">
                {{ resolvedSubtitle() }}
              </p>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          @if (portalRole() === 'teacher') {
            <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80" role="group" aria-label="Schedule scope">
              <button
                type="button"
                (click)="showAllFacultyChange.emit(false)"
                class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                [class]="!showAllFaculty() ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
                My Periods
              </button>
              <button
                type="button"
                (click)="showAllFacultyChange.emit(true)"
                class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                [class]="showAllFaculty() ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
                All Campus
              </button>
            </div>
          }

          @if (canSyncLiveRooms()) {
            <button
              type="button"
              (click)="syncLiveRooms.emit()"
              class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0">
              <mat-icon class="!w-4 !h-4 !text-[16px]">podcasts</mat-icon>
              <span>Sync Today's Live Rooms</span>
            </button>
          }

          @if (canManage() || canAdd()) {
            <button
              type="button"
              (click)="triggerAddSlot()"
              class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0">
              <mat-icon class="!w-4 !h-4 !text-[16px]">add</mat-icon>
              <span>{{ activeClass() === 'All' ? 'Add Period' : 'Add Period · ' + activeClass() }}</span>
            </button>
          }
        </div>
      </header>

      <!-- Delivery View Switcher, Layout Toggle & Summary Counters -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <!-- Delivery Mode Segmented Control -->
          <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80" role="tablist" aria-label="Schedule delivery filter">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="deliveryView() === 'merged'"
              (click)="setDeliveryView('merged')"
              class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              [class]="deliveryView() === 'merged' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
              <mat-icon class="!w-4 !h-4 !text-[15px]">layers</mat-icon>
              <span>Merged Schedule</span>
              <span class="font-mono text-[11px] opacity-75 tabular-nums">({{ counts().all }})</span>
            </button>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="deliveryView() === 'physical'"
              (click)="setDeliveryView('physical')"
              class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              [class]="deliveryView() === 'physical' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
              <mat-icon class="!w-4 !h-4 !text-[15px]">domain</mat-icon>
              <span>Physical Campus</span>
              <span class="font-mono text-[11px] opacity-75 tabular-nums">({{ counts().physicalCapable }})</span>
            </button>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="deliveryView() === 'online'"
              (click)="setDeliveryView('online')"
              class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              [class]="deliveryView() === 'online' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
              <mat-icon class="!w-4 !h-4 !text-[15px]">podcasts</mat-icon>
              <span>Online Live</span>
              <span class="font-mono text-[11px] opacity-75 tabular-nums">({{ counts().onlineCapable }})</span>
            </button>
          </div>

          <!-- Layout Segmented Control -->
          <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80" role="group" aria-label="Layout mode">
            <button
              type="button"
              (click)="setLayoutMode('class_wise')"
              class="px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
              [class]="layoutMode() === 'class_wise' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
              <mat-icon class="!w-4 !h-4 !text-[15px]">school</mat-icon>
              <span>Class-Wise (Nursery–10)</span>
            </button>
            <button
              type="button"
              (click)="setLayoutMode('matrix')"
              class="px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
              [class]="layoutMode() === 'matrix' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
              <mat-icon class="!w-4 !h-4 !text-[15px]">view_week</mat-icon>
              <span>Weekly Grid</span>
            </button>
            <button
              type="button"
              (click)="setLayoutMode('agenda')"
              class="px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
              [class]="layoutMode() === 'agenda' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'">
              <mat-icon class="!w-4 !h-4 !text-[15px]">view_agenda</mat-icon>
              <span>Agenda Timeline</span>
            </button>
          </div>
        </div>

        <!-- Compact Status & Policy Summary -->
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 tabular-nums">
          <div class="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <mat-icon class="!w-4 !h-4 !text-[16px] text-slate-500">tune</mat-icon>
            <span>Campus Policy: <strong class="text-slate-900">{{ campusModeLabel() }}</strong></span>
          </div>
          @if (counts().liveNow > 0) {
            <span aria-hidden="true" class="text-slate-300">|</span>
            <div class="inline-flex items-center gap-1.5 font-bold text-emerald-700">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-emerald-600">sensors</mat-icon>
              <span>{{ counts().liveNow }} Live Now</span>
            </div>
          }
          <span aria-hidden="true" class="text-slate-300">|</span>
          <div class="inline-flex items-center gap-3 text-[11px] font-semibold">
            <span class="inline-flex items-center gap-1 text-slate-600">
              <span class="w-2 h-2 rounded-full bg-slate-400"></span>
              Physical
            </span>
            <span class="inline-flex items-center gap-1 text-emerald-700">
              <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
              Hybrid
            </span>
            <span class="inline-flex items-center gap-1 text-indigo-700">
              <span class="w-2 h-2 rounded-full bg-indigo-600"></span>
              Online
            </span>
          </div>
        </div>
      </div>

      <!-- Class Directory & Stage Navigator (Nursery, KG to Class 10) -->
      @if (portalRole() !== 'student') {
        <div class="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2.5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">Academic Stage</span>
              @for (st of stageFilterOptions; track st.key) {
                <button
                  type="button"
                  (click)="selectStage(st.key)"
                  class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors border"
                  [class]="activeStage() === st.key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'">
                  {{ st.label }}
                </button>
              }
            </div>
            <div class="text-[11px] font-semibold text-slate-600 tabular-nums shrink-0">
              {{ classDirectorySummary().scheduledCount }} of {{ classDirectorySummary().totalCount }} Classes Scheduled
              <span aria-hidden="true" class="text-slate-300 mx-1">·</span>
              {{ counts().all }} Total Periods
            </div>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
            <button
              type="button"
              (click)="selectClass('All')"
              class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors border tabular-nums"
              [class]="activeClass() === 'All'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'">
              All Classes ({{ classDirectorySummary().totalCount }})
            </button>
            @for (cls of visibleClassChips(); track cls.className) {
              <button
                type="button"
                (click)="selectClass(cls.className)"
                class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors border tabular-nums inline-flex items-center gap-1"
                [class]="activeClass() === cls.className
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : (cls.count > 0
                    ? 'bg-white text-slate-800 border-slate-200 hover:border-indigo-300'
                    : 'bg-white/60 text-slate-400 border-slate-200/70 hover:text-slate-700')">
                <span>{{ cls.className }}</span>
                <span class="font-mono text-[10px] opacity-80">({{ cls.count }})</span>
              </button>
            }
          </div>
        </div>
      }

      <!-- Day Filter & Live Search Toolbar -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
          @for (dayOpt of dayFilterOptions; track dayOpt) {
            <button
              type="button"
              (click)="selectDay(dayOpt)"
              class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all border"
              [class]="activeDay() === dayOpt
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'">
              {{ formatDayChipLabel(dayOpt) }}
            </button>
          }
        </div>

        <div class="relative w-full md:w-72 shrink-0">
          <mat-icon class="!w-4 !h-4 !text-[16px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">search</mat-icon>
          <input
            type="text"
            [value]="searchQuery()"
            (input)="onSearchInput($event)"
            placeholder="Filter subject, teacher, class, campus..."
            aria-label="Filter timetable sessions"
            class="w-full pl-9 pr-8 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors" />
          @if (searchQuery()) {
            <button
              type="button"
              (click)="clearSearch()"
              aria-label="Clear filter"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer flex items-center justify-center">
              <mat-icon class="!w-4 !h-4 !text-[15px]">close</mat-icon>
            </button>
          }
        </div>
      </div>

      <!-- EMPTY STATE (for Matrix & Agenda or when filtered down to 0) -->
      @if (layoutMode() !== 'class_wise' && filteredSlots().length === 0) {
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
          <div class="w-11 h-11 rounded-xl bg-white border border-slate-200 text-slate-500 mx-auto flex items-center justify-center">
            <mat-icon class="!w-6 !h-6 !text-[24px]">event_busy</mat-icon>
          </div>
          <div class="space-y-1">
            <h4 class="text-sm font-bold text-slate-900">No matching class sessions found</h4>
            <p class="text-xs text-slate-500 max-w-md mx-auto">
              No periods match the active class filter ({{ activeClass() }}), delivery mode ({{ deliveryViewLabel() }}), and day ({{ formatDayChipLabel(activeDay()) }}).
            </p>
          </div>
          <div class="flex items-center justify-center gap-2 flex-wrap pt-1">
            @if (deliveryView() !== 'merged' || activeDay() !== 'All' || activeClass() !== 'All' || activeStage() !== 'all' || searchQuery()) {
              <button
                type="button"
                (click)="resetFilters()"
                class="px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                <mat-icon class="!w-4 !h-4 !text-[15px]">restart_alt</mat-icon>
                <span>Show All Classes &amp; Merged Schedule</span>
              </button>
            }
            @if (canManage() || canAdd()) {
              <button
                type="button"
                (click)="triggerAddSlot()"
                class="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                <mat-icon class="!w-4 !h-4 !text-[15px]">add</mat-icon>
                <span>{{ activeClass() === 'All' ? 'Schedule Period' : 'Schedule ' + activeClass() + ' Period' }}</span>
              </button>
            }
          </div>
        </div>
      } @else {
        <!-- CLASS-WISE GROUPED DIRECTORY VIEW (Nursery -> KG -> Class 1 .. Class 10) -->
        @if (layoutMode() === 'class_wise') {
          @if (classWiseGroups().length === 0) {
            <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
              <div class="w-11 h-11 rounded-xl bg-white border border-slate-200 text-slate-500 mx-auto flex items-center justify-center">
                <mat-icon class="!w-6 !h-6 !text-[24px]">event_busy</mat-icon>
              </div>
              <div class="space-y-1">
                <h4 class="text-sm font-bold text-slate-900">No classes match your current filter</h4>
                <p class="text-xs text-slate-500">Reset filters or add a new period for this campus.</p>
              </div>
              <div class="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  (click)="resetFilters()"
                  class="px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <mat-icon class="!w-4 !h-4 !text-[15px]">restart_alt</mat-icon>
                  <span>Reset Filters</span>
                </button>
              </div>
            </div>
          } @else {
            <div class="space-y-4">
              @for (group of classWiseGroups(); track group.className) {
                <section class="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <!-- Class Header Band -->
                  <div class="px-4 py-3 bg-slate-50/90 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <h4 class="text-sm font-extrabold text-slate-900">{{ group.className }}</h4>
                        <span class="text-xs font-semibold text-slate-500">· {{ group.stageLabel }}</span>
                        <span class="text-xs font-mono font-bold tabular-nums"
                          [class]="group.items.length > 0 ? 'text-indigo-700' : 'text-amber-700'">
                          · {{ group.items.length }} {{ group.items.length === 1 ? 'period' : 'periods' }}
                        </span>
                        @if (group.liveCount > 0) {
                          <span class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                            · <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">sensors</mat-icon>
                            <span>{{ group.liveCount }} Live</span>
                          </span>
                        }
                      </div>
                      <div class="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                        @if (group.items.length > 0) {
                          <span>Faculty: <strong class="text-slate-700">{{ group.teachersSummary }}</strong></span>
                          @if (showCampusInfo() && group.campusSummary) {
                            <span aria-hidden="true" class="mx-1.5 text-slate-300">·</span>
                            <span>Campuses: <strong class="text-slate-700">{{ group.campusSummary }}</strong></span>
                          }
                        } @else {
                          <span>No periods assigned yet for {{ group.className }} under current filters.</span>
                        }
                      </div>
                    </div>

                    @if (canManage() || canAdd()) {
                      <button
                        type="button"
                        (click)="triggerAddForClass(group.className)"
                        class="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-900 hover:text-white text-slate-800 border border-slate-200 hover:border-slate-900 text-xs font-bold cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0">
                        <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">add</mat-icon>
                        <span>Add Period</span>
                      </button>
                    }
                  </div>

                  <!-- Class Periods Grid -->
                  @if (group.items.length > 0) {
                    <div class="p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      @for (item of group.items; track item.slot.id) {
                        <article
                          class="rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors"
                          [class]="slotSurfaceClass(item)">
                          <div class="space-y-2">
                            <div class="flex items-start justify-between gap-2">
                              <div class="min-w-0">
                                <div class="flex items-center gap-1.5 text-[11px] font-mono font-bold text-slate-500 tabular-nums">
                                  <span>{{ item.compactPeriod }}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{{ item.slot.time }}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{{ item.normalizedDay }}</span>
                                </div>
                                <h5 class="text-sm font-extrabold text-slate-900 truncate mt-0.5" [title]="item.slot.subject">
                                  {{ item.slot.subject }}
                                </h5>
                              </div>
                              <mat-icon
                                class="!w-4 !h-4 !text-[16px] shrink-0"
                                [class]="item.effectiveMode === 'online' ? 'text-indigo-600' : (item.effectiveMode === 'hybrid' ? 'text-emerald-600' : 'text-slate-500')"
                                [title]="item.modeLabel">
                                {{ modeIcon(item.effectiveMode) }}
                              </mat-icon>
                            </div>

                            <div class="text-xs text-slate-600 font-medium space-y-1">
                              <div class="flex items-center gap-1.5 truncate">
                                <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-slate-400 shrink-0">person</mat-icon>
                                <span class="truncate font-semibold text-slate-800">{{ item.slot.teacher }}</span>
                                @if (item.slot.grade && item.slot.grade !== group.className) {
                                  <span class="text-slate-400">·</span>
                                  <span class="truncate text-slate-600">{{ item.slot.grade }}</span>
                                }
                              </div>
                              @if (showCampusInfo() && item.campusLabel) {
                                <div class="flex items-center gap-1.5 text-[11px] text-slate-600 truncate">
                                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-slate-400 shrink-0">apartment</mat-icon>
                                  <span class="truncate">{{ item.campusLabel }}</span>
                                </div>
                              }
                              @if (item.effectiveMode !== 'online' && deliveryView() !== 'online') {
                                <div class="flex items-center gap-1.5 text-[11px] text-slate-600 truncate">
                                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-slate-400 shrink-0">location_on</mat-icon>
                                  <span class="truncate">Campus: {{ item.physicalLocation }}</span>
                                </div>
                              }
                              @if (item.effectiveMode !== 'physical' && deliveryView() !== 'physical') {
                                <div class="flex items-center gap-1.5 text-[11px] text-indigo-700 font-semibold truncate">
                                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-indigo-500 shrink-0">podcasts</mat-icon>
                                  <span class="truncate">Live: {{ item.virtualLocation }}</span>
                                </div>
                              }
                            </div>
                          </div>

                          <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                            <span class="text-[11px] font-bold"
                              [class]="item.isLiveNow ? 'text-emerald-700' : (item.isHeldToday ? 'text-emerald-700' : 'text-slate-500')">
                              @if (item.isLiveNow) {
                                LIVE NOW
                              } @else if (item.isHeldToday) {
                                Held Today
                              } @else {
                                {{ item.modeLabel }}
                              }
                            </span>

                            <div class="flex items-center gap-1.5">
                              @if (item.effectiveMode !== 'physical') {
                                @if (item.isLiveNow && canJoinLive()) {
                                  <button
                                    type="button"
                                    (click)="handlePrimaryLiveAction(item)"
                                    class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">podcasts</mat-icon>
                                    <span>{{ canGoLive() ? 'Enter Stage' : 'Join' }}</span>
                                  </button>
                                } @else if (canGoLive()) {
                                  <button
                                    type="button"
                                    (click)="handlePrimaryLiveAction(item)"
                                    class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">podcasts</mat-icon>
                                    <span>Go Live</span>
                                  </button>
                                }
                              }
                              @if (canMarkHeld()) {
                                <button
                                  type="button"
                                  (click)="toggleHeld.emit(item.slot)"
                                  title="Mark period held"
                                  class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">{{ item.isHeldToday ? 'replay' : 'check' }}</mat-icon>
                                  <span>{{ item.isHeldToday ? 'Undo' : 'Held' }}</span>
                                </button>
                              }
                              @if (canAssignHomework()) {
                                <button
                                  type="button"
                                  (click)="assignHomework.emit(item.slot)"
                                  title="Assign Homework"
                                  class="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 cursor-pointer">
                                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">assignment</mat-icon>
                                </button>
                              }
                              @if (canManage()) {
                                <button
                                  type="button"
                                  (click)="editSlot.emit(item.slot)"
                                  title="Edit period"
                                  class="p-1.5 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 cursor-pointer">
                                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">edit</mat-icon>
                                </button>
                                @if (canDelete()) {
                                  <button
                                    type="button"
                                    (click)="deleteSlot.emit(item.slot)"
                                    title="Delete period"
                                    class="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer">
                                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">delete</mat-icon>
                                  </button>
                                }
                              }
                            </div>
                          </div>
                        </article>
                      }
                    </div>
                  }
                </section>
              }
            </div>
          }
        }

        <!-- WEEKLY MATRIX GRID VIEW -->
        @if (layoutMode() === 'matrix') {
          <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table class="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr class="border-b border-slate-200 bg-slate-50/90">
                  <th class="px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 w-36">
                    Period · Time
                  </th>
                  @for (dayCol of visibleMatrixDays(); track dayCol) {
                    <th class="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider border-l border-slate-200/80"
                      [class]="dayCol === todayWeekday() ? 'text-indigo-700 bg-indigo-50/40' : 'text-slate-600'">
                      <div class="flex items-center justify-between gap-2">
                        <span>{{ dayCol }}</span>
                        @if (dayCol === todayWeekday()) {
                          <span class="text-[10px] font-bold text-indigo-600 normal-case">Today</span>
                        }
                      </div>
                    </th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/80">
                @for (band of matrixRows(); track band.key) {
                  <tr class="align-top">
                    <td class="px-3.5 py-3 bg-slate-50/40">
                      <div class="text-xs font-bold text-slate-900">{{ band.periodLabel }}</div>
                      <div class="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">{{ band.timeLabel }}</div>
                    </td>

                    @for (dayCol of visibleMatrixDays(); track dayCol) {
                      @let cellSlots = band.cells[dayCol] || [];
                      <td class="p-2 border-l border-slate-200/80 min-w-[165px]"
                        [class]="dayCol === todayWeekday() ? 'bg-indigo-50/15' : ''">
                        @if (cellSlots.length === 0) {
                          <div class="min-h-[68px] flex items-center justify-center text-[11px] text-slate-300 font-medium select-none">
                            —
                          </div>
                        } @else {
                          <div class="space-y-2">
                            @for (item of cellSlots; track item.slot.id + '_' + $index) {
                              <article
                                class="rounded-lg border p-2.5 space-y-1.5 transition-colors"
                                [class]="slotSurfaceClass(item)">
                                <div class="flex items-start justify-between gap-1.5">
                                  <div class="min-w-0">
                                    <div class="text-xs font-bold text-slate-900 truncate" [title]="item.slot.subject">
                                      {{ item.slot.subject }}
                                    </div>
                                    <div class="text-[11px] text-slate-600 font-medium truncate">
                                      {{ item.slot.grade }} · {{ item.slot.teacher }}
                                    </div>
                                    @if (showCampusInfo() && item.campusLabel) {
                                      <div class="text-[10px] text-slate-500 font-medium truncate">
                                        {{ item.campusLabel }}
                                      </div>
                                    }
                                  </div>
                                  <mat-icon
                                    class="!w-4 !h-4 !text-[15px] shrink-0"
                                    [class]="item.effectiveMode === 'online' ? 'text-indigo-600' : (item.effectiveMode === 'hybrid' ? 'text-emerald-600' : 'text-slate-500')"
                                    [title]="item.modeLabel">
                                    {{ modeIcon(item.effectiveMode) }}
                                  </mat-icon>
                                </div>

                                @if (deliveryView() === 'merged' && item.effectiveMode === 'hybrid') {
                                  <div class="text-[10px] text-slate-600 space-y-0.5 pt-1 border-t border-slate-200/70">
                                    <div class="flex items-center gap-1 truncate">
                                      <mat-icon class="!w-3 !h-3 !text-[12px] text-slate-500 shrink-0">location_on</mat-icon>
                                      <span class="truncate">{{ item.physicalLocation }}</span>
                                    </div>
                                    <div class="flex items-center gap-1 truncate text-indigo-700 font-semibold">
                                      <mat-icon class="!w-3 !h-3 !text-[12px] text-indigo-600 shrink-0">podcasts</mat-icon>
                                      <span class="truncate">{{ item.virtualLocation }}</span>
                                    </div>
                                  </div>
                                } @else {
                                  <div class="flex items-center gap-1 text-[10px] font-medium pt-0.5 truncate"
                                    [class]="effectiveTrackTone(item)">
                                    <mat-icon class="!w-3 h-3 !text-[12px] shrink-0">
                                      {{ deliveryView() === 'online' || item.effectiveMode === 'online' ? 'podcasts' : 'location_on' }}
                                    </mat-icon>
                                    <span class="truncate">
                                      {{ deliveryView() === 'online' || item.effectiveMode === 'online' ? item.virtualLocation : item.physicalLocation }}
                                    </span>
                                  </div>
                                }

                                <div class="flex items-center justify-between gap-1.5 pt-1">
                                  <span class="text-[10px] font-bold"
                                    [class]="item.isLiveNow ? 'text-emerald-700' : (item.isHeldToday ? 'text-emerald-700' : 'text-slate-500')">
                                    @if (item.isLiveNow) {
                                      LIVE NOW
                                    } @else if (item.isHeldToday) {
                                      Held Today
                                    } @else {
                                      {{ item.effectiveMode === 'physical' ? 'On-Campus' : (item.effectiveMode === 'online' ? 'Online' : 'Hybrid') }}
                                    }
                                  </span>

                                  <div class="flex items-center gap-1">
                                    @if (item.isLiveNow && canJoinLive()) {
                                      <button
                                        type="button"
                                        (click)="handlePrimaryLiveAction(item)"
                                        class="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer inline-flex items-center gap-0.5">
                                        <mat-icon class="!w-3 !h-3 !text-[12px]">videocam</mat-icon>
                                        <span>Join</span>
                                      </button>
                                    } @else if (item.effectiveMode !== 'physical' && canGoLive()) {
                                      <button
                                        type="button"
                                        (click)="handlePrimaryLiveAction(item)"
                                        class="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold cursor-pointer">
                                        Live
                                      </button>
                                    }
                                    @if (canManage()) {
                                      <button
                                        type="button"
                                        (click)="editSlot.emit(item.slot)"
                                        title="Edit period"
                                        class="p-1 rounded hover:bg-white text-slate-600 hover:text-indigo-700 cursor-pointer">
                                        <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">edit</mat-icon>
                                      </button>
                                    }
                                  </div>
                                </div>
                              </article>
                            }
                          </div>
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- AGENDA TIMELINE VIEW -->
        @if (layoutMode() === 'agenda') {
          <div class="space-y-2.5">
            @for (item of filteredSlots(); track item.slot.id) {
              <article
                class="rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors"
                [class]="slotSurfaceClass(item)">
                <div class="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div
                    class="w-12 h-12 rounded-xl border flex flex-col items-center justify-center shrink-0 tabular-nums"
                    [class]="item.isLiveNow
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : (item.isHeldToday
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-50 text-slate-800 border-slate-200')">
                    <span class="text-xs font-extrabold leading-none">{{ item.compactPeriod }}</span>
                    <span class="text-[9px] font-semibold uppercase mt-1 opacity-80">
                      {{ item.normalizedDay === 'Daily' ? 'Daily' : item.normalizedDay.slice(0, 3) }}
                    </span>
                  </div>

                  <div class="min-w-0 space-y-1">
                    <div class="flex items-center gap-2 flex-wrap">
                      <h4 class="text-sm font-extrabold text-slate-900 truncate">{{ item.slot.subject }}</h4>
                      @if (item.slot.topic) {
                        <span class="text-xs font-semibold text-slate-500 truncate">· {{ item.slot.topic }}</span>
                      }
                      @if (item.isLiveNow) {
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                          <mat-icon class="!w-3 !h-3 !text-[12px]">sensors</mat-icon>
                          <span>LIVE NOW</span>
                        </span>
                      } @else if (item.isHeldToday) {
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          <mat-icon class="!w-3 !h-3 !text-[12px]">check_circle</mat-icon>
                          <span>Held Today</span>
                        </span>
                      }
                    </div>

                    <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                      <span class="font-mono font-semibold text-slate-800">{{ item.slot.time }}</span>
                      <span aria-hidden="true" class="text-slate-300">·</span>
                      <span class="font-semibold text-slate-800">{{ item.slot.grade }}</span>
                      <span aria-hidden="true" class="text-slate-300">·</span>
                      <span>{{ item.slot.teacher }}</span>
                      @if (showCampusInfo() && item.campusLabel) {
                        <span aria-hidden="true" class="text-slate-300">·</span>
                        <span class="text-slate-700 font-semibold">{{ item.campusLabel }}</span>
                      }
                      <span aria-hidden="true" class="text-slate-300">·</span>
                      <span class="inline-flex items-center gap-1 font-semibold"
                        [class]="item.effectiveMode === 'online' ? 'text-indigo-700' : (item.effectiveMode === 'hybrid' ? 'text-emerald-700' : 'text-slate-700')">
                        <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">{{ modeIcon(item.effectiveMode) }}</mat-icon>
                        <span>{{ item.modeLabel }}</span>
                      </span>
                    </div>

                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] pt-0.5">
                      @if (item.effectiveMode !== 'online' && deliveryView() !== 'online') {
                        <span class="inline-flex items-center gap-1 text-slate-600 font-medium">
                          <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-slate-400">location_on</mat-icon>
                          <span>On-Campus: <strong class="text-slate-800">{{ item.physicalLocation }}</strong></span>
                        </span>
                      }
                      @if (item.effectiveMode !== 'physical' && deliveryView() !== 'physical') {
                        <span class="inline-flex items-center gap-1 text-indigo-700 font-medium">
                          <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-indigo-500">podcasts</mat-icon>
                          <span>Virtual Stage: <strong class="text-indigo-900">{{ item.virtualLocation }}</strong></span>
                        </span>
                      }
                    </div>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 shrink-0">
                  @if (item.effectiveMode !== 'physical') {
                    @if (item.isLiveNow && canJoinLive()) {
                      <button
                        type="button"
                        (click)="handlePrimaryLiveAction(item)"
                        class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">podcasts</mat-icon>
                        <span>{{ canGoLive() ? 'Enter Live Stage' : 'Join Live Classroom' }}</span>
                      </button>
                    } @else if (canGoLive()) {
                      <button
                        type="button"
                        (click)="handlePrimaryLiveAction(item)"
                        class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">podcasts</mat-icon>
                        <span>Go Live</span>
                      </button>
                    } @else if (item.isLiveScheduled) {
                      <span class="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 px-2">
                        <mat-icon class="!w-4 !h-4 !text-[15px]">schedule</mat-icon>
                        <span>Live Scheduled</span>
                      </span>
                    }
                  }

                  @if (canMarkHeld()) {
                    <button
                      type="button"
                      (click)="toggleHeld.emit(item.slot)"
                      class="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1 transition-colors">
                      <mat-icon class="!w-4 !h-4 !text-[15px]">{{ item.isHeldToday ? 'replay' : 'check' }}</mat-icon>
                      <span>{{ item.isHeldToday ? 'Reopen' : 'Mark Held' }}</span>
                    </button>
                  }

                  @if (canAssignHomework()) {
                    <button
                      type="button"
                      (click)="assignHomework.emit(item.slot)"
                      class="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1 transition-colors">
                      <mat-icon class="!w-4 !h-4 !text-[15px]">assignment</mat-icon>
                      <span>Assign HW</span>
                    </button>
                  }

                  @if (canManage()) {
                    <button
                      type="button"
                      (click)="editSlot.emit(item.slot)"
                      title="Edit Period"
                      class="p-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 cursor-pointer transition-colors">
                      <mat-icon class="!w-4 !h-4 !text-[16px]">edit</mat-icon>
                    </button>
                    @if (canDelete()) {
                      <button
                        type="button"
                        (click)="deleteSlot.emit(item.slot)"
                        title="Delete Period"
                        class="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-700 cursor-pointer transition-colors">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">delete</mat-icon>
                      </button>
                    }
                  }
                </div>
              </article>
            }
          </div>
        }
      }
    </section>
  `
})
export class CourseTimetableComponent {
  readonly timetables = input<CourseTimetableSlot[]>([]);
  readonly liveRooms = input<LiveRoomRecord[]>([]);
  readonly campusOperatingMode = input<LiveCampusOperatingMode>('hybrid');
  readonly portalRole = input<'owner' | 'principal' | 'teacher' | 'student' | 'parent'>('owner');
  readonly selectedDay = input<string>('All');
  readonly todayWeekday = input<string>('Monday');
  readonly showAllFaculty = input<boolean>(false);
  readonly availableClasses = input<string[]>([...DEFAULT_SCHOOL_CLASSES]);
  readonly showCampusInfo = input<boolean>(false);
  readonly campusScopeLabel = input<string>('');
  readonly title = input<string>('Unified Course Timetable');
  readonly subtitle = input<string>('');
  readonly canManage = input<boolean>(false);
  readonly canAdd = input<boolean>(false);
  readonly canDelete = input<boolean>(true);
  readonly canMarkHeld = input<boolean>(false);
  readonly canAssignHomework = input<boolean>(false);
  readonly canGoLive = input<boolean>(false);
  readonly canJoinLive = input<boolean>(true);
  readonly canSyncLiveRooms = input<boolean>(false);
  readonly defaultLayout = input<TimetableLayoutMode>('class_wise');

  readonly selectedDayChange = output<string>();
  readonly showAllFacultyChange = output<boolean>();
  readonly launchLive = output<CourseTimetableSlot>();
  readonly joinLive = output<{ room: LiveRoomRecord; slot: CourseTimetableSlot }>();
  readonly toggleHeld = output<CourseTimetableSlot>();
  readonly assignHomework = output<CourseTimetableSlot>();
  readonly editSlot = output<CourseTimetableSlot>();
  readonly deleteSlot = output<CourseTimetableSlot>();
  readonly addSlot = output<void>();
  readonly addSlotForClass = output<string>();
  readonly syncLiveRooms = output<void>();

  readonly deliveryView = signal<TimetableDeliveryViewMode>('merged');
  readonly layoutMode = signal<TimetableLayoutMode>('class_wise');
  readonly activeStage = signal<TimetableStageFilter>('all');
  readonly activeClass = signal<string>('All');
  readonly searchQuery = signal<string>('');
  private readonly localDayOverride = signal<string | null>(null);

  readonly dayFilterOptions: readonly string[] = ['All', 'Today', ...WEEKDAYS];
  readonly stageFilterOptions: ReadonlyArray<{ key: TimetableStageFilter; label: string }> = [
    { key: 'all', label: 'All Stages' },
    { key: 'early_years', label: 'Pre-Primary (Nursery & KG)' },
    { key: 'junior', label: 'Junior (Class 1–5)' },
    { key: 'middle', label: 'Middle (Class 6–8)' },
    { key: 'senior', label: 'Senior (Class 9–10)' }
  ];

  constructor() {
    effect(() => {
      this.layoutMode.set(this.defaultLayout());
    });
    effect(() => {
      const incoming = this.selectedDay();
      if (incoming) {
        this.localDayOverride.set(null);
      }
    });
  }

  readonly activeDay = computed<string>(() => {
    return this.localDayOverride() ?? (this.selectedDay() || 'All');
  });

  readonly campusModeLabel = computed<string>(() => {
    const mode = this.campusOperatingMode();
    if (mode === 'on_campus') return 'On-Campus Physical';
    if (mode === 'full_remote') return 'Full Remote Online';
    return 'Hybrid (On-Campus + Live)';
  });

  readonly resolvedSubtitle = computed<string>(() => {
    const custom = this.subtitle().trim();
    if (custom) return custom;
    return 'Class-wise schedule from Nursery & KG to Class 10 — synchronized across Physical Campus rooms and Live Online classrooms.';
  });

  readonly deliveryViewLabel = computed<string>(() => {
    const v = this.deliveryView();
    if (v === 'physical') return 'Physical Campus';
    if (v === 'online') return 'Online Live';
    return 'Merged Unified';
  });

  readonly enrichedSlots = computed<EnrichedCourseSlot[]>(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return (this.timetables() || []).map((slot) => {
      const effectiveMode = this.resolveEffectiveDeliveryMode(slot);
      const liveRoom = this.findLiveRoomForSlot(slot);
      const dayTags = this.expandSlotDays(slot.day);
      const normalizedDay = (slot.day || 'Daily').trim() || 'Daily';
      const roomText = (slot.room || '').trim();
      const physicalLocation = roomText || 'Assigned Campus Room';
      const virtualLocation = liveRoom
        ? `${liveRoom.roomCode} (${liveRoom.status === 'live' ? 'Active Stream' : 'Ready'})`
        : `${roomText ? `${roomText} · ` : ''}Live Virtual Stage`;
      const baseClassName = this.canonicalizeBaseClassName(slot.grade);
      const stageKey = this.inferStageKey(baseClassName);
      const campusParts = [slot.branchName, slot.wingName].map((s) => String(s || '').trim()).filter(Boolean);

      return {
        slot,
        effectiveMode,
        modeLabel: this.formatDeliveryModeLabel(effectiveMode),
        normalizedDay,
        dayTags,
        compactPeriod: this.formatCompactPeriod(slot.period),
        sortMinutes: this.parseTimeToMinutes(slot.time),
        baseClassName,
        stageKey,
        stageLabel: this.formatStageLabel(stageKey),
        liveRoom,
        isLiveNow: liveRoom?.status === 'live',
        isLiveScheduled: liveRoom?.status === 'scheduled',
        isHeldToday: Boolean(slot.lastHeldDate && slot.lastHeldDate === todayIso),
        physicalLocation,
        virtualLocation,
        campusLabel: campusParts.join(' · ')
      };
    });
  });

  readonly orderedClassNames = computed<string[]>(() => {
    const seen = new Map<string, string>();
    const pushClass = (raw?: string) => {
      const clean = this.canonicalizeBaseClassName(raw);
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, clean);
      }
    };

    for (const c of DEFAULT_SCHOOL_CLASSES) pushClass(c);
    for (const c of this.availableClasses() || []) pushClass(c);
    for (const item of this.enrichedSlots()) pushClass(item.baseClassName);

    return Array.from(seen.values()).sort((a, b) => this.compareClassOrder(a, b));
  });

  readonly classDirectoryChips = computed<ClassDirectoryChip[]>(() => {
    const slots = this.enrichedSlots();
    return this.orderedClassNames().map((className) => {
      const matching = slots.filter((item) => item.baseClassName.toLowerCase() === className.toLowerCase());
      return {
        className,
        stageKey: this.inferStageKey(className),
        count: matching.length,
        liveCount: matching.filter((item) => item.isLiveNow).length
      };
    });
  });

  readonly visibleClassChips = computed<ClassDirectoryChip[]>(() => {
    const stage = this.activeStage();
    const chips = this.classDirectoryChips();
    if (stage === 'all') return chips;
    return chips.filter((c) => c.stageKey === stage);
  });

  readonly classDirectorySummary = computed(() => {
    const chips = this.visibleClassChips();
    return {
      totalCount: chips.length,
      scheduledCount: chips.filter((c) => c.count > 0).length
    };
  });

  readonly scopedSlots = computed<EnrichedCourseSlot[]>(() => {
    const dayFilter = this.activeDay();
    const stageFilter = this.activeStage();
    const classFilter = this.activeClass();
    const resolvedToday = this.todayWeekday() || 'Monday';
    const q = this.searchQuery().trim().toLowerCase();

    return this.enrichedSlots().filter((item) => {
      if (stageFilter !== 'all' && item.stageKey !== stageFilter) {
        return false;
      }

      if (classFilter !== 'All' && item.baseClassName.toLowerCase() !== classFilter.toLowerCase()) {
        return false;
      }

      if (dayFilter !== 'All') {
        const target = dayFilter === 'Today' ? resolvedToday : dayFilter;
        const matchesDay =
          item.normalizedDay.toLowerCase() === 'daily' ||
          item.dayTags.some((d) => d.toLowerCase() === target.toLowerCase()) ||
          item.normalizedDay.toLowerCase().includes(target.toLowerCase());
        if (!matchesDay) return false;
      }

      if (q) {
        const s = item.slot;
        const haystack = [
          s.subject,
          s.teacher,
          s.grade,
          item.baseClassName,
          s.room,
          s.period,
          s.time,
          s.topic || '',
          s.day || '',
          s.branchName || '',
          s.wingName || '',
          item.modeLabel
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  });

  readonly counts = computed(() => {
    const list = this.scopedSlots();
    return {
      all: list.length,
      physicalCapable: list.filter((i) => i.effectiveMode === 'physical' || i.effectiveMode === 'hybrid').length,
      onlineCapable: list.filter((i) => i.effectiveMode === 'online' || i.effectiveMode === 'hybrid').length,
      liveNow: list.filter((i) => i.isLiveNow).length
    };
  });

  readonly filteredSlots = computed<EnrichedCourseSlot[]>(() => {
    const view = this.deliveryView();
    return this.scopedSlots()
      .filter((item) => {
        if (view === 'physical') {
          return item.effectiveMode === 'physical' || item.effectiveMode === 'hybrid';
        }
        if (view === 'online') {
          return item.effectiveMode === 'online' || item.effectiveMode === 'hybrid';
        }
        return true;
      })
      .sort(
        (a, b) =>
          this.compareClassOrder(a.baseClassName, b.baseClassName) ||
          a.sortMinutes - b.sortMinutes ||
          a.compactPeriod.localeCompare(b.compactPeriod)
      );
  });

  readonly classWiseGroups = computed<ClassWiseGroup[]>(() => {
    const items = this.filteredSlots();
    const byClass = new Map<string, EnrichedCourseSlot[]>();
    for (const item of items) {
      const key = item.baseClassName.toLowerCase();
      const list = byClass.get(key) || [];
      list.push(item);
      byClass.set(key, list);
    }

    const q = this.searchQuery().trim();
    const showUnscheduled =
      (this.portalRole() === 'owner' || this.portalRole() === 'principal') &&
      !q &&
      this.deliveryView() === 'merged';

    const classPool = this.activeClass() !== 'All'
      ? [this.activeClass()]
      : this.visibleClassChips().map((c) => c.className);

    const groups: ClassWiseGroup[] = [];
    for (const className of classPool) {
      const classItems = (byClass.get(className.toLowerCase()) || []).sort(
        (a, b) => a.sortMinutes - b.sortMinutes || a.compactPeriod.localeCompare(b.compactPeriod)
      );
      if (classItems.length === 0 && !showUnscheduled && this.activeClass() !== className) {
        continue;
      }
      const stageKey = this.inferStageKey(className);
      const teachers = Array.from(new Set(classItems.map((i) => i.slot.teacher).filter(Boolean)));
      const campuses = Array.from(new Set(classItems.map((i) => i.slot.branchName).filter(Boolean)));

      groups.push({
        className,
        stageKey,
        stageLabel: this.formatStageLabel(stageKey),
        items: classItems,
        teachersSummary: teachers.length > 0 ? teachers.join(', ') : '',
        campusSummary: campuses.length > 0 ? campuses.join(', ') : '',
        liveCount: classItems.filter((i) => i.isLiveNow).length
      });
    }
    return groups;
  });

  readonly visibleMatrixDays = computed<string[]>(() => {
    const dayFilter = this.activeDay();
    if (dayFilter === 'All') {
      return [...WEEKDAYS];
    }
    const target = dayFilter === 'Today' ? (this.todayWeekday() || 'Monday') : dayFilter;
    const matched = WEEKDAYS.find((d) => d.toLowerCase() === target.toLowerCase());
    return matched ? [matched] : [...WEEKDAYS];
  });

  readonly matrixRows = computed<TimeBandRow[]>(() => {
    const bandsMap = new Map<string, TimeBandRow>();
    const days = this.visibleMatrixDays();

    for (const item of this.filteredSlots()) {
      const timeClean = (item.slot.time || 'Scheduled').trim();
      const periodClean = item.compactPeriod || 'P1';
      const key = `${periodClean}__${timeClean}`;

      let band = bandsMap.get(key);
      if (!band) {
        const emptyCells: Record<string, EnrichedCourseSlot[]> = {};
        for (const d of days) {
          emptyCells[d] = [];
        }
        band = {
          key,
          periodLabel: item.slot.period || periodClean,
          timeLabel: timeClean,
          sortMinutes: item.sortMinutes,
          cells: emptyCells
        };
        bandsMap.set(key, band);
      }

      for (const d of days) {
        const matchesDay =
          item.normalizedDay.toLowerCase() === 'daily' ||
          item.dayTags.some((tag) => tag.toLowerCase() === d.toLowerCase());
        if (matchesDay) {
          band.cells[d].push(item);
        }
      }
    }

    return Array.from(bandsMap.values()).sort(
      (a, b) => a.sortMinutes - b.sortMinutes || a.periodLabel.localeCompare(b.periodLabel)
    );
  });

  setDeliveryView(mode: TimetableDeliveryViewMode): void {
    this.deliveryView.set(mode);
  }

  setLayoutMode(mode: TimetableLayoutMode): void {
    this.layoutMode.set(mode);
  }

  selectStage(stage: TimetableStageFilter): void {
    this.activeStage.set(stage);
    if (stage !== 'all' && this.activeClass() !== 'All') {
      if (this.inferStageKey(this.activeClass()) !== stage) {
        this.activeClass.set('All');
      }
    }
  }

  selectClass(className: string): void {
    if (className !== 'All' && this.activeClass().toLowerCase() === className.toLowerCase()) {
      this.activeClass.set('All');
      return;
    }
    this.activeClass.set(className || 'All');
  }

  selectDay(dayOpt: string): void {
    this.localDayOverride.set(dayOpt);
    this.selectedDayChange.emit(dayOpt);
  }

  onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    this.searchQuery.set(target?.value || '');
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }

  resetFilters(): void {
    this.deliveryView.set('merged');
    this.activeStage.set('all');
    this.activeClass.set('All');
    this.searchQuery.set('');
    this.selectDay('All');
  }

  triggerAddSlot(): void {
    const cls = this.activeClass();
    if (cls && cls !== 'All') {
      this.addSlotForClass.emit(cls);
      return;
    }
    this.addSlot.emit();
  }

  triggerAddForClass(className: string): void {
    this.addSlotForClass.emit(className);
  }

  formatDayChipLabel(dayOpt: string): string {
    if (dayOpt === 'All') return 'All Week';
    if (dayOpt === 'Today') return `Today (${this.todayWeekday()})`;
    return dayOpt;
  }

  modeIcon(mode: EffectiveDeliveryMode): string {
    if (mode === 'online') return 'podcasts';
    if (mode === 'hybrid') return 'hub';
    return 'domain';
  }

  slotSurfaceClass(item: EnrichedCourseSlot): string {
    if (item.isLiveNow) {
      return 'bg-emerald-50/50 border-emerald-300';
    }
    if (item.effectiveMode === 'online') {
      return 'bg-indigo-50/35 border-indigo-200/80 hover:border-indigo-300';
    }
    if (item.effectiveMode === 'hybrid') {
      return 'bg-emerald-50/30 border-emerald-200/80 hover:border-emerald-300';
    }
    return 'bg-white border-slate-200 hover:border-slate-300';
  }

  effectiveTrackTone(item: EnrichedCourseSlot): string {
    if (this.deliveryView() === 'online' || item.effectiveMode === 'online') {
      return 'text-indigo-700';
    }
    return 'text-slate-600';
  }

  handlePrimaryLiveAction(item: EnrichedCourseSlot): void {
    if (item.liveRoom && item.liveRoom.status === 'live' && !this.canGoLive()) {
      this.joinLive.emit({ room: item.liveRoom, slot: item.slot });
      return;
    }
    if (this.canGoLive()) {
      this.launchLive.emit(item.slot);
      return;
    }
    if (item.liveRoom) {
      this.joinLive.emit({ room: item.liveRoom, slot: item.slot });
    } else {
      this.launchLive.emit(item.slot);
    }
  }

  private canonicalizeBaseClassName(raw?: string): string {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return 'Class 10';
    const low = cleaned.toLowerCase();
    if (low.includes('nursery') || low.includes('playgroup')) return 'Nursery';
    if (low === 'kg' || low.startsWith('kg-') || low.startsWith('kg ') || low.includes('class kg') || low.includes('kindergarten') || low.includes('prep')) {
      return 'KG';
    }
    const numMatch = /(?:class|grade|std)\s*(\d{1,2})/i.exec(cleaned) || /^(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(cleaned);
    if (numMatch) {
      return `Class ${Number(numMatch[1])}`;
    }
    return cleaned;
  }

  private inferStageKey(className: string): Exclude<TimetableStageFilter, 'all'> {
    const low = className.toLowerCase();
    if (low === 'nursery' || low === 'kg' || low.includes('play') || low.includes('prep')) {
      return 'early_years';
    }
    const m = /(\d{1,2})/.exec(low);
    const num = m ? Number(m[1]) : 10;
    if (num <= 5) return 'junior';
    if (num <= 8) return 'middle';
    return 'senior';
  }

  private formatStageLabel(stage: Exclude<TimetableStageFilter, 'all'>): string {
    if (stage === 'early_years') return 'Pre-Primary Wing';
    if (stage === 'junior') return 'Junior Wing';
    if (stage === 'middle') return 'Middle Wing';
    return 'Senior Wing';
  }

  private getClassOrderRank(className: string): [number, number, string] {
    const low = className.toLowerCase().trim();
    if (low === 'nursery') return [1, 0, low];
    if (low === 'kg') return [2, 0, low];
    const numMatch = /class\s*(\d{1,2})/i.exec(low) || /(\d{1,2})/.exec(low);
    if (numMatch) {
      return [3, Number(numMatch[1]), low];
    }
    return [4, 999, low];
  }

  private compareClassOrder(a: string, b: string): number {
    const [ga, na, sa] = this.getClassOrderRank(a);
    const [gb, nb, sb] = this.getClassOrderRank(b);
    if (ga !== gb) return ga - gb;
    if (na !== nb) return na - nb;
    return sa.localeCompare(sb);
  }

  private resolveEffectiveDeliveryMode(slot: CourseTimetableSlot): EffectiveDeliveryMode {
    const explicit = String(slot.deliveryMode || 'auto').toLowerCase();
    if (explicit === 'physical' || explicit === 'hybrid' || explicit === 'online') {
      return explicit;
    }
    const campus = this.campusOperatingMode();
    if (campus === 'on_campus') return 'physical';
    if (campus === 'full_remote') return 'online';
    return 'hybrid';
  }

  private formatDeliveryModeLabel(mode: EffectiveDeliveryMode): string {
    if (mode === 'physical') return 'Physical (On-Campus)';
    if (mode === 'online') return 'Online Live';
    return 'Hybrid (Class + Live)';
  }

  private expandSlotDays(rawDay?: string): string[] {
    const cleaned = String(rawDay || 'Daily').trim();
    if (!cleaned || cleaned.toLowerCase() === 'daily' || cleaned.toLowerCase() === 'all') {
      return [...WEEKDAYS];
    }
    const matches = WEEKDAYS.filter((w) => cleaned.toLowerCase().includes(w.toLowerCase()));
    return matches.length > 0 ? matches : [...WEEKDAYS];
  }

  private formatCompactPeriod(period?: string): string {
    const raw = String(period || '').trim();
    if (!raw) return 'P1';
    const m = raw.match(/^(?:Period|P)\s*[-#:]?\s*(\d+)/i);
    if (m) return `P${m[1]}`;
    return raw.length <= 4 ? raw : raw.slice(0, 4).toUpperCase();
  }

  private parseTimeToMinutes(timeStr?: string): number {
    const raw = String(timeStr || '').trim();
    const match = raw.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!match) return 9999;
    let hours = Number(match[1]);
    const mins = Number(match[2]);
    const meridiem = (match[3] || '').toUpperCase();
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
    return hours * 60 + mins;
  }

  private normalizeGrade(grade?: string): string {
    return String(grade || '')
      .toLowerCase()
      .replace(/^(class|grade)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private gradesMatch(a?: string, b?: string): boolean {
    const na = this.normalizeGrade(a);
    const nb = this.normalizeGrade(b);
    if (!na || !nb) return false;
    return na === nb || na.includes(nb) || nb.includes(na);
  }

  private findLiveRoomForSlot(slot: CourseTimetableSlot): LiveRoomRecord | undefined {
    const rooms = this.liveRooms() || [];
    const slotId = String(slot.id || '').trim();
    if (slotId) {
      const exactLive = rooms.find((r) => r.status === 'live' && r.timetableId === slotId);
      if (exactLive) return exactLive;
      const exactScheduled = rooms.find((r) => r.status === 'scheduled' && r.timetableId === slotId);
      if (exactScheduled) return exactScheduled;
    }

    const subj = String(slot.subject || '').trim().toLowerCase();
    if (!subj) return undefined;

    const matchesCourse = (r: LiveRoomRecord) => {
      const rSubj = String(r.subject || r.title || '').trim().toLowerCase();
      const subjMatch = rSubj && (rSubj.includes(subj) || subj.includes(rSubj));
      const gradeMatch = !slot.grade || !r.targetGrade || this.gradesMatch(slot.grade, r.targetGrade);
      const branchMatch = !slot.branchId || !r.branchId || slot.branchId === r.branchId;
      return Boolean(subjMatch && gradeMatch && branchMatch);
    };

    return (
      rooms.find((r) => r.status === 'live' && matchesCourse(r)) ||
      rooms.find((r) => r.status === 'scheduled' && matchesCourse(r))
    );
  }
}
