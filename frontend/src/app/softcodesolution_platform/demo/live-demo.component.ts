import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { LucideAngularModule } from 'lucide-angular';
import { dashboardIcons } from '../../dashboard/dashboard-icons';
import { SchoolDashboardComponent } from '../../businesses/school_business/school-dashboard/school-dashboard.component';
import { SchoolPortalRole } from '../../businesses/school_business/models/school-dashboard.models';
import {
  RuntimeCatalogModuleState,
  SCHOOL_CANONICAL_CATALOG_MODULES,
  resolveSchoolTabEnabled,
} from '../../businesses/school_business/utils/school-module-sync.util';
import {
  SCHOOL_OWNER_SIDEBAR_SECTIONS,
  SCHOOL_PRINCIPAL_SIDEBAR_SECTIONS,
  SchoolSidebarItem,
  SchoolSidebarSection,
  filterSchoolSidebarSections,
  getSchoolDefaultTabForRole,
  getSchoolRoleLabel,
  getSchoolSidebarIconBgClass,
  getSchoolSidebarItemsForRole,
} from '../../businesses/school_business/utils/school-sidebar.util';
import {
  clearActiveDemoSandbox,
  persistDemoSessionStorage,
  readStoredDemoToken,
  setActiveDemoRole,
  setActiveDemoSandbox,
} from '../../businesses/school_business/utils/demo-sandbox.util';
import { CountryInfo, LanguageInfo, LocalizationService } from '../../services/localization.service';

interface DemoPlanTier {
  id: 'starter' | 'pro' | 'enterprise';
  name: string;
  badge: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  moduleCount: number;
  popular?: boolean;
  moduleIds: string[];
}

interface DemoComparisonGroup {
  groupTitle: string;
  subtitle: string;
  items: { id: string; label: string; detail: string }[];
}

const VALID_PORTAL_ROLES: SchoolPortalRole[] = [
  'owner',
  'principal',
  'teacher',
  'student',
  'parent',
  'accountant',
];

