import type { LiveRoomRecord } from './school-live-class.models';

export type SchoolDashboardTab = 'overview' | 'live_classes' | 'stage_wise' | 'feed' | 'events' | 'students' | 'result_cards' | 'teachers' | 'admissions' | 'attendance' | 'finance' | 'invoices' | 'expenses' | 'payment_gateway' | 'transport' | 'library' | 'exams' | 'timetable' | 'hostel' | 'alumni' | 'portals' | 'reports' | 'visitors' | 'assets' | 'print_studio' | 'qr_scanner' | 'settings' | 'audit' | 'lesson_plans' | 'appraisals' | 'inspections' | 'exam_moderation' | 'parent_complaints' | 'substitutions' | 'syllabus' | 'safeguarding' | 'directives';
export type SchoolPortalRole = 'owner' | 'principal' | 'teacher' | 'student' | 'parent' | 'accountant';

export interface PersonnelIdCardData {
  id: string;
  empCode: string;
  name: string;
  roleTitle: string;
  department: string;
  category: 'principal' | 'teacher' | 'staff' | 'accountant';
  phone: string;
  cnic?: string;
  shift?: string;
  image?: string;
  branchName?: string;
  wingName?: string;
}

export interface SchoolPaymentGateway {
  id: string;
  tenantId?: string;
  branchId: string;
  branchName?: string;
  wingId: string;
  wingName?: string;
  providerKey: string;
  displayName: string;
  category: 'mobile_wallet' | 'raast_ibft' | '1link_1bill' | 'bank_challan' | 'card_gateway' | 'cash_counter' | 'custom';
  accountTitle: string;
  accountNumber: string;
  iban: string;
  raastId: string;
  bankName: string;
  branchCode: string;
  tillId: string;
  billerCode: string;
  merchantId: string;
  merchantSecret?: string;
  integritySalt?: string;
  hasMerchantSecret?: boolean;
  hasIntegritySalt?: boolean;
  merchantSecretHint?: string;
  integritySaltHint?: string;
  webhookUrl: string;
  feeType: 'none' | 'percent' | 'fixed';
  feeValue: number;
  verificationMode: 'slip_review' | 'webhook_verified' | 'counter_cash' | 'auto_instant';
  supportsOnlineCheckout?: boolean;
  checkoutConfigured?: boolean;
  instructions: string;
  regionScope?: string;
  currency?: string;
  taxRate?: number;
  allowedPortals: string[];
  customFields: Array<{ label: string; value: string }>;
  isEnabled: boolean;
  isDefault: boolean;
  sortOrder: number;
}

export interface SchoolGatewaySettings {
  currency: string;
  allowOnlineStudentPayment: boolean;
  allowOnlineParentPayment: boolean;
  allowPartialOnlinePayment: boolean;
  requireProofReference: boolean;
  autoIssueReceiptOnVerify: boolean;
  oneBillPrefix: string;
  lateFeeGraceDays: number;
  lateFeeFinePkr: number;
  receiptFooterNote: string;
  ownerNotifyOnPayment: boolean;
  customPolicyFields: Array<{ label: string; value: string }>;
}

export interface SchoolPaymentTransaction {
  id: string;
  txnRef: string;
  challanNo: string;
  gatewayId: string;
  gatewayName: string;
  providerKey: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  grade: string;
  guardianName?: string;
  payerPhone?: string;
  payerAccountTitle?: string;
  month: string;
  baseAmount: number;
  gatewayFee: number;
  totalAmount: number;
  currency: string;
  status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'SETTLED' | 'REJECTED';
  verificationMode?: string;
  proofReference: string;
  proofNotes: string;
  proofScreenshot?: string;
  hasProofScreenshot?: boolean;
  submittedByName: string;
  submittedByRole: string;
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  linkedFeeId?: string;
  customFields?: Record<string, string>;
  createdAt?: string;
}

