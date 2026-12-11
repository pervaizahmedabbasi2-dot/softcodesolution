import { SchoolPortalRole } from '../models/school-dashboard.models';
import {
  RuntimeCatalogModuleState,
  isSchoolCatalogModule,
  resolveSchoolTabEnabled,
  resolveSchoolTabLabel,
} from './school-module-sync.util';

export interface SchoolSidebarItem {
  id: string;
  label: string;
  icon: string;
  count?: string;
  badge?: string;
}

export interface SchoolSidebarSection {
  title: string;
  badge?: string;
  items: SchoolSidebarItem[];
}

export const SCHOOL_OWNER_SIDEBAR_SECTIONS: SchoolSidebarSection[] = [
  {
    title: 'MAIN',
    badge: 'LIVE',
    items: [
      { id: 'overview', label: 'Overview', icon: 'LayoutDashboard', badge: 'LIVE' },
      { id: 'live_classes', label: 'Live Classes & Meetings', icon: 'Video', badge: 'LIVE' },
      { id: 'principal', label: 'Principal Portal', icon: 'Award' },
      { id: 'accountant', label: 'Accountant Portal', icon: 'Wallet' },
      { id: 'teacher-portal', label: 'Teacher Portal', icon: 'Users' },
      { id: 'student-portal', label: 'Student Portal', icon: 'Backpack' },
      { id: 'parent-portal', label: 'Parent Portal', icon: 'Heart' },
    ],
  },
  {
    title: 'STUDENTS',
    badge: '1,240',
    items: [
      { id: 'admissions', label: 'Admissions & Inquiries', icon: 'BookOpen', badge: 'New' },
      { id: 'new_admission', label: 'New Admission', icon: 'UserPlus', badge: 'Form' },
      { id: 'students', label: 'Students & Parents', icon: 'Users', count: '1,240' },
      { id: 'parents', label: 'Parents & Guardians', icon: 'Heart', badge: 'Family' },
      { id: 'alumni', label: 'Alumni & Graduate Archive', icon: 'Award', count: '450+' },
      { id: 'promotion', label: 'Promotion', icon: 'GraduationCap', badge: 'Promote' },
      { id: 'session_report', label: 'Session Report', icon: 'FileText', badge: '2026-27' },
      { id: 'result_cards', label: 'All Certificates', icon: 'Award', badge: 'ALL' },
      { id: 'reports', label: 'All Reports', icon: 'FileText', badge: 'Charts/PDF' },
    ],
  },
  {
    title: 'FEES',
    badge: 'PKR',
    items: [
      { id: 'fee_structure', label: 'Fee Structure', icon: 'FileText', badge: 'Slab' },
      { id: 'financial_monitoring', label: 'Financial Monitoring', icon: 'TrendingUp', badge: 'Live' },
      { id: 'finance', label: 'Fees & Finance Ledger', icon: 'CreditCard', badge: 'PKR' },
      { id: 'quick_fee', label: 'Quick Fee Collect', icon: 'Zap', badge: 'Fast' },
      { id: 'payment_gateway', label: 'Payment Gateway & Online Fees', icon: 'WalletCards', badge: 'Online Pay' },
      { id: 'whatsapp_reminder', label: 'WhatsApp Reminder', icon: 'MessageSquare', badge: 'Send' },
      { id: 'fee_deletion_log', label: 'Fee Deletion Log', icon: 'Trash2', badge: 'Log' },
    ],
  },
  {
    title: 'ACADEMICS',
    badge: 'Routine',
    items: [
      { id: 'stage_wise', label: 'Stage-Wise Operations', icon: 'Layers', badge: 'Nur-10' },
      { id: 'attendance', label: 'Attendance & Biometrics', icon: 'Clock', count: '95.3%' },
      { id: 'timetable', label: 'Timetable & Routine', icon: 'Calendar', count: '8 Periods' },
      { id: 'lesson_plans', label: 'Lesson Plans & Syllabus', icon: 'BookOpen', badge: 'CRUD' },
      { id: 'exams', label: 'Examinations & Grades', icon: 'Trophy', count: 'GPA 3.8' },
      { id: 'marks_entry', label: 'Marks Entry', icon: 'Pencil', badge: 'Entry' },
      { id: 'class_result', label: 'Merit List & Results', icon: 'FileText', badge: 'Result' },
      { id: 'subjects', label: 'Subjects', icon: 'BookOpen', count: '14' },
      { id: 'class_subject_map', label: 'Class-Subject Map', icon: 'Layers', badge: 'Mapped' },
    ],
  },
  {
    title: 'FINANCE',
    badge: 'PKR',
    items: [
      { id: 'invoices', label: 'Invoices & Billing Hub', icon: 'Receipt', badge: 'PRO' },
      { id: 'expenses', label: 'School Expenses Ledger', icon: 'Receipt', count: '42 Entries' },
      { id: 'all_reports', label: 'Statements & P&L', icon: 'BarChart3', badge: 'P&L' },
    ],
  },
  {
    title: 'STAFF & PAYROLL',
    badge: '86',
    items: [
      { id: 'all_staff', label: 'All Campus Personnel', icon: 'Users', badge: 'All' },
      { id: 'principals', label: 'Principals Registry', icon: 'Award', badge: 'Heads' },
      { id: 'accountants', label: 'Accountants / Fee Clerks', icon: 'Wallet', badge: 'Clerks' },
      { id: 'teachers', label: 'Faculty & Staff', icon: 'Users', count: '86' },
      { id: 'support_staff', label: 'Support & Admin Staff', icon: 'ShieldCheck', badge: 'Support' },
      { id: 'salary_management', label: 'Staff Payroll & Bank Advice', icon: 'CreditCard', badge: 'Auto Batch' },
      { id: 'salary_report', label: 'Salary Report', icon: 'FileText', badge: 'Slip' },
    ],
  },
  {
    title: 'FACILITIES & LOGISTICS',
    badge: 'GPS',
    items: [
      { id: 'transport', label: 'School Bus & Transport', icon: 'Bus', badge: 'GPS' },
      { id: 'hostel', label: 'Hostel & Boarding', icon: 'Building2', badge: 'Rooms' },
      { id: 'library', label: 'Library & Book Register', icon: 'Library', count: '4,500' },
      { id: 'portals', label: 'Role Portals & RBAC', icon: 'ShieldCheck', count: '5 Portals' },
    ],
  },
  {
    title: 'FEED & EVENTS',
    badge: 'Live',
    items: [
      { id: 'feed', label: 'Campus Top Feed & Notice', icon: 'Newspaper', badge: 'LIVE' },
      { id: 'events', label: 'School Events Hub', icon: 'Trophy', badge: 'GALA' },
      { id: 'notices', label: 'Broadcast Alert', icon: 'Bell', count: '5 Active' },
    ],
  },
  {
    title: 'ADMIN & AUDIT',
    badge: 'System',
    items: [
      { id: 'audit', label: 'Campus Audit Hub', icon: 'ShieldCheck', badge: '98.4%' },
      { id: 'scan_integrity', label: 'Scan Integrity', icon: 'Sparkles', badge: 'Audit' },
      { id: 'issue_slc', label: 'Issue SLC / TC', icon: 'FileText', badge: 'SLC/TC' },
      { id: 'fee_reconciliation', label: 'Fee Reconciliation', icon: 'CreditCard', badge: 'Match' },
      { id: 'visitors', label: 'Security & Visitors', icon: 'ShieldCheck', badge: 'Gate' },
      { id: 'assets', label: 'Assets & Inventory', icon: 'Layers', badge: 'Stock' },
      { id: 'print_studio', label: 'Print & Hardware Studio', icon: 'Printer', badge: 'A4/80mm' },
      { id: 'qr_scanner', label: 'QR Scanner', icon: 'QrCode', badge: 'Anti-Fake' },
      { id: 'settings', label: 'School Settings', icon: 'Settings', badge: 'Campus' },
    ],
  },
  {
    title: 'ACCOUNT',
    badge: 'Security',
    items: [
      { id: 'password_change', label: 'Password Change', icon: 'KeyRound', badge: 'Key' },
      { id: 'logout', label: 'Logout', icon: 'LogOut', badge: 'Exit' },
    ],
  },
];

