import crypto from 'crypto';
import express from 'express';
import { getCryptoVault } from '../auth_security/crypto_vault.js';
import {
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID,
  SCHOOL_AUDIT_LOGS,
  SCHOOL_BRANCHES,
  SCHOOL_COMPLIANCE_ITEMS,
  SCHOOL_FEE_RECONCILIATION,
  SCHOOL_PRINCIPALS,
  SCHOOL_STAFF,
  SCHOOL_WINGS,
  getDefaultAttendancePolicy,
  getDefaultSchoolGatewaySettings,
  getDefaultSchoolPaymentGateways
} from '../school_business/models/school.seed.js';

export const DEMO_TTL_MS = 60 * 60 * 1000; // Strict 1 hour (3600 seconds)
export const DEMO_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const DEMO_DEFAULT_MAX_STARTS_PER_WINDOW = 30;
export const DEMO_DEFAULT_COOLDOWN_MS = 4000; // 4s rapid-burst cooldown on explicit forceNew restarts

const VALID_DEMO_PLANS = new Set(['starter', 'pro', 'enterprise']);
const VALID_DEMO_ROLES = new Set(['owner', 'principal', 'teacher', 'student', 'parent', 'accountant']);
const VALID_LIVE_DEMO_SUITES = new Set(['school_college', 'school', 'school_business']);
const OWNER_ROLES = new Set(['owner', 'client_admin', 'super_admin', 'admin']);

const EPHEMERAL_SECRET_FALLBACK = crypto.randomBytes(32).toString('hex');

function cloneJson(val) {
  return JSON.parse(JSON.stringify(val));
}

function getClientIp(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req?.ip || req?.socket?.remoteAddress || '127.0.0.1').trim();
}

function normalizeSuite(raw) {
  const clean = String(raw || 'school_college').trim().toLowerCase();
  if (!clean || clean === 'school' || clean === 'school_business' || clean === 'school_college') {
    return 'school_college';
  }
  return clean;
}

function getDefaultQrScannerAccessPolicy() {
  return {
    ownerLockedControl: true,
    antiFakeStrictMode: true,
    duplicateScanAlertEnabled: true,
    roles: {
      owner: { enabled: true, canScanCamera: true, canFileScan: true, canViewLedger: true, canJumpToRecord: true, canRevokePrints: true },
      principal: { enabled: false, canScanCamera: true, canFileScan: true, canViewLedger: true, canJumpToRecord: true, canRevokePrints: false },
      teacher: { enabled: false, canScanCamera: true, canFileScan: true, canViewLedger: false, canJumpToRecord: true, canRevokePrints: false },
      accountant: { enabled: false, canScanCamera: true, canFileScan: true, canViewLedger: true, canJumpToRecord: true, canRevokePrints: false },
      staff: { enabled: false, canScanCamera: true, canFileScan: false, canViewLedger: false, canJumpToRecord: false, canRevokePrints: false }
    },
    allowedUserNames: [],
    updatedBy: 'School Owner',
    updatedAt: new Date().toISOString()
  };
}

function getDefaultAcademicDocPolicyDemo() {
  return {
    roleAccess: {
      principal: { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false },
      teacher: { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false },
      staff: { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false },
      accountant: { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false },
      student: { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false },
      parent: { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false }
    },
    marksheetConfig: {
      docTitle: 'Official Marksheet (DMC)',
      subtitle: 'Detail Marks Certificate — Official Academic Record',
      examTitle: 'Annual Examination 2026',
      sessionLabel: '2025 - 2026',
      serialPrefix: 'DMC-2026',
      accentColor: '#0f2e63',
      showSubjectCode: true,
      showTheoryPractical: true,
      showPassingMarks: true,
      passingPercent: 40,
      showGpa: true,
      showStudentPhoto: true,
      showQrBarcode: true,
      showWatermark: true,
      controllerName: 'Controller of Examinations',
      controllerTitle: 'Controller of Examinations',
      secondarySignatoryTitle: 'Principal / Head of Institution',
      footerNote: 'This Official Detail Marks Certificate (DMC) is a computer-generated academic record verified by QR/Barcode. Any alteration invalidates this document.',
      logoDataUrl: ''
    },
    resultCardConfig: {
      docTitle: 'Student Result Card',
      subtitle: 'Terminal Progress & Overall Performance Report',
      termTitle: 'Annual Term Assessment 2026',
      sessionLabel: '2025 - 2026',
      serialPrefix: 'RC-2026',
      accentColor: '#4338ca',
      showAttendance: true,
      showClassPosition: true,
      showGpa: true,
      showConductRatings: true,
      showTeacherRemarks: true,
      showPrincipalRemarks: true,
      showPromotionStatus: true,
      showParentSignature: true,
      showStudentPhoto: true,
      showQrBarcode: true,
      defaultTeacherRemark: 'Shows consistent academic dedication, punctual attendance, and positive classroom participation.',
      defaultPrincipalRemark: 'Commendable overall performance. Keep striving for excellence in the next term.',
      classTeacherTitle: 'Class Teacher',
      principalTitle: 'Principal',
      parentTitle: 'Parent / Guardian',
      footerNote: 'Progress Result Card issued for parents & student review. For official board/transfer marks verification, obtain an Official Marksheet (DMC).',
      logoDataUrl: ''
    },
    certificateConfig: {
      layoutStyle: 'classic_double',
      docTitle: 'Official School Leaving & Character Certificate',
      subtitle: 'Migration, Academic Standing & Conduct Clearance',
      schoolNameOverride: '',
      registrationHeader: '',
      campusAddressLine: '',
      serialPrefix: 'SLC-2026',
      accentColor: '#1e1b4b',
      secondaryColor: '#047857',
      watermarkText: '',
      showLogo: true,
      showWatermark: true,
      showSecurityHash: true,
      showClearanceBox: true,
      showDigitalSeal: true,
      showQrBarcode: true,
      registrarTitle: 'Registrar / Incharge Admissions',
      registrarSubtitle: 'Academic Records Section',
      principalSignatoryTitle: 'Principal & Academic Director',
      sealLabel: 'VERIFIED',
      footerNote: '',
      logoDataUrl: ''
    },
    characterCertConfig: {
      layoutStyle: 'royal_emblem',
      docTitle: 'Official Character & Conduct Certificate',
      subtitle: 'Moral Standing, Discipline & Co-Curricular Excellence',
      schoolNameOverride: '',
      registrationHeader: '',
      campusAddressLine: '',
      serialPrefix: 'CHR-2026',
      accentColor: '#0f766e',
      secondaryColor: '#047857',
      watermarkText: '',
      showLogo: true,
      showWatermark: true,
      showSecurityHash: true,
      showClearanceBox: false,
      showDigitalSeal: true,
      showQrBarcode: true,
      registrarTitle: 'Student Affairs / Proctor',
      registrarSubtitle: 'Discipline & Character Board',
      principalSignatoryTitle: 'Principal & Head of Institution',
      sealLabel: 'CHARACTER',
      footerNote: '',
      logoDataUrl: ''
    },
    bonafideCertConfig: {
      layoutStyle: 'modern_minimal',
      docTitle: 'Official Bonafide & Transfer Certificate',
      subtitle: 'Verified Student Enrollment, Dues & Migration Standing',
      schoolNameOverride: '',
      registrationHeader: '',
      campusAddressLine: '',
      serialPrefix: 'BNF-2026',
      accentColor: '#1d4ed8',
      secondaryColor: '#0f766e',
      watermarkText: '',
      showLogo: true,
      showWatermark: true,
      showSecurityHash: true,
      showClearanceBox: true,
      showDigitalSeal: true,
      showQrBarcode: true,
      registrarTitle: 'Admissions & Registration Office',
      registrarSubtitle: 'Institutional Records Desk',
      principalSignatoryTitle: 'Principal & Academic Director',
      sealLabel: 'BONAFIDE',
      footerNote: '',
      logoDataUrl: ''
    }
  };
}

function getDefaultComplianceProfileDemo() {
  return {
    requireBiometricConsentInIntl: true,
    allowFaceBiometrics: true,
    allowFingerprintBiometrics: true,
    ferpaDirectoryOptOutEnabled: true,
    gdprRetentionDays: 1825,
    academicScale: 'AUTO',
    ssoProviders: {
      googleWorkspace: { enabled: false, domain: '', clientId: '' },
      microsoftEntra: { enabled: false, tenantDomain: '', clientId: '' },
      samlClever: { enabled: false, entityId: '', ssoUrl: '' }
    },
    studentConsents: {}
  };
}

function getDefaultLiveClassPolicyDemo() {
  return {
    campusOperatingMode: 'hybrid',
    autoMarkAttendanceMinPct: 60,
    requireFaceCheckOnJoin: false,
    allowOwnerStealthObserve: true,
    allowPrincipalStealthObserve: false,
    defaultAllowStudentCam: true,
    defaultAllowStudentChat: true,
    feeDefaulterLivePolicy: 'banner_warn',
    teacherLateAlertMinutes: 5,
    mediaTransport: {
      preferredProvider: 'auto',
      sfuAutoThreshold: 12,
      iceTransportPolicy: 'all',
      turnUrls: '',
      turnUsername: '',
      hasTurnCredential: false
    },
    recordingVault: {
      autoUploadToServer: false,
      retentionDays: 1,
      maxStorageQuotaMb: 1024,
      autoEvictOldestWhenFull: true
    },
    roleAccess: {
      principal: {
        enabled: true,
        canHostMeetings: true,
        canStartOrOverrideClass: true,
        canSilentObserve: false,
        canAssignLiveSubstitute: true,
        canMuteOrEndRooms: true,
        canApproveRecordings: true
      },
      teacher: {
        enabled: true,
        canGoLiveTimetable: true,
        canScheduleExtraClass: true,
        canHostParentPtm: true,
        canRecordLecture: false,
        canShareScreenAndWhiteboard: true,
        canCommitVirtualAttendance: true
      }
    },
    operatorOverrides: {}
  };
}

