import { Component, OnInit, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormGroup, FormControl } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { LocalizationService } from '../../../services/localization.service';
import {
  RuntimeCatalogModuleState,
  SCHOOL_CANONICAL_CATALOG_MODULES
} from '../../../businesses/school_business/utils/school-module-sync.util';
import {
  SchoolSidebarItem,
  getSchoolSidebarItemsForRole
} from '../../../businesses/school_business/utils/school-sidebar.util';

export type StoreCategory =
  | 'All'
  | 'Healthcare'
  | 'Education'
  | 'Retail & F&B'
  | 'Business & Industrial'
  | 'Services & Lifestyle';

export interface StoreProduct {
  title: string;
  category: Exclude<StoreCategory, 'All'>;
  desc: string;
  image: string;
  price: string;
  features: string[];
}

export interface SchoolPlanTier {
  id: 'starter' | 'pro' | 'enterprise' | 'custom';
  name: string;
  badge: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  moduleCount: number;
  popular?: boolean;
  highlights: string[];
  moduleIds: string[];
}

export interface SchoolComparisonGroup {
  groupTitle: string;
  subtitle: string;
  items: {
    id: string;
    label: string;
    detail: string;
  }[];
}

export interface CheckoutTransaction {
  invoiceNumber: string;
  softwareTitle: string;
  amount: string;
  status: string;
  customerName: string;
  customerEmail: string;
  createdAt: string;
  hasPhone: boolean;
  notificationsDispatched: string[];
}

const NEUTRAL_FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 360'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23eef2ff'/%3E%3Cstop offset='100%25' stop-color='%23f8fafc'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='600' height='360' fill='url(%23g)'/%3E%3Crect x='220' y='110' width='160' height='140' rx='24' fill='%23ffffff' stroke='%23e2e8f0' stroke-width='3'/%3E%3Cpath d='M265 160h70M265 185h50M265 210h60' stroke='%234f46e5' stroke-width='8' stroke-linecap='round'/%3E%3C/svg%3E";

