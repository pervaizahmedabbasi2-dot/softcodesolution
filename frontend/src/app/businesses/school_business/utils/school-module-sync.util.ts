export interface CanonicalSchoolModuleMeta {
  id: string;
  name: string;
  category: 'school';
  price_monthly: number;
  price_yearly: number;
  route: string;
  icon: string;
  sort_order: number;
}

export const SCHOOL_CANONICAL_CATALOG_MODULES: CanonicalSchoolModuleMeta[] = [
  { id: 'school_management', name: 'Campus Core & 6 Role Portals', category: 'school', price_monthly: 1500, price_yearly: 14400, route: 'school-hub', icon: 'graduation-cap', sort_order: 1 },
  { id: 'students', name: 'Students Directory & Roll Lifecycle', category: 'school', price_monthly: 600, price_yearly: 5760, route: 'school-hub:students', icon: 'users', sort_order: 2 },
  { id: 'school_admissions', name: 'Online & Walk-In Admissions', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:admissions', icon: 'user-plus', sort_order: 3 },
  { id: 'teachers', name: 'Teachers, Workload & Allocation', category: 'school', price_monthly: 600, price_yearly: 5760, route: 'school-hub:teachers', icon: 'user-check', sort_order: 4 },
  { id: 'classes_sections', name: 'Classes, Wings & Sections (Nursery-10)', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:classes', icon: 'layers', sort_order: 5 },
  { id: 'attendance', name: 'Daily Attendance & Late Policy', category: 'school', price_monthly: 600, price_yearly: 5760, route: 'school-hub:attendance', icon: 'check-square', sort_order: 6 },
  { id: 'fees', name: 'Fee Structures, Concessions & Vouchers', category: 'school', price_monthly: 700, price_yearly: 6720, route: 'school-hub:fees', icon: 'credit-card', sort_order: 7 },
  { id: 'school_invoices_expenses', name: 'Fee Invoices, Receipts & Campus Expenses', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:invoices', icon: 'receipt', sort_order: 8 },
  { id: 'school_reports', name: 'Campus Finance & Academic Reports', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:reports', icon: 'bar-chart-2', sort_order: 9 },
  { id: 'school_biometric_face_ai', name: 'AI Face (0-Delay & 30m Lock) + Finger Gate', category: 'school', price_monthly: 1800, price_yearly: 17280, route: 'school-hub:biometric-attendance', icon: 'scan', sort_order: 10 },
  { id: 'school_qr_scanner', name: 'QR Gate & Hall Pass Scanner', category: 'school', price_monthly: 700, price_yearly: 6720, route: 'school-hub:qr-scanner', icon: 'qr-code', sort_order: 11 },
  { id: 'school_live_classes', name: 'Live WebRTC Classroom Studio', category: 'school', price_monthly: 1400, price_yearly: 13440, route: 'school-hub:live-classes', icon: 'video', sort_order: 12 },
  { id: 'timetable', name: 'Timetable & Teacher Substitutions', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:timetable', icon: 'calendar', sort_order: 13 },
  { id: 'school_lesson_plans', name: 'Lesson Plans & Syllabus Mapping', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:lesson-plans', icon: 'book-open', sort_order: 14 },
  { id: 'school_homework', name: 'Homework, Assignments & Study Vault', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:homework', icon: 'clipboard-list', sort_order: 15 },
  { id: 'exams_results', name: 'Exams, Marks Entry & Moderation', category: 'school', price_monthly: 800, price_yearly: 7680, route: 'school-hub:exams', icon: 'award', sort_order: 16 },
  { id: 'school_certificates', name: 'Certificates Hub (DMC, SLC, Character)', category: 'school', price_monthly: 700, price_yearly: 6720, route: 'school-hub:certificates', icon: 'file-check', sort_order: 17 },
  { id: 'parents_portal', name: 'Parent, Student & Teacher Hub + Chat', category: 'school', price_monthly: 700, price_yearly: 6720, route: 'school-hub:portals', icon: 'message-square', sort_order: 18 },
  { id: 'library', name: 'Library Catalog & Book Circulation', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:library', icon: 'book', sort_order: 19 },
  { id: 'school_payment_gateway', name: '1Bill, JazzCash, Easypaisa & Raast Gateways', category: 'school', price_monthly: 1200, price_yearly: 11520, route: 'school-hub:payment-gateway', icon: 'wallet', sort_order: 20 },
  { id: 'school_print_studio', name: 'Print Studio (80mm Thermal + A4 Challans & IDs)', category: 'school', price_monthly: 900, price_yearly: 8640, route: 'school-hub:print-studio', icon: 'printer', sort_order: 21 },
  { id: 'school_staff_payroll', name: 'Faculty & Staff Payroll HRMS', category: 'school', price_monthly: 900, price_yearly: 8640, route: 'school-hub:payroll', icon: 'briefcase', sort_order: 22 },
  { id: 'school_transport', name: 'Transport Fleet, Routes & Stops', category: 'school', price_monthly: 800, price_yearly: 7680, route: 'school-hub:transport', icon: 'bus', sort_order: 23 },
  { id: 'school_hostel', name: 'Hostel Rooms, Boarding & Mess', category: 'school', price_monthly: 800, price_yearly: 7680, route: 'school-hub:hostel', icon: 'home', sort_order: 24 },
  { id: 'school_visitors_assets', name: 'Visitor Gate Passes & Campus Assets', category: 'school', price_monthly: 600, price_yearly: 5760, route: 'school-hub:visitors', icon: 'shield', sort_order: 25 },
  { id: 'school_feed_events', name: 'School Notices, Feed & Events Calendar', category: 'school', price_monthly: 500, price_yearly: 4800, route: 'school-hub:feed', icon: 'bell', sort_order: 26 },
  { id: 'school_alumni', name: 'Alumni Directory & Past Records', category: 'school', price_monthly: 400, price_yearly: 3840, route: 'school-hub:alumni', icon: 'graduation-cap', sort_order: 27 },
  { id: 'school_audit_compliance', name: 'Audit Trail, Inspections & Safeguarding', category: 'school', price_monthly: 900, price_yearly: 8640, route: 'school-hub:audit', icon: 'shield-check', sort_order: 28 }
];

export const SCHOOL_CANONICAL_NAME_MAP: Record<string, string> = SCHOOL_CANONICAL_CATALOG_MODULES.reduce(
  (acc, item) => {
    acc[item.id] = item.name;
    return acc;
  },
  {} as Record<string, string>
);

export const SCHOOL_TAB_TO_CATALOG_IDS: Record<string, string[]> = {
  overview: ['school_management'],
  settings: ['school_management'],
  password_change: ['school_management'],
  logout: ['school_management'],
  directives: ['school_management'],
  principal: ['school_management'],
  'principal-portal': ['school_management'],
  accountant: ['school_management'],
  'accountant-portal': ['school_management'],
  'teacher-portal': ['school_management'],
  'student-portal': ['school_management'],
  'parent-portal': ['school_management'],
  live_classes: ['school_live_classes'],
  feed: ['school_feed_events'],
  events: ['school_feed_events'],
  notices: ['school_feed_events'],
  students: ['students'],
  parents: ['students'],
  promotion: ['students'],
  session_report: ['students'],
  master_registries: ['students'],
  result_cards: ['school_certificates'],
  all_certificates: ['school_certificates'],
  issue_slc: ['school_certificates'],
  teachers: ['teachers'],
  all_staff: ['teachers'],
  principals: ['teachers'],
  accountants: ['teachers'],
  support_staff: ['teachers'],
  admissions: ['school_admissions'],
  new_admission: ['school_admissions'],
  stage_wise: ['classes_sections'],
  subjects: ['classes_sections'],
  class_subject_map: ['classes_sections'],
  attendance: ['attendance'],
  attendance_report: ['attendance'],
  finance: ['fees'],
  fee_structure: ['fees'],
  financial_monitoring: ['fees'],
  quick_fee: ['fees'],
  whatsapp_reminder: ['fees'],
  fee_deletion_log: ['fees'],
  fee_reconciliation: ['fees'],
  invoices: ['school_invoices_expenses'],
  expenses: ['school_invoices_expenses'],
  payment_gateway: ['school_payment_gateway'],
  reports: ['school_reports'],
  all_reports: ['school_reports'],
  exams: ['exams_results'],
  marks_entry: ['exams_results'],
  class_result: ['exams_results'],
  exam_schedule: ['exams_results'],
  timetable: ['timetable'],
  lesson_plans: ['school_lesson_plans'],
  library: ['library'],
  transport: ['school_transport'],
  hostel: ['school_hostel'],
  alumni: ['school_alumni'],
  visitors: ['school_visitors_assets'],
  assets: ['school_visitors_assets'],
  portals: ['parents_portal'],
  audit: ['school_audit_compliance'],
  scan_integrity: ['school_audit_compliance'],
  appraisals: ['school_audit_compliance'],
  print_studio: ['school_print_studio'],
  qr_scanner: ['school_qr_scanner'],
  homework: ['school_homework'],
  biometric: ['school_biometric_face_ai'],
  payroll: ['school_staff_payroll'],
  salary_management: ['school_staff_payroll'],
  salary_report: ['school_staff_payroll'],
  // Principal sub-tabs mapped to their canonical catalog modules
  'principal-overview': ['school_management'],
  'principal-master_registries': ['school_management'],
  'principal-directives': ['school_management'],
  'principal-biometric_attendance': ['school_biometric_face_ai'],
  'principal-qr_scanner': ['school_qr_scanner'],
  'principal-live_classes': ['school_live_classes'],
  'principal-stage_wise': ['classes_sections'],
  'principal-academic_reports': ['school_reports'],
  'principal-admissions_review': ['school_admissions'],
  'principal-student_certificates': ['school_certificates'],
  'principal-all_certificates': ['school_certificates'],
  'principal-ptm_interventions': ['parents_portal'],
  'principal-timetable': ['timetable'],
  'principal-substitutions': ['timetable'],
  'principal-supervision': ['school_lesson_plans'],
  'principal-syllabus': ['school_lesson_plans'],
  'principal-library': ['library'],
  'principal-exam_moderation': ['exams_results'],
  'principal-faculty_tasks': ['teachers'],
  'principal-teacher_leaves': ['teachers'],
  'principal-appraisals': ['school_audit_compliance'],
  'principal-fee_oversight': ['fees'],
  'principal-discipline': ['school_audit_compliance'],
  'principal-safeguarding': ['school_audit_compliance'],
  'principal-inspections': ['school_audit_compliance'],
  'principal-parent_complaints': ['parents_portal'],
  'principal-facilities_transport': ['school_transport'],
  // Teacher sub-tabs mapped to canonical catalog modules
  'teacher-overview': ['school_management'],
  'teacher-schedule': ['timetable'],
  'teacher-live_classes': ['school_live_classes'],
  'teacher-feed': ['school_feed_events'],
  'teacher-events': ['school_feed_events'],
  'teacher-attendance': ['attendance'],
  'teacher-marks': ['exams_results'],
  'teacher-homework': ['school_homework'],
  'teacher-students': ['students'],
  'teacher-lessons': ['school_lesson_plans'],
  'teacher-duties': ['teachers'],
  'teacher-library': ['library'],
  'teacher-qr_scanner': ['school_qr_scanner'],
  'teacher-communication': ['parents_portal'],
  // Student sub-tabs mapped to canonical catalog modules
  'student-overview': ['school_management'],
  'student-id_card': ['students'],
  'student-live_classes': ['school_live_classes'],
  'student-feed': ['school_feed_events'],
  'student-events': ['school_feed_events'],
  'student-academics': ['exams_results'],
  'student-attendance': ['attendance'],
  'student-fee': ['fees'],
  'student-timetable': ['timetable'],
  'student-routine': ['timetable'],
  'student-homework': ['school_homework'],
  'student-library': ['library'],
  // Parent sub-tabs mapped to canonical catalog modules
  'parent-overview': ['school_management'],
  'parent-rfid_log': ['attendance'],
  'parent-attendance': ['attendance'],
  'parent-leave': ['attendance'],
  'parent-live_classes': ['school_live_classes'],
  'parent-feed': ['school_feed_events'],
  'parent-events': ['school_feed_events'],
  'parent-academics': ['exams_results'],
  'parent-fee': ['fees'],
  'parent-communication': ['parents_portal'],
  'parent-library': ['library'],
  // Accountant sub-tabs mapped to canonical catalog modules
  'accountant-overview': ['school_management'],
  'accountant-challans': ['fees'],
  'accountant-collect': ['fees'],
  'accountant-defaulters': ['fees'],
  'accountant-daily_closing': ['fees'],
  'accountant-live_classes': ['school_live_classes'],
  'accountant-qr_scanner': ['school_qr_scanner'],
};

// Direct 1-to-1 tab -> canonical catalog module ID (so any rename in Catalog updates the exact tab name)
export const SCHOOL_DIRECT_TAB_CATALOG_ID: Record<string, string> = {
  students: 'students',
  admissions: 'school_admissions',
  teachers: 'teachers',
  stage_wise: 'classes_sections',
  attendance: 'attendance',
  finance: 'fees',
  reports: 'school_reports',
  qr_scanner: 'school_qr_scanner',
  live_classes: 'school_live_classes',
  timetable: 'timetable',
  lesson_plans: 'school_lesson_plans',
  exams: 'exams_results',
  result_cards: 'school_certificates',
  all_certificates: 'school_certificates',
  portals: 'parents_portal',
  library: 'library',
  payment_gateway: 'school_payment_gateway',
  print_studio: 'school_print_studio',
  transport: 'school_transport',
  hostel: 'school_hostel',
  alumni: 'school_alumni',
  audit: 'school_audit_compliance',
  'principal-biometric_attendance': 'school_biometric_face_ai',
  'principal-qr_scanner': 'school_qr_scanner',
  'principal-live_classes': 'school_live_classes',
  'principal-stage_wise': 'classes_sections',
  'principal-library': 'library',
  'principal-facilities_transport': 'school_transport'
};

export interface RuntimeCatalogModuleState {
  id: string;
  name?: string;
  category?: string;
  enabled?: boolean;
  status?: string;
  route?: string;
  icon?: string;
  sort_order?: number;
}

const KNOWN_CATALOG_IDS = new Set(SCHOOL_CANONICAL_CATALOG_MODULES.map((m) => m.id));

export function isSchoolCatalogModule(id: string): boolean {
  return KNOWN_CATALOG_IDS.has(String(id || '').trim());
}

export function resolveSchoolTabEnabled(
  tabOrFeatureId: string,
  catalogById: Map<string, RuntimeCatalogModuleState>,
  explicitTabOverrides?: Record<string, boolean>
): boolean {
  const key = String(tabOrFeatureId || '').trim();
  if (!key) return true;
  if (key === 'overview' || key === 'principal-overview') return true;

  // Custom dynamically added catalog module tab (`custom_mod:<id>` or direct `<id>`)
  const customModId = key.startsWith('custom_mod:') ? key.slice('custom_mod:'.length) : key;
  if (catalogById.size > 0 && !SCHOOL_TAB_TO_CATALOG_IDS[key] && catalogById.has(customModId)) {
    const mod = catalogById.get(customModId);
    return Boolean(mod && mod.enabled !== false && String(mod.status || 'active') === 'active');
  }

  const catalogIds = SCHOOL_TAB_TO_CATALOG_IDS[key];
  if (catalogIds && catalogIds.length > 0 && catalogById.size > 0) {
    return catalogIds.some((cid) => {
      const mod = catalogById.get(cid);
      if (!mod) return false;
      return mod.enabled !== false && String(mod.status || 'active') === 'active';
    });
  }

  if (explicitTabOverrides && Object.prototype.hasOwnProperty.call(explicitTabOverrides, key)) {
    return explicitTabOverrides[key] !== false;
  }

  return true;
}

export function resolveSchoolTabLabel(
  tabId: string,
  defaultLabel: string,
  catalogById: Map<string, RuntimeCatalogModuleState>
): string {
  const key = String(tabId || '').trim();
  if (!key || catalogById.size === 0) return defaultLabel;

  const customModId = key.startsWith('custom_mod:') ? key.slice('custom_mod:'.length) : key;
  if (!SCHOOL_TAB_TO_CATALOG_IDS[key] && catalogById.has(customModId)) {
    return String(catalogById.get(customModId)?.name || defaultLabel);
  }

  const directId = SCHOOL_DIRECT_TAB_CATALOG_ID[key];
  if (directId && catalogById.has(directId)) {
    const liveName = String(catalogById.get(directId)?.name || '').trim();
    if (liveName) return liveName;
  }

  // Combined 2-tab modules: preserve default split title unless SuperAdmin customized the module name in Catalog
  const mappedIds = SCHOOL_TAB_TO_CATALOG_IDS[key];
  if (mappedIds && mappedIds.length === 1) {
    const cid = mappedIds[0];
    const mod = catalogById.get(cid);
    const canonicalName = SCHOOL_CANONICAL_NAME_MAP[cid];
    if (mod?.name && canonicalName && mod.name.trim() !== canonicalName) {
      const suffixMap: Record<string, string> = {
        invoices: 'Invoices',
        expenses: 'Expenses',
        visitors: 'Visitors',
        assets: 'Assets',
        feed: 'Feed',
        events: 'Events'
      };
      const suffix = suffixMap[key];
      return suffix ? `${mod.name.trim()} · ${suffix}` : mod.name.trim();
    }
  }

  return defaultLabel;
}