export const SCHOOL_PRINCIPAL_SIDEBAR_SECTIONS: SchoolSidebarSection[] = [
  {
    title: 'A. COMMAND CENTER',
    badge: 'LIVE',
    items: [
      { id: 'principal-overview', label: 'Overview', icon: 'LayoutDashboard', badge: 'Director' },
      { id: 'principal-biometric_attendance', label: 'Biometric Gate Station', icon: 'FingerprintPattern', badge: 'Gate' },
      { id: 'principal-qr_scanner', label: 'QR Scanner', icon: 'QrCode', badge: 'Verify' },
      { id: 'principal-live_classes', label: 'Live Classes & Observe', icon: 'Video', badge: 'LIVE' },
      { id: 'principal-stage_wise', label: 'Stage-Wise Operations', icon: 'Layers', badge: 'Nur-10' },
      { id: 'principal-master_registries', label: 'Master Data Tables', icon: 'FileText', badge: 'Tables' },
      { id: 'principal-directives', label: 'Assembly Directives', icon: 'Bell', badge: 'Circular' },
      { id: 'principal-academic_reports', label: 'Academic Data Export', icon: 'FileText', badge: 'Export' },
    ],
  },
  {
    title: 'B. STUDENTS & ADMISSIONS',
    badge: 'Nur-10',
    items: [
      { id: 'principal-admissions_review', label: 'Admissions Review', icon: 'BookOpen', badge: 'Nur-10' },
      { id: 'principal-student_certificates', label: 'TC & Character Certs', icon: 'Award', badge: 'Verify' },
      { id: 'principal-all_certificates', label: 'All Certificates & DMC', icon: 'Award', badge: 'DMC' },
      { id: 'principal-ptm_interventions', label: 'PTM & Remedial', icon: 'Users', badge: 'Remedial' },
    ],
  },
  {
    title: 'C. ACADEMICS & CURRICULUM',
    badge: 'Curriculum',
    items: [
      { id: 'principal-timetable', label: 'Timetable & Periods', icon: 'Calendar', badge: 'Assign' },
      { id: 'principal-supervision', label: 'Lesson Plan Approvals', icon: 'BookOpen', badge: 'Approve' },
      { id: 'principal-syllabus', label: 'Syllabus Completion', icon: 'Award', count: '84.5%' },
      { id: 'principal-library', label: 'Library Resource Manager', icon: 'Library', badge: 'Books' },
    ],
  },
  {
    title: 'D. TIMETABLE & SUBSTITUTIONS',
    badge: 'Duty',
    items: [
      { id: 'principal-substitutions', label: 'Period Substitutions', icon: 'Clock', count: 'Cover' },
    ],
  },
  {
    title: 'E. EXAMS & MODERATION',
    badge: 'Sign-Off',
    items: [
      { id: 'principal-exam_moderation', label: 'Exam Paper Moderation', icon: 'Trophy', badge: 'Sign-Off' },
    ],
  },
  {
    title: 'F. TEACHERS & HR GOVERNANCE',
    badge: 'Staff',
    items: [
      { id: 'principal-faculty_tasks', label: 'Faculty Duty & Tasks', icon: 'Users', count: 'Roster' },
      { id: 'principal-teacher_leaves', label: 'Teacher Leaves & HR', icon: 'FileText', badge: 'HR' },
      { id: 'principal-appraisals', label: 'Faculty Appraisals', icon: 'GraduationCap', badge: 'KPI' },
    ],
  },
  {
    title: 'G. FEES & FINANCIAL OVERSIGHT',
    badge: 'Policy',
    items: [
      { id: 'principal-fee_oversight', label: 'Fee & Rooznama Oversight', icon: 'CreditCard', badge: 'PKR' },
    ],
  },
  {
    title: 'H. DISCIPLINE & SAFEGUARDING',
    badge: 'Pastoral',
    items: [
      { id: 'principal-discipline', label: 'Discipline & Hearings', icon: 'ShieldCheck', badge: 'Action' },
      { id: 'principal-safeguarding', label: 'Safeguarding & Health', icon: 'ShieldAlert', badge: 'Urgent' },
    ],
  },
  {
    title: 'I. COMMUNICATION & GRIEVANCES',
    badge: 'Parents',
    items: [
      { id: 'principal-parent_complaints', label: 'Parent Complaints Log', icon: 'MessageSquare', count: 'Redress' },
    ],
  },
  {
    title: 'J. FACILITIES & TRANSPORT',
    badge: 'Campus',
    items: [
      { id: 'principal-inspections', label: 'Campus Walkthrough Log', icon: 'CheckSquare', count: 'Rounds' },
      { id: 'principal-facilities_transport', label: 'Facilities & Transport', icon: 'Bus', badge: 'Fleet' },
    ],
  },
];

