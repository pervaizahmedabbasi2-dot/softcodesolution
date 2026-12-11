import { Component, OnInit, Input, Output, EventEmitter, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { LocalizationService } from '../services/localization.service';
import {
  SCHOOL_BASE_COMPARISON_GROUPS,
  SCHOOL_DEFAULT_PLAN_TIERS,
  SchoolComparisonGroupDef,
  SchoolPlanTierDef
} from '../businesses/school_business/utils/school-module-sync.util';

export type PlanTier = SchoolPlanTierDef;
export type ComparisonGroup = SchoolComparisonGroupDef;

@Component({
  selector: 'app-school-comparison-modal',
  imports: [CommonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible) {
      <div
        class="fixed inset-0 z-[150] overflow-y-auto bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
        (click)="onBackdropClick($event)"
        role="dialog"
        aria-modal="true"
        aria-labelledby="comparison-modal-title">
        <div
          class="bg-white rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-5xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]"
          (click)="$event.stopPropagation()">
          <!-- Header -->
          <div class="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60 sticky top-0 z-20 backdrop-blur-xs">
            <div class="flex items-center gap-3">
              <span class="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                <mat-icon class="!w-5 !h-5 !text-[20px]">layers</mat-icon>
              </span>
              <div>
                <h2 id="comparison-modal-title" class="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  Compare School ERP Plans &amp; All {{ totalModulesCount }} Modules
                </h2>
                <p class="text-xs text-slate-500 font-medium">
                  Authoritative tier entitlements, included modules, and flexible billing in PKR.
                </p>
              </div>
            </div>
            <div class="flex items-center gap-3">
              <!-- Billing Toggle -->
              <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  (click)="setBillingCycle('monthly')"
                  class="px-2.5 py-1 rounded-lg transition-all cursor-pointer"
                  [class.bg-white]="billingCycle === 'monthly'"
                  [class.text-slate-900]="billingCycle === 'monthly'"
                  [class.shadow-xs]="billingCycle === 'monthly'"
                  [class.text-slate-500]="billingCycle !== 'monthly'">
                  Monthly
                </button>
                <button
                  type="button"
                  (click)="setBillingCycle('yearly')"
                  class="px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1"
                  [class.bg-white]="billingCycle === 'yearly'"
                  [class.text-indigo-700]="billingCycle === 'yearly'"
                  [class.shadow-xs]="billingCycle === 'yearly'"
                  [class.text-slate-500]="billingCycle !== 'yearly'">
                  <span>Annual</span>
                  <span class="text-[10px] font-bold px-1.5 py-0.2 rounded-md bg-emerald-100 text-emerald-800">Save 20%</span>
                </button>
              </div>
              <button
                type="button"
                (click)="closeModal()"
                aria-label="Close comparison modal"
                class="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer">
                <mat-icon class="!w-5 !h-5 !text-[20px]">close</mat-icon>
              </button>
            </div>
          </div>

          <!-- Body -->
          <div class="p-6 overflow-y-auto space-y-8 flex-1">
            <!-- 4 Plan Cards Side-by-Side -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              @for (tier of planTiers; track tier.id) {
                <div
                  class="rounded-2xl border p-4.5 flex flex-col justify-between transition-all relative"
                  [class.border-indigo-500]="activePlanId === tier.id"
                  [class.bg-indigo-50/20]="activePlanId === tier.id"
                  [class.ring-2]="activePlanId === tier.id"
                  [class.ring-indigo-500/20]="activePlanId === tier.id"
                  [class.border-slate-200]="activePlanId !== tier.id"
                  [class.bg-white]="activePlanId !== tier.id">
                  <div>
                    <div class="flex items-center justify-between gap-1 mb-2">
                      <h3 class="font-bold text-slate-900 text-base">{{ tier.name }}</h3>
                      <span
                        class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md"
                        [class.bg-indigo-100]="tier.popular"
                        [class.text-indigo-800]="tier.popular"
                        [class.bg-slate-100]="!tier.popular"
                        [class.text-slate-600]="!tier.popular">
                        {{ tier.badge }}
                      </span>
                    </div>
                    <p class="text-xs text-slate-500 leading-snug min-h-[32px] mb-3">
                      {{ tier.tagline }}
                    </p>
                    <div class="mb-4">
                      @if (tier.id === 'custom') {
                        <div class="text-lg font-black text-slate-900 tracking-tight">Custom Quote</div>
                        <div class="text-[11px] text-slate-400 font-medium">Pick any modules</div>
                      } @else {
                        <div class="text-xl font-black text-indigo-700 tracking-tight">
                          {{ getPriceFormatted(tier) }}
                        </div>
                        <div class="text-[11px] text-slate-400 font-medium">
                          per {{ billingCycle === 'yearly' ? 'year (20% off)' : 'month' }}
                        </div>
                      }
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      (click)="onSelectTier(tier.id)"
                      class="w-full py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      [class.bg-indigo-600]="activePlanId === tier.id"
                      [class.text-white]="activePlanId === tier.id"
                      [class.shadow-xs]="activePlanId === tier.id"
                      [class.bg-slate-100]="activePlanId !== tier.id"
                      [class.text-slate-800]="activePlanId !== tier.id"
                      [class.hover:bg-indigo-50]="activePlanId !== tier.id"
                      [class.hover:text-indigo-600]="activePlanId !== tier.id">
                      @if (activePlanId === tier.id) {
                        <mat-icon class="!w-4 !h-4 !text-[16px]">check_circle</mat-icon>
                        <span>Active Plan</span>
                      } @else {
                        <span>Select {{ tier.name }}</span>
                      }
                    </button>
                    <!-- Highlights list -->
                    <ul class="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-600">
                      @for (hl of tier.highlights; track hl) {
                        <li class="flex items-start gap-1.5 leading-snug">
                          <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-emerald-600 shrink-0 mt-0.5">check</mat-icon>
                          <span>{{ hl }}</span>
                        </li>
                      }
                    </ul>
                  </div>
                </div>
              }
            </div>

            <!-- Comparison Table -->
            <div class="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-xs">
              <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span class="text-sm font-bold text-slate-900">Module Entitlement Matrix</span>
                <span class="text-xs text-indigo-700 font-semibold">{{ totalModulesCount }} Core &amp; Advanced Modules</span>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse min-w-[650px] text-xs">
                  <thead>
                    <tr class="border-b border-slate-200 bg-slate-50/70 font-bold text-slate-700">
                      <th class="py-3 px-4 w-[46%]">School ERP Feature / Module</th>
                      <th class="py-3 px-3 text-center w-[13.5%]">Starter</th>
                      <th class="py-3 px-3 text-center w-[13.5%] bg-indigo-50/40 text-indigo-800">Pro Campus</th>
                      <th class="py-3 px-3 text-center w-[13.5%]">Enterprise</th>
                      <th class="py-3 px-3 text-center w-[13.5%]">Custom</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    @for (grp of comparisonGroups; track grp.groupTitle) {
                      <tr class="bg-slate-50/90 font-bold text-slate-900">
                        <td colspan="5" class="py-2.5 px-4 text-xs">
                          <span>{{ grp.groupTitle }}</span>
                          <span class="text-slate-500 font-normal ml-2 hidden sm:inline">— {{ grp.subtitle }}</span>
                        </td>
                      </tr>
                      @for (item of grp.items; track item.id) {
                        <tr class="hover:bg-slate-50/60 transition-colors">
                          <td class="py-2.5 px-4">
                            <div class="font-semibold text-slate-900">{{ item.label }}</div>
                            <div class="text-[11px] text-slate-500">{{ item.detail }}</div>
                          </td>
                          <td class="py-2.5 px-3 text-center">
                            @if (isModuleInTier(item.id, 'starter')) {
                              <mat-icon class="!w-4 !h-4 !text-[18px] text-emerald-600 align-middle">check_circle</mat-icon>
                            } @else {
                              <span class="text-slate-300 font-bold">—</span>
                            }
                          </td>
                          <td class="py-2.5 px-3 text-center bg-indigo-50/20">
                            @if (isModuleInTier(item.id, 'pro')) {
                              <mat-icon class="!w-4 !h-4 !text-[18px] text-indigo-600 align-middle">check_circle</mat-icon>
                            } @else {
                              <span class="text-slate-300 font-bold">—</span>
                            }
                          </td>
                          <td class="py-2.5 px-3 text-center">
                            @if (isModuleInTier(item.id, 'enterprise')) {
                              <mat-icon class="!w-4 !h-4 !text-[18px] text-emerald-600 align-middle">check_circle</mat-icon>
                            } @else {
                              <span class="text-slate-300 font-bold">—</span>
                            }
                          </td>
                          <td class="py-2.5 px-3 text-center">
                            <mat-icon class="!w-4 !h-4 !text-[18px] text-slate-400 align-middle">tune</mat-icon>
                          </td>
                        </tr>
                      }
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between">
            <span class="text-xs text-slate-500 font-medium">
              Need assistance selecting a plan? Contact our campus deployment engineers.
            </span>
            <button
              type="button"
              (click)="closeModal()"
              class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer">
              Close Comparison
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class SchoolComparisonModalComponent implements OnInit {
  @Input() visible = false;
  @Input() activePlanId: 'starter' | 'pro' | 'enterprise' | 'custom' = 'starter';
  @Input() billingCycle: 'monthly' | 'yearly' = 'monthly';

  @Output() close = new EventEmitter<void>();
  @Output() selectPlan = new EventEmitter<{ planId: 'starter' | 'pro' | 'enterprise'; billingCycle: 'monthly' | 'yearly' }>();
  @Output() requestQuote = new EventEmitter<void>();

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly loc = inject(LocalizationService);

  totalModulesCount = 28;

  planTiers: PlanTier[] = SCHOOL_DEFAULT_PLAN_TIERS.map((tier) => ({
    ...tier,
    highlights: [...tier.highlights],
    moduleIds: [...tier.moduleIds]
  }));

  comparisonGroups: ComparisonGroup[] = SCHOOL_BASE_COMPARISON_GROUPS;

  ngOnInit(): void {
    void this.loadPlanMatrix();
  }

  async loadPlanMatrix(): Promise<void> {
    try {
      const res = await fetch('/api/public/business-plan-matrix?business_type=school_college&_t=' + Date.now());
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data.plans)) return;

      const byId = new Map<string, any>();
      for (const p of data.plans) {
        byId.set(String(p?.id || p?.plan_id).toLowerCase(), p);
      }

      const modById = new Map<string, any>();
      for (const m of Array.isArray(data.modules) ? data.modules : []) {
        const id = String(m?.id || '').trim();
        if (id) modById.set(id, m);
      }

      if (modById.size > 0) {
        const seen = new Set<string>();
        const updated = SCHOOL_BASE_COMPARISON_GROUPS.map((g) => ({
          ...g,
          items: g.items
            .filter((it) => modById.has(it.id))
            .map((it) => {
              seen.add(it.id);
              return { ...it, label: String(modById.get(it.id)?.name || it.label) };
            })
        })).filter((g) => g.items.length > 0);
        const extra = (Array.isArray(data.modules) ? data.modules : [])
          .filter((m: any) => m?.id && !seen.has(String(m.id)))
          .map((m: any) => ({
            id: String(m.id),
            label: String(m.name || m.id),
            detail: 'Live synced catalog module'
          }));
        if (extra.length > 0) {
          updated.push({
            groupTitle: '7. Additional & Custom Catalog Modules',
            subtitle: 'Newly added or custom modules synced live from SuperAdmin Catalog',
            items: extra
          });
        }
        this.comparisonGroups = updated;
      }

      this.planTiers = this.planTiers.map((t) => {
        const remote = byId.get(t.id);
        if (!remote) return t;
        return {
          ...t,
          name: remote.name || t.name,
          monthlyPrice: t.id === 'custom' ? 0 : Number(remote.monthly_price || t.monthlyPrice),
          yearlyPrice: t.id === 'custom' ? 0 : Number(remote.yearly_price || t.yearlyPrice),
          moduleIds: Array.isArray(remote.module_ids) ? remote.module_ids : t.moduleIds
        };
      });

      if (data.total_modules) {
        this.totalModulesCount = Number(data.total_modules);
      }
      this.cdr.detectChanges();
    } catch {}
  }

  setBillingCycle(cycle: 'monthly' | 'yearly'): void {
    this.billingCycle = cycle;
    this.cdr.detectChanges();
  }

  onSelectTier(tierId: 'starter' | 'pro' | 'enterprise' | 'custom'): void {
    if (tierId === 'custom') {
      this.requestQuote.emit();
    } else {
      this.selectPlan.emit({ planId: tierId, billingCycle: this.billingCycle });
    }
  }

  isModuleInTier(moduleId: string, tierId: 'starter' | 'pro' | 'enterprise'): boolean {
    const tier = this.planTiers.find((t) => t.id === tierId);
    return Boolean(tier && tier.moduleIds.includes(moduleId));
  }

  getPriceFormatted(tier: PlanTier): string {
    const price = this.billingCycle === 'yearly' ? tier.yearlyPrice : tier.monthlyPrice;
    return `RS ${Number(price || 0).toLocaleString('en-US')}`;
  }

  closeModal(): void {
    this.close.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }
}