export interface SchoolAuditTrailRecord {
  id: string;
  timestamp: string;
  operatorName: string;
  operatorRole: 'Principal' | 'School Owner' | 'Owner Executive' | 'Accounts Controller' | 'Accountant / Fee Clerk' | 'Examination Dean' | 'System Auditor';
  actionType: 'Fee Waiver / Concession' | 'Mark Moderation Lock' | 'Salary Arrears Clearance' | 'Student Leaving Certificate (SLC)' | 'Fee Voucher Deletion' | 'Attendance Modification' | 'Biometric IP Override' | 'Asset Write-Off' | 'Exam Moderation & Tamper-Lock' | 'Daily Closing Submission' | 'Principal Daily Closing Oversight' | 'Owner Daily Closing Oversight' | 'Fee Collection Receipt' | 'Branch / Wing Transfer';
  category: 'Financial' | 'Academic' | 'Administrative' | 'Security & Biometric';
  entityId: string;
  entityDescription: string;
  details: string;
  severity: 'Normal Audit' | 'Authorized Override' | 'Compliance Flag' | 'Critical Security' | 'Critical / High Security';
  verifiedBy: string;
  ipAddress?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface FeeReconciliationRecord {
  id: string;
  date: string;
  counterCashReceived: number;
  bankDepositedMeezan: number;
  bankDepositedHBL: number;
  onlineDigitalKuickPay: number;
  totalSystemBilled: number;
  actualCollected: number;
  varianceAmount: number;
  reconciliationStatus: 'Balanced & Cleared' | 'Surplus Recorded' | 'Audit Deficit Flagged';
  cashierName: string;
  verifiedByAuditor: string;
  notes?: string;
  submittedByRole?: string;
  principalCollected?: number;
  accountantCollected?: number;
  onlineCollected?: number;
  openingVaultCash?: number;
  pettyExpenses?: number;
  closingVaultCash?: number;
  bankDepositSlipNo?: string;
  principalApprovalStatus?: 'Pending Principal Review' | 'Principal Approved' | 'Principal Flagged' | string;
  principalRemarks?: string;
  principalReviewedBy?: string;
  principalReviewedAt?: string;
  ownerApprovalStatus?: 'Pending Owner Review' | 'Verified & Approved by Owner' | 'Flagged by Owner' | string;
  ownerRemarks?: string;
  approvedBy?: string;
  approvedAt?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface StudentLeavingCertificateRecord {
  id: string;
  certificateNo: string;
  securityHash: string;
  studentId: string;
  studentName: string;
  fatherName: string;
  rollNo: string;
  grade: string;
  admissionDate: string;
  leavingDate: string;
  reasonForLeaving: string;
  conductRating: 'Exemplary & Outstanding' | 'Good & Satisfactory' | 'Average';
  academicAchievement: string;
  accountsClearance: boolean;
  libraryClearance: boolean;
  labClearance: boolean;
  sportsClearance: boolean;
  issuedBy: string;
  status: 'Issued & Sealed' | 'Pending Dues Clearance' | 'Archived';
  certificateKind?: 'slc' | 'character' | 'bonafide';
}

export interface ComplianceAuditItem {
  id: string;
  area: string;
  title: string;
  standard: string;
  status: 'Compliant & Verified' | 'Action Required' | 'Audit Warning';
  responsiblePerson: string;
  lastCheckedDate: string;
  nextRenewalDate: string;
  notes: string;
}


export interface MasterInvoiceRecord {
  id: string;
  invoiceNo: string;
  type: 'Student Fee' | 'Staff Payroll' | 'Vendor Expense' | 'Transcript/Certificate' | 'Custom Billing';
  title: string;
  recipientName: string;
  recipientRole: 'Student' | 'Parent' | 'Teacher/Staff' | 'Vendor';
  recipientSubtext?: string;
  amount: number;
  discount: number;
  tax: number;
  netPayable: number;
  issueDate: string;
  dueDate: string;
  paidDate?: string;
  status: 'Paid' | 'Pending' | 'Overdue' | 'Partial' | 'Cancelled';
  paymentMethod?: string;
  transactionRef?: string;
  lineItems: Array<{ description: string; qty: number; unitPrice: number; total: number }>;
  notes?: string;
  qrCodeUrl?: string;
  verifiedBy?: string;
}

export interface SubstituteArrangementRecord {
  id: string;
  date: string;
  period: string;
  timeSlot?: string;
  grade: string;
  subject: string;
  absentTeacher: string;
  substituteTeacher: string;
  status: 'Assigned' | 'Completed' | 'Pending';
  reason?: string;
  roomNo?: string;
  assignedBy?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface SyllabusTrackerRecord {
  id: string;
  grade: string;
  subject: string;
  teacher?: string;
  teacherName?: string;
  totalChapters?: number;
  completedChapters?: number;
  percentage?: number;
  completedPercentage?: number;
  status: 'On Track' | 'Behind Schedule' | 'Ahead of Schedule' | string;
  lastReviewed?: string;
  examPortionCovered?: string;
  targetExam?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface DailyInspectionLogRecord {
  id: string;
  roundTime?: string;
  time?: string;
  wing?: string;
  location?: string;
  uniformDiscipline?: 'Excellent' | 'Satisfactory' | 'Needs Attention' | string;
  uniformCheck?: string;
  teacherPunctuality?: 'All Present On-Time' | '1 Late' | '2 Late' | string;
  cleanlinessRating?: '5/5 Spotless' | '4/5 Clean' | '3/5 Needs Cleaning' | string;
  cleanlinessScore?: string;
  remarks?: string;
  notes?: string;
  actionRequired?: string;
  loggedBy?: string;
  inspectorName?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface FeePlanTemplateRecord {
  id: string;
  branchId: string;
  branchName: string;
  wingId?: string;
  wingName?: string;
  grade: string;
  admissionFee: number;
  tuitionFee: number;
  labFee: number;
  examFee: number;
  sportsFee: number;
  isActive?: boolean;
}

export interface HostelRoomRecord {
  id: string;
  roomNo: string;
  floor: string;
  capacity: number;
  occupied: number;
  warden: string;
  phone: string;
  messFee: number;
  status: 'Available' | 'Full' | 'Maintenance';
  residentStudents: string[];
}

export interface AlumniRecord {
  id: string;
  name: string;
  rollNo: string;
  batchYear: string;
  matricClass: string;
  slcNumber: string;
  institute: string;
  phone: string;
  email: string;
  achievements: string;
  gpa: string;
}

export interface StudentRecord {
  id: string;
  name: string;
  grade: string;
  section: string;
  status: 'Present' | 'Late' | 'Absent' | 'On Leave';
  attendance: string;
  image: string;
  guardian: string;
  guardianPhone: string;
  feeStatus: 'Paid' | 'Pending' | 'Overdue';
  feeAmount: number;
  rollNo: string;
  admissionDate: string;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  bloodGroup?: string;
  studentBForm?: string;
  previousSchool?: string;
  score?: string;
  medicalConditions?: string;
  guardianEmail?: string;
  guardianRelation?: string;
  guardianCnic?: string;
  guardianOccupation?: string;
  address?: string;
  emergencyContact?: string;
  admissionFee?: number;
  discount?: number;
  dueBakaya?: number;
  lastPaymentDate?: string;
  biometricEnrolled?: boolean;
  faceEmbeddingToken?: string;
  irisScanCode?: string;
  irisEnrolledAt?: string;
  fingerprintEnrolled?: boolean;
  fingerprintTemplateHash?: string;
  classGrade?: string;
  attendanceStatus?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface TeacherRecord {
  id: string;
  name: string;
  subject: string;
  qualification: string;
  classes: number;
  status: 'Active' | 'On Leave' | 'Busy' | 'Resigned';
  rating: number;
  email: string;
  phone: string;
  image: string;
  salaryStatus: 'Disbursed' | 'Processing' | 'Pending Arrears';
  monthlySalary: number;
  appointmentDate?: string;
  resignationDate?: string;
  tenureDuration?: string;
  unpaidSalaryMonths?: number;
  remainingSalaryArrears?: number;
  cnic?: string;
  gender?: 'Male' | 'Female' | 'Other';
  experienceYears?: number;
  assignedGrade?: string;
  biometricEnrolled?: boolean;
  faceEmbeddingToken?: string;
  irisScanCode?: string;
  irisEnrolledAt?: string;
  fingerprintEnrolled?: boolean;
  fingerprintTemplateHash?: string;
  inchargeClass?: string;
  emergencyContact?: string;
  address?: string;
  bankName?: string;
  accountNo?: string;
  employmentType?: 'Permanent' | 'Contract' | 'Probation';
  previousInstitute?: string;
  weeklyPeriods?: number;
  role?: string;
  designation?: string;
  department?: string;
  empCode?: string;
  fatherName?: string;
  dob?: string;
  bloodGroup?: string;
  passportNo?: string;
  nationality?: string;
  attendanceStatus?: 'Present' | 'Late' | 'Absent' | 'On Leave';
  attendanceRate?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface StudentFeeDefaulterRecord {
  id: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  grade: string;
  guardianName: string;
  guardianPhone: string;
  monthlyFee: number;
  unpaidMonthsCount: number;
  unpaidMonthsList: string[];
  totalPaidToDate: number;
  totalRemainingBakaya: number;
  lastPaymentDate: string;
  alertStatus: 'Not Sent' | 'SMS Dispatched' | 'WhatsApp Reminder Sent';
  lastAlertTimestamp?: string;
}

export interface ClassFeeSummary {
  className: string;
  totalStudentsCount: number;
  totalMonthlyBilled: number;
  totalFeeCollected: number;
  totalRemainingBakaya: number;
  defaulterStudentsCount: number;
  collectionRate: number;
}

export interface ProfitLossMonthLedger {
  id: string;
  monthYear: string;
  year: string;
  tuitionFeeIncome: number;
  transportFeeIncome: number;
  otherIncome: number;
  totalGrossIncome: number;
  teacherSalariesExpense: number;
  campusRentUtilitiesExpense: number;
  inventoryMaintenanceExpense: number;
  totalOperatingExpense: number;
  netProfitOrLoss: number;
  status: 'Surplus Profit' | 'Deficit Loss' | 'Balanced';
}

export interface DispatchAlertLog {
  id: string;
  recipientName: string;
  recipientPhone: string;
  channel: 'WhatsApp' | 'SMS' | 'Portal Alert';
  targetRole: 'Parent' | 'Teacher' | 'Student';
  messageText: string;
  sentAt: string;
  deliveryStatus: 'Delivered' | 'Queued' | 'Sent';
}

export interface AdmissionRecord {
  id: string;
  applicant: string;
  appliedFor: string;
  fatherName: string;
  date: string;
  status: 'Approved' | 'Interview Scheduled' | 'Under Review' | 'Rejected';
  score: string;
  phone: string;
  // Complete application form particulars
  gender?: 'Male' | 'Female' | string;
  dob?: string;
  studentBForm?: string;
  bloodGroup?: string;
  section?: string;
  rollNo?: string;
  previousSchool?: string;
  relation?: string;
  fatherCnic?: string;
  email?: string;
  fatherOccupation?: string;
  address?: string;
  emergencyContact?: string;
  admissionFee?: number;
  tuitionFee?: number;
  discount?: number;
  initialPaymentStatus?: 'Paid' | 'Pending' | string;
  medicalNotes?: string;
  source?: 'School Office Direct' | 'Online Parent Portal';
  interviewDate?: string;
  interviewNotes?: string;
  decisionRemarks?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface FinanceRecord {
  id: string;
  title: string;
  studentName?: string;
  grade?: string;
  category: string;
  type: 'Income' | 'Expense';
  amount: number;
  date: string;
  status: 'Verified' | 'Pending' | 'Processed';
  challanNo: string;
  accountHead?: string;
  paymentMethod?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface TransportRouteRecord {
  id: string;
  routeName: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  monthlyFee: number;
  capacity: number;
  enrolledStudents: number;
  status: 'Active' | 'Maintenance';
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface LibraryCirculationRecord {
  id: string;
  issueNo: string;
  bookId: string;
  bookTitle: string;
  isbn: string;
  borrowerType: 'Student' | 'Faculty';
  borrowerName: string;
  borrowerId: string;
  gradeOrDept: string;
  issueDate: string;
  dueDate: string;
  returnDate?: string;
  status: 'Issued' | 'Returned' | 'Overdue';
  overdueDays: number;
  fineAmount: number;
  conditionNotes?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface LibraryDigitalResource {
  id: string;
  title: string;
  category: string;
  grade: string;
  authorOrPublisher: string;
  fileType: 'PDF' | 'EPUB';
  fileSize: string;
  downloadsCount: number;
  externalUrl?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface LibraryBookRecord {
  id: string;
  isbn: string;
  title: string;
  author: string;
  category: string;
  genre?: string;
  subject?: string;
  academicGradeLevel?: string;
  tags?: string[];
  totalCopies: number;
  availableCopies: number;
  rackNo: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface ExamRecord {
  id: string;
  examName: string;
  class: string;
  startDate: string;
  status: 'Scheduled' | 'Active' | 'Drafting' | 'Completed';
  averageGPA: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface TimetableRecord {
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

export interface AnnouncementRecord {
  id: string;
  title: string;
  target: 'Parents' | 'Students' | 'Faculty' | 'All';
  date: string;
  author: string;
  content: string;
  priority: 'High' | 'Normal' | 'Urgent';
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface PortalUserRecord {
  id: string;
  name: string;
  email: string;
  pin: string;
  role: 'owner' | 'principal' | 'teacher' | 'student' | 'parent' | 'accountant' | string;
  linkedEntity: string;
  status: 'Active' | 'Suspended';
  lastLogin: string;
  phone?: string;
  staffIdOrRoll?: string;
  designation?: string;
  department?: string;
  clearanceLevel?: string;
  branch?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
  wingScopeLocked?: boolean;
}

export interface RoleModulePermission {
  id: string;
  name: string;
  description: string;
  teacher: boolean;
  student: boolean;
  parent: boolean;
  accountant: boolean;
}

export interface TeacherHomeworkRecord {
  id: string;
  title: string;
  subject: string;
  grade: string;
  section?: string;
  chapterTopic?: string;
  dueDate: string;
  dueTime?: string;
  assignedDate: string;
  submissionMode?: string;
  priority?: 'Normal' | 'Important' | 'Mandatory Graded' | string;
  estimatedMinutes?: number;
  externalLink?: string;
  submissionsCount: number;
  totalCount: number;
  description: string;
  teacherName?: string;
  teacherId?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentData?: string;
  resourceKind?: 'Homework' | 'Worksheet' | 'Class Notes' | 'Project / Lab' | 'Oral / Reading' | 'Test Prep' | string;
  maxMarks?: number;
  status?: 'Active' | 'Closed' | string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface HomeworkSubmissionRecord {
  id: string;
  homeworkId: string;
  studentId: string;
  rollNo: string;
  studentName: string;
  grade: string;
  answerText: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentData?: string;
  externalLink?: string;
  status: 'Submitted' | 'Checked' | 'Approved' | 'Needs Revision' | string;
  marksObtained?: number | null;
  maxMarks: number;
  teacherRemarks?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface TeacherStudyMaterialRecord {
  id: string;
  title: string;
  subject: string;
  grade: string;
  materialType: 'Class Notes' | 'Worksheet' | 'Past Paper' | 'Lab Manual' | string;
  description: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentData?: string;
  externalUrl?: string;
  fileSize?: string;
  uploadedBy: string;
  teacherId?: string;
  downloadsCount: number;
  createdAt: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface TeacherPeriodScheduleRecord {
  id: string;
  day: 'Daily' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | string;
  periodCode: string;
  timeSlot: string;
  subject: string;
  grade: string;
  room: string;
  topic: string;
  status: 'Completed' | 'Current' | 'Upcoming' | string;
  teacher?: string;
  deliveryMode?: 'auto' | 'physical' | 'hybrid' | 'online' | string;
  effectiveDeliveryMode?: 'physical' | 'hybrid' | 'online';
  deliveryModeLabel?: string;
  liveRoom?: LiveRoomRecord;
  timetableRef?: TimetableRecord;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface StudentSubjectResult {
  code: string;
  name: string;
  teacher: string;
  maxMarks: number;
  marksObtained: number;
  grade: string;
  remarks: string;
}

export interface ParentLeaveRecord {
  id: string;
  childName: string;
  childId: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: 'Approved' | 'Pending' | 'Rejected';
  submittedDate: string;
}

export interface ParentMessageRecord {
  id: string;
  sender: string;
  senderRole?: string;
  recipient: string;
  childId?: string;
  studentName?: string;
  subject: string;
  message: string;
  date: string;
  reply?: string;
  replyBy?: string;
  replyDate?: string;
  status?: 'Open' | 'Replied' | string;
}

export interface TeacherLessonPlan {
  id: string;
  topic: string;
  subject: string;
  grade: string;
  date: string;
  period: string;
  learningObjectives: string;
  teachingAids: string;
  homeworkAssigned: string;
  status: 'Planned' | 'In Progress' | 'Completed' | 'Review Needed' | 'Approved' | 'Revision Requested';
  teacherName?: string;
  principalRemarks?: string;
  approvedAt?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface TeacherGradeRecord {
  rollNo: string;
  studentId: string;
  name: string;
  image: string;
  subject: string;
  maxMarks: number;
  obtainedMarks: number;
  grade: string;
  remarks: string;
  rank: number;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}

export interface VisitorGatePassRecord {
  id: string;
  visitorName: string;
  cnicOrPhone: string;
  purpose: string;
  personToMeet: string;
  gatePassNo: string;
  checkInTime: string;
  checkOutTime?: string;
  status: 'In-School' | 'Checked-Out' | 'Flagged';
  vehicleNo?: string;
  badgeNo: string;
}

export interface StudentMedicalRecord {
  id: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  grade: string;
  bloodGroup: string;
  vaccinationStatus: 'Fully Vaccinated' | 'Partially Vaccinated' | 'Pending';
  allergies: string;
  chronicConditions: string;
  emergencyContact: string;
  doctorName?: string;
  lastCheckupDate: string;
  medicalAlert: boolean;
}

export interface DisciplinaryIncidentRecord {
  id: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  grade: string;
  date: string;
  category: 'Late Arrival' | 'Uniform Violation' | 'Misbehavior' | 'Academic Violation' | 'Property Damage';
  description: string;
  severity: 'Low' | 'Medium' | 'High' | 'Severe';
  actionTaken: string;
  fineAmount: number;
  parentNotified: boolean;
  status: 'Open' | 'Resolved' | 'Under Review';
}

export interface SchoolAssetRecord {
  id: string;
  assetCode: string;
  name: string;
  category: 'IT Hardware' | 'Classroom Furniture' | 'Lab Equipment' | 'Sports Gear' | 'Library Facility';
  location: string;
  quantity: number;
  unitValue: number;
  condition: 'Excellent' | 'Good' | 'Needs Repair' | 'Retired';
  custodian: string;
  lastServiced: string;
}

export interface StockInventoryLogRecord {
  id: string;
  refNo: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  category: string;
  location: string;
  direction: 'IN' | 'OUT';
  qtyChange: number;
  previousQty: number;
  newQty: number;
  unitValue: number;
  totalValue: number;
  handledBy: string;
  source: 'camera' | 'file' | 'manual' | 'quick';
  notes: string;
  timestamp: string;
  branchId?: string;
  branchName?: string;
}

export interface StaffPayrollRecord {
  id: string;
  staffId: string;
  staffName: string;
  role: string;
  month: string;
  baseSalary: number;
  allowances: number;
  deductions: number;
  netPayable: number;
  status: 'Paid' | 'Processing' | 'Hold';
  paymentMethod: string;
  disbursedDate?: string;
}

export interface StaffLeaveRecord {
  id: string;
  staffId: string;
  staffName: string;
  leaveType: 'Sick Leave' | 'Casual Leave' | 'Annual Leave' | 'Unpaid Leave';
  fromDate: string;
  toDate: string;
  totalDays: number;
  reason: string;
  status: 'Approved' | 'Pending' | 'Rejected';
  appliedDate: string;
}

export interface ParentDirectoryRecord {
  id: string;
  guardianName: string;
  guardianRelation: string;
  guardianCnic: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianOccupation: string;
  address: string;
  linkedStudents: { id: string; name: string; rollNo: string; grade: string; feeStatus: string; dueBakaya: number }[];
  totalDueBakaya: number;
  familyFeeStatus: 'All Clear' | 'Dues Pending' | 'Defaulter';
}

export interface PrincipalFeeCollectionRecord {
  id: string;
  receiptNo: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  grade: string;
  guardianName: string;
  guardianPhone: string;
  amount: number;
  paymentResource: 'Cash at Principal Desk Counter' | 'Cash at Accountant Fee Counter' | 'Meezan Bank Challan' | 'HBL Bank Challan' | 'JazzCash Wallet' | 'EasyPaisa Wallet' | 'Raast Instant Transfer' | string;
  resourceReference: string;
  collectedBy: string;
  collectorRole?: 'principal' | 'accountant' | 'owner' | 'online' | string;
  challanNo?: string;
  timestamp: string;
  monthsPaid: string;
  auditStatus: 'Verified by Principal Office' | 'Received at Accountant Fee Desk' | 'Bank Cleared' | 'Pending Reconciliation' | string;
  notes?: string;
  guardian?: string;
  amountPaid?: number;
  month?: string;
  branchId?: string;
  branchName?: string;
  wingId?: string;
  wingName?: string;
}