export const SCHOOL_OWNER_SIDEBAR_MODULES: SchoolSidebarItem[] = [
  { id: 'overview', label: 'Overview', icon: 'LayoutDashboard', badge: 'LIVE' },
  { id: 'live_classes', label: 'Live Classes & Meetings', icon: 'Video', badge: 'LIVE' },
  { id: 'feed', label: 'Campus Top Feed & Notice', icon: 'Newspaper', badge: 'LIVE' },
  { id: 'events', label: 'School Events Hub', icon: 'Trophy', badge: 'GALA' },
  { id: 'students', label: 'Students & Parents', icon: 'Users', count: '1,240' },
  { id: 'result_cards', label: 'All Certificates', icon: 'Award', badge: 'ALL' },
  { id: 'teachers', label: 'Faculty & Staff', icon: 'GraduationCap', count: '86' },
  { id: 'admissions', label: 'Admissions & Inquiries', icon: 'BookOpen', badge: 'New' },
  { id: 'stage_wise', label: 'Stage-Wise Operations', icon: 'Layers', badge: 'Nur-10' },
  { id: 'attendance', label: 'Attendance & Biometrics', icon: 'Clock', count: '95.3%' },
  { id: 'finance', label: 'Fees & Finance Ledger', icon: 'CreditCard', badge: 'PKR' },
  { id: 'invoices', label: 'Invoices & Billing Hub', icon: 'Receipt', badge: 'PRO' },
  { id: 'expenses', label: 'School Expenses Ledger', icon: 'Receipt', badge: 'Bills' },
  { id: 'payment_gateway', label: 'Payment Gateway & Online Fees', icon: 'WalletCards', badge: 'Online Pay' },
  { id: 'reports', label: 'All Reports', icon: 'FileText', badge: 'Charts/PDF' },
  { id: 'exams', label: 'Examinations & Grades', icon: 'Trophy', count: 'GPA 3.8' },
  { id: 'timetable', label: 'Timetable & Routine', icon: 'Calendar', count: '8 Periods' },
  { id: 'lesson_plans', label: 'Lesson Plans & Syllabus', icon: 'BookOpen', badge: 'CRUD' },
  { id: 'library', label: 'Library & Book Register', icon: 'Library', count: '4,500' },
  { id: 'transport', label: 'School Bus & Transport', icon: 'Bus', badge: 'GPS' },
  { id: 'hostel', label: 'Hostel & Boarding', icon: 'Building2', badge: 'Rooms' },
  { id: 'alumni', label: 'Alumni & Graduate Archive', icon: 'Award', count: '450+' },
  { id: 'visitors', label: 'Security & Visitors', icon: 'ShieldCheck', badge: 'Gate' },
  { id: 'assets', label: 'Assets & Inventory', icon: 'Layers', badge: 'Stock' },
  { id: 'portals', label: 'Role Portals & RBAC', icon: 'ShieldCheck', count: '5 Portals' },
  { id: 'audit', label: 'Campus Audit Hub', icon: 'ShieldCheck', badge: '98.4%' },
  { id: 'print_studio', label: 'Print & Hardware Studio', icon: 'Printer', badge: 'A4/80mm' },
  { id: 'qr_scanner', label: 'QR Scanner', icon: 'QrCode', badge: 'Anti-Fake' },
  { id: 'settings', label: 'School Settings', icon: 'Settings' },
];

