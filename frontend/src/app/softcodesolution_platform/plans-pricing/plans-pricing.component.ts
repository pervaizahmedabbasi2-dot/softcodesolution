import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  LucideAngularModule
} from 'lucide-angular';

export type LaunchStatus = 'live' | 'coming_soon' | 'hidden';

export interface LaunchBusinessVertical {
  id: string;
  name: string;
  module_category: string;
  pricing_weight: number;
  sort_order: number;
  launch_status: LaunchStatus;
  is_public_visible: boolean;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface LaunchSummary {
  total: number;
  live: number;
  coming_soon: number;
  hidden: number;
  school_only_mode: boolean;
}

type DraftFieldName =
  | 'monthly_price'
  | 'yearly_price'
  | 'status'
  | 'sort_order';

interface DraftFieldChange {
  field: DraftFieldName;
  value: any;
}

@Component({
  selector: 'app-dashboard-plans-pricing',
  standalone: true,
  imports: [
    CommonModule,
    LucideAngularModule
  ],
  templateUrl: './plans-pricing.component.html',
  styles: [':host{display:block;width:100%;}']
})
export class DashboardPlansPricingComponent implements OnInit {
  // SCS_DASHBOARD_PLANS_PRICING_COMPONENT_V1
  private readonly http = inject(HttpClient);

  // Step S1: Non-Destructive Business Verticals Launch Control (Zero Deletion)
  launchVerticals: LaunchBusinessVertical[] = [];
  launchSummary: LaunchSummary = {
    total: 0,
    live: 0,
    coming_soon: 0,
    hidden: 0,
    school_only_mode: true
  };
  launchLoading = false;
  launchSavingId: string | null = null;
  launchPresetSaving = false;
  launchFilter: 'all' | LaunchStatus = 'all';
  launchSearch = '';
  launchNotice = '';
  launchError = '';

  async ngOnInit(): Promise<void> {
    await this.loadLaunchVerticals();
  }

  async loadLaunchVerticals(): Promise<void> {
    if (this.launchLoading) return;
    this.launchLoading = true;
    this.launchError = '';
    try {
      const res = await firstValueFrom(
        this.http.get<{ ok: boolean; business_types: LaunchBusinessVertical[]; summary: LaunchSummary }>(
          '/api/superadmin/business-types'
        )
      );
      this.launchVerticals = Array.isArray(res?.business_types) ? res.business_types : [];
      if (res?.summary) {
        this.launchSummary = res.summary;
      }
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.launchError = e?.error?.message || e?.message || 'Could not load launch status controls.';
    } finally {
      this.launchLoading = false;
    }
  }

