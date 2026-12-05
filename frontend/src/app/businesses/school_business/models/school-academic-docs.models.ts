export type AcademicDocType = 'result_card' | 'marksheet';

export type AcademicDocDelegableRole =
  | 'principal'
  | 'teacher'
  | 'staff'
  | 'accountant'
  | 'student'
  | 'parent';

export interface AcademicDocRolePermission {
  canIssueResultCard: boolean;
  canIssueMarksheet: boolean;
  canCustomize: boolean;
}

export interface OfficialMarksheetConfig {
  docTitle: string;
  subtitle: string;
  examTitle: string;
  sessionLabel: string;
  serialPrefix: string;
  accentColor: string;
  showSubjectCode: boolean;
  showTheoryPractical: boolean;
  showPassingMarks: boolean;
  passingPercent: number;
  showGpa: boolean;
  showStudentPhoto: boolean;
  showQrBarcode: boolean;
  showWatermark: boolean;
  controllerName: string;
  controllerTitle: string;
  secondarySignatoryTitle: string;
  footerNote: string;
  logoDataUrl?: string;
}

export interface StudentResultCardConfig {
  docTitle: string;
  subtitle: string;
  termTitle: string;
  sessionLabel: string;
  serialPrefix: string;
  accentColor: string;
  showAttendance: boolean;
  showClassPosition: boolean;
  showGpa: boolean;
  showConductRatings: boolean;
  showTeacherRemarks: boolean;
  showPrincipalRemarks: boolean;
  showPromotionStatus: boolean;
  showParentSignature: boolean;
  showStudentPhoto: boolean;
  showQrBarcode: boolean;
  defaultTeacherRemark: string;
  defaultPrincipalRemark: string;
  classTeacherTitle: string;
  principalTitle: string;
  parentTitle: string;
  footerNote: string;
  logoDataUrl?: string;
}

export type SlcCertificateLayoutStyle = 'classic_double' | 'royal_emblem' | 'modern_minimal';

export interface SlcCertificateConfig {
  layoutStyle: SlcCertificateLayoutStyle;
  docTitle: string;
  subtitle: string;
  schoolNameOverride: string;
  registrationHeader: string;
  campusAddressLine: string;
  serialPrefix: string;
  accentColor: string;
  secondaryColor: string;
  watermarkText: string;
  showLogo: boolean;
  showWatermark: boolean;
  showSecurityHash: boolean;
  showClearanceBox: boolean;
  showDigitalSeal: boolean;
  showQrBarcode: boolean;
  registrarTitle: string;
  registrarSubtitle: string;
  principalSignatoryTitle: string;
  sealLabel: string;
  footerNote: string;
  logoDataUrl?: string;
}

export interface AcademicDocPolicy {
  roleAccess: Record<AcademicDocDelegableRole, AcademicDocRolePermission>;
  marksheetConfig: OfficialMarksheetConfig;
  resultCardConfig: StudentResultCardConfig;
  certificateConfig: SlcCertificateConfig;
  characterCertConfig: SlcCertificateConfig;
  bonafideCertConfig: SlcCertificateConfig;
}

export interface AcademicDocIssuanceRecord {
  id: string;
  tenantId: string;
  branchId?: string;
  wingId?: string;
  studentId: string;
  rollNo: string;
  studentName: string;
  grade: string;
  docType: AcademicDocType;
  serialNo: string;
  examTitle: string;
  sessionLabel: string;
  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  overallGrade: string;
  gpa: string;
  resultStatus: string;
  promotionStatus?: string;
  attendancePercent?: string;
  classRank?: string;
  issuedByRole: string;
  issuedByName: string;
  releasedToFamily: boolean;
  createdAt: string;
}

export function createDefaultAcademicDocPolicy(): AcademicDocPolicy {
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

export function percentageToGpa(pct: number): string {
  const n = Number(pct || 0);
  if (n >= 90) return '4.00';
  if (n >= 85) return '3.85';
  if (n >= 80) return '3.65';
  if (n >= 75) return '3.35';
  if (n >= 70) return '3.00';
  if (n >= 65) return '2.65';
  if (n >= 60) return '2.30';
  if (n >= 50) return '2.00';
  if (n >= 40) return '1.50';
  return '0.00';
}