export function getSchoolRoleLabel(role: SchoolPortalRole): string {
  if (role === 'principal') return 'Principal Academic Directorate';
  if (role === 'teacher') return 'Faculty / Teacher Portal';
  if (role === 'student') return 'Student Academic Portal';
  if (role === 'parent') return 'Parent & Guardian Portal';
  if (role === 'accountant') return 'Accountant / Fee Clerk Desk';
  return 'School Owner Executive ERP';
}

export function getSchoolDefaultTabForRole(role: SchoolPortalRole): string {
  if (role === 'principal') return 'principal-overview';
  if (role === 'teacher') return 'teacher-portal';
  if (role === 'student') return 'student-portal';
  if (role === 'parent') return 'parent-portal';
  if (role === 'accountant') return 'accountant-portal';
  return 'overview';
}

export function filterSchoolSidebarSections(
  sections: SchoolSidebarSection[],
  catalogMap: Map<string, RuntimeCatalogModuleState>
): SchoolSidebarSection[] {
  return sections
    .map((section) => {
      const items = section.items
        .filter((item) => resolveSchoolTabEnabled(item.id, catalogMap))
        .map((item) => ({
          ...item,
          label: resolveSchoolTabLabel(item.id, item.label, catalogMap),
        }));
      return { ...section, items };
    })
    .filter((section) => section.items.length > 0);
}