  get filteredLaunchVerticals(): LaunchBusinessVertical[] {
    const q = this.launchSearch.trim().toLowerCase();
    return this.launchVerticals.filter((v) => {
      if (this.launchFilter !== 'all' && v.launch_status !== this.launchFilter) {
        return false;
      }
      if (q) {
        return (
          v.name.toLowerCase().includes(q) ||
          v.id.toLowerCase().includes(q) ||
          v.module_category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }

  setLaunchFilter(filter: 'all' | LaunchStatus): void {
    this.launchFilter = filter;
  }

  onLaunchSearchInput(value: string): void {
    this.launchSearch = String(value || '');
  }

  async setVerticalLaunchStatus(vertical: LaunchBusinessVertical, status: LaunchStatus): Promise<void> {
    if (this.launchSavingId || vertical.launch_status === status) return;
    this.launchSavingId = vertical.id;
    this.launchError = '';
    this.launchNotice = '';
    try {
      const res = await firstValueFrom(
        this.http.put<{ ok: boolean; business_type: LaunchBusinessVertical; summary: LaunchSummary }>(
          `/api/superadmin/business-types/${encodeURIComponent(vertical.id)}/launch-status`,
          { launch_status: status }
        )
      );
      if (res?.business_type) {
        this.launchVerticals = this.launchVerticals.map((item) =>
          item.id === vertical.id ? res.business_type : item
        );
      }
      if (res?.summary) {
        this.launchSummary = res.summary;
      }
      const label = status === 'live' ? 'LIVE (Public)' : status === 'coming_soon' ? 'Coming Soon' : 'Hidden';
      this.launchNotice = `${vertical.name} updated to ${label}. All code & database tables stay preserved.`;
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.launchError = e?.error?.message || e?.message || 'Failed to update business launch status.';
    } finally {
      this.launchSavingId = null;
    }
  }

  async applyLaunchPreset(mode: 'school_only' | 'enable_all'): Promise<void> {
    if (this.launchPresetSaving) return;
    this.launchPresetSaving = true;
    this.launchError = '';
    this.launchNotice = '';
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; business_types: LaunchBusinessVertical[]; summary: LaunchSummary }>(
          '/api/superadmin/business-types/preset',
          { mode }
        )
      );
      if (Array.isArray(res?.business_types)) {
        this.launchVerticals = res.business_types;
      }
      if (res?.summary) {
        this.launchSummary = res.summary;
      }
      this.launchNotice =
        mode === 'school_only'
          ? 'School-Only Launch Mode active: Only School & College Management is public; all other 34 verticals are safely preserved as Coming Soon.'
          : 'All 35 preserved business verticals are now LIVE in the public catalog & registration.';
    } catch (err: unknown) {
      const e = err as { error?: { message?: string }; message?: string };
      this.launchError = e?.error?.message || e?.message || 'Failed to apply launch preset.';
    } finally {
      this.launchPresetSaving = false;
    }
  }

  @Input() activeView = '';
  @Input() schoolModulesCount = 28;

  @Input() businessPlanLoading = false;
  @Input() businessPlanMessage = '';
  @Input() businessPlanOk = true;
  @Input() businessPlanPlans: any[] = [];
  @Input() businessPlanSaving = false;
  @Input() businessPlanSelectedInfo: any = null;
  @Input() businessPlanSelectedType = '';
  @Input() businessPlanTypes: any[] = [];

  @Input() planBuilderDraft: any = null;
  @Input() planBuilderSearch = '';
  @Input() planBuilderSelectedPlanId = '';

  @Input() filteredBusinessPlanModules:
    any[] = [];

  @Input() businessPlanIsCustomFn:
    () => boolean =
      () => false;

  @Input() businessPlanModuleScopeFn:
    (module: any) => string =
      () => '';

  @Input() formatModuleCategoryFn:
    (category: any) => string =
      () => '';

  @Input() isPlanBuilderModuleSelectedFn:
    (module: any) => boolean =
      () => false;

  @Input() planBuilderModuleCountFn:
    (plan: any) => number =
      () => 0;

  @Output() ensureLoaded =
    new EventEmitter<void>();

  @Output() businessTypeSelect =
    new EventEmitter<string>();

  @Output() planOpen =
    new EventEmitter<any>();

  @Output() draftFieldChange =
    new EventEmitter<DraftFieldChange>();

  @Output() savePlan =
    new EventEmitter<void>();

  @Output() searchChange =
    new EventEmitter<string>();

  @Output() moduleToggle =
    new EventEmitter<any>();

  @Output() navigateView =
    new EventEmitter<string>();

  previewBillingCycle: 'monthly' | 'yearly' = 'monthly';

  setPreviewBillingCycle(cycle: 'monthly' | 'yearly'): void {
    this.previewBillingCycle = cycle;
  }

  planDisplayPrice(plan: any): number {
    if (!plan) return 0;
    return this.previewBillingCycle === 'yearly'
      ? Number(plan.yearly_price || 0)
      : Number(plan.monthly_price || 0);
  }

  planAnnualSavingsPercent(plan: any): number {
    const m = Number(plan?.monthly_price || 0);
    const y = Number(plan?.yearly_price || 0);
    if (m <= 0 || y <= 0) return 0;
    const full = m * 12;
    if (y >= full) return 0;
    return Math.round(((full - y) / full) * 100);
  }

  applySuggestedAnnualDiscount(): void {
    const monthly = Number(this.planBuilderDraft?.monthly_price || 0);
    const suggested = Math.round(monthly * 12 * 0.8);
    this.setPlanBuilderDraftField('yearly_price', suggested);
  }

  goToView(view: string): void {
    this.navigateView.emit(view);
  }

  businessPlanEnsureLoaded(): void {
    this.ensureLoaded.emit();
  }

  selectBusinessPlanType(value: any): void {
    this.businessTypeSelect.emit(
      String(value || '')
    );
  }

  openBusinessPlanMatrixPlan(
    plan: any
  ): void {
    this.planOpen.emit(plan);
  }

  setPlanBuilderDraftField(
    field: DraftFieldName,
    value: any
  ): void {
    this.draftFieldChange.emit({
      field,
      value
    });
  }

  saveBusinessPlanMatrix(): void {
    this.savePlan.emit();
  }

  setPlanBuilderSearch(value: any): void {
    this.searchChange.emit(
      String(value || '')
    );
  }

  togglePlanBuilderModule(
    module: any
  ): void {
    this.moduleToggle.emit(module);
  }

  businessPlanIsCustom(): boolean {
    return this.businessPlanIsCustomFn();
  }

  businessPlanModuleScope(
    module: any
  ): string {
    return this.businessPlanModuleScopeFn(
      module
    );
  }

  formatModuleCategory(
    category: any
  ): string {
    return this.formatModuleCategoryFn(
      category
    );
  }

  isPlanBuilderModuleSelected(
    module: any
  ): boolean {
    return this.isPlanBuilderModuleSelectedFn(
      module
    );
  }

  planBuilderModuleCount(
    plan: any
  ): number {
    return this.planBuilderModuleCountFn(
      plan
    );
  }
}