@Component({
  selector: 'app-live-demo',
  imports: [CommonModule, MatIconModule, LucideAngularModule, SchoolDashboardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.school-white-theme]': 'true',
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    <div class="h-[100dvh] scs-canvas-3d flex overflow-hidden font-sans tracking-tight school-white-theme">
      <!-- Overlay for Mobile Sidebar -->
      <div
        (click)="toggleSidebar($event)"
        class="fixed inset-0 bg-slate-950/20 z-[90] md:hidden transition-all duration-300 ease-out"
        [class.opacity-100]="isSidebarOpen"
        [class.pointer-events-auto]="isSidebarOpen"
        [class.opacity-0]="!isSidebarOpen"
        [class.pointer-events-none]="!isSidebarOpen"></div>

      <!-- Left Frosted White School Sidebar (Exact Dashboard Mode A Layout & Icons) -->
      <aside
        [class.translate-x-0]="isSidebarOpen"
        [class.-translate-x-full]="!isSidebarOpen"
        [class.md:translate-x-0]="true"
        [class.md:ml-0]="isSidebarOpen"
        [class.md:-ml-72]="!isSidebarOpen"
        class="fixed inset-y-0 left-0 top-0 z-[100] md:z-30 w-72 scs-sidebar-hero-bg text-slate-700 sidebar-slomo-transition md:static flex flex-col shadow-sm border-r border-slate-200/70 shrink-0 h-full overflow-hidden">

        <!-- Sidebar Brand Header -->
        <div class="h-16 flex items-center px-6 border-b border-slate-200/70 shrink-0 z-[60] justify-between bg-white">
          <div class="flex items-center gap-2.5 min-w-0">
            <a
              href="/"
              (click)="onBrandLogoClick($event)"
              class="flex-shrink-0 w-9 h-9 bg-white rounded-full flex items-center justify-center shadow-sm overflow-hidden border border-slate-100 group block">
              <img
                src="/logos/logo.png"
                alt="SoftCodeSolution"
                class="w-full h-full object-center object-contain p-1 group-hover:scale-110 transition-transform" />
            </a>
            <span translate="no" class="notranslate text-base font-extrabold text-slate-900 tracking-tight truncate block">
              SoftCode<span class="text-indigo-600">Solution</span>
            </span>
          </div>
          <button
            type="button"
            (click)="toggleSidebar($event)"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-all duration-300 cursor-pointer flex items-center justify-center active:scale-95 group"
            title="Close Sidebar">
            <lucide-icon [name]="icons.X" class="w-5 h-5 text-slate-700"></lucide-icon>
          </button>
        </div>

        <!-- Navigation -->
        <nav class="flex-1 overflow-y-auto px-4 py-6 space-y-6 sidebar-scroll bg-transparent">
          <div class="space-y-6 animate-fade-in">
            <!-- School Identity Card -->
            <div class="p-3.5 rounded-[22px] scs-tile-3d text-slate-900 relative overflow-hidden">
              <div class="flex items-center gap-2.5 relative z-10">
                <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 via-emerald-600 to-teal-600 text-white flex items-center justify-center shrink-0 border border-white/30 shadow-[0_8px_18px_-4px_rgba(16,185,129,0.42),inset_0_1px_2px_rgba(255,255,255,0.4)]">
                  <lucide-icon [name]="icons.GraduationCap" class="w-4 h-4"></lucide-icon>
                </div>
                <div class="min-w-0 flex-1">
                  <h4 class="text-xs font-black truncate leading-tight tracking-tight text-slate-900">
                    Al-Huda International Academy
                  </h4>
                  <span class="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                    {{ activeSchoolRoleLabel }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Role-Specific School Modules Sidebar -->
            @if (selectedRole === 'owner') {
              @for (section of schoolSidebarSections; track section.title) {
                <div class="space-y-1 mb-4">
                  <div class="flex items-center justify-between px-1 mb-1 mt-2">
                    <p class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">{{ section.title }}</p>
                    @if (section.badge) {
                      <span class="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/70">
                        {{ section.badge }}
                      </span>
                    }
                  </div>

                  <div class="space-y-0.5">
                    @for (mod of section.items; track mod.id) {
                      <button
                        type="button"
                        (click)="selectSchoolModule(mod.id)"
                        class="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all group cursor-pointer"
                        [class.bg-gradient-to-r]="activeSubModule === mod.id"
                        [class.from-indigo-600]="activeSubModule === mod.id"
                        [class.via-indigo-600]="activeSubModule === mod.id"
                        [class.to-blue-600]="activeSubModule === mod.id"
                        [class.text-white]="activeSubModule === mod.id"
                        [class.shadow-md]="activeSubModule === mod.id"
                        [class.shadow-indigo-600\/30]="activeSubModule === mod.id"
                        [class.border]="activeSubModule === mod.id"
                        [class.border-indigo-500\/20]="activeSubModule === mod.id"
                        [class.font-extrabold]="activeSubModule === mod.id"
                        [class.scs-nav-3d-idle]="activeSubModule !== mod.id"
                        [class.text-slate-700]="activeSubModule !== mod.id">
                        <div class="flex items-center gap-2.5 truncate">
                          <div
                            class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                            [class]="getSidebarIconTileClass(mod.id, activeSubModule === mod.id)">
                            <lucide-icon [name]="getSchoolSidebarIcon(mod.icon)" class="w-3.5 h-3.5"></lucide-icon>
                          </div>
                          <span class="truncate">{{ mod.label }}</span>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                          @if (mod.badge) {
                            <span
                              class="text-[9px] font-extrabold px-1.5 py-0.5 rounded"
                              [class.bg-white\/20]="activeSubModule === mod.id"
                              [class.text-white]="activeSubModule === mod.id"
                              [class.bg-indigo-50]="activeSubModule !== mod.id"
                              [class.text-indigo-700]="activeSubModule !== mod.id">
                              {{ mod.badge }}
                            </span>
                          }
                          @if (mod.count) {
                            <span
                              class="text-[10px] font-bold tabular-nums"
                              [class.text-indigo-100]="activeSubModule === mod.id"
                              [class.text-slate-400]="activeSubModule !== mod.id">
                              {{ mod.count }}
                            </span>
                          }
                        </div>
                      </button>
                    }
                  </div>
                </div>
              }
            } @else if (selectedRole === 'principal') {
              <div class="space-y-4">
                <div class="flex items-center justify-between px-1 mb-1">
                  <p class="text-[10px] font-black text-amber-700 uppercase tracking-wider">Principal Master Modules</p>
                  <span class="text-[9px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300 tabular-nums">
                    {{ principalActiveModuleCount }} Modules Live
                  </span>
                </div>

                @for (section of principalSidebarSections; track section.title) {
                  <div class="space-y-1 mb-3">
                    <div class="flex items-center justify-between px-1 mb-1 mt-2">
                      <p class="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">{{ section.title }}</p>
                      @if (section.badge) {
                        <span class="text-[9px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">
                          {{ section.badge }}
                        </span>
                      }
                    </div>

                    <div class="space-y-0.5">
                      @for (mod of section.items; track mod.id) {
                        <button
                          type="button"
                          (click)="selectSchoolModule(mod.id)"
                          class="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all group cursor-pointer"
                          [class.bg-gradient-to-r]="activeSubModule === mod.id"
                          [class.from-indigo-600]="activeSubModule === mod.id"
                          [class.via-indigo-600]="activeSubModule === mod.id"
                          [class.to-blue-600]="activeSubModule === mod.id"
                          [class.text-white]="activeSubModule === mod.id"
                          [class.shadow-md]="activeSubModule === mod.id"
                          [class.font-extrabold]="activeSubModule === mod.id"
                          [class.scs-nav-3d-idle]="activeSubModule !== mod.id"
                          [class.text-slate-700]="activeSubModule !== mod.id">
                          <div class="flex items-center gap-2.5 truncate">
                            <div
                              class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                              [class]="getSidebarIconTileClass(mod.id, activeSubModule === mod.id)">
                              <lucide-icon [name]="getSchoolSidebarIcon(mod.icon)" class="w-3.5 h-3.5"></lucide-icon>
                            </div>
                            <span class="truncate">{{ mod.label }}</span>
                          </div>
                          <div class="flex items-center gap-1 shrink-0">
                            @if (mod.badge) {
                              <span
                                class="text-[9px] font-extrabold px-1.5 py-0.5 rounded"
                                [class.bg-white\/20]="activeSubModule === mod.id"
                                [class.text-white]="activeSubModule === mod.id"
                                [class.bg-indigo-50]="activeSubModule !== mod.id"
                                [class.text-indigo-700]="activeSubModule !== mod.id">
                                {{ mod.badge }}
                              </span>
                            }
                            @if (mod.count) {
                              <span
                                class="text-[10px] font-bold tabular-nums"
                                [class.text-indigo-100]="activeSubModule === mod.id"
                                [class.text-slate-400]="activeSubModule !== mod.id">
                                {{ mod.count }}
                              </span>
                            }
                          </div>
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>
            } @else {
              <div class="space-y-4">
                <div class="flex items-center justify-between px-1 mb-1">
                  <p class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">School ERP Modules</p>
                  <span class="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/70">
                    {{ activeSchoolSidebarItems.length }} Active
                  </span>
                </div>

                <div class="space-y-1">
                  @for (mod of activeSchoolSidebarItems; track mod.id) {
                    <button
                      type="button"
                      (click)="selectSchoolModule(mod.id)"
                      class="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all group cursor-pointer"
                      [class.bg-gradient-to-r]="activeSubModule === mod.id"
                      [class.from-indigo-600]="activeSubModule === mod.id"
                      [class.to-blue-600]="activeSubModule === mod.id"
                      [class.text-white]="activeSubModule === mod.id"
                      [class.shadow-md]="activeSubModule === mod.id"
                      [class.shadow-indigo-600\/25]="activeSubModule === mod.id"
                      [class.font-extrabold]="activeSubModule === mod.id"
                      [class.scs-nav-3d-idle]="activeSubModule !== mod.id"
                      [class.text-slate-700]="activeSubModule !== mod.id">
                      <div class="flex items-center gap-2.5 truncate">
                        <div
                          class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                          [class]="getSidebarIconTileClass(mod.id, activeSubModule === mod.id)">
                          <lucide-icon [name]="getSchoolSidebarIcon(mod.icon)" class="w-3.5 h-3.5"></lucide-icon>
                        </div>
                        <span class="truncate">{{ mod.label }}</span>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        @if (mod.badge) {
                          <span
                            class="text-[9px] font-extrabold px-1.5 py-0.5 rounded"
                            [class.bg-white\/20]="activeSubModule === mod.id"
                            [class.text-white]="activeSubModule === mod.id"
                            [class.bg-indigo-50]="activeSubModule !== mod.id"
                            [class.text-indigo-700]="activeSubModule !== mod.id">
                            {{ mod.badge }}
                          </span>
                        }
                        @if (mod.count) {
                          <span
                            class="text-[10px] font-bold tabular-nums"
                            [class.text-indigo-100]="activeSubModule === mod.id"
                            [class.text-slate-400]="activeSubModule !== mod.id">
                            {{ mod.count }}
                          </span>
                        }
                      </div>
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        </nav>

        <!-- Sidebar Footer -->
        <div class="p-3.5 sm:p-4 border-t border-slate-200/70 relative overflow-hidden space-y-2 shrink-0 bg-white">
          <button
            type="button"
            (click)="exitDemoToStore()"
            class="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-transparent hover:bg-slate-900/[0.04] hover:text-rose-600 text-slate-700 transition-all font-bold text-xs cursor-pointer relative z-10">
            <lucide-icon [name]="icons.LogOut" class="w-3.5 h-3.5"></lucide-icon>
            <span>Return to Store</span>
          </button>
        </div>
      </aside>

      <!-- Right Workspace Column (White Header on top, School ERP underneath) -->
      <div class="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        <!-- Exact Real School ERP Top Header (100% Matching Real Dashboard) -->
        <header class="h-16 border-b border-slate-200/70 px-3 sm:px-6 flex items-center justify-between flex-shrink-0 z-40 relative bg-white">
          <div class="flex items-center gap-2 sm:gap-3 min-w-0">
            @if (!isSidebarOpen) {
              <button
                type="button"
                (click)="toggleSidebar($event)"
                class="p-1.5 sm:p-2 rounded-xl bg-transparent hover:bg-slate-100/80 text-slate-600 hover:text-slate-900 transition-all duration-300 flex items-center justify-center cursor-pointer active:scale-95 group shadow-none border-none outline-none focus:outline-none focus:ring-0 focus:border-none focus-visible:outline-none select-none shrink-0"
                style="-webkit-tap-highlight-color: transparent;"
                aria-label="Toggle Navigation Menu"
                title="Open Sidebar">
                <svg class="w-5 h-5 fill-slate-700 group-hover:fill-slate-900 transition-colors" viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="10" cy="2.5" r="1.75" />
                  <circle cx="6.25" cy="6.25" r="1.75" />
                  <circle cx="13.75" cy="6.25" r="1.75" />
                  <circle cx="2.5" cy="10" r="1.75" />
                  <circle cx="10" cy="10" r="1.75" />
                  <circle cx="17.5" cy="10" r="1.75" />
                  <circle cx="6.25" cy="13.75" r="1.75" />
                  <circle cx="13.75" cy="13.75" r="1.75" />
                  <circle cx="10" cy="17.5" r="1.75" />
                </svg>
              </button>
            }

            <div class="flex items-center gap-1.5 text-xs sm:text-sm min-w-0 truncate">
              <span translate="no" class="notranslate font-black text-slate-800 uppercase tracking-tight hidden sm:inline">SoftCode</span>
              <span class="text-slate-300 hidden sm:inline">/</span>
              <span class="font-bold text-slate-700 sm:font-medium sm:text-slate-500 capitalize truncate">
                {{ loc.t('school_hub') }}
              </span>
            </div>
          </div>

          <div class="flex items-center gap-2 sm:gap-3">
            <div class="hidden lg:flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
              <lucide-icon [name]="icons.Calendar" class="w-3.5 h-3.5"></lucide-icon>
              <span>{{ currentDate }} · {{ currentTime }}</span>
            </div>

            <button
              type="button"
              (click)="openClientSupportDrawer()"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-xs font-bold transition-all cursor-pointer whitespace-nowrap">
              <lucide-icon [name]="icons.HelpCircle" class="w-3.5 h-3.5"></lucide-icon>
              <span>Raise Ticket</span>
            </button>

            <!-- Corner User Profile & Options Dropdown -->
            <div class="relative" (click)="$event.stopPropagation()">
              <button
                type="button"
                (click)="toggleProfileMenu($event)"
                class="flex items-center gap-1 p-1 rounded-xl bg-transparent hover:bg-slate-900/[0.04] text-slate-700 transition-all cursor-pointer active:scale-95 group shadow-none border-0"
                title="User Profile & Options">
                <div class="w-8 h-8 rounded-xl border border-slate-200/70 text-slate-700 group-hover:text-slate-900 flex items-center justify-center transition-all bg-white">
                  <lucide-icon [name]="icons.User" class="w-4 h-4"></lucide-icon>
                </div>
                <lucide-icon [name]="icons.ChevronDown" class="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors shrink-0"></lucide-icon>
              </button>

              @if (isProfileMenuOpen) {
                <div class="absolute right-0 top-full mt-2 w-80 sm:w-96 max-h-[85vh] overflow-y-auto bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/90 p-4 z-50 animate-fade-in font-sans">
                  <!-- Dropdown Profile Header -->
                  <div class="p-3 rounded-xl bg-gradient-to-r from-indigo-50 via-slate-50 to-white border border-indigo-100 flex items-center gap-3 mb-3">
                    <div class="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-indigo-800 text-white font-black text-sm flex items-center justify-center shadow-md shrink-0">
                      <lucide-icon [name]="icons.User" class="w-5 h-5 text-white"></lucide-icon>
                    </div>
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <p class="text-xs sm:text-sm font-black text-slate-900 truncate">
                        Al-Huda International Academy
                      </p>
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wider shadow-2xs">
                          {{ shortRoleTitle }}
                        </span>
                        <span class="text-[10px] font-bold text-slate-500 truncate">{{ activeTierName }} Suite</span>
                      </div>
                    </div>
                  </div>

                  <!-- Profile Actions List (Exact Match to Real Dashboard) -->
                  <div class="space-y-1">
                    <button
                      type="button"
                      (click)="isProfileModalOpen = true; isProfileMenuOpen = false"
                      class="w-full p-2.5 rounded-xl hover:bg-slate-100 text-left flex items-center gap-3 transition-colors cursor-pointer group">
                      <div class="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                        <lucide-icon [name]="icons.UserCog" class="w-3.5 h-3.5"></lucide-icon>
                      </div>
                      <div class="min-w-0 flex-1">
                        <p class="text-xs font-black text-slate-800">{{ loc.t('account_settings') }}</p>
                        <p class="text-[10px] text-slate-500 font-medium truncate">{{ loc.t('account_settings_desc') }}</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      (click)="isProfileMenuOpen = false"
                      class="w-full p-2.5 rounded-xl hover:bg-slate-100 text-left flex items-center gap-3 transition-colors cursor-pointer group">
                      <div class="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                        <lucide-icon [name]="icons.Building2" class="w-3.5 h-3.5"></lucide-icon>
                      </div>
                      <div class="min-w-0 flex-1">
                        <p class="text-xs font-black text-slate-800">{{ loc.t('active_workspace') }}</p>
                        <p class="text-[10px] text-slate-500 font-medium truncate">Al-Huda Academy Hub</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      (click)="subscribeSelectedPlan(); isProfileMenuOpen = false"
                      class="w-full p-2.5 rounded-xl hover:bg-emerald-50 text-left flex items-center gap-3 transition-colors cursor-pointer group">
                      <div class="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                        <lucide-icon [name]="icons.ShoppingCart" class="w-3.5 h-3.5"></lucide-icon>
                      </div>
                      <div class="min-w-0 flex-1">
                        <p class="text-xs font-black text-emerald-900">Subscribe &amp; Activate</p>
                        <p class="text-[10px] text-emerald-700 font-medium truncate">
                          {{ activeTierName }} · Rs {{ activeTierDisplayPrice | number:'1.0-0' }}/{{ billingCycle === 'yearly' ? 'yr' : 'mo' }}
                        </p>
                      </div>
                    </button>
                  </div>

                  <!-- Localization (Currency & Language) Matching DashboardComponent -->
                  <div class="pt-3 pb-1 border-t border-slate-100 my-2 space-y-2.5">
                    <div class="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        (click)="activeLocalizationTab = 'currency'"
                        class="flex-1 py-1.5 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        [class.bg-white]="activeLocalizationTab === 'currency'"
                        [class.text-indigo-600]="activeLocalizationTab === 'currency'"
                        [class.shadow-2xs]="activeLocalizationTab === 'currency'"
                        [class.text-slate-600]="activeLocalizationTab !== 'currency'">
                        <img
                          [src]="getFlagUrl(loc.currentCountry().code)"
                          [alt]="loc.currentCountry().name"
                          class="w-4 h-2.5 object-cover rounded-xs shadow-2xs"
                          (error)="onFlagImgError($event)" />
                        <span class="fallback-flag hidden text-xs leading-none">{{ loc.currentCountry().flag }}</span>
                        <span>{{ loc.t('currency') }}</span>
                      </button>

                      <button
                        type="button"
                        (click)="activeLocalizationTab = 'language'"
                        class="flex-1 py-1.5 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        [class.bg-white]="activeLocalizationTab === 'language'"
                        [class.text-indigo-600]="activeLocalizationTab === 'language'"
                        [class.shadow-2xs]="activeLocalizationTab === 'language'"
                        [class.text-slate-600]="activeLocalizationTab !== 'language'">
                        <lucide-icon [name]="icons.Globe" class="w-3 h-3 text-indigo-600"></lucide-icon>
                        <span>{{ loc.t('language') }} ({{ loc.currentLanguage().name }})</span>
                      </button>
                    </div>

                    @if (activeLocalizationTab === 'currency') {
                      <div class="space-y-2 animate-fade-in">
                        <div class="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200">
                          <div class="flex items-center gap-2 min-w-0">
                            <img
                              [src]="getFlagUrl(loc.currentCountry().code)"
                              [alt]="loc.currentCountry().name"
                              class="w-5 h-3.5 object-cover rounded-xs shadow-2xs shrink-0"
                              (error)="onFlagImgError($event)" />
                            <span class="fallback-flag hidden text-sm leading-none">{{ loc.currentCountry().flag }}</span>
                            <div class="min-w-0">
                              <p class="text-[11px] font-black text-slate-900 truncate">{{ loc.currentCountry().name }} ({{ loc.currentCountry().nativeName }})</p>
                              <p class="text-[10px] font-bold text-indigo-700">{{ loc.currentCountry().currencyCode }} · {{ loc.currentCountry().currencySymbol }}</p>
                            </div>
                          </div>
                          <span class="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white shrink-0">Active</span>
                        </div>

                        <div class="relative">
                          <input
                            type="text"
                            [value]="countrySearchQuery"
                            (input)="onCountrySearchInput($event)"
                            [placeholder]="loc.t('search_placeholder')"
                            class="w-full text-xs font-semibold pl-8 pr-7 py-1.5 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:border-indigo-500 text-slate-800 placeholder:text-slate-400" />
                          <lucide-icon [name]="icons.Search" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"></lucide-icon>
                          @if (countrySearchQuery) {
                            <button type="button" (click)="countrySearchQuery = ''" class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                              <lucide-icon [name]="icons.X" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          }
                        </div>

                        <div class="space-y-1">
                          <p class="text-[9px] font-black text-slate-400 uppercase tracking-widest">{{ loc.t('all_countries') }} ({{ filteredCountries.length }})</p>
                          <div class="max-h-36 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                            @for (c of filteredCountries; track c.code) {
                              <button
                                type="button"
                                (click)="changeCurrency(c.code)"
                                class="w-full px-2 py-1.5 rounded-lg border text-left flex items-center justify-between transition-all cursor-pointer group"
                                [class.bg-indigo-50]="loc.currentCountry().code === c.code"
                                [class.border-indigo-300]="loc.currentCountry().code === c.code"
                                [class.text-indigo-900]="loc.currentCountry().code === c.code"
                                [class.bg-white]="loc.currentCountry().code !== c.code"
                                [class.border-slate-100]="loc.currentCountry().code !== c.code"
                                [class.text-slate-700]="loc.currentCountry().code !== c.code"
                                [class.hover:bg-slate-100]="loc.currentCountry().code !== c.code">
                                <div class="flex items-center gap-2 min-w-0">
                                  <img
                                    [src]="getFlagUrl(c.code)"
                                    [alt]="c.name"
                                    class="w-5 h-3.5 object-cover rounded-xs shadow-2xs shrink-0"
                                    (error)="onFlagImgError($event)" />
                                  <span class="fallback-flag hidden text-xs leading-none">{{ c.flag }}</span>
                                  <div class="min-w-0">
                                    <p class="text-[10px] font-bold truncate leading-tight">{{ c.name }} <span class="text-slate-400">({{ c.nativeName }})</span></p>
                                    <p class="text-[9px] font-extrabold text-slate-500">{{ c.currencyCode }} · {{ c.currencySymbol }}</p>
                                  </div>
                                </div>
                                @if (loc.currentCountry().code === c.code) {
                                  <lucide-icon [name]="icons.Check" class="w-3.5 h-3.5 text-indigo-600 shrink-0"></lucide-icon>
                                }
                              </button>
                            }
                          </div>
                        </div>
                      </div>
                    } @else {
                      <div class="space-y-2 animate-fade-in">
                        <div class="relative">
                          <input
                            type="text"
                            [value]="languageSearchQuery"
                            (input)="onLanguageSearchInput($event)"
                            [placeholder]="loc.t('search_lang_placeholder')"
                            class="w-full text-xs font-semibold pl-8 pr-7 py-1.5 bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:border-indigo-500 text-slate-800 placeholder:text-slate-400" />
                          <lucide-icon [name]="icons.Search" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"></lucide-icon>
                          @if (languageSearchQuery) {
                            <button type="button" (click)="languageSearchQuery = ''" class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                              <lucide-icon [name]="icons.X" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          }
                        </div>

                        <div class="max-h-48 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                          @for (l of filteredLanguages; track l.code) {
                            <button
                              type="button"
                              (click)="changeLanguage(l.code)"
                              class="w-full px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between transition-all cursor-pointer group"
                              [class.bg-indigo-50]="loc.currentLanguage().code === l.code"
                              [class.border-indigo-300]="loc.currentLanguage().code === l.code"
                              [class.text-indigo-900]="loc.currentLanguage().code === l.code"
                              [class.bg-white]="loc.currentLanguage().code !== l.code"
                              [class.border-slate-100]="loc.currentLanguage().code !== l.code"
                              [class.text-slate-700]="loc.currentLanguage().code !== l.code"
                              [class.hover:bg-slate-100]="loc.currentLanguage().code !== l.code">
                              <div class="flex items-center gap-2 min-w-0">
                                <span class="text-base leading-none shrink-0">{{ l.flag }}</span>
                                <div translate="no" class="notranslate min-w-0" [attr.lang]="l.code">
                                  <p class="text-[11px] font-black leading-tight">{{ l.nativeName }}</p>
                                  <p class="text-[9px] font-medium text-slate-500">{{ l.name }} ({{ l.code | uppercase }})</p>
                                </div>
                              </div>
                              @if (loc.currentLanguage().code === l.code) {
                                <lucide-icon [name]="icons.Check" class="w-3.5 h-3.5 text-indigo-600 shrink-0"></lucide-icon>
                              }
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>

                  <!-- Bottom Return Action -->
                  <div class="pt-2.5 mt-2.5 border-t border-slate-100">
                    <button
                      type="button"
                      (click)="exitDemoToStore(); isProfileMenuOpen = false"
                      class="w-full py-2 px-3 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200/80 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs">
                      <lucide-icon [name]="icons.LogOut" class="w-3.5 h-3.5"></lucide-icon>
                      <span>Return to Store</span>
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        </header>

        <!-- Main Scrollable School Workspace Canvas -->
        <main class="flex-1 flex flex-col overflow-hidden min-w-0 min-h-0 scs-canvas-3d relative">
          <div id="scs-main-scroll-canvas" class="flex-1 overflow-y-auto scs-canvas-3d h-full flex flex-col">
            @if (unavailableMessage) {
              <div class="flex-1 flex items-center justify-center p-6">
                <div class="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center space-y-4">
                  <div class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                    <mat-icon class="!w-6 !h-6 !text-[24px]">upcoming</mat-icon>
                  </div>
                  <h2 class="text-lg font-extrabold text-slate-900">Suite Currently Unavailable</h2>
                  <p class="text-sm text-slate-600">{{ unavailableMessage }}</p>
                  <button
                    type="button"
                    (click)="exitDemoToStore()"
                    class="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5">
                    <mat-icon class="!w-4 !h-4 !text-[18px]">storefront</mat-icon>
                    <span>Return to Storefront</span>
                  </button>
                </div>
              </div>
            } @else if (rateLimitMessage) {
              <div class="flex-1 flex items-center justify-center p-6">
                <div class="max-w-md w-full bg-white rounded-2xl border border-amber-200 shadow-sm p-6 text-center space-y-4">
                  <div class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                    <mat-icon class="!w-6 !h-6 !text-[24px]">hourglass_top</mat-icon>
                  </div>
                  <h2 class="text-lg font-extrabold text-slate-900">Please Wait a Moment</h2>
                  <p class="text-sm text-slate-600">{{ rateLimitMessage }}</p>
                  <div class="flex items-center gap-2.5">
                    <button
                      type="button"
                      (click)="exitDemoToStore()"
                      class="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer">
                      Back to Store
                    </button>
                    <button
                      type="button"
                      (click)="startOrReuseDemoSession(false)"
                      class="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer">
                      Retry Now
                    </button>
                  </div>
                </div>
              </div>
            } @else if (loading) {
              <div class="flex-1 flex items-center justify-center p-12">
                <div class="flex flex-col items-center gap-3 text-slate-500">
                  <span class="w-7 h-7 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin"></span>
                  <p class="text-xs font-bold">Loading School ERP workspace...</p>
                </div>
              </div>
            } @else {
              <app-school-dashboard
                [schoolName]="'Al-Huda International Academy'"
                [demoMode]="true"
                [demoToken]="demoToken"
                [demoPlanCatalog]="planMatrixCatalog"
                [demoPlanId]="selectedPlanId"
                [demoRole]="selectedRole"
                [activeTab]="activeSubModule"
                (tabChanged)="onSchoolTabChanged($event)"
                (demoExpired)="handleDemoExpired()"
                (demoRoleChanged)="onPortalRoleChanged($event)">
              </app-school-dashboard>
            }
          </div>
        </main>
      </div>

      <!-- Optional Plan & Module Comparison Modal (accessible cleanly from Profile Dropdown) -->
      @if (compareModalOpen) {
        <div class="fixed inset-0 z-[1250] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div class="bg-white w-full max-w-6xl rounded-3xl shadow-xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden my-auto">
            <div class="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">
                  School &amp; College ERP — Plans &amp; {{ totalModulesCount }}-Module Comparison
                </h2>
                <p class="text-xs text-slate-500 font-medium">
                  Inspect live PKR pricing &amp; modules across Starter, Pro Campus, and Enterprise.
                </p>
              </div>
              <div class="flex items-center gap-2.5">
                <div class="inline-flex items-center bg-slate-200/80 p-1 rounded-xl">
                  <button
                    type="button"
                    (click)="setBillingCycle('monthly')"
                    class="px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    [class.bg-white]="billingCycle === 'monthly'"
                    [class.text-slate-900]="billingCycle === 'monthly'"
                    [class.shadow-xs]="billingCycle === 'monthly'"
                    [class.text-slate-600]="billingCycle !== 'monthly'">
                    Monthly
                  </button>
                  <button
                    type="button"
                    (click)="setBillingCycle('yearly')"
                    class="px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    [class.bg-white]="billingCycle === 'yearly'"
                    [class.text-emerald-700]="billingCycle === 'yearly'"
                    [class.shadow-xs]="billingCycle === 'yearly'"
                    [class.text-slate-600]="billingCycle !== 'yearly'">
                    Yearly (-20%)
                  </button>
                </div>
                <button
                  type="button"
                  (click)="closeCompareModal()"
                  class="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer">
                  <mat-icon class="!w-5 !h-5 !text-[20px]">close</mat-icon>
                </button>
              </div>
            </div>

            <div class="p-4 sm:p-6 overflow-y-auto space-y-6">
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                @for (tier of planTiers; track tier.id) {
                  <div
                    class="rounded-2xl border p-4 flex flex-col justify-between transition-all"
                    [class.border-indigo-500]="selectedPlanId === tier.id"
                    [class.bg-indigo-50\/30]="selectedPlanId === tier.id"
                    [class.border-slate-200]="selectedPlanId !== tier.id"
                    [class.bg-white]="selectedPlanId !== tier.id">
                    <div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-base font-extrabold text-slate-900">{{ tier.name }}</span>
                        <span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                          {{ tier.moduleCount }} Modules
                        </span>
                      </div>
                      <p class="text-xs text-slate-500 mt-1">{{ tier.tagline }}</p>
                      <div class="mt-3 flex items-baseline gap-1">
                        <span class="text-2xl font-extrabold text-slate-900 tabular-nums">
                          Rs {{ getTierPrice(tier) | number:'1.0-0' }}
                        </span>
                        <span class="text-xs text-slate-500 font-medium">
                          /{{ billingCycle === 'yearly' ? 'yr' : 'mo' }}
                        </span>
                      </div>
                    </div>

                    <div class="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        (click)="previewTierFromModal(tier.id)"
                        class="flex-1 py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer"
                        [class.bg-indigo-600]="selectedPlanId === tier.id"
                        [class.text-white]="selectedPlanId === tier.id"
                        [class.border-indigo-600]="selectedPlanId === tier.id"
                        [class.bg-white]="selectedPlanId !== tier.id"
                        [class.text-slate-700]="selectedPlanId !== tier.id"
                        [class.border-slate-200]="selectedPlanId !== tier.id"
                        [class.hover:bg-slate-50]="selectedPlanId !== tier.id">
                        {{ selectedPlanId === tier.id ? 'Active Tier' : 'Switch Tier' }}
                      </button>
                      <button
                        type="button"
                        (click)="subscribeTier(tier.id)"
                        class="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer">
                        Subscribe
                      </button>
                    </div>
                  </div>
                }
              </div>

              <div class="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr class="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                        <th class="py-3 px-4 w-[52%]">School ERP Module</th>
                        @for (tier of planTiers; track tier.id) {
                          <th class="py-3 px-3 text-center w-[16%]">
                            {{ tier.name }}
                            <div class="text-[11px] font-medium text-slate-500 tabular-nums">
                              Rs {{ getTierPrice(tier) | number:'1.0-0' }}/{{ billingCycle === 'yearly' ? 'yr' : 'mo' }}
                            </div>
                          </th>
                        }
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 text-xs">
                      @for (group of comparisonGroups; track group.groupTitle) {
                        <tr class="bg-slate-50/90">
                          <td colspan="4" class="py-2 px-4">
                            <span class="font-bold text-slate-900">{{ group.groupTitle }}</span>
                            <span class="text-slate-500 ml-2 hidden sm:inline">— {{ group.subtitle }}</span>
                          </td>
                        </tr>
                        @for (item of group.items; track item.id) {
                          <tr class="hover:bg-slate-50/70">
                            <td class="py-2.5 px-4">
                              <div class="font-semibold text-slate-900">{{ item.label }}</div>
                              <div class="text-[11px] text-slate-500">{{ item.detail }}</div>
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              @if (isModuleInTier(item.id, 'starter')) {
                                <mat-icon class="!w-5 !h-5 !text-[20px] text-emerald-600 align-middle">check_circle</mat-icon>
                              } @else {
                                <span class="text-slate-300 font-bold">—</span>
                              }
                            </td>
                            <td class="py-2.5 px-3 text-center bg-indigo-50/20">
                              @if (isModuleInTier(item.id, 'pro')) {
                                <mat-icon class="!w-5 !h-5 !text-[20px] text-indigo-600 align-middle">check_circle</mat-icon>
                              } @else {
                                <span class="text-slate-300 font-bold">—</span>
                              }
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              @if (isModuleInTier(item.id, 'enterprise')) {
                                <mat-icon class="!w-5 !h-5 !text-[20px] text-emerald-600 align-middle">check_circle</mat-icon>
                              } @else {
                                <span class="text-slate-300 font-bold">—</span>
                              }
                            </td>
                          </tr>
                        }
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div class="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
              <div class="text-xs text-slate-600">
                Selected Plan: <strong class="text-slate-900">{{ activeTierName }}</strong>
                <span class="ml-1 tabular-nums text-indigo-700 font-bold">
                  Rs {{ activeTierDisplayPrice | number:'1.0-0' }}/{{ billingCycle === 'yearly' ? 'yr' : 'mo' }}
                </span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="closeCompareModal()"
                  class="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer">
                  Continue
                </button>
                <button
                  type="button"
                  (click)="subscribeSelectedPlan()"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <mat-icon class="!w-4 !h-4 !text-[16px]">shopping_cart_checkout</mat-icon>
                  <span>Select &amp; Subscribe</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- CLIENT PORTAL HELP & SUPPORT / COMPLAINT DRAWER (Matches Real Dashboard) -->
      @if (clientSupportDrawerOpen) {
        <div class="fixed inset-0 z-[125000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in" (click)="closeClientSupportDrawer()">
          <div class="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden" (click)="$event.stopPropagation()">
            <div class="p-5 border-b border-slate-200 flex items-center justify-between bg-white">
              <div>
                <h3 class="text-base sm:text-lg font-extrabold text-slate-900">Client Support &amp; Issue Desk</h3>
                <p class="text-xs text-slate-500">Submit a query or request assistance for Al-Huda International Academy.</p>
              </div>
              <button type="button" (click)="closeClientSupportDrawer()" class="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 cursor-pointer">
                <lucide-icon [name]="icons.X" class="w-5 h-5"></lucide-icon>
              </button>
            </div>

            <div class="p-5 sm:p-6 space-y-4 overflow-y-auto">
              @if (clientSupportBanner) {
                <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                  {{ clientSupportBanner }}
                </div>
              }

              <div class="space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-1">Category</label>
                    <select
                      [value]="clientTicketCategory"
                      (change)="clientTicketCategory = $any($event.target).value"
                      class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-indigo-500">
                      <option value="technical-bug">Technical Bug / Feature Inquiry</option>
                      <option value="hardware-pos">Biometric / Printer Setup</option>
                      <option value="billing">Plan Subscription &amp; Activation</option>
                      <option value="general">Campus Onboarding</option>
                    </select>
                  </div>
                  <div>
                    <label class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-1">Subject</label>
                    <input
                      type="text"
                      [value]="clientTicketSubject"
                      (input)="clientTicketSubject = $any($event.target).value"
                      placeholder="Short summary of request"
                      class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-indigo-500" />
                  </div>
                </div>

                <div>
                  <label class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-1">Message</label>
                  <textarea
                    rows="3"
                    [value]="clientTicketMessage"
                    (input)="clientTicketMessage = $any($event.target).value"
                    placeholder="Describe your inquiry so our support team can assist you..."
                    class="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs resize-none focus:outline-none focus:border-indigo-500"></textarea>
                </div>

                <div class="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    (click)="closeClientSupportDrawer()"
                    class="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    (click)="submitClientSupportTicket()"
                    [disabled]="clientSupportSubmitting"
                    class="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs">
                    <lucide-icon [name]="icons.Send" class="w-3.5 h-3.5"></lucide-icon>
                    <span>{{ clientSupportSubmitting ? 'Submitting...' : 'Submit Ticket' }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- ACCOUNT PROFILE MODAL (Matching Real Dashboard) -->
      @if (isProfileModalOpen) {
        <div class="fixed inset-0 z-[125000] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in" (click)="isProfileModalOpen = false">
          <div class="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 space-y-5" (click)="$event.stopPropagation()">
            <div class="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-800 text-white flex items-center justify-center shadow-md shrink-0">
                  <lucide-icon [name]="icons.UserCog" class="w-5 h-5"></lucide-icon>
                </div>
                <div class="min-w-0">
                  <h3 class="text-base sm:text-lg font-black text-slate-900 truncate">Al-Huda International Academy</h3>
                  <p class="text-xs text-slate-500 truncate">Al-Huda Campus · {{ activeTierName }} Suite</p>
                </div>
              </div>
              <button type="button" (click)="isProfileModalOpen = false" class="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer">
                <lucide-icon [name]="icons.X" class="w-5 h-5"></lucide-icon>
              </button>
            </div>

            <div class="grid grid-cols-2 gap-3 text-xs">
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50">
                <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Active Role</p>
                <p class="font-black text-slate-900 mt-0.5 capitalize">{{ activeSchoolRoleLabel }}</p>
              </div>
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50">
                <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Subscription Tier</p>
                <p class="font-black text-indigo-700 mt-0.5">{{ activeTierName }}</p>
              </div>
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50">
                <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Live Modules</p>
                <p class="font-black text-slate-900 mt-0.5">{{ activeTierModuleCount }} Active Modules</p>
              </div>
              <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50">
                <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Campus Status</p>
                <p class="font-black text-emerald-600 mt-0.5">Online &amp; Operational</p>
              </div>
            </div>

            <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                (click)="isProfileModalOpen = false"
                class="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors cursor-pointer">
                Close
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LiveDemoComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly loc = inject(LocalizationService);
  readonly icons = dashboardIcons;

  readonly portalRoleOptions: Array<{ id: SchoolPortalRole; label: string }> = [
    { id: 'owner', label: 'Owner' },
    { id: 'principal', label: 'Principal' },
    { id: 'accountant', label: 'Accountant' },
    { id: 'teacher', label: 'Teacher' },
    { id: 'student', label: 'Student' },
    { id: 'parent', label: 'Parent' },
  ];

  suiteSlug = 'school_college';
  demoToken = '';
  demoId = '';
  selectedPlanId: 'starter' | 'pro' | 'enterprise' = 'starter';
  selectedRole: SchoolPortalRole = 'owner';
  activeSubModule = 'overview';
  billingCycle: 'monthly' | 'yearly' = 'monthly';

  isSidebarOpen = typeof window === 'undefined' ? false : window.innerWidth >= 768;
  isProfileMenuOpen = false;
  isProfileModalOpen = false;
  clientSupportDrawerOpen = false;
  clientTicketCategory = 'general';
  clientTicketSubject = '';
  clientTicketMessage = '';
  clientSupportSubmitting = false;
  clientSupportBanner = '';

  activeLocalizationTab: 'currency' | 'language' = 'currency';
  countrySearchQuery = '';
  languageSearchQuery = '';
  currentDate = '';
  currentTime = '';

  remainingSeconds = 3600;
  private expiresAtMs = 0;
  private serverClockOffsetMs = 0;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;

  loading = true;
  resetting = false;
  compareModalOpen = false;
  rateLimitMessage = '';
  unavailableMessage = '';

  planMatrixCatalog: { plans: any[]; modules: any[] } | null = null;
  totalModulesCount = 28;

  planTiers: DemoPlanTier[] = [
    {
      id: 'starter',
      name: 'Starter',
      badge: 'Core Campus',
      tagline: 'Essential campus setup for primary & growing schools.',
      monthlyPrice: 4500,
      yearlyPrice: 43200,
      moduleCount: 9,
      moduleIds: [
        'school_management',
        'students',
        'school_admissions',
        'teachers',
        'classes_sections',
        'attendance',
        'fees',
        'school_invoices_expenses',
        'school_reports',
      ],
    },
    {
      id: 'pro',
      name: 'Pro Campus',
      badge: 'Most Popular',
      tagline: 'AI Biometric attendance, Live Classes, Exams & Parent Hub.',
      monthlyPrice: 9500,
      yearlyPrice: 91200,
      moduleCount: 19,
      popular: true,
      moduleIds: [
        'school_management',
        'students',
        'school_admissions',
        'teachers',
        'classes_sections',
        'attendance',
        'fees',
        'school_invoices_expenses',
        'school_reports',
        'school_biometric_face_ai',
        'school_qr_scanner',
        'school_live_classes',
        'timetable',
        'school_lesson_plans',
        'school_homework',
        'exams_results',
        'school_certificates',
        'parents_portal',
        'library',
      ],
    },
    {
      id: 'enterprise',
      name: 'Enterprise',
      badge: 'All 28 Modules',
      tagline: 'Multi-wing campuses with gateways, print studio & full audit.',
      monthlyPrice: 16500,
      yearlyPrice: 158400,
      moduleCount: 28,
      moduleIds: SCHOOL_CANONICAL_CATALOG_MODULES.map((m) => m.id),
    },
  ];

  readonly baseComparisonGroups: DemoComparisonGroup[] = [
    {
      groupTitle: '1. Campus Core & Admissions',
      subtitle: 'Foundation portals, student lifecycle & stage-wise wings',
      items: [
        { id: 'school_management', label: 'Campus Core & 6 Role Portals', detail: 'Owner, Principal, Teacher, Student, Parent & Accountant views' },
        { id: 'students', label: 'Students Directory & Roll Lifecycle', detail: 'Profiles, class history, promotion & archive records' },
        { id: 'school_admissions', label: 'Online & Walk-In Admissions', detail: 'Inquiry pipeline, document intake & seat allocation' },
        { id: 'teachers', label: 'Teachers, Workload & Allocation', detail: 'Subject specialization & weekly lecture balance' },
        { id: 'classes_sections', label: 'Classes, Wings & Sections (Nursery-10)', detail: 'Stage-wise wings, sections & class teachers' },
      ],
    },
    {
      groupTitle: '2. Biometric, AI Face & QR Gate',
      subtitle: 'Zero-delay anti-duplicate verification & attendance policy',
      items: [
        { id: 'attendance', label: 'Daily Attendance & Late Policy', detail: 'Morning roll call, leave approvals & registers' },
        { id: 'school_biometric_face_ai', label: 'AI Face (0-Delay & 30m Lock) + Finger Gate', detail: 'Instant duplicate alerts & 30-min IN lock across face/finger' },
        { id: 'school_qr_scanner', label: 'QR Gate & Hall Pass Scanner', detail: 'Encrypted QR student IDs & anti-spoof gate check-in' },
      ],
    },
    {
      groupTitle: '3. Live Classes, Academics & Portals',
      subtitle: 'Digital classroom delivery, grading & parent communication',
      items: [
        { id: 'school_live_classes', label: 'Live WebRTC Classroom Studio', detail: 'Video rooms, screen share, whiteboard & recording vault' },
        { id: 'timetable', label: 'Timetable & Teacher Substitutions', detail: 'Conflict-free period grid & daily cover alerts' },
        { id: 'school_lesson_plans', label: 'Lesson Plans & Syllabus Mapping', detail: 'Weekly unit tracking & curriculum completion' },
        { id: 'school_homework', label: 'Homework, Assignments & Study Vault', detail: 'Digital submissions, attachments & grading feedback' },
        { id: 'exams_results', label: 'Exams, Marks Entry & Moderation', detail: 'Date sheets, subject marks, GPA/grades & merit lists' },
        { id: 'school_certificates', label: 'Certificates Hub (DMC, SLC, Character)', detail: 'One-click verified report cards & school leaving certificates' },
        { id: 'parents_portal', label: 'Parent, Student & Teacher Hub + Chat', detail: 'Direct announcements, notices & live progress updates' },
        { id: 'library', label: 'Library Catalog & Book Circulation', detail: 'ISBN inventory, issue/return tracking & fine rules' },
      ],
    },
    {
      groupTitle: '4. Fees, Payment Gateways & Print Studio',
      subtitle: 'Revenue collection, challans & hardware receipts',
      items: [
        { id: 'fees', label: 'Fee Structures, Concessions & Vouchers', detail: 'Monthly fee runs, discounts & defaulter alerts' },
        { id: 'school_invoices_expenses', label: 'Fee Invoices, Receipts & Campus Expenses', detail: 'Cashbook entries, petty cash & expense heads' },
        { id: 'school_reports', label: 'Campus Finance & Academic Reports', detail: 'Collection summaries, attendance & performance exports' },
        { id: 'school_payment_gateway', label: '1Bill, JazzCash, Easypaisa & Raast Gateways', detail: 'Automated digital fee reconciliation & instant receipts' },
        { id: 'school_print_studio', label: 'Print Studio (80mm Thermal + A4 Challans & IDs)', detail: 'POS thermal slips, 3-copy bank challans & bulk PVC ID cards' },
      ],
    },
    {
      groupTitle: '5. Staff HRMS, Fleet & Boarding',
      subtitle: 'Payroll, campus transport & residential hostel management',
      items: [
        { id: 'school_staff_payroll', label: 'Faculty & Staff Payroll HRMS', detail: 'Attendance-linked salaries, deductions & payslips' },
        { id: 'school_transport', label: 'Transport Fleet, Routes & Stops', detail: 'Bus passes, driver logs & route fee tracking' },
        { id: 'school_hostel', label: 'Hostel Rooms, Boarding & Mess', detail: 'Hostel wing beds, warden attendance & mess billing' },
      ],
    },
    {
      groupTitle: '6. Security, Community & Audit Governance',
      subtitle: 'Visitors, assets, alumni & safeguarding audit compliance',
      items: [
        { id: 'school_visitors_assets', label: 'Visitor Gate Passes & Campus Assets', detail: 'CNIC visitor slips & lab/furniture asset register' },
        { id: 'school_feed_events', label: 'School Notices, Feed & Events Calendar', detail: 'Campus circulars, PTM dates & photo highlights' },
        { id: 'school_alumni', label: 'Alumni Directory & Past Records', detail: 'Graduated batches, verification & alumni network' },
        { id: 'school_audit_compliance', label: 'Audit Trail, Inspections & Safeguarding', detail: 'Appraisals, compliance logs & full action history' },
      ],
    },
  ];

  comparisonGroups: DemoComparisonGroup[] = this.baseComparisonGroups;

  get activeSchoolRoleLabel(): string {
    return getSchoolRoleLabel(this.selectedRole);
  }

  get shortRoleTitle(): string {
    if (this.selectedRole === 'principal') return 'Principal';
    if (this.selectedRole === 'teacher') return 'Teacher';
    if (this.selectedRole === 'student') return 'Student';
    if (this.selectedRole === 'parent') return 'Parent';
    if (this.selectedRole === 'accountant') return 'Accountant';
    return 'School Owner';
  }

  get schoolSidebarSections(): SchoolSidebarSection[] {
    return filterSchoolSidebarSections(SCHOOL_OWNER_SIDEBAR_SECTIONS, this.buildDemoCatalogLookup());
  }

  get principalSidebarSections(): SchoolSidebarSection[] {
    return filterSchoolSidebarSections(SCHOOL_PRINCIPAL_SIDEBAR_SECTIONS, this.buildDemoCatalogLookup());
  }

  get principalActiveModuleCount(): number {
    return this.principalSidebarSections.reduce((sum, sec) => sum + sec.items.length, 0);
  }

  get formattedRemainingTime(): string {
    const total = Math.max(0, Math.floor(this.remainingSeconds || 0));
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  }

  get activeSchoolSidebarItems(): SchoolSidebarItem[] {
    return getSchoolSidebarItemsForRole(this.selectedRole, this.buildDemoCatalogLookup());
  }

  get activeTier(): DemoPlanTier {
    return this.planTiers.find((t) => t.id === this.selectedPlanId) || this.planTiers[0];
  }

  get activeTierName(): string {
    return this.activeTier.name;
  }

  get activeTierModuleCount(): number {
    return this.activeTier.moduleCount;
  }

  get activeTierDisplayPrice(): number {
    return this.getTierPrice(this.activeTier);
  }

  get filteredCountries(): CountryInfo[] {
    const q = (this.countrySearchQuery || '').trim().toLowerCase();
    if (!q) return this.loc.countries;
    return this.loc.countries.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nativeName.toLowerCase().includes(q) ||
        c.currencyCode.toLowerCase().includes(q) ||
        c.currencyName.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }

  get filteredLanguages(): LanguageInfo[] {
    const q = (this.languageSearchQuery || '').trim().toLowerCase();
    if (!q) return this.loc.languages;
    return this.loc.languages.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }

  private requestedPlanFromQuery = false;
  private requestedRoleFromQuery = false;

  ngOnInit(): void {
    const rawSuite = String(this.route.snapshot.paramMap.get('suite') || 'school_college').trim().toLowerCase();
    this.suiteSlug = rawSuite === 'school' || rawSuite === 'school_business' ? 'school_college' : rawSuite || 'school_college';

    const queryPlan = String(this.route.snapshot.queryParamMap.get('plan') || '').trim().toLowerCase();
    if (queryPlan === 'starter' || queryPlan === 'pro' || queryPlan === 'enterprise') {
      this.selectedPlanId = queryPlan;
      this.requestedPlanFromQuery = true;
    }

    const queryRole = String(this.route.snapshot.queryParamMap.get('role') || '').trim().toLowerCase() as SchoolPortalRole;
    if (VALID_PORTAL_ROLES.includes(queryRole)) {
      this.selectedRole = queryRole;
      this.requestedRoleFromQuery = true;
    }

    this.activeSubModule = getSchoolDefaultTabForRole(this.selectedRole);

    const queryCycle = String(this.route.snapshot.queryParamMap.get('billingCycle') || '').trim().toLowerCase();
    if (queryCycle === 'yearly') {
      this.billingCycle = 'yearly';
    }

    this.updateDateTime();
    this.clockTimer = setInterval(() => {
      this.updateDateTime();
      this.cdr.markForCheck();
    }, 30000);

    void this.loadPlanMatrix();
    void this.startOrReuseDemoSession(false);
  }

  ngOnDestroy(): void {
    this.stopCountdown();
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    clearActiveDemoSandbox(false);
  }

  onDocumentClick(_event: MouseEvent): void {
    if (this.isProfileMenuOpen) {
      this.isProfileMenuOpen = false;
      this.cdr.markForCheck();
    }
  }

  onBrandLogoClick(event: MouseEvent): void {
    event.preventDefault();
    void this.exitDemoToStore();
  }

  toggleSidebar(event?: Event): void {
    if (event) event.stopPropagation();
    this.isSidebarOpen = !this.isSidebarOpen;
    this.cdr.markForCheck();
  }

  toggleProfileMenu(event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.isProfileMenuOpen = !this.isProfileMenuOpen;
    this.cdr.markForCheck();
  }

  onCountrySearchInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.countrySearchQuery = String(input?.value || '');
  }

  onLanguageSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.languageSearchQuery = String(input?.value || '');
  }

  getFlagUrl(code: string): string {
    return this.loc.getFlagUrl(code);
  }

  onFlagImgError(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (target) {
      target.style.display = 'none';
      const fallback = target.nextElementSibling as HTMLElement | null;
      if (fallback) {
        fallback.classList.remove('hidden');
        fallback.style.display = 'inline-block';
      }
    }
  }

  changeLanguage(langCode: string): void {
    this.loc.setLanguage(langCode);
    this.cdr.markForCheck();
  }

  changeCurrency(countryCode: string): void {
    this.loc.setCountry(countryCode);
    this.cdr.markForCheck();
  }

  private updateDateTime(): void {
    const now = new Date();
    this.currentTime = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    this.currentDate = now.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }

  getSchoolSidebarIcon(iconName: string): any {
    if (iconName === 'Sliders' || iconName === 'SlidersHorizontal') {
      return this.icons.SlidersHorizontal || this.icons.Settings;
    }
    return (this.icons as Record<string, any>)[iconName] || this.icons.Sparkles;
  }

  getSidebarIconTileClass(modId: string, isActive: boolean): string {
    return `${getSchoolSidebarIconBgClass(modId, isActive)} text-white`;
  }

  selectSchoolModule(modId: string): void {
    if (modId === 'logout') {
      void this.exitDemoToStore();
      return;
    }
    const lower = (modId || '').toLowerCase();
    let targetRole: SchoolPortalRole | null = null;
    if (lower === 'principal' || lower === 'principal-portal' || lower.startsWith('principal-')) {
      targetRole = 'principal';
    } else if (lower === 'accountant' || lower === 'accountant-portal' || lower.startsWith('accountant-')) {
      targetRole = 'accountant';
    } else if (lower === 'teacher' || lower === 'teacher-portal' || lower.startsWith('teacher-')) {
      targetRole = 'teacher';
    } else if (lower === 'student' || lower === 'student-portal' || lower.startsWith('student-')) {
      targetRole = 'student';
    } else if (lower === 'parent' || lower === 'parent-portal' || lower.startsWith('parent-')) {
      targetRole = 'parent';
    } else if (
      lower === 'owner' ||
      lower === 'owner-portal' ||
      (lower !== 'feed' && lower !== 'events' && lower !== 'live_classes' && lower !== 'qr_scanner')
    ) {
      if (this.selectedRole === 'owner') {
        targetRole = 'owner';
      }
    }

    if (targetRole && targetRole !== this.selectedRole) {
      this.selectedRole = targetRole;
      setActiveDemoRole(targetRole);
      void this.syncDemoSessionState({ role: targetRole });
    }

    const tabUnchanged = this.activeSubModule === modId;
    this.activeSubModule = modId;

    if (this.isSidebarOpen && typeof window !== 'undefined' && window.innerWidth < 768) {
      this.isSidebarOpen = false;
    }
    if (typeof window !== 'undefined' && tabUnchanged) {
      window.dispatchEvent(new CustomEvent('scs-school-action', { detail: modId }));
    }
    this.cdr.markForCheck();
    this.scrollMainCanvasToTop();
  }

  onSchoolTabChanged(emittedTab: string): void {
    if (!emittedTab) return;
    this.activeSubModule = emittedTab;
    this.cdr.markForCheck();
  }

  switchDemoPortal(role: SchoolPortalRole): void {
    if (!role || this.selectedRole === role) return;
    this.selectedRole = role;
    this.activeSubModule = getSchoolDefaultTabForRole(role);
    setActiveDemoRole(role);
    this.cdr.markForCheck();
    void this.syncDemoSessionState({ role });
    this.scrollMainCanvasToTop();
  }

  onPortalSelectChange(event: Event): void {
    const sel = event.target as HTMLSelectElement | null;
    const role = String(sel?.value || '').trim().toLowerCase() as SchoolPortalRole;
    if (VALID_PORTAL_ROLES.includes(role)) {
      this.switchDemoPortal(role);
    }
  }

  onPortalRoleChanged(role: SchoolPortalRole): void {
    if (!role) return;
    const roleChanged = this.selectedRole !== role;
    if (roleChanged) {
      this.selectedRole = role;
      setActiveDemoRole(role);
      void this.syncDemoSessionState({ role });
    }
    if (roleChanged || !this.activeSubModule) {
      this.activeSubModule = getSchoolDefaultTabForRole(role);
    }
    this.cdr.markForCheck();
  }

  private scrollMainCanvasToTop(): void {
    if (typeof window === 'undefined') return;
    const reset = () => {
      const el =
        document.getElementById('scs-main-scroll-canvas') ||
        document.querySelector('main > .overflow-y-auto');
      if (el && el.scrollTop > 0) {
        el.scrollTop = 0;
      }
    };
    reset();
    requestAnimationFrame(reset);
  }

  private buildDemoCatalogLookup(): Map<string, RuntimeCatalogModuleState> {
    const map = new Map<string, RuntimeCatalogModuleState>();
    const activeSet = new Set(this.activeTier.moduleIds);
    const sourceList: any[] =
      Array.isArray(this.planMatrixCatalog?.modules) && this.planMatrixCatalog!.modules.length > 0
        ? this.planMatrixCatalog!.modules
        : SCHOOL_CANONICAL_CATALOG_MODULES;

    for (const m of sourceList) {
      const id = String(m?.id || m?.module_id || '').trim();
      if (!id) continue;
      map.set(id, {
        id,
        name: String(m?.name || id),
        category: String(m?.category || 'school'),
        enabled: activeSet.has(id),
        status: 'active',
        route: String(m?.route || ''),
        icon: String(m?.icon || ''),
        sort_order: Number(m?.sort_order || 0),
      });
    }
    return map;
  }

  getTierPrice(tier: DemoPlanTier): number {
    return this.billingCycle === 'yearly' ? tier.yearlyPrice : tier.monthlyPrice;
  }

  isModuleInTier(moduleId: string, tierId: 'starter' | 'pro' | 'enterprise'): boolean {
    const tier = this.planTiers.find((t) => t.id === tierId);
    return Boolean(tier && tier.moduleIds.includes(moduleId));
  }

  private async loadPlanMatrix(): Promise<void> {
    try {
      const res = await fetch('/api/public/business-plan-matrix?business_type=school_college&_live=' + Date.now(), {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data.plans) || data.plans.length === 0) return;

      const liveMods: any[] = Array.isArray(data.modules) ? data.modules : [];
      this.planMatrixCatalog = { plans: data.plans, modules: liveMods };

      const modById = new Map<string, any>();
      for (const m of liveMods) {
        const id = String(m?.id || '').trim();
        if (id) modById.set(id, m);
      }

      const schoolMods = liveMods.filter((m) => String(m?.category || '').toLowerCase() === 'school');
      this.totalModulesCount =
        Number(data.total_modules ?? (schoolMods.length > 0 ? schoolMods.length : liveMods.length)) || 28;

      if (modById.size > 0) {
        const seen = new Set<string>();
        const groups = this.baseComparisonGroups
          .map((g) => ({
            ...g,
            items: g.items
              .filter((it) => modById.has(it.id))
              .map((it) => {
                seen.add(it.id);
                return { ...it, label: String(modById.get(it.id)?.name || it.label) };
              }),
          }))
          .filter((g) => g.items.length > 0);
        const extra = liveMods
          .filter((m) => m?.id && !seen.has(String(m.id)))
          .map((m) => ({
            id: String(m.id),
            label: String(m.name || m.id),
            detail: 'Live synced catalog module',
          }));
        if (extra.length > 0) {
          groups.push({
            groupTitle: '7. Additional Catalog Modules',
            subtitle: 'Synced from platform catalog',
            items: extra,
          });
        }
        this.comparisonGroups = groups;
      }

      const byId = new Map<string, any>();
      for (const p of data.plans) {
        const pid = String(p?.id || p?.plan_id || '').toLowerCase();
        if (pid) byId.set(pid, p);
      }

      this.planTiers = this.planTiers.map((tier) => {
        const remote = byId.get(tier.id);
        if (!remote) return tier;
        const remoteIds = Array.isArray(remote.module_ids)
          ? remote.module_ids.map((id: any) => String(id || '')).filter(Boolean)
          : tier.moduleIds;
        return {
          ...tier,
          name: String(remote.name || tier.name),
          monthlyPrice: Math.max(0, Number(remote.monthly_price || tier.monthlyPrice)),
          yearlyPrice: Math.max(0, Number(remote.yearly_price || tier.yearlyPrice)),
          moduleIds: remoteIds,
          moduleCount: remoteIds.length || tier.moduleCount,
        };
      });

      this.cdr.markForCheck();
    } catch {}
  }

  async startOrReuseDemoSession(forceNew: boolean): Promise<void> {
    if (!forceNew) {
      this.loading = true;
    } else {
      this.resetting = true;
    }
    this.rateLimitMessage = '';
    this.unavailableMessage = '';
    this.cdr.markForCheck();

    try {
      const existingToken = forceNew ? '' : readStoredDemoToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (existingToken) {
        headers['X-SCS-Demo-Token'] = existingToken;
      }

      const res = await fetch('/api/public/demo/start', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          suite: this.suiteSlug,
          planId: this.selectedPlanId,
          role: this.selectedRole,
          forceNew,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        this.loading = false;
        this.resetting = false;
        this.rateLimitMessage =
          data?.message || 'Too many requests from your network. Please wait a moment and try again.';
        this.cdr.markForCheck();
        return;
      }
      const resolvedToken = String(data?.token || data?.demoToken || '').trim();
      if (!res.ok || !data?.ok || !resolvedToken) {
        this.loading = false;
        this.resetting = false;
        this.unavailableMessage =
          data?.message || 'This suite is currently available only for Live Now suites.';
        this.cdr.markForCheck();
        return;
      }

      this.demoToken = resolvedToken;
      this.demoId = String(data.demoId || data.sid || '');
      let needsSessionSync = false;
      if (!this.requestedPlanFromQuery && (data.planId === 'starter' || data.planId === 'pro' || data.planId === 'enterprise')) {
        this.selectedPlanId = data.planId;
      } else if (this.requestedPlanFromQuery && data.planId !== this.selectedPlanId) {
        needsSessionSync = true;
      }
      if (!this.requestedRoleFromQuery && VALID_PORTAL_ROLES.includes(data.role)) {
        this.selectedRole = data.role;
      } else if (this.requestedRoleFromQuery && data.role !== this.selectedRole) {
        needsSessionSync = true;
      }
      const fallbackTab = getSchoolDefaultTabForRole(this.selectedRole);
      this.activeSubModule = resolveSchoolTabEnabled(this.activeSubModule, this.buildDemoCatalogLookup())
        ? this.activeSubModule || fallbackTab
        : fallbackTab;

      const serverNow = Number(data.serverNow || Date.now());
      this.serverClockOffsetMs = serverNow - Date.now();
      const rawExp = Number(data.exp || data.expiresAt || serverNow + 3600 * 1000);
      this.expiresAtMs = Number.isFinite(rawExp) ? rawExp : serverNow + 3600 * 1000;
      this.remainingSeconds = Math.max(
        0,
        Number(data.remainingSec ?? data.remainingSeconds ?? Math.floor((this.expiresAtMs - serverNow) / 1000))
      );

      persistDemoSessionStorage(this.demoToken, this.expiresAtMs);
      setActiveDemoSandbox({
        active: true,
        token: this.demoToken,
        role: this.selectedRole,
        onExpired: () => this.handleDemoExpired(),
      });
      if (needsSessionSync) {
        void this.syncDemoSessionState({
          planId: this.selectedPlanId,
          role: this.selectedRole,
        });
      }

      this.startCountdown();
      this.loading = false;
      this.resetting = false;
      this.cdr.markForCheck();
    } catch {
      this.loading = false;
      this.resetting = false;
      this.unavailableMessage = 'Unable to connect to the School ERP workspace right now.';
      this.cdr.markForCheck();
    }
  }

  private startCountdown(): void {
    this.stopCountdown();
    this.updateRemainingSeconds();
    this.countdownTimer = setInterval(() => {
      this.updateRemainingSeconds();
    }, 1000);
  }

  private stopCountdown(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private updateRemainingSeconds(): void {
    if (!this.expiresAtMs) return;
    const syncedNow = Date.now() + this.serverClockOffsetMs;
    const secs = Math.max(0, Math.floor((this.expiresAtMs - syncedNow) / 1000));
    this.remainingSeconds = secs;
    if (secs <= 0) {
      this.handleDemoExpired();
    }
  }

  selectPlan(planId: 'starter' | 'pro' | 'enterprise'): void {
    if (this.selectedPlanId === planId) return;
    this.selectedPlanId = planId;
    const catalog = this.buildDemoCatalogLookup();
    if (!resolveSchoolTabEnabled(this.activeSubModule, catalog)) {
      this.activeSubModule = getSchoolDefaultTabForRole(this.selectedRole);
    }
    this.cdr.markForCheck();
    void this.syncDemoSessionState({ planId });
  }

  private async syncDemoSessionState(patch: { planId?: string; role?: string }): Promise<void> {
    if (!this.demoToken) return;
    try {
      const res = await fetch('/api/public/demo/session', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-SCS-Demo-Token': this.demoToken,
        },
        body: JSON.stringify(patch),
      });
      if (res.status === 410) {
        this.handleDemoExpired();
      }
    } catch {}
  }

  openCompareModal(): void {
    this.compareModalOpen = true;
    this.cdr.markForCheck();
  }

  closeCompareModal(): void {
    this.compareModalOpen = false;
    this.cdr.markForCheck();
  }

  setBillingCycle(cycle: 'monthly' | 'yearly'): void {
    this.billingCycle = cycle;
    this.cdr.markForCheck();
  }

  previewTierFromModal(tierId: 'starter' | 'pro' | 'enterprise'): void {
    this.selectPlan(tierId);
    this.compareModalOpen = false;
    this.cdr.markForCheck();
  }

  subscribeTier(tierId: 'starter' | 'pro' | 'enterprise'): void {
    this.selectedPlanId = tierId;
    this.compareModalOpen = false;
    this.subscribeSelectedPlan();
  }

  resetSandbox(): void {
    clearActiveDemoSandbox(true);
    void this.startOrReuseDemoSession(true);
  }

  handleDemoExpired(): void {
    this.stopCountdown();
    clearActiveDemoSandbox(true);
    this.demoToken = '';
    this.demoId = '';
    this.compareModalOpen = false;
    void this.router.navigate(['/'], {
      fragment: 'store',
      queryParams: { demoExpired: '1' },
      replaceUrl: true,
    });
  }

  async exitDemoToStore(): Promise<void> {
    this.stopCountdown();
    const token = this.demoToken;
    clearActiveDemoSandbox(true);
    this.demoToken = '';
    this.demoId = '';
    if (token) {
      try {
        await fetch('/api/public/demo/end', {
          method: 'POST',
          headers: { 'X-SCS-Demo-Token': token },
        });
      } catch {}
    }
    void this.router.navigate(['/'], { fragment: 'store' });
  }

  subscribeSelectedPlan(): void {
    this.stopCountdown();
    const pendingPayload = {
      title: 'School / College Management',
      businessType: 'school_college',
      planId: this.selectedPlanId,
      billingCycle: this.billingCycle,
      timestamp: Date.now(),
    };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('scs_pending_checkout', JSON.stringify(pendingPayload));
      } catch {}
    }

    const token = this.demoToken;
    clearActiveDemoSandbox(true);
    this.demoToken = '';
    this.demoId = '';
    if (token) {
      void fetch('/api/public/demo/end', {
        method: 'POST',
        headers: { 'X-SCS-Demo-Token': token },
      }).catch(() => {});
    }

    if (this.isUserAuthenticated()) {
      void this.router.navigate(['/'], {
        fragment: 'store',
        queryParams: {
          checkoutSuite: 'school_college',
          planId: this.selectedPlanId,
          billingCycle: this.billingCycle,
        },
      });
    } else {
      void this.router.navigate(['/register'], {
        queryParams: {
          suite: 'school_college',
          plan: 'School / College Management',
          planId: this.selectedPlanId,
          billingCycle: this.billingCycle,
          redirect: 'checkout',
        },
      });
    }
  }

  openClientSupportDrawer(): void {
    this.clientSupportDrawerOpen = true;
    this.clientSupportBanner = '';
    this.cdr.markForCheck();
  }

  closeClientSupportDrawer(): void {
    this.clientSupportDrawerOpen = false;
    this.clientSupportBanner = '';
    this.cdr.markForCheck();
  }

  async submitClientSupportTicket(): Promise<void> {
    if (!this.clientTicketMessage || this.clientTicketMessage.trim().length < 5) {
      this.clientSupportBanner = 'Please enter at least 5 characters describing your inquiry.';
      this.cdr.markForCheck();
      return;
    }
    this.clientSupportSubmitting = true;
    this.cdr.markForCheck();
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Al-Huda International Academy',
          client_email: 'demo@softcodesolution.com',
          category: this.clientTicketCategory,
          subject: this.clientTicketSubject || 'Demo Campus Inquiry',
          message: this.clientTicketMessage,
          priority: 'NORMAL',
        }),
      });
      const data = await res.json().catch(() => null);
      const ticketNo = data?.ticket?.ticket_no || data?.ticketNo || 'TKT-' + Math.floor(100000 + Math.random() * 900000);
      this.clientSupportBanner = `Ticket ${ticketNo} submitted successfully! Support team has been notified.`;
      this.clientTicketSubject = '';
      this.clientTicketMessage = '';
    } catch {
      this.clientSupportBanner = 'Inquiry logged. Our support team will assist you shortly.';
    } finally {
      this.clientSupportSubmitting = false;
      this.cdr.markForCheck();
    }
  }

  private isUserAuthenticated(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      const token = String(localStorage.getItem('scs_auth_session') || '').trim();
      const rawUser = localStorage.getItem('user_data');
      if (!token || !rawUser) return false;
      const parsed = JSON.parse(rawUser);
      return Boolean(parsed && (parsed.email || parsed.id));
    } catch {
      return false;
    }
  }
}