export function getSchoolSidebarItemsForRole(
  role: SchoolPortalRole,
  catalogMap: Map<string, RuntimeCatalogModuleState>
): SchoolSidebarItem[] {
  const filterItems = (items: SchoolSidebarItem[]): SchoolSidebarItem[] =>
    items
      .filter((m) => resolveSchoolTabEnabled(m.id, catalogMap))
      .map((m) => ({ ...m, label: resolveSchoolTabLabel(m.id, m.label, catalogMap) }));

  if (role === 'principal') {
    const principalItems: SchoolSidebarItem[] = [
      { id: 'principal-overview', label: 'Overview', icon: 'LayoutDashboard', badge: 'Director' },
      { id: 'principal-biometric_attendance', label: 'Biometric Gate Station', icon: 'FingerprintPattern', badge: 'Gate' },
      { id: 'principal-qr_scanner', label: 'QR Scanner', icon: 'QrCode', badge: 'Verify' },
      { id: 'principal-live_classes', label: 'Live Classes & Observe', icon: 'Video', badge: 'LIVE' },
      { id: 'principal-stage_wise', label: 'Stage-Wise Operations', icon: 'Layers', badge: 'Nur-10' },
      { id: 'principal-master_registries', label: 'Master Data Tables', icon: 'FileText', badge: 'Tables' },
      { id: 'principal-directives', label: 'Assembly Directives', icon: 'Bell', badge: 'Circular' },
      { id: 'principal-timetable', label: 'Timetable & Periods', icon: 'Calendar', badge: 'Assign' },
      { id: 'principal-supervision', label: 'Lesson Plan Approvals', icon: 'BookOpen', badge: 'Approve' },
      { id: 'principal-substitutions', label: 'Period Substitutions', icon: 'Clock', count: 'Cover' },
      { id: 'principal-syllabus', label: 'Syllabus Completion', icon: 'Award', count: '84.5%' },
      { id: 'principal-library', label: 'Library Resource Manager', icon: 'Library', badge: 'Books' },
      { id: 'principal-inspections', label: 'Campus Walkthrough Log', icon: 'CheckSquare', count: 'Rounds' },
      { id: 'principal-discipline', label: 'Discipline & Hearings', icon: 'ShieldCheck', badge: 'Action' },
      { id: 'principal-appraisals', label: 'Faculty Appraisals', icon: 'GraduationCap', badge: 'KPI' },
      { id: 'principal-exam_moderation', label: 'Exam Paper Moderation', icon: 'Trophy', badge: 'Sign-Off' },
      { id: 'principal-academic_reports', label: 'Academic Data Export', icon: 'FileText', badge: 'Export' },
      { id: 'principal-faculty_tasks', label: 'Faculty Duty & Tasks', icon: 'Users', count: 'Roster' },
      { id: 'principal-teacher_leaves', label: 'Teacher Leaves & HR', icon: 'FileText', badge: 'HR' },
      { id: 'principal-student_certificates', label: 'TC & Character Certs', icon: 'Award', badge: 'Verify' },
      { id: 'principal-all_certificates', label: 'All Certificates & DMC', icon: 'Award', badge: 'DMC' },
      { id: 'principal-ptm_interventions', label: 'PTM & Remedial', icon: 'Users', badge: 'Remedial' },
      { id: 'principal-admissions_review', label: 'Admissions Review', icon: 'BookOpen', badge: 'Nur-10' },
      { id: 'principal-fee_oversight', label: 'Fee & Rooznama Oversight', icon: 'CreditCard', badge: 'PKR' },
      { id: 'principal-parent_complaints', label: 'Parent Complaints Log', icon: 'MessageSquare', count: 'Redress' },
      { id: 'principal-safeguarding', label: 'Safeguarding & Health', icon: 'ShieldCheck', badge: 'Urgent' },
      { id: 'principal-facilities_transport', label: 'Facilities & Transport', icon: 'Bus', badge: 'Fleet' },
    ];
    return filterItems(principalItems);
  }

  if (role === 'teacher') {
    return filterItems([
      { id: 'teacher-portal', label: 'Overview', icon: 'LayoutDashboard', badge: 'LIVE' },
      { id: 'teacher-schedule', label: 'Lecture Schedule', icon: 'Calendar', badge: 'Active' },
      { id: 'teacher-live_classes', label: 'Live Classes', icon: 'Video', badge: 'LIVE' },
      { id: 'feed', label: 'Campus Top Feed & Notice', icon: 'Newspaper', badge: 'NEW' },
      { id: 'events', label: 'Events & Committees', icon: 'Trophy', badge: 'GALA' },
      { id: 'teacher-attendance', label: 'Class Attendance', icon: 'Clock', count: '100%' },
      { id: 'teacher-marks', label: 'Marks & Grading', icon: 'Award', count: 'Grade 10-A' },
      { id: 'teacher-homework', label: 'Homework & Tasks', icon: 'FileText', count: '3 Due' },
      { id: 'teacher-students', label: 'Student Roster', icon: 'Users', count: '38' },
      { id: 'teacher-lessons', label: 'Lesson Planner', icon: 'BookOpen', badge: 'Plan' },
      { id: 'teacher-duties', label: 'Leaves & Duties', icon: 'CalendarCheck', badge: 'Duty' },
      { id: 'teacher-library', label: 'Library Desk', icon: 'Library', badge: 'Catalog' },
      { id: 'teacher-qr_scanner', label: 'QR Scanner', icon: 'QrCode', badge: 'Verify' },
      { id: 'teacher-communication', label: 'Parent Council Chat', icon: 'MessageSquare', count: '2 New' },
    ]);
  }

  if (role === 'student') {
    return filterItems([
      { id: 'student-portal', label: 'Overview', icon: 'LayoutDashboard', badge: 'LIVE' },
      { id: 'student-id_card', label: 'Digital ID Card Pass', icon: 'QrCode', badge: 'Active' },
      { id: 'student-live_classes', label: 'My Live Classes', icon: 'Video', badge: 'LIVE' },
      { id: 'feed', label: 'Campus Top Feed & Notice', icon: 'Newspaper', badge: 'NEW' },
      { id: 'events', label: 'Events & Passes', icon: 'Trophy', badge: 'GALA' },
      { id: 'student-academics', label: 'Report Card & Grades', icon: 'Award', badge: '3.92 GPA' },
      { id: 'student-attendance', label: 'Attendance & Gate Logs', icon: 'Clock', count: '98.5%' },
      { id: 'student-fee', label: 'Fee Status & Challan', icon: 'CreditCard', count: 'Paid' },
      { id: 'student-timetable', label: 'Weekly Class Timetable', icon: 'Calendar', count: '6 Periods' },
      { id: 'student-homework', label: 'Homework & Tasks', icon: 'FileText', badge: 'Due' },
      { id: 'student-library', label: 'My Library & E-Books', icon: 'Library', badge: 'Books' },
    ]);
  }

  if (role === 'parent') {
    return filterItems([
      { id: 'parent-portal', label: 'Overview', icon: 'LayoutDashboard', badge: 'LIVE' },
      { id: 'parent-rfid_log', label: 'Child Live Summary & RFID', icon: 'ShieldCheck', badge: 'LIVE' },
      { id: 'parent-live_classes', label: 'Live Classes & PTM', icon: 'Video', badge: 'PTM' },
      { id: 'feed', label: 'Campus Top Feed & Notice', icon: 'Newspaper', badge: 'NEW' },
      { id: 'events', label: 'School Events & Galas', icon: 'Trophy', badge: 'GALA' },
      { id: 'parent-attendance', label: 'Attendance Record', icon: 'Clock', count: '98%' },
      { id: 'parent-academics', label: 'Terminal Report Card', icon: 'Award', count: 'A+' },
      { id: 'parent-fee', label: 'Fee Vouchers & Pay Online', icon: 'CreditCard', badge: 'Pay' },
      { id: 'parent-leave', label: 'Leave Applications', icon: 'FileText', badge: 'Apply' },
      { id: 'parent-communication', label: 'Teacher Messaging', icon: 'MessageSquare', count: '1 New' },
      { id: 'parent-library', label: 'Child Library & Books', icon: 'Library', badge: 'Books' },
    ]);
  }

  if (role === 'accountant') {
    return filterItems([
      { id: 'accountant-portal', label: 'Overview', icon: 'LayoutDashboard', badge: 'Live' },
      { id: 'accountant-challans', label: 'Generate Fee Challans', icon: 'Receipt', badge: 'Print' },
      { id: 'accountant-collect', label: 'Receive Cash & Bank Slips', icon: 'Banknote', badge: 'PKR' },
      { id: 'accountant-defaulters', label: 'Defaulters & Reminders', icon: 'MessageSquare', badge: 'Alert' },
      { id: 'accountant-daily_closing', label: 'Daily Closing & Owner Report', icon: 'FileCheck2', badge: 'Submit' },
      { id: 'accountant-live_classes', label: 'Live Briefings', icon: 'Video', badge: 'Briefing' },
      { id: 'accountant-qr_scanner', label: 'QR Scanner', icon: 'QrCode', badge: 'Verify' },
    ]);
  }

  const syncedOwnerTabs = filterItems(SCHOOL_OWNER_SIDEBAR_MODULES);

  catalogMap.forEach((mod, id) => {
    if (
      String(mod.category || '').toLowerCase() === 'school' &&
      mod.enabled !== false &&
      String(mod.status || 'active') === 'active' &&
      !isSchoolCatalogModule(id) &&
      !syncedOwnerTabs.some((t) => t.id === `custom_mod:${id}` || t.id === id)
    ) {
      syncedOwnerTabs.push({
        id: `custom_mod:${id}`,
        label: String(mod.name || id),
        icon: 'Sparkles',
        badge: 'Custom',
      });
    }
  });

  return syncedOwnerTabs;
}