function createInitialSchoolDemoCollections(sid = 'demo-school-sandbox') {
  const nowDate = new Date().toISOString().slice(0, 10);
  const collections = new Map();

  // Branches & Wings (exact 3-campus 12-wing hierarchy)
  collections.set('branches', cloneJson(SCHOOL_BRANCHES).map((b) => ({ ...b, tenantId: sid })));
  collections.set('wings', cloneJson(SCHOOL_WINGS).map((w) => ({ ...w, tenantId: sid })));

  // Students (canonical ST-1001.. IDs matching real SchoolDashboardComponent)
  collections.set('students', [
    {
      id: 'ST-1001', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing',
      rollNo: '1001', fullName: 'Zayan Ahmed Khan', name: 'Zayan Ahmed Khan', grade: 'Class 10-A', section: 'Science',
      gender: 'Male', dob: '2009-04-12', bloodGroup: 'B+', guardianName: 'Tariq Ahmed Khan', guardian: 'Tariq Ahmed Khan',
      guardianRelation: 'Father', guardianPhone: '+92 300 8472910', phone: '+92 300 8472910', guardianEmail: 'tariq.ahmed@gmail.com',
      feeAmount: 28500, dueBakaya: 0, feeStatus: 'PAID', attendance: '98.5%', attendanceRate: '98.5%', status: 'Present', admissionDate: '2024-08-15'
    },
    {
      id: 'ST-1004', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing',
      rollNo: '1004', fullName: 'Fatima Zahra Abbasi', name: 'Fatima Zahra Abbasi', grade: 'Class 10-A', section: 'Science',
      gender: 'Female', dob: '2009-09-18', bloodGroup: 'O+', guardianName: 'Pervaiz Ahmed Abbasi', guardian: 'Pervaiz Ahmed Abbasi',
      guardianRelation: 'Father', guardianPhone: '+92 300 1234567', phone: '+92 300 1234567', guardianEmail: 'p.abbasi@gmail.com',
      feeAmount: 28500, dueBakaya: 0, feeStatus: 'PAID', attendance: '99.1%', attendanceRate: '99.1%', status: 'Present', admissionDate: '2024-08-15'
    },
    {
      id: 'ST-1002', tenantId: sid, branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-GRL', wingName: 'F-10 Girls Wing',
      rollNo: '1102', fullName: 'Amna Salman', name: 'Amna Salman', grade: 'Class 9-C', section: 'General Science',
      gender: 'Female', dob: '2010-03-22', bloodGroup: 'A+', guardianName: 'Dr. Salman Farooq', guardian: 'Dr. Salman Farooq',
      guardianRelation: 'Father', guardianPhone: '+92 321 7654321', phone: '+92 321 7654321', guardianEmail: 'salman.farooq@guardian.campus.edu',
      feeAmount: 26000, dueBakaya: 26000, feeStatus: 'PENDING', attendance: '95.4%', attendanceRate: '95.4%', status: 'Present', admissionDate: '2025-04-01'
    },
    {
      id: 'ST-1003', tenantId: sid, branchId: 'BR-KHI-03', branchName: 'Karachi Clifton Campus', wingId: 'WNG-KHI-MID', wingName: 'Clifton Middle Wing',
      rollNo: '0903', fullName: 'Omar Farooq Malik', name: 'Omar Farooq Malik', grade: 'Class 8-B', section: 'General',
      gender: 'Male', dob: '2011-07-11', bloodGroup: 'B+', guardianName: 'Mrs. Fatima Malik', guardian: 'Mrs. Fatima Malik',
      guardianRelation: 'Mother', guardianPhone: '+92 333 4455667', phone: '+92 333 4455667', guardianEmail: 'fatima.malik@guardian.campus.edu',
      feeAmount: 26000, dueBakaya: 52000, feeStatus: 'OVERDUE', attendance: '91.2%', attendanceRate: '91.2%', status: 'Absent', admissionDate: '2024-09-10'
    },
    {
      id: 'ST-1005', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-MON', wingName: 'Montessori & Early Years Wing',
      rollNo: '0005', fullName: 'Hamza Bilal Qureshi', name: 'Hamza Bilal Qureshi', grade: 'Class KG-A', section: 'Early Years',
      gender: 'Male', dob: '2020-01-19', bloodGroup: 'O+', guardianName: 'Bilal Qureshi', guardian: 'Bilal Qureshi',
      guardianRelation: 'Father', guardianPhone: '+92 312 7766554', phone: '+92 312 7766554', guardianEmail: 'bilal.q@parent.pk',
      feeAmount: 22000, dueBakaya: 66000, feeStatus: 'OVERDUE', attendance: '89.0%', attendanceRate: '89.0%', status: 'Present', admissionDate: '2025-08-20'
    }
  ]);

  // Teachers (canonical TCH-001.. IDs matching SchoolDashboardComponent)
  collections.set('teachers', [
    { id: 'TCH-001', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', empCode: 'EMP-2021-01', name: 'Prof. Tariq Mehmood', designation: 'Senior Faculty', department: 'Mathematics', subject: 'Advanced Mathematics', qualification: 'Ph.D. Applied Mathematics', classes: 'Class 9, 10', assignedGrade: 'Class 10', inchargeClass: 'Class 10-A', email: 'tariq.math@campus.edu', phone: '+92 311 9988776', salary: 'PKR 185,000', basicSalary: 185000, monthlySalary: 185000, salaryStatus: 'Disbursed', salaryPaid: true, status: 'Active' },
    { id: 'TCH-002', tenantId: sid, branchId: 'BR-ISB-02', branchName: 'Islamabad F-10 Campus', wingId: 'WNG-ISB-GRL', wingName: 'F-10 Girls Wing', empCode: 'EMP-2020-02', name: 'Dr. Sarah Jenkins', designation: 'Head of English', department: 'Humanities', subject: 'English Literature & Rhetoric', qualification: 'M.Phil Oxford University', classes: 'Class 9, 10', assignedGrade: 'Class 9', inchargeClass: 'Class 9-C', email: 'sarah.eng@campus.edu', phone: '+92 300 7766554', salary: 'PKR 165,000', basicSalary: 165000, monthlySalary: 165000, salaryStatus: 'Disbursed', salaryPaid: true, status: 'Active' },
    { id: 'TCH-003', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', empCode: 'EMP-2022-03', name: 'Prof. Rehan Alvi', designation: 'Senior Lecturer', department: 'Physics', subject: 'Physics & Quantum Mechanics', qualification: 'M.S. Nuclear Physics', classes: 'Class 10', assignedGrade: 'Class 10', inchargeClass: 'Class 10-A Science', email: 'rehan.phy@campus.edu', phone: '+92 321 4455667', salary: 'PKR 155,000', basicSalary: 155000, monthlySalary: 155000, salaryStatus: 'Pending Arrears', salaryPaid: false, remainingSalaryArrears: 155000, status: 'Active' },
    { id: 'TCH-004', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-MON', wingName: 'Montessori & Early Years Wing', empCode: 'EMP-2023-04', name: 'Ms. Hira Naeem', designation: 'Montessori Coordinator', department: 'Early Years', subject: 'Phonics, Numbers & Art', qualification: 'M.Ed Montessori AMI', classes: 'Nursery, KG', assignedGrade: 'Nursery', inchargeClass: 'Nursery', email: 'hira.mont@campus.edu', phone: '+92 333 1122334', salary: 'PKR 140,000', basicSalary: 140000, monthlySalary: 140000, salaryStatus: 'Pending Arrears', salaryPaid: false, remainingSalaryArrears: 280000, status: 'Active' },
    { id: 'TCH-005', tenantId: sid, branchId: 'BR-LHR-01', branchName: 'Lahore Main Campus', wingId: 'WNG-LHR-SNR', wingName: 'Senior & O-Level Wing', empCode: 'EMP-2019-05', name: 'Engr. Bilal Hashmi', designation: 'STEM Chair', department: 'Computer Science', subject: 'Computer Science & AI', qualification: 'M.S. Computer Science', classes: 'Class 10', assignedGrade: 'Class 10', inchargeClass: 'Class 10-B', email: 'bilal.cs@campus.edu', phone: '+92 312 9900112', salary: 'PKR 175,000', basicSalary: 175000, monthlySalary: 175000, salaryStatus: 'Disbursed', salaryPaid: true, status: 'Active' }
  ]);

  collections.set('staff', cloneJson(SCHOOL_STAFF).map((s) => ({ ...s, tenantId: sid, branchId: DEFAULT_BRANCH_ID, wingId: DEFAULT_WING_ID })));
  collections.set('principals', cloneJson(SCHOOL_PRINCIPALS).map((p) => ({ ...p, tenantId: sid, branchId: DEFAULT_BRANCH_ID, wingId: DEFAULT_WING_ID })));

  collections.set('admissions', [
    { id: 'ADM-2026-091', tenantId: sid, branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR', applicant: 'Rayyan Kashif', appliedFor: 'Grade 9 Computer Science', section: 'Science', fatherName: 'Kashif Mehmood', phone: '+92 300 5544332', score: '91% Entrance Assessment', status: 'Interview Scheduled', date: 'Oct 14, 2026', admissionFee: 25000, tuitionFee: 22000 },
    { id: 'ADM-2026-092', tenantId: sid, branchId: 'BR-ISB-02', wingId: 'WNG-ISB-GRL', applicant: 'Zoya Daniyal', appliedFor: 'Grade 11 Pre-Medical', section: 'Pre-Medical A', fatherName: 'Daniyal Arshad', phone: '+92 321 8877662', score: '96% Matric Board Merit (Top 1%)', status: 'Approved', date: 'Oct 13, 2026', admissionFee: 30000, tuitionFee: 26000 }
  ]);

  collections.set('fees', [
    { id: 'FIN-1049', tenantId: sid, branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR', challanNo: 'CH-2026-8801', studentId: 'ST-1001', studentName: 'Zayan Ahmed Khan', rollNo: '1001', grade: 'Class 10-A', month: 'October 2026', tuition: 26000, labFee: 2500, discount: 0, total: 28500, paidAmount: 28500, status: 'PAID', paymentMode: 'Raast Instant IBFT', resourceReference: 'RAAST-88401', collectedBy: 'Muhammad Rizwan', collectorRole: 'accountant', paidDate: nowDate, dueDate: nowDate },
    { id: 'FIN-1050', tenantId: sid, branchId: 'BR-ISB-02', wingId: 'WNG-ISB-GRL', challanNo: 'CH-2026-8802', studentId: 'ST-1002', studentName: 'Amna Salman', rollNo: '1102', grade: 'Class 9-C', month: 'October 2026', tuition: 23500, labFee: 2500, discount: 0, total: 26000, paidAmount: 0, status: 'PENDING', paymentMode: 'Pending', resourceReference: '', collectedBy: '', collectorRole: 'accountant', paidDate: '', dueDate: nowDate },
    { id: 'FEE-8803', tenantId: sid, branchId: 'BR-KHI-03', wingId: 'WNG-KHI-MID', challanNo: 'CH-2026-8803', studentId: 'ST-1003', studentName: 'Omar Farooq Malik', rollNo: '0903', grade: 'Class 8-B', month: 'October 2026', tuition: 24000, labFee: 2000, discount: 0, total: 26000, paidAmount: 0, status: 'OVERDUE', paymentMode: 'Pending', resourceReference: '', collectedBy: '', collectorRole: 'accountant', paidDate: '', dueDate: nowDate }
  ]);

  collections.set('attendance', [
    { id: 'ATT-2026-01', tenantId: sid, branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR', memberCategory: 'student', studentId: 'ST-1001', rollNo: '1001', studentName: 'Zayan Ahmed Khan', grade: 'Class 10-A', status: 'Present', date: nowDate, checkInTime: '07:54 AM', punchType: 'IN', verificationMode: 'face_camera', confidenceScore: 96, verifiedBy: 'Main Gate Camera 01', markedByRole: 'owner' },
    { id: 'ATT-2026-02', tenantId: sid, branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR', memberCategory: 'student', studentId: 'ST-1004', rollNo: '1004', studentName: 'Fatima Zahra Abbasi', grade: 'Class 10-A', status: 'Present', date: nowDate, checkInTime: '07:57 AM', punchType: 'IN', verificationMode: 'face_camera', confidenceScore: 95, verifiedBy: 'Main Gate Camera 01', markedByRole: 'owner' }
  ]);

  collections.set('portalUsers', [
    { id: 'USR-601', tenantId: sid, name: 'Prof. Dr. Tahir Malik', email: 'principal@campus.edu', role: 'principal', status: 'Active', staffIdOrRoll: 'PRI-101', linkedEntity: 'Academic Directorate & Examination Council', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR' },
    { id: 'USR-602', tenantId: sid, name: 'Prof. Ayesha Siddiqua', email: 'viceprincipal@campus.edu.pk', role: 'principal', status: 'Active', staffIdOrRoll: 'PRI-102', linkedEntity: 'Islamabad F-10 Campus Directorate', branchId: 'BR-ISB-02', wingId: 'WNG-ISB-SNR' },
    { id: 'USR-501', tenantId: sid, name: 'Muhammad Rizwan', email: 'accountant@campus.edu', role: 'accountant', status: 'Active', staffIdOrRoll: 'ACC-001', linkedEntity: 'Lahore Fee Counter, Challans & Daily Closing Desk', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR' },
    { id: 'USR-801', tenantId: sid, name: 'Prof. Tariq Mehmood', email: 'tariq.math@campus.edu', role: 'teacher', status: 'Active', staffIdOrRoll: 'TCH-001', linkedEntity: 'Grade 10-A Mathematics', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR' },
    { id: 'USR-901', tenantId: sid, name: 'Zayan Ahmed Khan', email: 'zayan.1001@student.campus.edu', role: 'student', status: 'Active', staffIdOrRoll: 'ST-1001', linkedEntity: 'Roll #1001 (Grade 10-A)', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR' },
    { id: 'USR-701', tenantId: sid, name: 'Tariq Ahmed Khan', email: 'tariq.khan@guardian.campus.edu', role: 'parent', status: 'Active', staffIdOrRoll: 'GRD-701', linkedEntity: 'ST-1001', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SNR' }
  ]);

  collections.set('liveRooms', [
    {
      id: 'ROOM-DEMO-01',
      tenantId: sid,
      branchId: 'BR-LHR-01',
      wingId: 'WNG-LHR-SNR',
      title: 'Class 10-A Advanced Mathematics Live Studio',
      subject: 'Advanced Mathematics',
      grade: 'Class 10-A',
      teacherId: 'TCH-001',
      teacherName: 'Prof. Tariq Mehmood',
      hostName: 'Prof. Tariq Mehmood',
      deliveryMode: 'hybrid',
      status: 'SCHEDULED',
      startedAt: '',
      whiteboardState: { strokes: [] }
    }
  ]);

  collections.set('auditLogs', cloneJson(SCHOOL_AUDIT_LOGS).map((l) => ({ ...l, tenantId: sid, branchId: DEFAULT_BRANCH_ID, wingId: DEFAULT_WING_ID })));
  collections.set('reconciliations', cloneJson(SCHOOL_FEE_RECONCILIATION).map((r) => ({ ...r, tenantId: sid, branchId: DEFAULT_BRANCH_ID, wingId: DEFAULT_WING_ID, submittedByRole: 'accountant', ownerApprovalStatus: 'Verified & Approved by Owner', approvedBy: 'School Owner Executive' })));
  collections.set('pettyVouchers', []);
  collections.set('paymentGateways', getDefaultSchoolPaymentGateways(sid).map((g) => ({
    ...g,
    tenantId: sid,
    branchId: 'ALL',
    branchName: 'All Campus Branches',
    wingId: 'ALL',
    wingName: 'All Academic Wings',
    hasMerchantSecret: false,
    hasIntegritySalt: false,
    merchantSecretHint: '',
    integritySaltHint: ''
  })));
  collections.set('paymentTransactions', [
    {
      id: 'PTX-DEMO-101',
      tenantId: sid,
      branchId: 'BR-LHR-01',
      wingId: 'WNG-LHR-SNR',
      txnRef: 'TXN-88401',
      challanNo: 'CH-2026-8801',
      studentId: 'ST-1001',
      studentName: 'Zayan Ahmed Khan',
      rollNo: '1001',
      grade: 'Class 10-A',
      gatewayId: `PGW-${sid.replace(/[^a-zA-Z0-9_-]/g, '_')}-raast`,
      providerKey: 'raast',
      gatewayName: 'Raast Instant IBFT',
      baseAmount: 28500,
      gatewayFee: 0,
      totalAmount: 28500,
      currency: 'PKR',
      status: 'VERIFIED',
      verificationMode: 'slip_review',
      proofReference: 'RAAST-88401',
      submittedByName: 'Tariq Ahmed Khan',
      submittedByRole: 'parent',
      verifiedBy: 'Muhammad Rizwan',
      verifiedAt: nowDate,
      createdAt: nowDate
    }
  ]);

  // Empty/ready collections for normalized & operational sub-routes (keeps UI rich default seeds intact unless written)
  for (const name of [
    'expenses', 'exams', 'results', 'timetables', 'homework', 'homeworkSubmissions',
    'studyMaterials', 'messages', 'leaves', 'concessions', 'complaints', 'lessonPlans',
    'substitutions', 'masterInvoices', 'promissoryBonds', 'announcements', 'faceProfiles',
    'fingerprintProfiles', 'hardwareDevices', 'printVerifications', 'qrScanLogs',
    'academicDocIssuances', 'transportRoutes', 'libraryBooks', 'libraryCirculation',
    'hostelRooms', 'payroll', 'alumni', 'visitorPasses', 'medicalRecords',
    'disciplinaryIncidents', 'assets', 'stockLogs', 'events', 'campusFeed',
    'inspections', 'syllabus', 'promotionLogs'
  ]) {
    collections.set(name, []);
  }

  // Object stores (policies, workspace, branding, tableSchemas)
  collections.set('workspace', {
    tenantId: sid,
    schoolName: 'Al-Huda International Academy',
    settingsForm: {
      schoolName: 'Al-Huda International Academy',
      city: 'Lahore',
      phone: '+92 42 35761201',
      currency: 'PKR'
    },
    tableSchemas: {}
  });
  collections.set('printBranding', null);
  collections.set('gatewaySettings', getDefaultSchoolGatewaySettings());
  collections.set('attendancePolicy', getDefaultAttendancePolicy());
  collections.set('livePolicy', getDefaultLiveClassPolicyDemo());
  collections.set('qrScannerAccess', getDefaultQrScannerAccessPolicy());
  collections.set('academicDocPolicy', getDefaultAcademicDocPolicyDemo());
  collections.set('complianceProfile', getDefaultComplianceProfileDemo());
  collections.set('tableSchemas', {});

  return collections;
}

export function isDemoRouteBlockedPath(pathname, method = 'GET', contentType = '') {
  const path = String(pathname || '').toLowerCase();
  const upperMethod = String(method || 'GET').toUpperCase();
  const ct = String(contentType || '').toLowerCase();
  const isReadMethod = upperMethod === 'GET' || upperMethod === 'HEAD' || upperMethod === 'OPTIONS';

  // Non-School endpoints MUST be strictly blocked in Demo Mode (read & write)
  if (path.startsWith('/api/public/demo/')) {
    return { blocked: false, reason: '' };
  }
  const isPublicCatalogRead = isReadMethod && (
    path === '/api/health' ||
    path === '/api/public/business-plan-matrix' ||
    path === '/api/public/business-types' ||
    path === '/api/public/plans'
  );
  if (isPublicCatalogRead) {
    return { blocked: false, reason: '' };
  }

  if (path !== '/api/school' && !path.startsWith('/api/school/')) {
    return { blocked: true, reason: 'Only School ERP API routes are enabled inside the Live Demo sandbox.' };
  }

  // Within /api/school/*: allow read-only gateways/transactions/schedule/logs; block external dispatches, gateway mutations & file uploads
  if (path.includes('/recordings/upload') || path.includes('/upload') || (!isReadMethod && ct.includes('multipart/form-data'))) {
    return { blocked: true, reason: 'Persistent file uploads are disabled in Live Demo.' };
  }
  if (!isReadMethod && (
    path.startsWith('/api/school/payment-gateways') ||
    path.startsWith('/api/school/payment-transactions/checkout') ||
    path.startsWith('/api/school/payment-transactions/verify') ||
    path.startsWith('/api/school/webhooks') ||
    path.startsWith('/api/school/reminders/dispatch') ||
    path.startsWith('/api/school/fees/reminders/dispatch') ||
    path.startsWith('/api/school/attendance/alert-parents') ||
    path.startsWith('/api/school/library-circulation/remind') ||
    path.startsWith('/api/school/whatsapp') ||
    path.startsWith('/api/school/sms') ||
    path.startsWith('/api/school/email')
  )) {
    return { blocked: true, reason: 'Live payment gateways, webhooks, and external SMS/Email dispatch are disabled in Live Demo.' };
  }

  return { blocked: false, reason: '' };
}

export function createDemoSandbox(sqliteDb, options = {}) {
  const vault = getCryptoVault(sqliteDb);
  const envSecret = String(process.env.SCS_SESSION_SECRET || '').trim();
  const secretSeed = String(envSecret || vault?.blindKey || EPHEMERAL_SECRET_FALLBACK);
  const DEMO_HMAC_KEY = crypto
    .createHmac('sha3-512', secretSeed)
    .update('scs-ephemeral-demo-v1')
    .digest();

  const ttlMs = Number(options.demoTtlMs) > 0 ? Number(options.demoTtlMs) : DEMO_TTL_MS;
  const maxStartsPerWindow = Number(options.maxStartsPerWindow) > 0 ? Number(options.maxStartsPerWindow) : DEMO_DEFAULT_MAX_STARTS_PER_WINDOW;
  const cooldownMs = options.disableRateLimit ? 0 : (Number(options.cooldownMs) >= 0 ? Number(options.cooldownMs) : DEMO_DEFAULT_COOLDOWN_MS);

  // Strictly in-memory store — ZERO SQLite / PostgreSQL / Firestore persistence
  const demoSessions = new Map();
  const ipRateBuckets = new Map();

  const hashIp = (ip) => crypto.createHmac('sha256', DEMO_HMAC_KEY).update(String(ip || '127.0.0.1')).digest('hex').slice(0, 24);

  const pruneExpired = (now = Date.now()) => {
    for (const [sid, sess] of demoSessions.entries()) {
      if (!sess || sess.exp <= now) {
        demoSessions.delete(sid);
      }
    }
    for (const [key, bucket] of ipRateBuckets.entries()) {
      bucket.timestamps = (bucket.timestamps || []).filter((ts) => now - ts < DEMO_RATE_WINDOW_MS);
      if (bucket.timestamps.length === 0 && now - (bucket.lastStartAt || 0) > DEMO_RATE_WINDOW_MS) {
        ipRateBuckets.delete(key);
      }
    }
  };

  const pruneIntervalMs = Math.min(60000, Math.max(50, Math.floor(ttlMs / 2)));
  const pruneTimer = setInterval(() => pruneExpired(Date.now()), pruneIntervalMs);
  pruneTimer.unref?.();

  const signDemoToken = (payload) => {
    const bodyB64u = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const macB64u = crypto.createHmac('sha256', DEMO_HMAC_KEY).update(bodyB64u).digest('base64url');
    return `scs_demo_v1.${bodyB64u}.${macB64u}`;
  };

  const verifyDemoToken = (token) => {
    const raw = String(token || '').trim();
    if (!raw || !raw.startsWith('scs_demo_v1.')) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    const parts = raw.split('.');
    if (parts.length !== 3) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    const [, bodyB64u, macB64u] = parts;
    const expectedMac = crypto.createHmac('sha256', DEMO_HMAC_KEY).update(bodyB64u).digest('base64url');
    if (macB64u.length !== expectedMac.length) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    if (!crypto.timingSafeEqual(Buffer.from(macB64u), Buffer.from(expectedMac))) {
      return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    }
    try {
      const decoded = JSON.parse(Buffer.from(bodyB64u, 'base64url').toString('utf8'));
      if (!decoded?.sid || !decoded?.exp) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
      const now = Date.now();
      if (now >= Number(decoded.exp)) {
        demoSessions.delete(decoded.sid);
        return { ok: false, code: 'DEMO_SESSION_EXPIRED', sid: decoded.sid };
      }
      return { ok: true, payload: decoded };
    } catch {
      return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    }
  };

  const extractDemoToken = (req) => {
    const headerTok = String(req?.headers?.['x-scs-demo-token'] || '').trim();
    if (headerTok) return headerTok;
    const queryTok = String(req?.query?.demoToken || '').trim();
    if (queryTok) return queryTok;
    const authHeader = String(req?.headers?.authorization || '').trim();
    if (authHeader.startsWith('Demo ')) return authHeader.slice(5).trim();
    return '';
  };

  const ensureInMemorySession = (decoded) => {
    let sess = demoSessions.get(decoded.sid);
    if (!sess) {
      sess = {
        sid: decoded.sid,
        suite: normalizeSuite(decoded.suite),
        planId: VALID_DEMO_PLANS.has(decoded.planId) ? decoded.planId : 'starter',
        role: VALID_DEMO_ROLES.has(decoded.role) ? decoded.role : 'owner',
        ipHash: decoded.ipHash || '',
        iat: Number(decoded.iat || Date.now()),
        exp: Number(decoded.exp),
        collections: createInitialSchoolDemoCollections(decoded.sid)
      };
      demoSessions.set(decoded.sid, sess);
    }
    return sess;
  };

  const handleDemoSchoolApi = (req, res, sess) => {
    const subPath = String(req.originalUrl || req.url || req.path || '').split('?')[0].replace(/^\/(?:api\/)?school\/?/, '');
    const method = String(req.method || 'GET').toUpperCase();
    const parts = subPath.split('/').filter(Boolean);
    const colKeyRaw = (parts[0] || 'workspace').toLowerCase();
    const itemId = parts[1] ? decodeURIComponent(parts[1]) : '';
    const reqRole = String(req.headers?.['x-user-role'] || sess.role || 'owner').trim().toLowerCase();
    const isOwner = !reqRole || OWNER_ROLES.has(reqRole);
    const actorName = String(req.headers?.['x-user-name'] || (isOwner ? 'School Owner' : reqRole)).trim();

    const makeId = (prefix) => `${prefix}-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
    const ensureList = (key) => {
      if (!Array.isArray(sess.collections.get(key))) {
        sess.collections.set(key, []);
      }
      return sess.collections.get(key);
    };

    // 1. Portal profile & hybrid sync status
    if (colKeyRaw === 'my-portal-profile') {
      return res.json({
        ok: true,
        sandbox: true,
        demoId: sess.sid,
        profile: { id: `usr-demo-${sess.role}`, role: reqRole, tenantId: sess.sid, demoId: sess.sid, planId: sess.planId }
      });
    }

    if (colKeyRaw === 'sync-status' || colKeyRaw === 'sync-now') {
      return res.json({
        ok: true,
        sandbox: true,
        ephemeral: true,
        tenantId: sess.sid,
        mode: 'DEMO_EPHEMERAL_MEMORY',
        pushed: 0,
        pulled: 0,
        conflicts: 0,
        summary: { pendingTotal: 0, retryQueueCount: 0, conflictCount: 0 },
        targets: { sqliteConnected: false, postgresConnected: false, firebaseConnected: false }
      });
    }

    // 2. Workspace & Print Branding
    if (colKeyRaw === 'workspace') {
      if (parts[1] === 'normalized-summary') {
        return res.json({
          ok: true,
          sandbox: true,
          tenantId: sess.sid,
          summary: {
            timetablesCount: ensureList('timetables').length,
            transportRoutesCount: ensureList('transportRoutes').length,
            libraryBooksCount: ensureList('libraryBooks').length,
            libraryCirculationCount: ensureList('libraryCirculation').length,
            hostelRoomsCount: ensureList('hostelRooms').length,
            payrollCount: ensureList('payroll').length,
            expensesCount: ensureList('expenses').length,
            alumniCount: ensureList('alumni').length,
            visitorPassesCount: ensureList('visitorPasses').length
          }
        });
      }
      if (parts[1] === 'migrate-normalized') {
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, migrated: { ok: true, sandbox: true } });
      }
      const ws = sess.collections.get('workspace') || { tenantId: sess.sid, schoolName: 'Al-Huda International Academy' };
      const schemas = sess.collections.get('tableSchemas') || {};
      if (method === 'GET' || method === 'HEAD') {
        return res.json({
          ok: true,
          sandbox: true,
          tenantId: sess.sid,
          workspace: { ...ws, tenantId: sess.sid, tableSchemas: cloneJson(schemas) }
        });
      }
      const b = req.body && typeof req.body === 'object' ? req.body : {};
      const nextWs = {
        ...ws,
        ...b,
        tenantId: sess.sid,
        updatedAt: new Date().toISOString()
      };
      if (b.tableSchemas && typeof b.tableSchemas === 'object') {
        sess.collections.set('tableSchemas', { ...schemas, ...b.tableSchemas });
      }
      if (b.printBranding !== undefined) {
        sess.collections.set('printBranding', b.printBranding);
      }
      sess.collections.set('workspace', nextWs);
      return res.json({ ok: true, sandbox: true, ephemeral: true, tenantId: sess.sid, workspace: nextWs });
    }

    if (colKeyRaw === 'print-branding') {
      const ws = sess.collections.get('workspace') || {};
      if (method === 'GET' || method === 'HEAD') {
        return res.json({
          ok: true,
          sandbox: true,
          tenantId: sess.sid,
          schoolName: ws.schoolName || 'Al-Huda International Academy',
          printBranding: sess.collections.get('printBranding') ?? null
        });
      }
      if (method === 'DELETE') {
        sess.collections.set('printBranding', null);
        return res.json({ ok: true, sandbox: true, ephemeral: true, tenantId: sess.sid, reset: true });
      }
      const incoming = req.body?.printBranding || req.body || {};
      const savedBranding = { ...incoming, updatedAt: new Date().toISOString() };
      sess.collections.set('printBranding', savedBranding);
      if (incoming.schoolName) {
        sess.collections.set('workspace', { ...ws, schoolName: incoming.schoolName });
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true, tenantId: sess.sid, printBranding: savedBranding });
    }

    // 3. Dynamic Table Schemas (/api/school/table-schemas*)
    if (colKeyRaw === 'table-schemas') {
      const schemas = sess.collections.get('tableSchemas') || {};
      if (method === 'GET' || method === 'HEAD') {
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, schemas });
      }
      const tableId = parts[1] ? decodeURIComponent(parts[1]) : '';
      if (!tableId) {
        return res.json({ ok: true, sandbox: true, schemas });
      }
      if (!schemas[tableId]) {
        schemas[tableId] = {
          tableId,
          customTitle: '',
          hiddenColumns: [],
          hiddenColumnLabels: [],
          hiddenFormFields: [],
          renamedHeaders: {},
          renamedHeadersByLabel: {},
          customColumns: [],
          customRows: [],
          customCells: {},
          cellMeta: {}
        };
      }
      const tSchema = schemas[tableId];
      if (parts[2] === 'columns' && parts[3] && method === 'DELETE') {
        const colId = decodeURIComponent(parts[3]);
        tSchema.customColumns = (tSchema.customColumns || []).filter((c) => c.id !== colId);
        return res.json({ ok: true, sandbox: true, ephemeral: true, schema: tSchema, schemas });
      }
      if (parts[2] === 'rows') {
        const rowKey = parts[3] ? decodeURIComponent(parts[3]) : makeId('ROW');
        if (method === 'POST') {
          const newRow = {
            rowKey,
            rowLabel: String(req.body?.rowLabel || ''),
            values: req.body?.values || {},
            submittedByName: actorName,
            submittedByRole: reqRole,
            createdAt: new Date().toISOString()
          };
          tSchema.customRows = [newRow, ...(tSchema.customRows || [])];
          return res.json({ ok: true, sandbox: true, ephemeral: true, row: newRow, schema: tSchema, schemas });
        }
        if (method === 'PUT') {
          tSchema.customRows = (tSchema.customRows || []).map((r) =>
            r.rowKey === rowKey ? { ...r, ...(req.body || {}), rowKey } : r
          );
          return res.json({ ok: true, sandbox: true, ephemeral: true, schema: tSchema, schemas });
        }
        if (method === 'DELETE') {
          tSchema.customRows = (tSchema.customRows || []).filter((r) => r.rowKey !== rowKey);
          return res.json({ ok: true, sandbox: true, ephemeral: true, schema: tSchema, schemas });
        }
      }
      if (parts[2] === 'cells' && parts[3] && parts[4] && method === 'DELETE') {
        const rk = decodeURIComponent(parts[3]);
        const ck = decodeURIComponent(parts[4]);
        if (tSchema.customCells?.[rk]) {
          delete tSchema.customCells[rk][ck];
        }
        return res.json({ ok: true, sandbox: true, ephemeral: true, schema: tSchema, schemas });
      }
      if (method === 'DELETE') {
        delete schemas[tableId];
        return res.json({ ok: true, sandbox: true, ephemeral: true, deleted: tableId, schemas });
      }
      if (method === 'PUT') {
        schemas[tableId] = { ...tSchema, ...(req.body || {}), tableId };
        return res.json({ ok: true, sandbox: true, ephemeral: true, schema: schemas[tableId], schemas });
      }
      return res.json({ ok: true, sandbox: true, schemas });
    }

    // 4. Governance & Access Control Policies
    if (colKeyRaw === 'qr-scanner' && parts[1] === 'access') {
      const current = sess.collections.get('qrScannerAccess') || getDefaultQrScannerAccessPolicy();
      if (method === 'GET' || method === 'HEAD') {
        const roleCfg = current.roles?.[reqRole] || { enabled: isOwner };
        return res.json({
          ok: true,
          sandbox: true,
          tenantId: sess.sid,
          allowed: isOwner || Boolean(roleCfg.enabled),
          permissions: isOwner ? current.roles.owner : roleCfg,
          policy: current
        });
      }
      if (!isOwner) {
        return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: 'Only School Owner can modify QR scanner access.' });
      }
      const b = req.body || {};
      const next = {
        ...current,
        ...b,
        roles: {
          ...current.roles,
          ...(b.roles || {})
        },
        updatedBy: actorName,
        updatedAt: new Date().toISOString()
      };
      sess.collections.set('qrScannerAccess', next);
      return res.json({ ok: true, sandbox: true, ephemeral: true, tenantId: sess.sid, policy: next });
    }

    if (colKeyRaw === 'print-verifications') {
      const list = ensureList('printVerifications');
      if (method === 'GET' || method === 'HEAD') {
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, verifications: list, scanLogs: ensureList('qrScanLogs') });
      }
      if (parts[2] === 'revoke' && itemId) {
        const idx = list.findIndex((p) => p.id === itemId || p.printId === itemId);
        if (idx !== -1) {
          list[idx] = { ...list[idx], status: 'REVOKED', revokeReason: req.body?.reason || 'Revoked in Demo', revokedBy: actorName, revokedAt: new Date().toISOString() };
        }
        return res.json({ ok: true, sandbox: true, ephemeral: true, verification: list[idx] || null });
      }
      const pId = req.body?.printId || makeId('PRT');
      const rec = {
        ...(req.body || {}),
        id: makeId('PV'),
        printId: pId,
        tenantId: sess.sid,
        status: 'ACTIVE',
        scanCount: 0,
        generatedBy: actorName,
        generatedByRole: reqRole,
        qrToken: req.body?.qrToken || `SCS|${pId}|DEMO`,
        printedAt: new Date().toISOString()
      };
      list.unshift(rec);
      return res.status(201).json({ ok: true, sandbox: true, ephemeral: true, verification: rec });
    }

    if (colKeyRaw === 'qr-verify') {
      const code = String(req.body?.code || req.body?.qrToken || '').trim();
      const verifications = ensureList('printVerifications');
      const matched = verifications.find((v) => v.printId === code || v.qrToken === code || code.includes(v.printId));
      const verdict = matched ? (matched.status === 'REVOKED' ? 'REVOKED' : 'VERIFIED_AUTHENTIC') : 'UNREGISTERED_OR_DEMO';
      if (matched) {
        matched.scanCount = Number(matched.scanCount || 0) + 1;
        matched.lastScannedAt = new Date().toISOString();
      }
      return res.json({
        ok: true,
        sandbox: true,
        verdict,
        isReal: Boolean(matched && matched.status !== 'REVOKED'),
        verification: matched || null,
        scanLog: { id: makeId('QSL'), scannedCode: code, verdict, createdAt: new Date().toISOString() }
      });
    }

    if (colKeyRaw === 'barcode-lookup') {
      const q = String(req.query?.code || req.query?.q || '').trim().toLowerCase();
      const hitStu = ensureList('students').find((s) => s.id.toLowerCase() === q || String(s.rollNo || '').toLowerCase() === q);
      return res.json({ ok: true, sandbox: true, match: hitStu ? { type: 'student', record: hitStu } : null });
    }

    if (colKeyRaw === 'academic-docs') {
      const policy = sess.collections.get('academicDocPolicy') || getDefaultAcademicDocPolicyDemo();
      const effFor = (r) => isOwner
        ? { isOwner: true, canIssueResultCard: true, canIssueMarksheet: true, canCustomize: true, canDelegateAccess: true }
        : { isOwner: false, ...(policy.roleAccess?.[r] || { canIssueResultCard: false, canIssueMarksheet: false, canCustomize: false }), canDelegateAccess: false };

      if (parts[1] === 'policy') {
        if (method === 'GET' || method === 'HEAD') {
          return res.json({ ok: true, sandbox: true, tenantId: sess.sid, policy, effective: effFor(reqRole) });
        }
        if (req.body?.roleAccess !== undefined && !isOwner) {
          return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: 'Only School Owner can grant or revoke Result Card / Marksheet access.' });
        }
        const nextPolicy = {
          ...policy,
          ...(req.body || {}),
          roleAccess: { ...policy.roleAccess, ...(req.body?.roleAccess || {}) },
          marksheetConfig: { ...policy.marksheetConfig, ...(req.body?.marksheetConfig || {}) },
          resultCardConfig: { ...policy.resultCardConfig, ...(req.body?.resultCardConfig || {}) },
          certificateConfig: { ...policy.certificateConfig, ...(req.body?.certificateConfig || {}) },
          characterCertConfig: { ...policy.characterCertConfig, ...(req.body?.characterCertConfig || {}) },
          bonafideCertConfig: { ...policy.bonafideCertConfig, ...(req.body?.bonafideCertConfig || {}) }
        };
        sess.collections.set('academicDocPolicy', nextPolicy);
        return res.json({ ok: true, sandbox: true, ephemeral: true, tenantId: sess.sid, policy: nextPolicy, effective: effFor(reqRole) });
      }
      const issuances = ensureList('academicDocIssuances');
      if (parts[1] === 'issuances' && parts[3] === 'release') {
        const idx = issuances.findIndex((d) => d.id === parts[2]);
        if (idx !== -1) issuances[idx].releasedToFamily = Boolean(req.body?.releasedToFamily);
        return res.json({ ok: true, sandbox: true, ephemeral: true, id: parts[2], releasedToFamily: Boolean(req.body?.releasedToFamily) });
      }
      if (parts[1] === 'issuances' && method === 'GET') {
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, issuances });
      }
      if (parts[1] === 'issue' && method === 'POST') {
        const rec = {
          ...(req.body || {}),
          id: makeId(req.body?.docType === 'marksheet' ? 'DMC' : 'RC'),
          tenantId: sess.sid,
          issuedByRole: reqRole,
          issuedByName: actorName,
          releasedToFamily: isOwner && Boolean(req.body?.releasedToFamily),
          createdAt: new Date().toISOString()
        };
        issuances.unshift(rec);
        return res.status(201).json({ ok: true, sandbox: true, ephemeral: true, issuance: rec });
      }
    }

    if (colKeyRaw === 'compliance-profile') {
      const current = sess.collections.get('complianceProfile') || getDefaultComplianceProfileDemo();
      if (method === 'GET' || method === 'HEAD') {
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, profile: current });
      }
      const next = { ...current, ...(req.body || {}), ssoProviders: { ...current.ssoProviders, ...(req.body?.ssoProviders || {}) } };
      sess.collections.set('complianceProfile', next);
      return res.json({ ok: true, sandbox: true, ephemeral: true, profile: next });
    }

    if (colKeyRaw === 'compliance-consent') {
      const current = sess.collections.get('complianceProfile') || getDefaultComplianceProfileDemo();
      const sidTarget = String(req.body?.studentId || '').trim();
      if (!sidTarget) return res.status(400).json({ ok: false, message: 'studentId is required.' });
      current.studentConsents = current.studentConsents || {};
      current.studentConsents[sidTarget] = {
        biometricGranted: Boolean(req.body?.biometricGranted),
        directoryOptOut: Boolean(req.body?.directoryOptOut),
        guardianSignedBy: String(req.body?.guardianSignedBy || 'Guardian / Parent'),
        updatedAt: new Date().toISOString()
      };
      sess.collections.set('complianceProfile', current);
      return res.json({ ok: true, sandbox: true, ephemeral: true, consent: current.studentConsents[sidTarget], profile: current });
    }

    if (colKeyRaw === 'dsar-export') {
      const sidTarget = itemId || 'ST-1001';
      const current = sess.collections.get('complianceProfile') || getDefaultComplianceProfileDemo();
      const stu = ensureList('students').find((s) => s.id === sidTarget || s.rollNo === sidTarget) || null;
      return res.json({
        ok: true,
        sandbox: true,
        exportedAt: new Date().toISOString(),
        standard: 'GDPR Art. 15 & US FERPA Subject Access Package',
        tenantId: sess.sid,
        studentId: sidTarget,
        consentRecord: current.studentConsents?.[sidTarget] || null,
        studentProfile: stu,
        feeLedger: ensureList('fees').filter((f) => f.studentId === sidTarget || f.rollNo === sidTarget),
        paymentTransactions: ensureList('paymentTransactions').filter((t) => t.studentId === sidTarget || t.rollNo === sidTarget),
        attendanceHistory: ensureList('attendance').filter((a) => a.studentId === sidTarget || a.rollNo === sidTarget)
      });
    }

    // 5. Attendance sub-routes (/api/school/attendance/*)
    if (colKeyRaw === 'attendance') {
      const sub = (parts[1] || '').toLowerCase();
      if (sub === 'policy') {
        const current = sess.collections.get('attendancePolicy') || getDefaultAttendancePolicy();
        if (method === 'GET' || method === 'HEAD') {
          return res.json({ ok: true, sandbox: true, tenantId: sess.sid, policy: current });
        }
        const b = req.body || {};
        const next = {
          ...current,
          ...b,
          categories: { ...current.categories, ...(b.categories || {}) },
          roleAccess: {
            principal: { ...current.roleAccess.principal, ...(b.roleAccess?.principal || {}) },
            teacher: { ...current.roleAccess.teacher, ...(b.roleAccess?.teacher || {}) },
            staff: { ...current.roleAccess.staff, ...(b.roleAccess?.staff || {}) },
            student: { ...current.roleAccess.student, ...(b.roleAccess?.student || {}) }
          }
        };
        sess.collections.set('attendancePolicy', next);
        return res.json({ ok: true, sandbox: true, ephemeral: true, tenantId: sess.sid, policy: next });
      }
      if (sub === 'face-profiles' || sub === 'fingerprint-profiles') {
        const listKey = sub === 'face-profiles' ? 'faceProfiles' : 'fingerprintProfiles';
        const profiles = ensureList(listKey);
        if (method === 'GET' || method === 'HEAD') {
          return res.json({ ok: true, sandbox: true, tenantId: sess.sid, profiles });
        }
        if (method === 'DELETE' && parts[2]) {
          const delId = decodeURIComponent(parts[2]);
          const next = profiles.filter((p) => p.id !== delId);
          sess.collections.set(listKey, next);
          return res.json({ ok: true, sandbox: true, ephemeral: true, id: delId, profiles: next });
        }
        const rec = { ...(req.body || {}), id: req.body?.id || makeId(sub === 'face-profiles' ? 'FP' : 'FG'), tenantId: sess.sid, updatedAt: new Date().toISOString() };
        const idx = profiles.findIndex((p) => p.id === rec.id);
        if (idx !== -1) profiles[idx] = rec;
        else profiles.unshift(rec);
        return res.json({ ok: true, sandbox: true, ephemeral: true, profile: rec, profiles });
      }
      if (sub === 'hardware-devices') {
        const devices = ensureList('hardwareDevices');
        if (method === 'GET' || method === 'HEAD') {
          return res.json({ ok: true, sandbox: true, tenantId: sess.sid, devices });
        }
        if (method === 'DELETE' && parts[2]) {
          const delId = decodeURIComponent(parts[2]);
          const next = devices.filter((d) => d.id !== delId);
          sess.collections.set('hardwareDevices', next);
          return res.json({ ok: true, sandbox: true, ephemeral: true, id: delId, devices: next });
        }
        if (method === 'PATCH' && parts[2]) {
          const updId = decodeURIComponent(parts[2]);
          const idx = devices.findIndex((d) => d.id === updId);
          if (idx !== -1) devices[idx] = { ...devices[idx], ...(req.body || {}) };
          return res.json({ ok: true, sandbox: true, ephemeral: true, device: devices[idx] || null, devices });
        }
        const dev = { ...(req.body || {}), id: makeId('DEV'), tenantId: sess.sid, status: 'ONLINE' };
        devices.unshift(dev);
        return res.status(201).json({ ok: true, sandbox: true, ephemeral: true, device: dev, devices });
      }
      if (sub === 'mark-all' && method === 'POST') {
        const list = ensureList('attendance');
        const date = String(req.body?.date || new Date().toISOString().slice(0, 10));
        const status = String(req.body?.status || 'Present');
        for (const st of ensureList('students')) {
          if (!req.body?.grade || req.body.grade === 'All' || st.grade === req.body.grade) {
            st.status = status;
            list.unshift({
              id: makeId('ATT'),
              tenantId: sess.sid,
              memberCategory: 'student',
              studentId: st.id,
              rollNo: st.rollNo,
              studentName: st.name || st.fullName,
              grade: st.grade,
              status,
              date,
              checkInTime: '08:00 AM',
              markedByRole: reqRole
            });
          }
        }
        return res.json({ ok: true, sandbox: true, ephemeral: true, attendance: list });
      }
      if (sub === 'hardware-punch' && method === 'POST') {
        const list = ensureList('attendance');
        const rec = {
          ...(req.body || {}),
          id: makeId('ATT'),
          tenantId: sess.sid,
          date: new Date().toISOString().slice(0, 10),
          checkInTime: new Date().toTimeString().slice(0, 5),
          status: 'Present',
          verificationMode: 'hardware_rfid'
        };
        list.unshift(rec);
        return res.json({ ok: true, sandbox: true, ephemeral: true, attendance: rec });
      }
    }

    // 6. Payment Gateways & Transactions (Read-Only in Demo)
    if (colKeyRaw === 'payment-gateways') {
      return res.json({
        ok: true,
        sandbox: true,
        tenantId: sess.sid,
        canManage: isOwner,
        gateways: ensureList('paymentGateways'),
        settings: sess.collections.get('gatewaySettings') || getDefaultSchoolGatewaySettings()
      });
    }
    if (colKeyRaw === 'payment-transactions') {
      const txns = ensureList('paymentTransactions');
      const totalCollected = txns.filter((t) => t.status === 'VERIFIED' || t.status === 'SETTLED').reduce((s, t) => s + Number(t.totalAmount || 0), 0);
      return res.json({
        ok: true,
        sandbox: true,
        tenantId: sess.sid,
        transactions: txns,
        summary: { totalCount: txns.length, totalCollected, pendingVerificationCount: txns.filter((t) => t.status === 'PENDING_VERIFICATION').length }
      });
    }

    // 7. Finance & Fees sub-routes
    if (colKeyRaw === 'finance' && parts[1] === 'monitoring') {
      const fees = ensureList('fees');
      const students = ensureList('students');
      const reconciliations = ensureList('reconciliations');
      const pettyVouchers = ensureList('pettyVouchers');
      const grossRevenue = fees.filter((f) => String(f.status).toUpperCase() === 'PAID').reduce((s, f) => s + Number(f.paidAmount || f.total || 0), 0);
      const totalDueBakaya = students.reduce((s, st) => s + Number(st.dueBakaya || 0), 0);
      const pettyOut = pettyVouchers.reduce((s, v) => s + Number(v.amount || 0), 0);
      return res.json({
        ok: true,
        sandbox: true,
        tenantId: sess.sid,
        branchId: 'ALL',
        branchName: 'All Campus Branches',
        wingId: 'ALL',
        wingName: 'All Academic Wings',
        summary: {
          cashFlow: {
            openingVaultCash: 0,
            cashInflow: 0,
            bankMeezanInflow: 0,
            bankHblInflow: 0,
            digitalInflow: grossRevenue,
            grossRevenue,
            pettyExpensesOutflow: pettyOut,
            staffPayrollOutflow: 0,
            netCashPosition: Math.max(0, grossRevenue - pettyOut)
          },
          collectorBreakdown: { accountantCollected: grossRevenue, accountantReceiptsCount: 1, principalCollected: 0, principalReceiptsCount: 0, ownerOnlineCollected: 0, ownerReceiptsCount: 0 },
          channelMix: { cash: 0, meezan: 0, hbl: 0, digital: grossRevenue },
          pendingDues: { totalDueBakaya, defaulterStudentsCount: students.filter((s) => Number(s.dueBakaya || 0) > 0).length, pendingChallansCount: fees.filter((f) => f.status === 'PENDING').length, overdueChallansCount: fees.filter((f) => f.status === 'OVERDUE').length, recoveryRatePct: 84, byGrade: [] },
          dailyRevenueSeries: [],
          closingsSummary: { totalClosings: reconciliations.length, pendingOwnerReviewCount: 0, flaggedCount: 0, approvedCount: reconciliations.length, latestClosing: reconciliations[0] || null },
          paymentGateways: { pendingVerificationCount: 0, pendingVerificationAmount: 0, verifiedGatewayCount: 1, verifiedGatewayAmount: grossRevenue },
          pettyVouchers
        }
      });
    }

    if (colKeyRaw === 'fees') {
      const sub = (parts[1] || '').toLowerCase();
      const fees = ensureList('fees');
      if (sub === 'collect' && method === 'POST') {
        const feeId = String(req.body?.id || req.body?.feeId || '').trim();
        const challanNo = String(req.body?.challanNo || '').trim();
        let target = fees.find((f) => (feeId && f.id === feeId) || (challanNo && f.challanNo === challanNo));
        const payAmt = Number(req.body?.amount || req.body?.paidAmount || target?.total || 0);
        if (target) {
          target.status = 'PAID';
          target.paidAmount = payAmt || target.total;
          target.paymentMode = String(req.body?.paymentMode || 'Cash Counter');
          target.paidDate = new Date().toISOString().slice(0, 10);
          target.collectedBy = actorName;
        } else {
          target = {
            ...(req.body || {}),
            id: makeId('FEE'),
            tenantId: sess.sid,
            challanNo: challanNo || `CH-${Date.now().toString().slice(-4)}`,
            total: payAmt,
            paidAmount: payAmt,
            status: 'PAID',
            paidDate: new Date().toISOString().slice(0, 10),
            collectedBy: actorName,
            collectorRole: reqRole
          };
          fees.unshift(target);
        }
        return res.json({ ok: true, sandbox: true, ephemeral: true, message: 'Fee collected in sandbox.', fee: target });
      }
      if (sub === 'bulk-generate' && method === 'POST') {
        const month = String(req.body?.month || 'Next Month');
        const generated = [];
        for (const st of ensureList('students')) {
          const ch = {
            id: makeId('FEE'),
            tenantId: sess.sid,
            branchId: st.branchId || DEFAULT_BRANCH_ID,
            wingId: st.wingId || DEFAULT_WING_ID,
            challanNo: `CHLN-${Date.now().toString().slice(-4)}-${st.rollNo}`,
            studentId: st.id,
            studentName: st.name || st.fullName,
            rollNo: st.rollNo,
            grade: st.grade,
            month,
            tuition: Number(st.feeAmount || 20000),
            labFee: Number(req.body?.labFee ?? 1500),
            discount: 0,
            total: Number(st.feeAmount || 20000) + Number(req.body?.labFee ?? 1500),
            paidAmount: 0,
            status: 'PENDING',
            collectorRole: reqRole,
            dueDate: req.body?.dueDate || new Date().toISOString().slice(0, 10)
          };
          fees.unshift(ch);
          generated.push(ch);
        }
        return res.json({ ok: true, sandbox: true, ephemeral: true, count: generated.length, generated });
      }
      if (sub === 'defaulters') {
        const defaulters = ensureList('students').filter((s) => Number(s.dueBakaya || 0) > 0 || String(s.feeStatus).toUpperCase() === 'OVERDUE' || String(s.feeStatus).toUpperCase() === 'PENDING');
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, count: defaulters.length, totalArrears: defaulters.reduce((sum, d) => sum + Number(d.dueBakaya || d.feeAmount || 0), 0), defaulters });
      }
      if (sub === 'reminders') {
        if (parts[2] === 'logs') return res.json({ ok: true, sandbox: true, tenantId: sess.sid, logs: [] });
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, schedule: { enabled: false, channel: 'WHATSAPP', dayOfMonth: 10 }, reminders: [] });
      }
    }

    if (colKeyRaw === 'reconciliation' && parts[1] && parts[2] === 'verify' && method === 'PUT') {
      const list = ensureList('reconciliations');
      const idx = list.findIndex((r) => r.id === itemId);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ownerApprovalStatus: req.body?.ownerApprovalStatus || 'Verified & Approved by Owner', approvedBy: actorName, approvedAt: new Date().toISOString() };
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true, reconciliation: list[idx] || null });
    }

    // 8. Live Classes (/api/school/live-classes/*)
    if (colKeyRaw === 'live-classes') {
      const sub = (parts[1] || '').toLowerCase();
      if (sub === 'policy' || sub === 'access-control') {
        const current = sess.collections.get('livePolicy') || getDefaultLiveClassPolicyDemo();
        const rolePerm = isOwner ? { enabled: true, canHostMeetings: true, canStartOrOverrideClass: true, canSilentObserve: true, canAssignLiveSubstitute: true, canMuteOrEndRooms: true, canGoLiveTimetable: true, canScheduleExtraClass: true, canHostParentPtm: true, canShareScreenAndWhiteboard: true, canCommitVirtualAttendance: true } : (current.roleAccess?.[reqRole] || { enabled: true });
        if (method === 'GET' || method === 'HEAD') {
          return res.json({
            ok: true,
            sandbox: true,
            policy: current,
            effectiveAccess: { role: reqRole, isOwner, allowed: true, overrideActive: false, overrideExpired: false, expiresAt: '', permissions: rolePerm }
          });
        }
        const incoming = req.body?.policy || req.body || {};
        const nextPolicy = {
          ...current,
          ...incoming,
          roleAccess: {
            principal: { ...current.roleAccess.principal, ...(incoming.roleAccess?.principal || {}) },
            teacher: { ...current.roleAccess.teacher, ...(incoming.roleAccess?.teacher || {}) }
          }
        };
        sess.collections.set('livePolicy', nextPolicy);
        return res.json({ ok: true, sandbox: true, ephemeral: true, policy: nextPolicy });
      }
      if (sub === 'recordings') {
        if (method === 'GET' || method === 'HEAD') {
          return res.json({ ok: true, sandbox: true, recordings: [] });
        }
        return res.status(403).json({ ok: false, code: 'DEMO_ACTION_BLOCKED', message: 'Recording persistence is disabled in Live Demo.' });
      }
      const rooms = ensureList('liveRooms');
      if (sub === 'rooms') {
        if (parts[2] === 'sync-timetable' && method === 'POST') {
          return res.json({ ok: true, sandbox: true, syncedCount: rooms.length, rooms });
        }
        const roomId = parts[2] ? decodeURIComponent(parts[2]) : '';
        const roomAction = (parts[3] || '').toLowerCase();
        if (roomId && roomAction === 'whiteboard') {
          const room = rooms.find((r) => r.id === roomId);
          return res.json({ ok: true, sandbox: true, whiteboardState: room?.whiteboardState || { strokes: [] } });
        }
        if (roomId && (roomAction === 'start' || roomAction === 'join-token' || roomAction === 'controls' || roomAction === 'substitute' || roomAction === 'attendance-commit')) {
          const room = rooms.find((r) => r.id === roomId) || rooms[0];
          if (room && roomAction === 'start') {
            room.status = 'LIVE';
            room.startedAt = new Date().toISOString();
          }
          if (room && req.body?.teacherName && roomAction === 'substitute') {
            room.teacherName = req.body.teacherName;
            room.hostName = req.body.teacherName;
          }
          return res.json({
            ok: true,
            sandbox: true,
            ephemeral: true,
            room,
            joinToken: `demo-room-${roomId}-${reqRole}`,
            signalingUrl: '',
            iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }]
          });
        }
        if (method === 'GET' || method === 'HEAD') {
          return res.json({ ok: true, sandbox: true, tenantId: sess.sid, rooms });
        }
        if (method === 'POST') {
          const newRoom = { ...(req.body || {}), id: makeId('ROOM'), tenantId: sess.sid, status: req.body?.status || 'SCHEDULED', createdAt: new Date().toISOString() };
          rooms.unshift(newRoom);
          return res.status(201).json({ ok: true, sandbox: true, ephemeral: true, room: newRoom, rooms });
        }
      }
    }

    // 9. Students / Admissions / Teachers specific sub-actions
    if (colKeyRaw === 'students') {
      if (parts[1] === 'promotions' && method === 'GET') {
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, logs: ensureList('promotionLogs') });
      }
      if ((parts[1] === 'promote' || parts[1] === 'promote-batch') && method === 'POST') {
        const toGrade = String(req.body?.toGrade || '');
        const ids = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
        let count = 0;
        for (const st of ensureList('students')) {
          if (ids.includes(st.id) || (req.body?.fromGrade && st.grade === req.body.fromGrade)) {
            if (toGrade) st.grade = toGrade;
            count++;
          }
        }
        ensureList('promotionLogs').unshift({ id: makeId('PRM'), toGrade, count, date: new Date().toISOString(), by: actorName });
        return res.json({ ok: true, sandbox: true, ephemeral: true, count, message: `Promoted ${count} student(s).` });
      }
      if (parts[2] === 'slc' && itemId && method === 'POST') {
        const st = ensureList('students').find((s) => s.id === itemId);
        if (st) st.status = 'ALUMNI';
        return res.json({ ok: true, sandbox: true, ephemeral: true, student: st || null, message: 'SLC issued in Demo.' });
      }
    }

    if (colKeyRaw === 'admissions' && parts[2] === 'approve' && itemId && method === 'POST') {
      const adm = ensureList('admissions').find((a) => a.id === itemId);
      if (adm) {
        adm.status = 'Approved';
        const newStudent = {
          id: makeId('ST'),
          tenantId: sess.sid,
          branchId: adm.branchId || DEFAULT_BRANCH_ID,
          wingId: adm.wingId || DEFAULT_WING_ID,
          fullName: adm.applicant,
          name: adm.applicant,
          grade: adm.appliedFor || 'Grade 9',
          section: adm.section || 'A',
          guardianName: adm.fatherName || 'Guardian',
          guardian: adm.fatherName || 'Guardian',
          guardianPhone: adm.phone || '',
          phone: adm.phone || '',
          feeAmount: Number(adm.tuitionFee || 20000),
          dueBakaya: 0,
          feeStatus: 'PENDING',
          status: 'Present'
        };
        ensureList('students').unshift(newStudent);
        return res.json({ ok: true, sandbox: true, ephemeral: true, admission: adm, student: newStudent });
      }
    }

    if (colKeyRaw === 'teachers' && parts[1] === 'salary' && parts[2] === 'disburse' && method === 'POST') {
      const tidTarget = String(req.body?.teacherId || '').trim();
      const tch = ensureList('teachers').find((t) => t.id === tidTarget);
      if (tch) {
        tch.salaryStatus = 'Disbursed';
        tch.salaryPaid = true;
        tch.remainingSalaryArrears = 0;
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true, teacher: tch || null });
    }

    if (colKeyRaw === 'compliance-scan') {
      return res.json({
        ok: true,
        sandbox: true,
        tenantId: sess.sid,
        complianceScore: 98.4,
        totalAuditItems: SCHOOL_COMPLIANCE_ITEMS.length,
        compliantCount: SCHOOL_COMPLIANCE_ITEMS.filter((c) => c.status === 'Compliant & Verified').length,
        actionRequiredCount: SCHOOL_COMPLIANCE_ITEMS.filter((c) => c.status !== 'Compliant & Verified').length,
        complianceItems: SCHOOL_COMPLIANCE_ITEMS
      });
    }

    if (colKeyRaw === 'library-circulation' && parts[1] === 'alerts') {
      return res.json({ ok: true, sandbox: true, tenantId: sess.sid, alerts: [] });
    }

    // 10. Canonical List/Item CRUD Mapping for all remaining School resources
    const resourceMap = {
      branches: { store: 'branches', listKey: 'branches', itemKey: 'branch' },
      wings: { store: 'wings', listKey: 'wings', itemKey: 'wing' },
      students: { store: 'students', listKey: 'students', itemKey: 'student' },
      admissions: { store: 'admissions', listKey: 'admissions', itemKey: 'admission' },
      teachers: { store: 'teachers', listKey: 'teachers', itemKey: 'teacher' },
      staff: { store: 'staff', listKey: 'staff', itemKey: 'staffMember' },
      principals: { store: 'principals', listKey: 'principals', itemKey: 'principal' },
      fees: { store: 'fees', listKey: 'fees', itemKey: 'fee' },
      challans: { store: 'fees', listKey: 'fees', itemKey: 'fee' },
      attendance: { store: 'attendance', listKey: 'attendance', itemKey: 'record' },
      exams: { store: 'exams', listKey: 'exams', itemKey: 'exam' },
      results: { store: 'results', listKey: 'results', itemKey: 'result' },
      homework: { store: 'homework', listKey: 'homework', itemKey: 'homework' },
      'homework-submissions': { store: 'homeworkSubmissions', listKey: 'submissions', itemKey: 'submission' },
      'study-materials': { store: 'studyMaterials', listKey: 'materials', itemKey: 'material' },
      messages: { store: 'messages', listKey: 'messages', itemKey: 'message' },
      leaves: { store: 'leaves', listKey: 'leaves', itemKey: 'leave' },
      concessions: { store: 'concessions', listKey: 'concessions', itemKey: 'concession' },
      complaints: { store: 'complaints', listKey: 'complaints', itemKey: 'complaint' },
      'lesson-plans': { store: 'lessonPlans', listKey: 'lessonPlans', itemKey: 'lessonPlan' },
      substitutions: { store: 'substitutions', listKey: 'substitutions', itemKey: 'substitution' },
      'audit-logs': { store: 'auditLogs', listKey: 'logs', itemKey: 'log' },
      reconciliation: { store: 'reconciliations', listKey: 'reconciliations', itemKey: 'reconciliation' },
      'petty-vouchers': { store: 'pettyVouchers', listKey: 'vouchers', itemKey: 'voucher' },
      'master-invoices': { store: 'masterInvoices', listKey: 'invoices', itemKey: 'invoice' },
      'promissory-bonds': { store: 'promissoryBonds', listKey: 'bonds', itemKey: 'bond' },
      announcements: { store: 'announcements', listKey: 'announcements', itemKey: 'announcement' },
      'portal-users': { store: 'portalUsers', listKey: 'users', itemKey: 'user' },
      timetables: { store: 'timetables', listKey: 'timetables', itemKey: 'timetable' },
      'transport-routes': { store: 'transportRoutes', listKey: 'transportRoutes', itemKey: 'route' },
      'library-books': { store: 'libraryBooks', listKey: 'libraryBooks', itemKey: 'book' },
      'library-circulation': { store: 'libraryCirculation', listKey: 'libraryCirculations', itemKey: 'circulation' },
      'hostel-rooms': { store: 'hostelRooms', listKey: 'hostelRooms', itemKey: 'room' },
      payroll: { store: 'payroll', listKey: 'staffPayrolls', itemKey: 'payroll' },
      alumni: { store: 'alumni', listKey: 'alumniList', itemKey: 'alumnus' },
      'visitor-passes': { store: 'visitorPasses', listKey: 'visitorGatePasses', itemKey: 'pass' },
      'medical-records': { store: 'medicalRecords', listKey: 'studentMedicalRecords', itemKey: 'record' },
      'disciplinary-incidents': { store: 'disciplinaryIncidents', listKey: 'disciplinaryIncidents', itemKey: 'incident' },
      assets: { store: 'assets', listKey: 'schoolAssets', itemKey: 'asset' },
      'stock-logs': { store: 'stockLogs', listKey: 'stockInOutLogs', itemKey: 'stockLog' },
      expenses: { store: 'expenses', listKey: 'schoolExpenses', itemKey: 'expense' },
      events: { store: 'events', listKey: 'schoolEventsList', itemKey: 'event' },
      'campus-feed': { store: 'campusFeed', listKey: 'campusFeedPosts', itemKey: 'post' },
      inspections: { store: 'inspections', listKey: 'dailyInspectionLogs', itemKey: 'inspection' },
      syllabus: { store: 'syllabus', listKey: 'syllabusTracker', itemKey: 'syllabus' }
    };

    const meta = resourceMap[colKeyRaw] || {
      store: `custom_${colKeyRaw.replace(/[^a-z0-9_-]/gi, '_')}`,
      listKey: 'items',
      itemKey: 'item'
    };
    const items = ensureList(meta.store);

    // Special nested sub-actions on homework / study-materials / messages
    if (colKeyRaw === 'homework' && parts[2] === 'submit' && itemId && method === 'POST') {
      const subRec = { ...(req.body || {}), id: makeId('HSUB'), homeworkId: itemId, tenantId: sess.sid, submittedAt: new Date().toISOString() };
      ensureList('homeworkSubmissions').unshift(subRec);
      return res.status(201).json({ ok: true, sandbox: true, ephemeral: true, submission: subRec });
    }
    if (colKeyRaw === 'homework' && parts[1] === 'submissions' && parts[3] === 'review' && method === 'PUT') {
      const subs = ensureList('homeworkSubmissions');
      const idx = subs.findIndex((s) => s.id === parts[2]);
      if (idx !== -1) subs[idx] = { ...subs[idx], ...(req.body || {}), reviewedBy: actorName };
      return res.json({ ok: true, sandbox: true, ephemeral: true, submission: subs[idx] || null });
    }
    if (colKeyRaw === 'messages' && parts[2] === 'reply' && itemId && method === 'POST') {
      const idx = items.findIndex((m) => m.id === itemId);
      if (idx !== -1) {
        items[idx] = { ...items[idx], reply: req.body?.reply || '', replyBy: actorName, replyDate: new Date().toISOString(), status: 'Replied' };
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true, id: itemId, reply: req.body?.reply || '', replyBy: actorName, status: 'Replied' });
    }
    if (colKeyRaw === 'results' && parts[1] === 'bulk' && method === 'POST') {
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
      const saved = entries.map((e) => ({ ...e, id: makeId('RES'), tenantId: sess.sid }));
      items.unshift(...saved);
      return res.status(201).json({ ok: true, sandbox: true, ephemeral: true, count: saved.length, savedCount: saved.length, results: saved });
    }

    if (method === 'GET' || method === 'HEAD') {
      if (itemId) {
        const found = items.find((it) => String(it?.id || '') === itemId) || null;
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, item: found, [meta.itemKey]: found, [meta.listKey]: items });
      }
      return res.json({
        ok: true,
        sandbox: true,
        tenantId: sess.sid,
        planId: sess.planId,
        role: reqRole,
        total: items.length,
        items,
        records: items,
        [meta.listKey]: items
      });
    }

    if (method === 'POST') {
      const payload = req.body && typeof req.body === 'object' ? { ...req.body } : {};
      const newId = String(payload.id || makeId(meta.store.toUpperCase().slice(0, 4)));
      const record = { ...payload, id: newId, tenantId: sess.sid, sandbox: true, createdAt: new Date().toISOString() };
      items.unshift(record);
      return res.status(200).json({ ok: true, sandbox: true, ephemeral: true, id: newId, item: record, record, [meta.itemKey]: record, [meta.listKey]: items });
    }

    if (method === 'PUT' || method === 'PATCH') {
      const payload = req.body && typeof req.body === 'object' ? { ...req.body } : {};
      const targetId = itemId || String(payload.id || '');
      if (targetId) {
        const idx = items.findIndex((it) => String(it?.id || '') === targetId);
        if (idx !== -1) {
          items[idx] = { ...items[idx], ...payload, id: targetId, updatedAt: new Date().toISOString() };
          return res.json({ ok: true, sandbox: true, ephemeral: true, item: items[idx], [meta.itemKey]: items[idx], [meta.listKey]: items });
        }
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true, [meta.listKey]: items });
    }

    if (method === 'DELETE') {
      if (itemId) {
        const filtered = items.filter((it) => String(it?.id || '') !== itemId);
        sess.collections.set(meta.store, filtered);
        return res.json({ ok: true, sandbox: true, ephemeral: true, deleted: true, id: itemId, deletedId: itemId, [meta.listKey]: filtered });
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true });
    }

    return res.json({ ok: true, sandbox: true, ephemeral: true });
  };

  // Middleware applied early on /api to enforce strict Demo Sandbox isolation & expiry
  const demoGuardMiddleware = (req, res, next) => {
    const rawToken = extractDemoToken(req);
    const fullPath = String(req.originalUrl || req.url || '').split('?')[0];

    // Public demo lifecycle endpoints handle their own tokens
    if (fullPath.startsWith('/api/public/demo/')) {
      return next();
    }

    if (!rawToken) {
      return next();
    }

    const verified = verifyDemoToken(rawToken);
    if (!verified.ok) {
      return res.status(410).json({
        ok: false,
        code: verified.code || 'DEMO_SESSION_EXPIRED',
        expired: true,
        redirectTo: '/#store',
        message: 'Your 1-hour Live Demo session has expired. Redirecting back to the SoftCodeSolution Store.'
      });
    }

    const sess = ensureInMemorySession(verified.payload);
    req.demoSandbox = sess;

    const blockCheck = isDemoRouteBlockedPath(fullPath, req.method, req.headers?.['content-type']);
    if (blockCheck.blocked) {
      return res.status(403).json({
        ok: false,
        code: 'DEMO_ACTION_BLOCKED',
        sandbox: true,
        message: blockCheck.reason
      });
    }

    // Intercept ALL /api/school/* requests inside Demo mode — strictly ephemeral in-memory!
    if (fullPath === '/api/school' || fullPath.startsWith('/api/school/')) {
      return handleDemoSchoolApi(req, res, sess);
    }

    return next();
  };

  const router = express.Router();

  router.post('/public/demo/start', (req, res) => {
    const now = Date.now();
    pruneExpired(now);

    const suite = normalizeSuite(req.body?.suite || req.query?.suite);
    if (!VALID_LIVE_DEMO_SUITES.has(suite)) {
      return res.status(400).json({
        ok: false,
        code: 'DEMO_SUITE_UNAVAILABLE',
        message: 'Interactive Live Demo is currently available only for Live Now suites (School & College ERP).'
      });
    }

    const ipHash = hashIp(getClientIp(req));
    const existingHeaderToken = extractDemoToken(req);
    const forceNew = Boolean(req.body?.forceNew || req.body?.reset);

    if (!forceNew && existingHeaderToken) {
      const check = verifyDemoToken(existingHeaderToken);
      if (check.ok && (!check.payload.ipHash || check.payload.ipHash === ipHash) && normalizeSuite(check.payload.suite) === suite) {
        const sess = ensureInMemorySession(check.payload);
        const remainingSec = Math.max(0, Math.floor((sess.exp - now) / 1000));
        return res.json({
          ok: true,
          reused: true,
          sandbox: true,
          token: existingHeaderToken,
          sid: sess.sid,
          demoId: sess.sid,
          suite: sess.suite,
          planId: sess.planId,
          role: sess.role,
          iat: sess.iat,
          exp: sess.exp,
          ttlSec: Math.floor(ttlMs / 1000),
          remainingSec,
          expiresAt: new Date(sess.exp).toISOString(),
          serverNow: now
        });
      }
    }

    // Per-IP anti-abuse rate limit & explicit restart cooldown check
    let bucket = ipRateBuckets.get(ipHash);
    if (!bucket) {
      bucket = { timestamps: [], lastStartAt: 0 };
      ipRateBuckets.set(ipHash, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < DEMO_RATE_WINDOW_MS);

    if (forceNew && cooldownMs > 0 && bucket.lastStartAt > 0 && now - bucket.lastStartAt < cooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - (now - bucket.lastStartAt)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        code: 'DEMO_RATE_LIMITED',
        retryAfterSec,
        message: `Demo launch cooldown active. Please wait ${retryAfterSec}s before starting another sandbox.`
      });
    }

    if (!options.disableRateLimit && bucket.timestamps.length >= maxStartsPerWindow) {
      const oldest = bucket.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((DEMO_RATE_WINDOW_MS - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        code: 'DEMO_RATE_LIMITED',
        retryAfterSec,
        message: `Live Demo launch limit reached (${maxStartsPerWindow} sessions per 15 min). Please wait ${retryAfterSec}s.`
      });
    }

    bucket.timestamps.push(now);
    bucket.lastStartAt = now;

    const reqPlan = String(req.body?.planId || 'starter').trim().toLowerCase();
    const reqRole = String(req.body?.role || 'owner').trim().toLowerCase();
    const planId = VALID_DEMO_PLANS.has(reqPlan) ? reqPlan : 'starter';
    const role = VALID_DEMO_ROLES.has(reqRole) ? reqRole : 'owner';

    const sid = `demo-${crypto.randomBytes(6).toString('hex')}`;
    const exp = now + ttlMs;
    const tokenPayload = { sid, suite, planId, role, ipHash, iat: now, exp };
    const token = signDemoToken(tokenPayload);

    demoSessions.set(sid, {
      ...tokenPayload,
      collections: createInitialSchoolDemoCollections(sid)
    });

    return res.json({
      ok: true,
      reused: false,
      sandbox: true,
      token,
      sid,
      demoId: sid,
      suite,
      planId,
      role,
      iat: now,
      exp,
      ttlSec: Math.floor(ttlMs / 1000),
      remainingSec: Math.floor(ttlMs / 1000),
      expiresAt: new Date(exp).toISOString(),
      serverNow: now
    });
  });

  router.get('/public/demo/session', (req, res) => {
    const now = Date.now();
    pruneExpired(now);
    const rawToken = extractDemoToken(req);
    const verified = verifyDemoToken(rawToken);
    if (!verified.ok) {
      return res.status(410).json({
        ok: false,
        code: verified.code || 'DEMO_SESSION_EXPIRED',
        expired: true,
        redirectTo: '/#store',
        message: 'Live Demo session expired.'
      });
    }
    const sess = ensureInMemorySession(verified.payload);
    return res.json({
      ok: true,
      sandbox: true,
      expired: false,
      sid: sess.sid,
      demoId: sess.sid,
      suite: sess.suite,
      planId: sess.planId,
      role: sess.role,
      iat: sess.iat,
      exp: sess.exp,
      remainingSec: Math.max(0, Math.floor((sess.exp - now) / 1000)),
      expiresAt: new Date(sess.exp).toISOString(),
      serverNow: now
    });
  });

  router.patch('/public/demo/session', (req, res) => {
    const now = Date.now();
    const rawToken = extractDemoToken(req);
    const verified = verifyDemoToken(rawToken);
    if (!verified.ok) {
      return res.status(410).json({
        ok: false,
        code: verified.code || 'DEMO_SESSION_EXPIRED',
        expired: true,
        redirectTo: '/#store',
        message: 'Live Demo session expired.'
      });
    }
    const sess = ensureInMemorySession(verified.payload);
    const nextPlan = String(req.body?.planId || '').trim().toLowerCase();
    const nextRole = String(req.body?.role || '').trim().toLowerCase();
    if (VALID_DEMO_PLANS.has(nextPlan)) sess.planId = nextPlan;
    if (VALID_DEMO_ROLES.has(nextRole)) sess.role = nextRole;
    return res.json({
      ok: true,
      sandbox: true,
      sid: sess.sid,
      demoId: sess.sid,
      suite: sess.suite,
      planId: sess.planId,
      role: sess.role,
      remainingSec: Math.max(0, Math.floor((sess.exp - now) / 1000))
    });
  });

  router.post('/public/demo/end', (req, res) => {
    const rawToken = extractDemoToken(req);
    if (rawToken) {
      const verified = verifyDemoToken(rawToken);
      if (verified.payload?.sid) {
        demoSessions.delete(verified.payload.sid);
      } else if (verified.sid) {
        demoSessions.delete(verified.sid);
      }
    }
    pruneExpired(Date.now());
    return res.json({ ok: true, ended: true, sandbox: true, activeCount: demoSessions.size });
  });

  router.get('/public/demo/status', (_req, res) => {
    pruneExpired(Date.now());
    return res.json({
      ok: true,
      sandbox: true,
      activeCount: demoSessions.size,
      ttlSec: Math.floor(ttlMs / 1000),
      persisted: false
    });
  });

  const getActiveCount = () => {
    pruneExpired(Date.now());
    return demoSessions.size;
  };

  return {
    router,
    demoGuardMiddleware,
    verifyDemoToken,
    extractDemoToken,
    getActiveCount,
    cleanup: () => {
      clearInterval(pruneTimer);
      demoSessions.clear();
      ipRateBuckets.clear();
    }
  };
}