@Component({
  selector: 'app-store',
  imports: [CommonModule, ReactiveFormsModule, MatIconModule],
  templateUrl: './store.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StoreComponent implements OnInit {
  readonly loc = inject(LocalizationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly businessTypeMap: Record<string, string> = {
    'Accounting & Tax Services': 'accounting_tax',
    'Agriculture & Farming': 'agriculture_farming',
    'Auto Workshop & Garage': 'auto_workshop',
    'Clinic / Healthcare Center': 'clinic_healthcare',
    'Hospital Management': 'hospital_management',
    'Dental Clinic': 'dental_clinic',
    'Pharmacy & Medical Store': 'pharmacy_medical',
    'School / College Management': 'school_college',
    'Coaching & Training Center': 'coaching_academy',
    'eCommerce / Online Store': 'ecommerce_fulfillment',
    'Retail Shop & Point of Sale': 'retail_store',
    'Super Mart & Grocery': 'supermarket_grocery',
    'Wholesale & Distribution': 'wholesale_distribution',
    'Restaurant & Fine Dine': 'restaurant_cafe',
    'Pizza & Fast Food POS': 'pizza_fastfood',
    'Hotel & Hospitality': 'hotel_hospitality',
    'Travel & Tourism Agency': 'travel_tourism',
    'Beauty Salon & Spa': 'beauty_salon',
    'Gym & Fitness Center': 'gym_fitness',
    'Property & Real Estate': 'real_estate_agency',
    'Construction Business': 'construction_contractor',
    'Manufacturing & Factory': 'manufacturing_plant',
    'Logistics & Transport': 'logistics_courier',
    'Event Management': 'event_management',
    'HR & Payroll Services': 'hr_payroll',
    'Legal Firm / Law Office': 'law_firm',
    'NGO / Nonprofit Organization': 'ngo_nonprofit',
    'Home & Maintenance Services': 'home_maintenance',
    'Cleaning Services': 'cleaning_janitorial',
    'Media & Marketing Agency': 'digital_marketing_agency'
  };

  readonly categories: StoreCategory[] = [
    'All',
    'Retail & F&B',
    'Healthcare',
    'Education',
    'Business & Industrial',
    'Services & Lifestyle'
  ];

  selectedCategory: StoreCategory = 'All';
  selectedProduct: StoreProduct | null = null;
  authGateProduct: StoreProduct | null = null;
  authGatePlanId: '' | 'starter' | 'pro' | 'enterprise' = '';
  authGateBillingCycle: 'monthly' | 'yearly' = 'monthly';
  searchText = '';
  currentPage = 1;
  itemsPerPage = 6;

  gatewayStatuses: Record<string, { configured?: boolean; enabled?: boolean }> = {};
  launchStatusMap: Record<string, 'live' | 'coming_soon' | 'hidden'> = { school_college: 'live' };
  schoolOnlyMode = true;
  checkoutBannerMessage = '';
  checkoutBannerTone: 'error' | 'info' = 'info';

  schoolPreviewBilling: 'monthly' | 'yearly' = 'monthly';
  selectedSchoolPlanId: 'starter' | 'pro' | 'enterprise' = 'pro';
  checkoutPlanId: '' | 'starter' | 'pro' | 'enterprise' = '';
  schoolTotalModulesCount = 28;
  private liveCatalogModulesById = new Map<string, RuntimeCatalogModuleState>();
  private schoolMatrixVersion = 0;
  private readonly portalPreviewCache = new Map<
    string,
    {
      totalViews: number;
      featureCount: number;
      featureLabels: string[];
      remainingCount: number;
    }
  >();

  readonly demoRolePortalCards: {
    id: 'owner' | 'principal' | 'accountant' | 'teacher' | 'student' | 'parent';
    title: string;
    badge: string;
    description: string;
    buttonLabel: string;
    icon: string;
    iconBgClass: string;
    badgeClass: string;
    buttonClass: string;
  }[] = [
    {
      id: 'owner',
      title: 'Owner Portal',
      badge: 'Campus Owner',
      description: 'Executive campus control, branches & wings, daily closing approvals, payroll & RBAC permissions.',
      buttonLabel: 'Open Owner Portal',
      icon: 'admin_panel_settings',
      iconBgClass: 'bg-gradient-to-tr from-indigo-600 via-indigo-600 to-blue-600 shadow-indigo-500/25',
      badgeClass: 'text-indigo-700',
      buttonClass: 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-indigo-500/20'
    },
    {
      id: 'principal',
      title: 'Principal Portal',
      badge: 'Executive Head',
      description: 'Campus supervision, teacher substitutions, syllabus tracker & daily discipline.',
      buttonLabel: 'Open Principal Portal',
      icon: 'workspace_premium',
      iconBgClass: 'bg-gradient-to-tr from-amber-500 via-amber-600 to-yellow-600 shadow-amber-500/25',
      badgeClass: 'text-amber-700',
      buttonClass: 'bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 shadow-amber-500/20'
    },
    {
      id: 'accountant',
      title: 'Accountant Portal',
      badge: 'Fee Counter',
      description: 'Generate fee challans, receive cash/bank receipts & submit Daily Closing to Owner.',
      buttonLabel: 'Open Accountant Portal',
      icon: 'account_balance_wallet',
      iconBgClass: 'bg-gradient-to-tr from-teal-600 via-emerald-600 to-cyan-600 shadow-teal-500/25',
      badgeClass: 'text-teal-700',
      buttonClass: 'bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 shadow-teal-500/20'
    },
    {
      id: 'teacher',
      title: 'Teacher Portal',
      badge: 'Faculty Hub',
      description: 'Class attendance marker, exams gradebook, homework uploader & weekly routine.',
      buttonLabel: 'Open Teacher Portal',
      icon: 'groups',
      iconBgClass: 'bg-gradient-to-tr from-emerald-500 via-emerald-600 to-teal-600 shadow-emerald-500/25',
      badgeClass: 'text-emerald-700',
      buttonClass: 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-500/20'
    },
    {
      id: 'student',
      title: 'Student Portal',
      badge: 'Academic ID',
      description: 'Digital Student ID, terminal report cards, fee challan generator & live schedule.',
      buttonLabel: 'Open Student Portal',
      icon: 'school',
      iconBgClass: 'bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 shadow-sky-500/25',
      badgeClass: 'text-sky-700',
      buttonClass: 'bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 shadow-sky-500/20'
    },
    {
      id: 'parent',
      title: 'Parent Portal',
      badge: 'Guardian Hub',
      description: 'Child RFID gate telemetry, online leave submissions, fee ledger & direct teacher chat.',
      buttonLabel: 'Open Parent Portal',
      icon: 'favorite',
      iconBgClass: 'bg-gradient-to-tr from-purple-600 via-purple-600 to-indigo-600 shadow-purple-500/25',
      badgeClass: 'text-purple-700',
      buttonClass: 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 shadow-purple-500/20'
    }
  ];

  schoolPlanTiers: SchoolPlanTier[] = [
    {
      id: 'starter',
      name: 'Starter',
      badge: 'Core Campus',
      tagline: 'Essential campus setup for primary & growing schools.',
      monthlyPrice: 4500,
      yearlyPrice: 43200,
      moduleCount: 9,
      highlights: [
        'Campus Core & 6 Role Portals',
        'Students Directory & Admissions',
        'Teachers & Stage-Wise Wings (Nursery-10)',
        'Daily Attendance & Late Policy',
        'Fees, Invoices, Expenses & Reports'
      ],
      moduleIds: [
        'school_management',
        'students',
        'school_admissions',
        'teachers',
        'classes_sections',
        'attendance',
        'fees',
        'school_invoices_expenses',
        'school_reports'
      ]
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
      highlights: [
        'Everything in Starter, plus:',
        'AI Face (0-Delay & 30m Lock) + Finger Gate',
        'Anti-Fake QR Gate & Hall Pass Scanner',
        'Live WebRTC Classes & Whiteboard Studio',
        'Timetable, Lesson Plans, Homework & Library',
        'Exams Moderation, DMC/SLC Certificates & Parent Hub'
      ],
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
        'library'
      ]
    },
    {
      id: 'enterprise',
      name: 'Enterprise Full Suite',
      badge: 'All 28 Modules',
      tagline: 'Multi-wing campuses with gateways, print studio & full audit.',
      monthlyPrice: 16500,
      yearlyPrice: 158400,
      moduleCount: 28,
      highlights: [
        'Everything in Pro Campus, plus:',
        '1Bill, JazzCash, Easypaisa & Raast Fee Gateways',
        '80mm Thermal POS, A4 Bank Challans & Bulk IDs',
        'Faculty & Staff Payroll HRMS & Salary Slips',
        'Transport Fleet, Hostel Boarding & Mess',
        'Visitors Gate, Assets, Feed, Alumni & Safeguarding Audit'
      ],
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
        'school_payment_gateway',
        'school_print_studio',
        'school_staff_payroll',
        'school_transport',
        'school_hostel',
        'school_visitors_assets',
        'school_feed_events',
        'school_alumni',
        'school_audit_compliance'
      ]
    },
    {
      id: 'custom',
      name: 'Custom Pick & Mix',
      badge: 'Pay-Per-Module',
      tagline: 'Choose only the exact modules your campus requires.',
      monthlyPrice: 0,
      yearlyPrice: 0,
      moduleCount: 28,
      highlights: [
        'Mix any Starter, Pro or Enterprise modules',
        'Monthly or Annual (Save 20%) flexible billing',
        'Fast setup & instant module activation',
        'Upgrade or add individual modules anytime'
      ],
      moduleIds: []
    }
  ];

  readonly baseSchoolComparisonGroups: SchoolComparisonGroup[] = [
    {
      groupTitle: '1. Campus Core & Admissions',
      subtitle: 'Foundation portals, student lifecycle & stage-wise wings',
      items: [
        { id: 'school_management', label: 'Campus Core & 6 Role Portals', detail: 'Owner, Principal, Teacher, Student, Parent & Accountant views' },
        { id: 'students', label: 'Students Directory & Roll Lifecycle', detail: 'Profiles, class history, promotion & archive records' },
        { id: 'school_admissions', label: 'Online & Walk-In Admissions', detail: 'Inquiry pipeline, document intake & seat allocation' },
        { id: 'teachers', label: 'Teachers, Workload & Allocation', detail: 'Subject specialization & weekly lecture balance' },
        { id: 'classes_sections', label: 'Classes, Wings & Sections (Nursery-10)', detail: 'Stage-wise wings, sections & class teachers' }
      ]
    },
    {
      groupTitle: '2. Biometric, AI Face & QR Gate',
      subtitle: 'Zero-delay anti-duplicate verification & attendance policy',
      items: [
        { id: 'attendance', label: 'Daily Attendance & Late Policy', detail: 'Morning roll call, leave approvals & registers' },
        { id: 'school_biometric_face_ai', label: 'AI Face (0-Delay & 30m Lock) + Finger Gate', detail: 'Instant duplicate/unenrolled alerts & 30-min IN lock across face/finger' },
        { id: 'school_qr_scanner', label: 'QR Gate & Hall Pass Scanner', detail: 'Encrypted QR student IDs & anti-spoof gate check-in' }
      ]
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
        { id: 'library', label: 'Library Catalog & Book Circulation', detail: 'ISBN inventory, issue/return tracking & fine rules' }
      ]
    },
    {
      groupTitle: '4. Fees, Payment Gateways & Print Studio',
      subtitle: 'Revenue collection, challans & hardware receipts',
      items: [
        { id: 'fees', label: 'Fee Structures, Concessions & Vouchers', detail: 'Monthly fee runs, discounts & defaulter alerts' },
        { id: 'school_invoices_expenses', label: 'Fee Invoices, Receipts & Campus Expenses', detail: 'Cashbook entries, petty cash & expense heads' },
        { id: 'school_reports', label: 'Campus Finance & Academic Reports', detail: 'Collection summaries, attendance & performance exports' },
        { id: 'school_payment_gateway', label: '1Bill, JazzCash, Easypaisa & Raast Gateways', detail: 'Automated digital fee reconciliation & instant receipts' },
        { id: 'school_print_studio', label: 'Print Studio (80mm Thermal + A4 Challans & IDs)', detail: 'POS thermal slips, 3-copy bank challans & bulk PVC ID cards' }
      ]
    },
    {
      groupTitle: '5. Staff HRMS, Fleet & Boarding',
      subtitle: 'Payroll, campus transport & residential hostel management',
      items: [
        { id: 'school_staff_payroll', label: 'Faculty & Staff Payroll HRMS', detail: 'Attendance-linked salaries, deductions & payslips' },
        { id: 'school_transport', label: 'Transport Fleet, Routes & Stops', detail: 'Bus passes, driver logs & route fee tracking' },
        { id: 'school_hostel', label: 'Hostel Rooms, Boarding & Mess', detail: 'Hostel wing beds, warden attendance & mess billing' }
      ]
    },
    {
      groupTitle: '6. Security, Community & Audit Governance',
      subtitle: 'Visitors, assets, alumni & safeguarding audit compliance',
      items: [
        { id: 'school_visitors_assets', label: 'Visitor Gate Passes & Campus Assets', detail: 'CNIC visitor slips & lab/furniture asset register' },
        { id: 'school_feed_events', label: 'School Notices, Feed & Events Calendar', detail: 'Campus circulars, PTM dates & photo highlights' },
        { id: 'school_alumni', label: 'Alumni Directory & Past Records', detail: 'Graduated batches, verification & alumni network' },
        { id: 'school_audit_compliance', label: 'Audit Trail, Inspections & Safeguarding', detail: 'Appraisals, compliance logs & full action history' }
      ]
    }
  ];

  schoolComparisonGroups: SchoolComparisonGroup[] = this.baseSchoolComparisonGroups;

  ngOnInit(): void {
    void this.loadCatalogLaunchStatuses();
    void this.loadSchoolPlanMatrix();
    void this.loadGatewayStatuses();
    this.route.queryParams.subscribe(params => {
      const checkoutStatus = String(params['checkout_status'] || '').trim().toLowerCase();
      const returnedInvoice = String(params['invoice'] || '').trim();
      const returnedSessionId = String(params['session_id'] || '').trim();
      if (checkoutStatus) {
        void this.handleGatewayReturn(checkoutStatus, returnedInvoice, returnedSessionId);
        return;
      }

      const demoExpired = String(params['demoExpired'] || '').trim();
      if (demoExpired === '1') {
        this.checkoutBannerTone = 'info';
        this.checkoutBannerMessage = 'Your 1-hour interactive Live Demo session ended. Select a plan below to provision your dedicated workspace.';
        this.cdr.detectChanges();
      }

      const requestedSuite = String(params['checkoutSuite'] || '').trim();
      if (!requestedSuite || !this.isUserAuthenticated()) return;

      let pendingCheckout: any = null;
      if (typeof localStorage !== 'undefined') {
        try {
          const rawPending = localStorage.getItem('scs_pending_checkout');
          if (rawPending) pendingCheckout = JSON.parse(rawPending);
        } catch {}
        localStorage.removeItem('scs_pending_checkout');
      }

      const rawPlanId = String(params['planId'] || pendingCheckout?.planId || '').trim().toLowerCase();
      const resolvedPlanId =
        rawPlanId === 'starter' || rawPlanId === 'pro' || rawPlanId === 'enterprise'
          ? (rawPlanId as 'starter' | 'pro' | 'enterprise')
          : undefined;
      const rawCycle = String(params['billingCycle'] || pendingCheckout?.billingCycle || '').trim().toLowerCase();
      const resolvedCycle: 'monthly' | 'yearly' | undefined =
        rawCycle === 'yearly' ? 'yearly' : rawCycle === 'monthly' ? 'monthly' : undefined;

      const matched = this.findProductBySuiteOrTitle(requestedSuite);
      if (matched) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: {},
          fragment: 'store',
          replaceUrl: true
        });
        setTimeout(() => {
          if (typeof document !== 'undefined') {
            document.getElementById('store')?.scrollIntoView({ behavior: 'smooth' });
          }
          this.openCheckout(matched, undefined, resolvedPlanId, resolvedCycle);
        }, 120);
      }
    });
  }

  getSchoolPortalPreviewForPlan(
    roleId: 'owner' | 'principal' | 'accountant' | 'teacher' | 'student' | 'parent',
    planId: 'starter' | 'pro' | 'enterprise' = this.selectedSchoolPlanId
  ): {
    totalViews: number;
    featureCount: number;
    featureLabels: string[];
    remainingCount: number;
  } {
    const cacheKey = `${roleId}:${planId}:${this.schoolMatrixVersion}`;
    const cached = this.portalPreviewCache.get(cacheKey);
    if (cached) return cached;

    const tier = this.getSchoolPlanTier(planId);
    const enabledIds = new Set<string>(tier?.moduleIds || []);
    const catalogMap = new Map<string, RuntimeCatalogModuleState>();

    for (const baseMod of SCHOOL_CANONICAL_CATALOG_MODULES) {
      const liveMeta = this.liveCatalogModulesById.get(baseMod.id);
      const isEnabled = enabledIds.has(baseMod.id);
      catalogMap.set(baseMod.id, {
        id: baseMod.id,
        name: liveMeta?.name || baseMod.name,
        category: 'school',
        enabled: isEnabled,
        status: isEnabled ? 'active' : 'disabled',
        route: liveMeta?.route || baseMod.route,
        icon: liveMeta?.icon || baseMod.icon,
        sort_order: liveMeta?.sort_order ?? baseMod.sort_order
      });
    }

    this.liveCatalogModulesById.forEach((mod, modId) => {
      if (!catalogMap.has(modId)) {
        const isEnabled = enabledIds.has(modId);
        catalogMap.set(modId, {
          ...mod,
          enabled: isEnabled,
          status: isEnabled ? 'active' : 'disabled'
        });
      }
    });

    const items: SchoolSidebarItem[] = getSchoolSidebarItemsForRole(roleId, catalogMap);
    const excludedChromeIds = new Set([
      'overview',
      'principal',
      'principal-portal',
      'accountant',
      'accountant-portal',
      'teacher-portal',
      'student-portal',
      'parent-portal',
      'principal-overview',
      'accountant-overview',
      'teacher-overview',
      'student-overview',
      'parent-overview',
      'password_change',
      'logout',
      'settings'
    ]);
    const featureItems = items.filter((item) => !excludedChromeIds.has(item.id));
    const result = {
      totalViews: items.length,
      featureCount: featureItems.length,
      featureLabels: featureItems.slice(0, 4).map((item) => item.label),
      remainingCount: Math.max(0, featureItems.length - 4)
    };
    this.portalPreviewCache.set(cacheKey, result);
    return result;
  }

  launchDemoPortalRole(
    roleId: 'owner' | 'principal' | 'accountant' | 'teacher' | 'student' | 'parent',
    event?: Event
  ): void {
    if (event) event.stopPropagation();
    const prod = this.selectedProduct;
    if (!prod || this.getProductLaunchStatus(prod) !== 'live') return;
    const suiteSlug = this.getBusinessTypeSlug(prod);
    const plan = this.selectedSchoolPlanId || 'pro';
    const billingCycle = this.schoolPreviewBilling || 'monthly';
    this.selectedProduct = null;
    this.cdr.detectChanges();
    void this.router.navigate(['/demo', suiteSlug], {
      queryParams: { role: roleId, plan, billingCycle }
    });
  }

  private async loadCatalogLaunchStatuses(): Promise<void> {
    try {
      const res = await fetch('/api/public/business-types?includeComingSoon=true');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.business_types)) {
        const nextStatuses: Record<string, 'live' | 'coming_soon' | 'hidden'> = {};
        for (const item of this.products) {
          nextStatuses[this.getBusinessTypeSlug(item)] = 'hidden';
        }
        for (const bt of data.business_types) {
          if (bt?.id) {
            const st = String(bt.launch_status || 'coming_soon').toLowerCase();
            nextStatuses[bt.id] = st === 'live' ? 'live' : st === 'hidden' ? 'hidden' : 'coming_soon';
          }
        }
        this.launchStatusMap = nextStatuses;
        this.schoolOnlyMode = Boolean(data.school_only_mode);
        this.currentPage = 1;
        this.cdr.detectChanges();
      }
    } catch {}
  }

  private async loadSchoolPlanMatrix(): Promise<void> {
    try {
      const res = await fetch('/api/public/business-plan-matrix?business_type=school_college&_live=' + Date.now(), {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data.plans) || data.plans.length === 0) return;

      const liveMods: any[] = Array.isArray(data.modules) ? data.modules : [];
      const modById = new Map<string, any>();
      const syncedStateMap = new Map<string, RuntimeCatalogModuleState>();
      for (const m of liveMods) {
        const id = String(m?.id || '').trim();
        if (id) {
          modById.set(id, m);
          syncedStateMap.set(id, {
            id,
            name: String(m?.name || id),
            category: String(m?.category || 'school'),
            enabled: m?.enabled !== false,
            status: String(m?.status || 'active'),
            route: m?.route,
            icon: m?.icon,
            sort_order: typeof m?.sort_order === 'number' ? m.sort_order : undefined
          });
        }
      }
      if (syncedStateMap.size > 0) {
        this.liveCatalogModulesById = syncedStateMap;
      }

      const schoolVerticalMods = liveMods.filter((m) => String(m?.category || '').toLowerCase() === 'school');
      const totalMods = Number(data.total_modules ?? (schoolVerticalMods.length > 0 ? schoolVerticalMods.length : liveMods.length)) || 28;
      this.schoolTotalModulesCount = totalMods;

      // Sync comparison groups with live module names, visibility & any newly added catalog modules
      if (modById.size > 0) {
        const presetIds = new Set<string>();
        const updatedGroups: SchoolComparisonGroup[] = this.baseSchoolComparisonGroups
          .map((group) => {
            const items = group.items
              .filter((item) => modById.has(item.id))
              .map((item) => {
                presetIds.add(item.id);
                const live = modById.get(item.id);
                return {
                  ...item,
                  label: String(live?.name || item.label)
                };
              });
            return { ...group, items };
          })
          .filter((group) => group.items.length > 0);

        const extraItems = liveMods
          .filter((m) => m?.id && !presetIds.has(String(m.id)))
          .map((m) => ({
            id: String(m.id),
            label: String(m.name || m.id),
            detail: 'Live synced catalog module · Activated via Plans & SaaS Control'
          }));

        if (extraItems.length > 0) {
          updatedGroups.push({
            groupTitle: '7. Additional & Custom Catalog Modules',
            subtitle: 'Newly added or custom modules synced live from SuperAdmin Catalog',
            items: extraItems
          });
        }
        this.schoolComparisonGroups = updatedGroups;
      }

      const byId = new Map<string, any>();
      for (const plan of data.plans) {
        const pid = String(plan?.id || plan?.plan_id || '').toLowerCase();
        if (pid) byId.set(pid, plan);
      }

      const buildLiveHighlights = (tierId: string, remoteIds: string[], fallback: string[]): string[] => {
        if (tierId === 'custom' || modById.size === 0 || remoteIds.length === 0) return fallback;
        const starterSet = new Set<string>(byId.get('starter')?.module_ids || []);
        const proSet = new Set<string>(byId.get('pro')?.module_ids || []);
        if (tierId === 'starter') {
          return remoteIds.slice(0, 6).map((id) => String(modById.get(id)?.name || id));
        }
        if (tierId === 'pro') {
          const delta = remoteIds.filter((id) => !starterSet.has(id));
          const list = (delta.length > 0 ? delta : remoteIds).slice(0, 5).map((id) => String(modById.get(id)?.name || id));
          return ['Everything in Starter, plus:', ...list];
        }
        if (tierId === 'enterprise') {
          const delta = remoteIds.filter((id) => !proSet.has(id));
          const list = (delta.length > 0 ? delta : remoteIds).slice(0, 5).map((id) => String(modById.get(id)?.name || id));
          return ['Everything in Pro Campus, plus:', ...list];
        }
        return fallback;
      };

      this.schoolPlanTiers = this.schoolPlanTiers.map((tier) => {
        const remote = byId.get(tier.id);
        if (!remote) return tier;
        const remoteIds = Array.isArray(remote.module_ids)
          ? remote.module_ids.map((m: any) => String(m || '')).filter(Boolean)
          : tier.moduleIds;
        return {
          ...tier,
          name: String(remote.name || tier.name),
          badge: tier.id === 'enterprise' ? `All ${totalMods} Modules` : tier.badge,
          monthlyPrice: tier.id === 'custom' ? 0 : Math.max(0, Number(remote.monthly_price || tier.monthlyPrice)),
          yearlyPrice: tier.id === 'custom' ? 0 : Math.max(0, Number(remote.yearly_price || tier.yearlyPrice)),
          moduleIds: remoteIds,
          moduleCount: tier.id === 'custom' ? totalMods : remoteIds.length,
          highlights: buildLiveHighlights(tier.id, remoteIds, tier.highlights)
        };
      });

      const starter = this.schoolPlanTiers.find((t) => t.id === 'starter');
      const schoolProduct = this.products.find((p) => this.getBusinessTypeSlug(p) === 'school_college');
      if (schoolProduct) {
        if (starter && starter.monthlyPrice > 0) {
          schoolProduct.price = `RS ${starter.monthlyPrice.toLocaleString('en-US')}`;
        }
        if (liveMods.length > 0) {
          const featuredPriority = [
            'school_management',
            'students',
            'school_biometric_face_ai',
            'school_qr_scanner',
            'school_live_classes',
            'fees',
            'school_payment_gateway',
            'school_print_studio',
            'exams_results',
            'school_certificates',
            'school_staff_payroll',
            'school_audit_compliance'
          ];
          const featuredNames: string[] = [];
          const seen = new Set<string>();
          for (const pid of featuredPriority) {
            const m = modById.get(pid);
            if (m?.name && !seen.has(pid)) {
              seen.add(pid);
              featuredNames.push(String(m.name));
            }
          }
          for (const m of liveMods) {
            const id = String(m?.id || '');
            if (id && m?.name && !seen.has(id)) {
              seen.add(id);
              featuredNames.push(String(m.name));
            }
          }
          if (featuredNames.length > 0) {
            schoolProduct.features = featuredNames;
          }
        }
      }
      this.schoolMatrixVersion++;
      this.portalPreviewCache.clear();
      this.cdr.detectChanges();
    } catch {}
  }

  private async loadGatewayStatuses(): Promise<void> {
    try {
      const res = await fetch('/api/payment-gateways');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.gateways)) {
        const nextMap: Record<string, { configured?: boolean; enabled?: boolean }> = {};
        for (const gw of data.gateways) {
          if (gw?.id) {
            nextMap[gw.id] = { configured: Boolean(gw.configured), enabled: Boolean(gw.enabled) };
          }
        }
        this.gatewayStatuses = nextMap;
        this.cdr.detectChanges();
      }
    } catch {}
  }

  private async handleGatewayReturn(status: string, invoice: string, sessionId: string): Promise<void> {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      fragment: 'store',
      replaceUrl: true
    });

    if (status === 'cancelled' || status === 'failed') {
      this.checkoutBannerTone = 'error';
      this.checkoutBannerMessage =
        status === 'cancelled'
          ? 'Checkout was cancelled before payment completed. No workspace license was activated.'
          : 'Gateway could not confirm your payment. Please try again or use Bank Wire.';
      this.cdr.detectChanges();
      return;
    }

    if (status === 'success' && (invoice || sessionId)) {
      try {
        const qs = new URLSearchParams();
        if (invoice) qs.set('invoice', invoice);
        if (sessionId) qs.set('session_id', sessionId);
        const res = await fetch(`/api/public/checkout/status?${qs.toString()}`, { credentials: 'include' });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok && data?.transaction) {
          const matchedProduct =
            this.findProductBySuiteOrTitle(data.transaction.softwareTitle || '') ||
            this.products[0];
          this.checkoutProduct = matchedProduct;
          this.checkoutSuccessData = {
            ...data.transaction,
            hasPhone: false,
            notificationsDispatched: []
          };
          const authUser = this.getAuthenticatedUser();
          if (data.status === 'PAID' && data.tenantActivated && authUser && typeof localStorage !== 'undefined') {
            localStorage.setItem(
              'user_data',
              JSON.stringify({
                ...authUser,
                status: 'ACTIVE',
                business_type: matchedProduct ? this.getBusinessTypeSlug(matchedProduct) : authUser.business_type
              })
            );
          }
          this.cdr.detectChanges();
          return;
        }
      } catch {}

      this.checkoutBannerTone = 'info';
      this.checkoutBannerMessage = 'Order status could not be verified yet. Please check your dashboard or contact billing.';
      this.cdr.detectChanges();
    }
  }

  // 30 Enterprise Verticals
  products: StoreProduct[] = [
    {
      title: 'Accounting & Tax Services',
      category: 'Business & Industrial',
      desc: 'End-to-end accounting suite with double-entry ledgers, monthly tax return filing, financial audit workpapers, and client billing.',
      image: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?q=80&w=600&auto=format&fit=crop',
      price: 'RS 13,000',
      features: [
        'Accounting Clients & Profiles',
        'Double-Entry Bookkeeping Ledger',
        'Tax Return Filings (FBR & Sales Tax)',
        'Expense Tracking & Vouchers',
        'Financial Statements & P&L',
        'Payroll Tax & EOBI Integration',
        'Statutory Audit Working Papers',
        'Bank Reconciliation Statements',
        'Aging Client Ledgers & Debt',
        'Corporate Withholding Certificates'
      ]
    },
    {
      title: 'Agriculture & Farming',
      category: 'Business & Industrial',
      desc: 'Comprehensive farm ERP tracking acreage cultivation, seed/fertilizer inputs, harvest yield weighing, livestock herds, and mandi sales.',
      image: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?q=80&w=600&auto=format&fit=crop',
      price: 'RS 9,500',
      features: [
        'Fields & Land Parcels Records',
        'Crops & Cultivation Cycles',
        'Livestock & Herd Health Tracking',
        'Seeds & Fertilizer Inputs Stock',
        'Harvest Yield Weighment Logs',
        'Farm Operational Expense Ledger',
        'Crop Mandi & Produce Sales',
        'Irrigation Schedules & Tube-well',
        'Farm Equipment & Tractor Maintenance',
        'Weather & Rainfall Diary'
      ]
    },
    {
      title: 'Auto Workshop & Garage',
      category: 'Services & Lifestyle',
      desc: 'Multi-bay automotive service suite managing mechanic work orders, customer vehicle profiles, diagnostic checklists, and spare parts POS.',
      image: 'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?q=80&w=800&auto=format&fit=crop',
      price: 'RS 12,500',
      features: [
        'Repair Job Cards & Bay Scheduling',
        'Customer Vehicles & Chassis Database',
        'Spare Parts POS & Inventory',
        'Service History & Maintenance Logs',
        'Technician & Mechanic Commission',
        'Diagnostic Multi-Point Inspection',
        'Insurance Repair Estimates & Claims',
        'Workshop Cash & Card Billing',
        'Vehicle Gate Pass & Delivery Logs',
        'Automated Service SMS Reminders'
      ]
    },
    {
      title: 'Clinic / Healthcare Center',
      category: 'Healthcare',
      desc: 'Complete outpatient medical management for polyclinics, featuring patient health records, doctor consultation schedules, and pharmacy links.',
      image: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?q=80&w=600&auto=format&fit=crop',
      price: 'RS 14,000',
      features: [
        'OPD Token Queue System',
        'Patient Electronic Medical Records (EMR)',
        'Doctor Appointments & Duty Rosters',
        'Digital Rx Prescription Pad',
        'Diagnostic Pathology Lab Orders',
        'Clinic Cash & Consultation Billing',
        'Consultant Doctor Fee Split Calc',
        'Vital Signs & Triage Monitoring',
        'SMS Follow-up & Appointment Alerts',
        'Medical Pharmacy Inventory Dispense'
      ]
    },
    {
      title: 'Hospital Management',
      category: 'Healthcare',
      desc: 'Full-scale hospital information system managing multi-floor wards, ICUs, emergency triage, surgical OT schedules, nursing stations, and discharge summaries.',
      image: 'https://images.unsplash.com/photo-1586773860418-d37222d8fce3?q=80&w=600&auto=format&fit=crop',
      price: 'RS 24,000',
      features: [
        'Inpatient IPD Admissions & Beds',
        'Emergency 24/7 ER Triage Intake',
        'Ward & Bed Allotment Management',
        'Operation Theater (OT) Surgical Roster',
        'Nursing Station Shift Handover Notes',
        'Radiology Scans & Diagnostic Imaging',
        'Patient Discharge Summary & Settlement',
        'Corporate & Panel Health Insurance',
        'Blood Bank & Donor Compatibility',
        'Biomedical Equipment & ICU Monitors'
      ]
    },
    {
      title: 'Dental Clinic',
      category: 'Healthcare',
      desc: 'Specialized dental practice management with interactive tooth odontograms, orthodontic schedules, dental implant treatment tracking, and prosthetics lab orders.',
      image: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=600&auto=format&fit=crop',
      price: 'RS 11,000',
      features: [
        'Interactive 32-Tooth Visual Charting',
        'Dental Procedure & Treatment Plans',
        'Digital X-Ray / Radiograph Storage',
        'Dental Lab Work Orders & Prosthetics',
        'Instrument Sterilization & Autoclave',
        'Dentist Chair Appointment Slots',
        'Treatment Installment Payment Plans',
        'Periodontal Pocket Depth Charting',
        'Automated Patient Recall SMS',
        'Dental Procedure Invoicing & Billing'
      ]
    },
    {
      title: 'Pharmacy & Medical Store',
      category: 'Healthcare',
      desc: 'Pharmacy software with automated expiry alerts, narcotics register, distributor purchase orders, barcode checkout, and generic formula alternative match.',
      image: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?q=80&w=600&auto=format&fit=crop',
      price: 'RS 15,000',
      features: [
        'Medicine & Generic Formula Catalog',
        'Batch Number & Expiry Date Tracker',
        'High-Speed Counter POS Billing',
        'Narcotic & Scheduled Drug Dispense Log',
        'Supplier Purchase Orders & Inwards',
        'Low Stock & Minimum Level Alerts',
        'Doctor Prescription Verification',
        'Distributor Ledger & Invoice Settlement',
        'Drug Interaction & Caution Warnings',
        'Daily Shift Cash Drawer Reconciliation'
      ]
    },
    {
      title: 'School / College Management',
      category: 'Education',
      desc: 'Complete school and college ERP managing admissions, AI biometric & QR attendance, live WebRTC classes, fee challans, exams, parent portals, and campus operations.',
      image: 'https://images.unsplash.com/photo-1509062522246-3755977927d7?q=80&w=600&auto=format&fit=crop',
      price: 'RS 4,500',
      features: [
        'Campus Core & 6 Role Portals',
        'Students Directory & Roll Lifecycle',
        'Online & Walk-In Admissions',
        'Teachers, Workload & Allocation',
        'Classes, Wings & Sections (Nursery-10)',
        'Daily Attendance & Late Policy',
        'Fee Structures, Concessions & Vouchers',
        'Fee Invoices, Receipts & Campus Expenses',
        'Campus Finance & Academic Reports',
        'AI Face (0-Delay & 30m Lock) + Finger Gate',
        'QR Gate & Hall Pass Scanner',
        'Live WebRTC Classroom Studio',
        'Timetable & Teacher Substitutions',
        'Lesson Plans & Syllabus Mapping',
        'Homework, Assignments & Study Vault',
        'Exams, Marks Entry & Moderation',
        'Certificates Hub (DMC, SLC, Character)',
        'Parent, Student & Teacher Hub + Chat',
        'Library Catalog & Book Circulation',
        '1Bill, JazzCash, Easypaisa & Raast Gateways',
        'Print Studio (80mm Thermal + A4 Challans & IDs)',
        'Faculty & Staff Payroll HRMS',
        'Transport Fleet, Routes & Stops',
        'Hostel Rooms, Boarding & Mess',
        'Visitor Gate Passes & Campus Assets',
        'School Notices, Feed & Events Calendar',
        'Alumni Directory & Past Records',
        'Audit Trail, Inspections & Safeguarding'
      ]
    },
    {
      title: 'Coaching & Training Center',
      category: 'Education',
      desc: 'Academy ERP designed for test prep institutes, evening academies, and professional certifications with batch attendance and automated parent progress alerts.',
      image: 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?q=80&w=600&auto=format&fit=crop',
      price: 'RS 8,000',
      features: [
        'Study Batches & Cohort Schedules',
        'Student Registration & Enrollments',
        'Mock Test Series & Instant Grading',
        'Daily Roll Call & Biometric Entry',
        'Faculty Lecture Rosters & Hours',
        'Monthly Academy Tuition Challans',
        'Study Notes & PDF Learning Portal',
        'Batch Academic Performance Analytics',
        'Parent SMS Notification Engine',
        'Admission Inquiry & Lead CRM'
      ]
    },
    {
      title: 'eCommerce / Online Store',
      category: 'Retail & F&B',
      desc: 'Digital storefront engine with automated courier API waybill generation, stock variant matrix, discount campaigns, and abandoned cart recovery.',
      image: 'https://images.unsplash.com/photo-1563013544-824ae1b704d3?q=80&w=600&auto=format&fit=crop',
      price: 'RS 16,000',
      features: [
        'Online Web Storefront CMS',
        'Live Customer Order Processing',
        'Product Variants & SKU Control',
        'Cart & One-Page Express Checkout',
        'Courier API Shipping & Live Tracking',
        'Promotional Coupons & Flash Deals',
        'Customer Verified Reviews & Ratings',
        'Abandoned Cart Automated Recovery',
        'Multi-Currency & Local Gateways',
        'Marketplace Multi-Vendor Sync'
      ]
    },
    {
      title: 'Retail Shop & Point of Sale',
      category: 'Retail & F&B',
      desc: 'Complete point-of-sale solution for general merchants, specialty boutiques, and retail franchises with thermal receipt printing and vendor purchase orders.',
      image: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=600&auto=format&fit=crop',
      price: 'RS 10,000',
      features: [
        'Barcode Automation & Scanning',
        'Fast Cash & Card POS Terminal',
        'Multi-Shelf Inventory & Stock Count',
        'Purchase Orders & Supplier Inwards',
        'Customer Loyalty & Reward Points',
        'Item Returns & Refund Notes',
        'Tiered Price Lists & Bulk Wholesale',
        'Low Stock Automated Reorder Alerts',
        'Multi-Store Branch Stock Transfer',
        'Daily Cash Drawer Balancing'
      ]
    },
    {
      title: 'Super Mart & Grocery',
      category: 'Retail & F&B',
      desc: 'High-throughput supermarket ERP integrating electronic weight scales, aisle shelf inventory, fresh bakery/produce expiry control, and FMCG supplier EDI.',
      image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600&auto=format&fit=crop',
      price: 'RS 15,500',
      features: [
        'Multi-Lane Fast Retail POS',
        'Digital Weighing Scale Barcode Sync',
        'High-Volume Barcode Scanner Support',
        'Multi-Aisle Shelf Rack Stock Tracker',
        'Fresh Produce, Dairy & Bakery Expiry',
        'Automated Supplier Requisitions',
        'Loyalty Membership Card Points',
        'Bundle Deal & Buy-1-Get-1 Modifiers',
        'Daily Cash Counter Closing Audit',
        'FBR Sales Tax & VAT Invoicing'
      ]
    },
    {
      title: 'Wholesale & Distribution',
      category: 'Retail & F&B',
      desc: 'Supply chain management software with dealer ledgers, consignment manifests, credit limit enforcement, master warehouse bin locations, and route sales.',
      image: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?q=80&w=600&auto=format&fit=crop',
      price: 'RS 17,000',
      features: [
        'B2B Bulk Purchase Order Intake',
        'Master Central Warehouse Depots',
        'Dealer & Distributor Account Ledgers',
        'Credit Limits & Aging Debt Enforcement',
        'Freight Loading Manifests & Waybills',
        'Van Sales Route Planning & Stock',
        'Volume Discount & Commission Schemes',
        'Pallet & Master Carton Tracking',
        'Batch Stock Auto-Reorder Levels',
        'Supplier Invoice Clearing & Banking'
      ]
    },
    {
      title: 'Restaurant & Fine Dine',
      category: 'Retail & F&B',
      desc: 'Full food and beverage suite managing table occupancy, captain waiter tablets, live kitchen display screens, recipe ingredient deduction, and split bills.',
      image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=600&auto=format&fit=crop',
      price: 'RS 13,500',
      features: [
        'Interactive Table Floor Plan & Status',
        'Kitchen Display System (KDS) Screen',
        'Menu Item Modifiers & Recipe Cards',
        'Raw Meat & Vegetable Inventory',
        'Waiter Tablet Mobile Ordering App',
        'Dine-In, Takeaway & Home Delivery',
        'Bill Splitting & Service Charge Calc',
        'Customer Dining Feedback & Ratings',
        'Daily Food Costing & Portion Analysis',
        'Foodpanda / Delivery Partner Order Sync'
      ]
    },
    {
      title: 'Pizza & Fast Food POS',
      category: 'Retail & F&B',
      desc: 'Dedicated pizzeria and fast food restaurant suite featuring customizable crust/topping modifiers, half-and-half deals, oven queue timers, and rider delivery dispatch.',
      image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=600&auto=format&fit=crop',
      price: 'RS 12,500',
      features: [
        'Custom Crust & Topping Builder',
        'Live Pizza Oven Queue Timer',
        'Counter Fast-Order POS & Tokens',
        'Delivery Rider Dispatch & Tracking',
        'Deal Combos & Flavor Half/Half',
        'Raw Dough & Cheese Inventory Stock',
        'Kitchen Order Ticket (KOT) Printing',
        'Takeaway & Pickup Call Board',
        'Customer Phone Order Caller ID CRM',
        'Daily Shift Cash Drawer Balance'
      ]
    },
    {
      title: 'Hotel & Hospitality',
      category: 'Retail & F&B',
      desc: 'Hotel property management system for boutique hotels, guest lodges, and resorts tracking room cleaning status, keycards, and folio billing.',
      image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=600&auto=format&fit=crop',
      price: 'RS 19,000',
      features: [
        'Interactive Room Booking Grid',
        'Guest Front Desk Check-in / Out',
        'RFID Room Key Card Integration',
        'Housekeeping Clean & Dirty Room Status',
        'Guest Folio Ledger & Deposits',
        'Banquet & Wedding Hall Booking',
        'Mini-Bar & Room Service Food POS',
        'Night Audit Automated Roll',
        'OTA Channel Manager Link (Booking/Agoda)',
        'Corporate & VIP Guest Negotiated Rates'
      ]
    },
    {
      title: 'Travel & Tourism Agency',
      category: 'Retail & F&B',
      desc: 'Full-fledged travel and tourism operations platform with embassy visa dossier pipeline, verified hotel vouchers, flight ticketing, and holiday packages.',
      image: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?q=80&w=600&auto=format&fit=crop',
      price: 'RS 18,000',
      features: [
        'Visa Applications & Embassy Tracker',
        'Official Embassy Hotel Vouchers',
        'Holiday & Umrah Tour Packages',
        'Customer Dossiers & Passport Vault',
        'Partner Hotel Contracted Inventory',
        'Flight PNR Ticketing Records',
        'Sub-Agent B2B Commission Ledger',
        'Travel Insurance Policy Generation',
        'Visa Biometric Appointment Scheduler',
        'WhatsApp Traveler Notification Alerts'
      ]
    },
    {
      title: 'Beauty Salon & Spa',
      category: 'Services & Lifestyle',
      desc: 'Salon and luxury wellness spa management with specialist beautician booking, consumable cosmetic stock deductions, bridal packages, and commissions.',
      image: 'https://images.unsplash.com/photo-1560066984-138dadb4c035?q=80&w=600&auto=format&fit=crop',
      price: 'RS 9,000',
      features: [
        'Service Menu & Rate Card Directory',
        'Beautician Appointment Scheduling',
        'Staff Duty Shift & Station Rosters',
        'Bridal & Party Makeover Packages',
        'Salon Beauty Products POS & Retail',
        'Staff Service Commission Calculation',
        'Client Loyalty Memberships & Points',
        'Automated SMS Booking Confirmations',
        'Consumable Cosmetics Usage Stock',
        'Daily Salon Cash Drawer Register'
      ]
    },
    {
      title: 'Gym & Fitness Center',
      category: 'Services & Lifestyle',
      desc: 'Fitness club membership system with RFID turnstile gating, monthly subscription auto-renewals, certified trainer schedules, and supplement store POS.',
      image: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?q=80&w=600&auto=format&fit=crop',
      price: 'RS 8,500',
      features: [
        'Member Subscriptions & Plan Passes',
        'RFID & Biometric Turnstile Access',
        'Personal Trainer Schedules & Client Slots',
        'Diet Plans & Workout Routine Cards',
        'Locker Allocations & Key Deposits',
        'Supplements & Protein Shake POS',
        'Membership Expiry SMS Reminder Engine',
        'Member Fitness Progress & BMI Logs',
        'Group Fitness & Aerobics Class Rosters',
        'Auto-Renewal Monthly Subscription Billing'
      ]
    },
    {
      title: 'Property & Real Estate',
      category: 'Business & Industrial',
      desc: 'Real estate portfolio platform for commercial plazas, residential developments, and leasing agencies tracking security deposits, rent defaults, and agreements.',
      image: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?q=80&w=600&auto=format&fit=crop',
      price: 'RS 16,500',
      features: [
        'Property Plots & Rental Units Directory',
        'Tenant Lease & Tenancy Agreements',
        'Automated Monthly Rent Invoicing',
        'Maintenance & Repair Work Orders',
        'Property Owner Monthly Payout Statements',
        'Security Deposit Escrow Tracking',
        'Lease Expiry & Renewal Reminders',
        'Utility Bill Sub-Metering Calculation',
        'Legal Eviction & Default Notices',
        'Property Listing & Portal Syndication'
      ]
    },
    {
      title: 'Construction Business',
      category: 'Business & Industrial',
      desc: 'General contractor and construction ERP managing project sites, bill of quantities (BOQ), subcontractor scopes, material delivery weighbills, and IPC billing.',
      image: 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?q=80&w=600&auto=format&fit=crop',
      price: 'RS 21,000',
      features: [
        'Project Sites & Work Locations Directory',
        'Bill of Quantities (BOQ) & Estimates',
        'Raw Material Requisitions (Cement/Steel)',
        'Subcontractor Contracts & Work Orders',
        'Daily Site Labor Attendance & Wage',
        'Milestone Progress Reports & Photos',
        'Heavy Equipment & Machinery Hours',
        'Site Safety & Environmental Compliance',
        'Client Progress Billing IPC Certificates',
        'Site Petty Cash Expense Vouchers'
      ]
    },
    {
      title: 'Manufacturing & Factory',
      category: 'Business & Industrial',
      desc: 'Industrial manufacturing execution system (MES) supporting multi-level bill of materials, workstation machine maintenance, scrap deduction, and production batch runs.',
      image: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=600&auto=format&fit=crop',
      price: 'RS 26,000',
      features: [
        'Multi-Level Bill of Materials (BOM)',
        'Production Work Orders & Batch Run',
        'Workstation Shop Floor Routing',
        'Raw Material Planning (MRP Engine)',
        'Quality Control (QC) Inspection Checklists',
        'Finished Goods Batch & Serial Tracking',
        'Machine Preventive Maintenance Log',
        'Production Scrap & Wastage Deduction',
        'Direct Labor Hour Timecard Costing',
        'Factory Shift Handover Log'
      ]
    },
    {
      title: 'Logistics & Transport',
      category: 'Business & Industrial',
      desc: 'Fleet transport and freight logistics suite with live waybill consignment booking, vehicle maintenance rosters, fuel expense logs, and cash on delivery reconciliation.',
      image: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?q=80&w=600&auto=format&fit=crop',
      price: 'RS 19,500',
      features: [
        'Shipment Consignments & Tracking',
        'Pickup Order Requests & Dispatch',
        'Live Courier Delivery GPS Tracking',
        'Fleet Trucks, Vans & Trailers Directory',
        'Driver Rosters & License Expiries',
        'Cash on Delivery (COD) Daily Reconciliation',
        'Vehicle Fuel & Highway Toll Expense',
        'Trip Loading Manifests & Waybills',
        'Proof of Delivery (POD) Signature / OTP',
        'Fleet Preventive Service Roster'
      ]
    },
    {
      title: 'Event Management',
      category: 'Services & Lifestyle',
      desc: 'Event and banquet management software for wedding halls, corporate conventions, catering services, sound/lighting subcontractors, and client payment milestones.',
      image: 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=600&auto=format&fit=crop',
      price: 'RS 14,500',
      features: [
        'Event Bookings & Wedding Calendar',
        'Venues & Marquees Capacity Directory',
        'Vendor, Decorator & Caterer Contracts',
        'Event Budgeting & Profit Calculation',
        'Stage, Sound & Lighting Work Orders',
        'Client Milestone Invoicing & Advance',
        'Guest Invitation & RSVP Tracker',
        'Decor, Floral & Theme Catalogs',
        'Event Day Run-Sheet Timelines',
        'Client Post-Event Feedback & Reviews'
      ]
    },
    {
      title: 'HR & Payroll Services',
      category: 'Business & Industrial',
      desc: 'Human capital management system handling multi-branch employee files, automated monthly payroll computation, leave management, and tax withholdings.',
      image: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?q=80&w=600&auto=format&fit=crop',
      price: 'RS 11,500',
      features: [
        'Employee Master Directory & Files',
        'Biometric Attendance Integration',
        'Monthly Salary Slips Generation',
        'Income Tax, EOBI & Provident Fund',
        'Leave Management & Annual Quotas',
        'Employee Expense Reimbursement Claims',
        'New Hire Onboarding & Offer Letters',
        'Annual Performance Appraisal Reviews',
        'Company Loan & Advance Deductions',
        'Final Settlement & Gratuity Clearance'
      ]
    },
    {
      title: 'Legal Firm / Law Office',
      category: 'Business & Industrial',
      desc: 'Chambers and law office suite organizing litigation case files, court hearing calendars (peshi), advocate billable time logs, power of attorneys, and retainer billing.',
      image: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=600&auto=format&fit=crop',
      price: 'RS 17,500',
      features: [
        'Client Legal Files & Case Dockets',
        'Court Hearing Dates (Peshi) Calendar',
        'Legal Documents & Pleadings Vault',
        'Advocate Hourly Timesheets & Billing',
        'Court Stamp & Legal Expense Vouchers',
        'Opposing Parties & Counsel Records',
        'Precedent & Case Research Notes',
        'Power of Attorney (Vakalatnama) Log',
        'Bar Council Compliance & Deadlines',
        'Client Retainer Ledger & Invoicing'
      ]
    },
    {
      title: 'NGO / Nonprofit Organization',
      category: 'Services & Lifestyle',
      desc: 'Charitable foundation and trust software tracking donor contributions, Zakat fund disbursements, relief goods inventory, and beneficiary verification.',
      image: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?q=80&w=600&auto=format&fit=crop',
      price: 'RS 7,500',
      features: [
        'Donors Master Directory & CRM',
        'Zakat, Sadqah & Donation Receipts',
        'Relief Aid & Ration Distribution Log',
        'Needy Beneficiary Verification Profiles',
        'Fundraising Campaigns & Public Appeals',
        'Volunteer Directory & Field Rosters',
        'Institutional Donor Grants Accounting',
        'Project Social Impact Reporting',
        'Audit-Ready Expense Vouchers',
        'Tax Exemption Certificate Generation'
      ]
    },
    {
      title: 'Home & Maintenance Services',
      category: 'Services & Lifestyle',
      desc: 'On-demand home maintenance service platform for plumbing, electrical, HVAC repair, and pest control technicians with job geolocation and ratings.',
      image: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=600&auto=format&fit=crop',
      price: 'RS 10,500',
      features: [
        'Service Request Dispatch Board',
        'Field Technicians & Plumbers Directory',
        'Spare Parts & Materials Consumed Log',
        'On-Site Job Completion Verification',
        'Mobile Field Invoicing & Receipts',
        'Customer Digital Rating & Signatures',
        'Annual Maintenance Contracts (AMC)',
        'Technician Commission & Split Payout',
        'Service Warranty Claim Tracking',
        'Customer Address GPS Geolocation'
      ]
    },
    {
      title: 'Cleaning Services',
      category: 'Services & Lifestyle',
      desc: 'Commercial facility management software tracking corporate janitorial shifts, deep-cleaning equipment, chemical consumables, and site inspection checklists.',
      image: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=600&auto=format&fit=crop',
      price: 'RS 9,000',
      features: [
        'Contracted Cleaning Sites Directory',
        'Janitorial Day & Night Shift Rosters',
        'Cleaning Chemicals & Supplies Inventory',
        'Facility Cleanliness Inspection Checklists',
        'Commercial Contract Invoicing System',
        'Deep Cleaning Equipment & Vacuum Tracker',
        'Health & Safety Compliance (HSE) Logs',
        'Client Supervisor Digital Sign-offs',
        'Cleaner Biometric Attendance & Hours',
        'Recurring Cleaning Frequency Schedules'
      ]
    },
    {
      title: 'Media & Marketing Agency',
      category: 'Business & Industrial',
      desc: 'Digital advertising and creative agency management suite tracking multi-client social campaigns, graphic deliverables, ad budgets, and retainers.',
      image: 'https://images.unsplash.com/photo-1542744094-3a31f272c490?q=80&w=600&auto=format&fit=crop',
      price: 'RS 18,500',
      features: [
        'Client Brand Accounts Directory',
        'Digital Ad Campaign ROI Tracking',
        'Creative Deliverables & Video Kanban',
        'Client Ad Spend Budget Allocation',
        'Social Media Editorial Calendar',
        'Client Monthly Retainer Invoicing',
        'Influencer Collaboration & Deals CRM',
        'High-Res Media Asset Storage Vault',
        'Brand Guidelines & Logo Repository',
        'Client Proof Approval Workflows'
      ]
    }
  ];

  formatProductPrice(priceStr: string): string {
    return this.loc.convertStringPrice(priceStr);
  }

  getProductLaunchStatus(p: StoreProduct): 'live' | 'coming_soon' | 'hidden' {
    const slug = this.getBusinessTypeSlug(p);
    return this.launchStatusMap[slug] || (slug === 'school_college' ? 'live' : 'coming_soon');
  }

  get visibleCatalogProducts(): StoreProduct[] {
    return this.products
      .filter(p => this.getProductLaunchStatus(p) !== 'hidden')
      .sort((a, b) => {
        const aLive = this.getProductLaunchStatus(a) === 'live' ? 0 : 1;
        const bLive = this.getProductLaunchStatus(b) === 'live' ? 0 : 1;
        return aLive - bLive;
      });
  }

  getCategoryCount(category: StoreCategory): number {
    const visible = this.visibleCatalogProducts;
    if (category === 'All') return visible.length;
    return visible.filter(p => p.category === category).length;
  }

  get filteredProducts(): StoreProduct[] {
    const query = this.searchText.trim().toLowerCase();
    return this.visibleCatalogProducts.filter(p => {
      const matchesCategory = this.selectedCategory === 'All' || p.category === this.selectedCategory;
      if (!matchesCategory) return false;
      if (!query) return true;
      return (
        p.title.toLowerCase().includes(query) ||
        p.desc.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query) ||
        p.features.some(f => f.toLowerCase().includes(query))
      );
    });
  }

  get displayProducts(): StoreProduct[] {
    const start = (this.currentPage - 1) * this.itemsPerPage;
    return this.filteredProducts.slice(start, start + this.itemsPerPage);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredProducts.length / this.itemsPerPage));
  }

  setCategory(category: StoreCategory) {
    this.selectedCategory = category;
    this.currentPage = 1;
    this.cdr.detectChanges();
  }

  onSearchInput(event: Event) {
    const input = event.target as HTMLInputElement | null;
    this.searchText = input?.value ?? '';
    this.currentPage = 1;
    this.cdr.detectChanges();
  }

  clearSearch() {
    this.searchText = '';
    this.currentPage = 1;
    this.cdr.detectChanges();
  }

  resetFilters() {
    this.selectedCategory = 'All';
    this.searchText = '';
    this.currentPage = 1;
    this.cdr.detectChanges();
  }

  nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.cdr.detectChanges();
    }
  }

  prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.cdr.detectChanges();
    }
  }

  checkoutProduct: StoreProduct | null = null;
  checkoutSuccessData: CheckoutTransaction | null = null;
  isSubmittingCheckout = false;
  validationError = '';
  copiedIban = false;
  billingCycle: 'monthly' | 'yearly' = 'monthly';
  gatewayId: 'stripe' | 'jazzcash' | 'easypaisa' | 'bank_transfer' = 'stripe';
  paymentMethod = 'Stripe Hosted Checkout (Cards / Apple Pay)';

  appliedCouponCode = '';
  appliedCouponDiscount = 0;
  isApplyingCoupon = false;
  couponFeedback = '';
  couponError = '';

  checkoutForm = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true }),
    phone: new FormControl('', { nonNullable: true }),
    walletNumber: new FormControl('', { nonNullable: true }),
    slipRef: new FormControl('', { nonNullable: true }),
    couponCode: new FormControl('', { nonNullable: true })
  });

  getBusinessTypeSlug(p: StoreProduct): string {
    return this.businessTypeMap[p.title] || 'retail_store';
  }

  private findProductBySuiteOrTitle(key: string): StoreProduct | undefined {
    const lower = key.toLowerCase();
    const direct = this.products.find(
      p => p.title.toLowerCase() === lower || this.getBusinessTypeSlug(p).toLowerCase() === lower
    );
    if (direct) return direct;

    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('scs_pending_checkout');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.title) {
            return this.products.find(p => p.title === parsed.title);
          }
        }
      } catch {}
    }
    return undefined;
  }

  private getAuthenticatedUser(): any | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const token = localStorage.getItem('scs_auth_session');
      const rawUser = localStorage.getItem('user_data');
      if (!token || !rawUser) return null;
      const user = JSON.parse(rawUser);
      if (user && user.email && user.role) return user;
    } catch {}
    return null;
  }

  isUserAuthenticated(): boolean {
    return Boolean(this.getAuthenticatedUser());
  }

  isSchoolProduct(p: StoreProduct | null): boolean {
    return Boolean(p && this.getBusinessTypeSlug(p) === 'school_college');
  }

  getProductModuleCount(p: StoreProduct): number {
    return this.isSchoolProduct(p) ? this.schoolTotalModulesCount : p.features.length;
  }

  setSchoolBillingCycle(cycle: 'monthly' | 'yearly') {
    this.schoolPreviewBilling = cycle;
    this.cdr.detectChanges();
  }

  selectSchoolPlan(planId: 'starter' | 'pro' | 'enterprise') {
    this.selectedSchoolPlanId = planId;
    this.cdr.detectChanges();
  }

  getSchoolPlanTier(planId: string): SchoolPlanTier | undefined {
    return this.schoolPlanTiers.find((t) => t.id === planId);
  }

  getSchoolPlanPriceNumeric(tier: SchoolPlanTier | undefined): number {
    if (!tier || tier.id === 'custom') return 0;
    return this.schoolPreviewBilling === 'yearly' ? tier.yearlyPrice : tier.monthlyPrice;
  }

  getSchoolPlanPriceFormatted(tier: SchoolPlanTier | undefined): string {
    const amount = this.getSchoolPlanPriceNumeric(tier);
    return this.formatProductPrice(`RS ${amount}`);
  }

  getSchoolPlanAnnualPercent(tier: SchoolPlanTier): number {
    if (!tier.monthlyPrice || !tier.yearlyPrice) return 0;
    const full = tier.monthlyPrice * 12;
    if (tier.yearlyPrice >= full) return 0;
    return Math.round(((full - tier.yearlyPrice) / full) * 100);
  }

  isSchoolModuleInTier(moduleId: string, tierId: 'starter' | 'pro' | 'enterprise'): boolean {
    const tier = this.getSchoolPlanTier(tierId);
    return Boolean(tier && tier.moduleIds.includes(moduleId));
  }

  requestCustomSchoolQuote() {
    this.selectedProduct = null;
    this.checkoutBannerTone = 'info';
    this.checkoutBannerMessage =
      'Need a Custom Pick & Mix School ERP bundle? Send us your required modules below and our team will provision your custom package in SaaS Control.';
    this.cdr.detectChanges();
    if (typeof document !== 'undefined') {
      document.getElementById('contact-support-section')?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  getCheckoutPlanButtonPrice(planId: 'starter' | 'pro' | 'enterprise'): string {
    const tier = this.getSchoolPlanTier(planId);
    if (!tier) return this.formatProductPrice('RS 0');
    const num = this.billingCycle === 'yearly'
      ? (tier.yearlyPrice > 0 ? tier.yearlyPrice : Math.round(tier.monthlyPrice * 12 * 0.8))
      : tier.monthlyPrice;
    return this.formatProductPrice(`RS ${num}`);
  }

  openModal(p: StoreProduct) {
    this.selectedProduct = p;
    if (this.isSchoolProduct(p)) {
      this.schoolPreviewBilling = 'monthly';
      if (!this.selectedSchoolPlanId) this.selectedSchoolPlanId = 'pro';
      void this.loadSchoolPlanMatrix();
    }
    this.cdr.detectChanges();
  }

  closeModal() {
    this.selectedProduct = null;
    this.cdr.detectChanges();
  }

  closeAuthGate() {
    this.authGateProduct = null;
    this.cdr.detectChanges();
  }

  proceedToRegister() {
    if (!this.authGateProduct) return;
    const p = this.authGateProduct;
    const suiteSlug = this.getBusinessTypeSlug(p);
    const planId = this.authGatePlanId || (this.isSchoolProduct(p) ? 'starter' : '');
    const billingCycle = this.authGateBillingCycle || 'monthly';
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        'scs_pending_checkout',
        JSON.stringify({
          title: p.title,
          businessType: suiteSlug,
          planId: planId || undefined,
          billingCycle,
          timestamp: Date.now()
        })
      );
    }
    this.authGateProduct = null;
    this.cdr.detectChanges();
    const queryParams: Record<string, string> = {
      suite: suiteSlug,
      plan: p.title,
      billingCycle,
      redirect: 'checkout'
    };
    if (planId) queryParams['planId'] = planId;
    void this.router.navigate(['/register'], { queryParams });
  }

  proceedToLogin() {
    if (!this.authGateProduct) return;
    const p = this.authGateProduct;
    const suiteSlug = this.getBusinessTypeSlug(p);
    const planId = this.authGatePlanId || (this.isSchoolProduct(p) ? 'starter' : '');
    const billingCycle = this.authGateBillingCycle || 'monthly';
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        'scs_pending_checkout',
        JSON.stringify({
          title: p.title,
          businessType: suiteSlug,
          planId: planId || undefined,
          billingCycle,
          timestamp: Date.now()
        })
      );
    }
    this.authGateProduct = null;
    this.cdr.detectChanges();
    const queryParams: Record<string, string> = {
      redirect: 'checkout',
      suite: suiteSlug,
      plan: p.title,
      billingCycle
    };
    if (planId) queryParams['planId'] = planId;
    void this.router.navigate(['/login'], { queryParams });
  }

  goToDashboard() {
    this.closeCheckout();
    void this.router.navigateByUrl('/dashboard');
  }

  requestEarlyAccess(p: StoreProduct, event?: Event) {
    if (event) event.stopPropagation();
    this.selectedProduct = null;
    this.checkoutBannerTone = 'info';
    this.checkoutBannerMessage = `${p.title} is currently in Coming Soon mode. Use the Support Desk below to request early access or custom onboarding.`;
    this.cdr.detectChanges();
    if (typeof document !== 'undefined') {
      document.getElementById('contact-support-section')?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  openCheckout(
    p: StoreProduct,
    event?: Event,
    preferredPlanId?: 'starter' | 'pro' | 'enterprise',
    preferredCycle?: 'monthly' | 'yearly'
  ) {
    if (event) event.stopPropagation();
    if (this.getProductLaunchStatus(p) !== 'live') {
      this.requestEarlyAccess(p);
      return;
    }
    this.selectedProduct = null;

    const suiteSlug = this.getBusinessTypeSlug(p);
    const effectivePlanId: '' | 'starter' | 'pro' | 'enterprise' =
      preferredPlanId || (this.isSchoolProduct(p) ? 'starter' : '');
    const effectiveCycle: 'monthly' | 'yearly' = preferredCycle || 'monthly';

    const authUser = this.getAuthenticatedUser();
    if (!authUser) {
      this.authGateProduct = p;
      this.authGatePlanId = effectivePlanId;
      this.authGateBillingCycle = effectiveCycle;
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(
            'scs_pending_checkout',
            JSON.stringify({
              title: p.title,
              businessType: suiteSlug,
              planId: effectivePlanId || undefined,
              billingCycle: effectiveCycle,
              timestamp: Date.now()
            })
          );
        } catch {}
      }
      this.cdr.detectChanges();
      return;
    }

    this.authGateProduct = null;
    this.authGatePlanId = '';
    this.checkoutProduct = p;
    this.checkoutSuccessData = null;
    this.validationError = '';
    this.checkoutPlanId = this.isSchoolProduct(p) ? (preferredPlanId || 'starter') : '';
    this.billingCycle = preferredCycle || 'monthly';
    this.gatewayId = 'stripe';
    this.paymentMethod = 'Stripe Hosted Checkout (Cards / Apple Pay)';
    this.appliedCouponCode = '';
    this.appliedCouponDiscount = 0;
    this.couponFeedback = '';
    this.couponError = '';
    this.checkoutForm.patchValue({ couponCode: '' });
    if (this.isSchoolProduct(p)) {
      void this.loadSchoolPlanMatrix();
    }
    void this.loadGatewayStatuses();

    if (typeof localStorage !== 'undefined') {
      const savedName =
        authUser.full_name ||
        localStorage.getItem('scs_user_name') ||
        localStorage.getItem('scs_full_name') ||
        '';
      const savedEmail =
        authUser.email ||
        localStorage.getItem('scs_user_email') ||
        localStorage.getItem('scs_email') ||
        '';
      const savedPhone = authUser.phone || localStorage.getItem('scs_user_phone') || '';
      this.checkoutForm.patchValue({
        name: this.checkoutForm.controls.name.value || savedName,
        email: this.checkoutForm.controls.email.value || savedEmail,
        phone: this.checkoutForm.controls.phone.value || savedPhone
      });
    }
    this.cdr.detectChanges();
  }

  closeCheckout() {
    this.checkoutProduct = null;
    this.checkoutSuccessData = null;
    this.validationError = '';
    this.isSubmittingCheckout = false;
    this.appliedCouponCode = '';
    this.appliedCouponDiscount = 0;
    this.couponFeedback = '';
    this.couponError = '';
    this.checkoutForm.patchValue({
      slipRef: '',
      couponCode: ''
    });
    this.cdr.detectChanges();
  }

  setBillingCycle(cycle: 'monthly' | 'yearly') {
    this.billingCycle = cycle;
    if (this.appliedCouponCode) {
      void this.applyCoupon();
      return;
    }
    this.cdr.detectChanges();
  }

  setGateway(id: 'stripe' | 'jazzcash' | 'easypaisa' | 'bank_transfer', name: string) {
    this.gatewayId = id;
    this.paymentMethod = name;
    this.validationError = '';
    this.cdr.detectChanges();
  }

  isGatewayConfigured(id: string): boolean {
    const entry = this.gatewayStatuses[id];
    return entry ? Boolean(entry.configured) : true;
  }

  copyIban() {
    const iban = 'PK42MEZN0001090123456789';
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(iban).then(() => {
        this.copiedIban = true;
        this.cdr.detectChanges();
        setTimeout(() => {
          this.copiedIban = false;
          this.cdr.detectChanges();
        }, 3000);
      });
    }
  }

  setCheckoutSchoolPlan(planId: 'starter' | 'pro' | 'enterprise') {
    this.checkoutPlanId = planId;
    if (this.appliedCouponCode) {
      void this.applyCoupon();
      return;
    }
    this.cdr.detectChanges();
  }

  getCheckoutPlanLabel(): string {
    if (!this.checkoutProduct || !this.isSchoolProduct(this.checkoutProduct)) return '';
    const tier = this.getSchoolPlanTier(this.checkoutPlanId || 'starter');
    return tier ? `${tier.name} (${tier.moduleCount} Modules)` : 'Starter Plan';
  }

  getBaseAmountNumeric(): number {
    if (!this.checkoutProduct) return 0;
    if (this.isSchoolProduct(this.checkoutProduct)) {
      const tier = this.getSchoolPlanTier(this.checkoutPlanId || 'starter');
      if (tier && tier.monthlyPrice > 0) {
        return this.billingCycle === 'yearly'
          ? (tier.yearlyPrice > 0 ? tier.yearlyPrice : Math.round(tier.monthlyPrice * 12 * 0.8))
          : tier.monthlyPrice;
      }
    }
    const basePriceNum = parseInt(this.checkoutProduct.price.replace(/[^0-9]/g, ''), 10) || 12000;
    if (this.billingCycle === 'yearly') {
      return Math.round(basePriceNum * 12 * 0.8);
    }
    return basePriceNum;
  }

  getCalculatedAmount(): string {
    if (!this.checkoutProduct) return this.loc.formatPrice(0, 'PKR');
    const finalNum = Math.max(0, this.getBaseAmountNumeric() - this.appliedCouponDiscount);
    return this.loc.formatPrice(finalNum, 'PKR');
  }

  getFormattedDiscount(): string {
    return this.loc.formatPrice(this.appliedCouponDiscount, 'PKR');
  }

  async applyCoupon() {
    if (!this.checkoutProduct || this.isApplyingCoupon) return;
    const code = (this.checkoutForm.controls.couponCode.value || this.appliedCouponCode).trim().toUpperCase();
    if (!code) {
      this.couponError = 'Please enter a promo code.';
      this.couponFeedback = '';
      this.cdr.detectChanges();
      return;
    }
    this.isApplyingCoupon = true;
    this.couponError = '';
    this.couponFeedback = '';
    this.cdr.detectChanges();

    try {
      const authUser = this.getAuthenticatedUser();
      const authToken = typeof localStorage !== 'undefined' ? localStorage.getItem('scs_auth_session') : '';
      const tenantId =
        authUser?.tenant_id ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('scs_tenant_id') : '') ||
        '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          code,
          amount: this.getBaseAmountNumeric(),
          businessType: this.getBusinessTypeSlug(this.checkoutProduct),
          tenantId
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.valid) {
        this.appliedCouponCode = '';
        this.appliedCouponDiscount = 0;
        this.couponError = data?.message || 'Promo code is invalid or expired.';
        return;
      }
      this.appliedCouponCode = String(data.coupon?.code || code);
      this.appliedCouponDiscount = Number(data.discountAmount ?? data.discount ?? 0);
      this.couponFeedback = `Code ${this.appliedCouponCode} applied (-${this.getFormattedDiscount()})`;
    } catch {
      this.couponError = 'Unable to verify promo code right now.';
    } finally {
      this.isApplyingCoupon = false;
      this.cdr.detectChanges();
    }
  }

  clearAppliedCoupon() {
    this.appliedCouponCode = '';
    this.appliedCouponDiscount = 0;
    this.couponFeedback = '';
    this.couponError = '';
    this.checkoutForm.patchValue({ couponCode: '' });
    this.cdr.detectChanges();
  }

  private validateCheckout(): string | null {
    const name = this.checkoutForm.controls.name.value.trim();
    const email = this.checkoutForm.controls.email.value.trim();

    if (!name || name.length < 2) {
      return 'Please enter your Full Name to register the license.';
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return 'Please enter a valid Email Address (e.g. name@company.com).';
    }

    if (this.gatewayId === 'jazzcash' || this.gatewayId === 'easypaisa') {
      const walletDigits = this.checkoutForm.controls.walletNumber.value.replace(/[\s\-()]/g, '');
      if (!/^\+?\d{10,15}$/.test(walletDigits)) {
        return 'Please enter a valid Mobile Wallet account number (e.g. 03001234567).';
      }
    } else if (this.gatewayId === 'bank_transfer') {
      const slipRef = this.checkoutForm.controls.slipRef.value.trim();
      if (slipRef.length < 4) {
        return 'Please enter your Bank Transaction ID or Deposit Slip Reference.';
      }
    }

    return null;
  }

  private submitSafeRedirectForm(redirectForm: { actionUrl: string; method?: string; fields?: Record<string, string> }): boolean {
    if (typeof document === 'undefined') return false;
    try {
      const parsed = new URL(redirectForm.actionUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return false;
      }
      const form = document.createElement('form');
      form.method = String(redirectForm.method || 'POST').toUpperCase();
      form.action = parsed.toString();
      form.style.display = 'none';
      const fields = redirectForm.fields || {};
      for (const [key, val] of Object.entries(fields)) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = key;
        input.value = String(val ?? '');
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
      return true;
    } catch {
      return false;
    }
  }

  async processCustomerPayment() {
    if (!this.checkoutProduct || this.isSubmittingCheckout) return;

    const error = this.validateCheckout();
    if (error) {
      this.validationError = error;
      this.cdr.detectChanges();
      return;
    }

    this.validationError = '';
    this.isSubmittingCheckout = true;
    this.cdr.detectChanges();

    const name = this.checkoutForm.controls.name.value.trim();
    const email = this.checkoutForm.controls.email.value.trim();
    const whatsappPhone = this.checkoutForm.controls.phone.value.trim();
    const walletPhone = this.checkoutForm.controls.walletNumber.value.trim();
    const isMobileWallet = this.gatewayId === 'jazzcash' || this.gatewayId === 'easypaisa';
    const effectivePhone = whatsappPhone || (isMobileWallet ? walletPhone : '');
    const amountVal = this.getCalculatedAmount();

    const authUser = this.getAuthenticatedUser();
    const authToken = typeof localStorage !== 'undefined' ? localStorage.getItem('scs_auth_session') : '';
    const tenantId =
      authUser?.tenant_id ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('scs_tenant_id') : '') ||
      '';
    const businessTypeSlug = this.getBusinessTypeSlug(this.checkoutProduct);

    const payload = {
      customerName: name,
      customerEmail: email,
      customerPhone: effectivePhone || 'N/A',
      softwareTitle: this.checkoutProduct.title,
      billingCycle: this.billingCycle,
      gatewayId: this.gatewayId,
      paymentMethod: this.paymentMethod,
      amount: amountVal,
      slipReference: this.gatewayId === 'bank_transfer' ? this.checkoutForm.controls.slipRef.value.trim() : '',
      tenantId,
      businessType: businessTypeSlug,
      planId: this.checkoutPlanId || '',
      couponCode: this.appliedCouponCode || ''
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/public/checkout', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok || !data?.ok || !data?.transaction) {
        this.validationError =
          data?.message || 'Payment gateway could not initialize checkout. Please verify your details and try again.';
        return;
      }

      if (data.checkoutUrl && typeof window !== 'undefined') {
        try {
          const targetUrl = new URL(String(data.checkoutUrl));
          if (targetUrl.protocol === 'https:' || targetUrl.protocol === 'http:') {
            window.location.assign(targetUrl.toString());
            return;
          }
        } catch {}
      }

      if (data.redirectForm && this.submitSafeRedirectForm(data.redirectForm)) {
        return;
      }

      this.checkoutSuccessData = {
        ...data.transaction,
        hasPhone: Boolean(effectivePhone),
        notificationsDispatched: Array.isArray(data.notificationsDispatched)
          ? data.notificationsDispatched
          : []
      };

      if (data.transaction.status === 'PAID' && data.tenantActivated && authUser && typeof localStorage !== 'undefined') {
        const updatedUser = {
          ...authUser,
          status: 'ACTIVE',
          business_type: businessTypeSlug
        };
        localStorage.setItem('user_data', JSON.stringify(updatedUser));
      }

      this.checkoutForm.patchValue({ slipRef: '' });
    } catch {
      this.validationError = 'Unable to reach checkout server right now. Please check your connection and try again.';
    } finally {
      this.isSubmittingCheckout = false;
      this.cdr.detectChanges();
    }
  }

  onImageError(event: Event) {
    const target = event.target as HTMLImageElement | null;
    if (!target || target.dataset['fallbackApplied']) return;
    target.dataset['fallbackApplied'] = 'true';
    target.src = NEUTRAL_FALLBACK_IMAGE;
  }
}