export function getSchoolSidebarIconBgClass(modId: string, isActive: boolean): string {
  if (isActive) return 'bg-white/20 text-white';
  const id = String(modId || '').toLowerCase();

  if (id === 'principal' || id === 'principal-portal') {
    return 'bg-gradient-to-tr from-amber-500 via-amber-600 to-yellow-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id === 'accountant' || id === 'accountant-portal') {
    return 'bg-gradient-to-tr from-teal-600 via-emerald-600 to-cyan-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id === 'teacher-portal') {
    return 'bg-gradient-to-tr from-emerald-500 via-emerald-600 to-teal-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id === 'student-portal') {
    return 'bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id === 'parent-portal') {
    return 'bg-gradient-to-tr from-purple-600 via-purple-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('substitut')) {
    return 'bg-gradient-to-tr from-teal-500 via-teal-600 to-emerald-500 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('supervision') || id.includes('lesson')) {
    return 'bg-gradient-to-tr from-indigo-600 via-indigo-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('inspection') || id.includes('walkthrough')) {
    return 'bg-gradient-to-tr from-purple-600 via-purple-600 to-violet-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('directive') || id.includes('circular') || id.includes('assembly')) {
    return 'bg-gradient-to-tr from-rose-500 via-rose-600 to-pink-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('syllabus')) {
    return 'bg-gradient-to-tr from-emerald-500 via-emerald-600 to-teal-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('discipline') || id.includes('hearing')) {
    return 'bg-gradient-to-tr from-orange-500 via-orange-600 to-red-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('appraisal') || id.includes('observation')) {
    return 'bg-gradient-to-tr from-cyan-500 via-cyan-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('exam_moderation') || id.includes('moderation')) {
    return 'bg-gradient-to-tr from-amber-500 via-amber-600 to-yellow-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('academic_report') || id.includes('academic_reports')) {
    return 'bg-gradient-to-tr from-blue-600 via-blue-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id === 'overview' || id === 'home' || id === 'school-hub') {
    return 'bg-gradient-to-tr from-indigo-600 via-indigo-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('feed') || id.includes('news')) {
    return 'bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('event') || id.includes('gala') || id.includes('trophy')) {
    return 'bg-gradient-to-tr from-amber-500 via-amber-600 to-orange-500 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('attendance') || id.includes('roll-call') || id.includes('gate') || id.includes('rfid') || id.includes('biometric')) {
    return 'bg-gradient-to-tr from-emerald-500 via-emerald-600 to-teal-500 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('admission') || id.includes('enquiry') || id.includes('inquiry')) {
    return 'bg-gradient-to-tr from-blue-500 via-blue-600 to-cyan-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('student') || id.includes('roster')) {
    return 'bg-gradient-to-tr from-sky-500 via-sky-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('teacher') || id.includes('staff') || id.includes('faculty') || id.includes('payroll')) {
    return 'bg-gradient-to-tr from-teal-500 via-teal-600 to-emerald-500 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('finance') || id.includes('fee') || id.includes('billing') || id.includes('challan') || id.includes('collect')) {
    return 'bg-gradient-to-tr from-blue-600 via-blue-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('gateway') || id.includes('payment') || id.includes('online') || id.includes('quick')) {
    return 'bg-gradient-to-tr from-purple-600 via-purple-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('expense') || id.includes('bill')) {
    return 'bg-gradient-to-tr from-rose-500 via-rose-600 to-pink-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('exam') || id.includes('grade') || id.includes('mark') || id.includes('result') || id.includes('transcript') || id.includes('certif')) {
    return 'bg-gradient-to-tr from-purple-600 via-purple-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('homework') || id.includes('lesson') || id.includes('task') || id.includes('leave')) {
    return 'bg-gradient-to-tr from-amber-500 via-amber-600 to-orange-500 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('timetable') || id.includes('schedule') || id.includes('routine')) {
    return 'bg-gradient-to-tr from-indigo-600 via-indigo-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('transport') || id.includes('bus')) {
    return 'bg-gradient-to-tr from-sky-500 via-sky-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('hostel') || id.includes('boarding') || id.includes('room')) {
    return 'bg-gradient-to-tr from-amber-600 via-amber-600 to-yellow-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('lab') || id.includes('pc') || id.includes('computer')) {
    return 'bg-gradient-to-tr from-cyan-600 via-cyan-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('library') || id.includes('book')) {
    return 'bg-gradient-to-tr from-emerald-500 via-teal-600 to-emerald-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('alumni') || id.includes('archive') || id.includes('award')) {
    return 'bg-gradient-to-tr from-amber-500 via-amber-600 to-yellow-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('communication') || id.includes('chat') || id.includes('message') || id.includes('notice') || id.includes('whatsapp')) {
    return 'bg-gradient-to-tr from-blue-600 via-blue-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('portal') || id.includes('rbac') || id.includes('role')) {
    return 'bg-gradient-to-tr from-indigo-600 via-purple-600 to-indigo-600 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('report')) {
    return 'bg-gradient-to-tr from-pink-500 via-pink-600 to-rose-500 text-white shadow-2xs group-hover:scale-105';
  }
  if (id.includes('setting') || id.includes('config')) {
    return 'bg-gradient-to-tr from-emerald-600 via-teal-600 to-emerald-700 text-white shadow-2xs group-hover:scale-105';
  }

  return 'bg-gradient-to-tr from-indigo-600 via-indigo-600 to-blue-600 text-white shadow-2xs group-hover:scale-105';
}
