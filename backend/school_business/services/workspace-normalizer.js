import crypto from 'node:crypto';
import { DEFAULT_BRANCH_ID, DEFAULT_WING_ID } from '../models/school.seed.js';

export const NORMALIZED_WORKSPACE_KEYS = [
  'timetables',
  'transportRoutes',
  'libraryBooks',
  'libraryCirculations',
  'libraryCirculation',
  'hostelRooms',
  'staffPayrolls',
  'alumniList',
  'alumni',
  'visitorGatePasses',
  'studentMedicalRecords',
  'disciplinaryIncidents',
  'schoolAssets',
  'stockInOutLogs',
  'schoolExpenses',
  'schoolEventsList',
  'campusFeedPosts',
  'dailyInspectionLogs',
  'syllabusTracker'
];

export function runAtomicSqliteTx(sqliteDb, fn) {
  if (!sqliteDb) return fn();
  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    sqliteDb.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function safeStr(val, maxLen = 500, fallback = '') {
  if (val === undefined || val === null) return fallback;
  return String(val).trim().slice(0, maxLen);
}

export function safeNum(val, fallback = 0, min = null, max = null) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  let out = n;
  if (min !== null && out < min) out = min;
  if (max !== null && out > max) out = max;
  return out;
}

export function safeInt(val, fallback = 0, min = null, max = null) {
  return Math.round(safeNum(val, fallback, min, max));
}

export function safeStringArray(val) {
  if (Array.isArray(val)) {
    return val.map((v) => safeStr(v, 200)).filter(Boolean);
  }
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => safeStr(v, 200)).filter(Boolean);
      }
    } catch {
      return val.split(',').map((v) => safeStr(v, 200)).filter(Boolean);
    }
  }
  return [];
}

export function safeJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function makeId(prefix, rawId) {
  const clean = safeStr(rawId, 120);
  if (clean) return clean;
  return `${prefix}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

export function mapTimetableRow(r) {
  const timeVal = r.time_slot || '';
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    period: r.period || '',
    time: timeVal,
    timeSlot: timeVal,
    day: r.day_of_week || 'Monday',
    subject: r.subject || '',
    teacherId: r.teacher_id || '',
    teacher: r.teacher_name || '',
    room: r.room || '',
    grade: r.grade || '',
    section: r.section || '',
    topic: r.topic || '',
    deliveryMode: r.delivery_mode || 'auto',
    lastHeldDate: r.last_held_date || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapTransportRouteRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    routeName: r.route_name || '',
    vehicleNo: r.vehicle_no || '',
    driverName: r.driver_name || '',
    driverPhone: r.driver_phone || '',
    monthlyFee: Number(r.monthly_fee || 0),
    capacity: Number(r.capacity || 0),
    enrolledStudents: Number(r.enrolled_students || 0),
    status: r.status || 'Active',
    notes: r.notes || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapLibraryBookRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    isbn: r.isbn || '',
    title: r.title || '',
    author: r.author || '',
    category: r.category || 'General',
    genre: r.genre || '',
    subject: r.subject || '',
    academicGradeLevel: r.academic_grade_level || '',
    tags: safeStringArray(r.tags_json),
    totalCopies: Number(r.total_copies || 0),
    availableCopies: Number(r.available_copies || 0),
    rackNo: r.rack_no || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapLibraryCirculationRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    issueNo: r.issue_no || '',
    bookId: r.book_id || '',
    bookTitle: r.book_title || '',
    isbn: r.isbn || '',
    borrowerType: r.borrower_type || 'Student',
    borrowerName: r.borrower_name || '',
    borrowerId: r.borrower_id || '',
    gradeOrDept: r.grade_or_dept || '',
    issueDate: r.issue_date || '',
    dueDate: r.due_date || '',
    returnDate: r.return_date || '',
    status: r.status || 'Issued',
    overdueDays: Number(r.overdue_days || 0),
    fineAmount: Number(r.fine_amount || 0),
    conditionNotes: r.condition_notes || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapHostelRoomRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    roomNo: r.room_no || '',
    floor: r.floor || '',
    capacity: Number(r.capacity || 0),
    occupied: Number(r.occupied || 0),
    warden: r.warden || '',
    phone: r.phone || '',
    messFee: Number(r.mess_fee || 0),
    status: r.status || 'Available',
    residentStudents: safeStringArray(r.resident_students_json),
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapPayrollRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    staffId: r.staff_id || '',
    staffName: r.staff_name || '',
    role: r.role_title || '',
    month: r.month || '',
    baseSalary: Number(r.base_salary || 0),
    allowances: Number(r.allowances || 0),
    deductions: Number(r.deductions || 0),
    netPayable: Number(r.net_payable || 0),
    status: r.status || 'Processing',
    paymentMethod: r.payment_method || 'Bank Transfer',
    disbursedDate: r.disbursed_date || '',
    notes: r.notes || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapAlumniRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    name: r.name || '',
    rollNo: r.roll_no || '',
    batchYear: r.batch_year || '',
    matricClass: r.matric_class || '',
    slcNumber: r.slc_number || '',
    institute: r.institute || '',
    phone: r.phone || '',
    email: r.email || '',
    achievements: r.achievements || '',
    gpa: r.gpa || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapVisitorPassRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    visitorName: r.visitor_name || '',
    cnicOrPhone: r.cnic_or_phone || '',
    purpose: r.purpose || '',
    personToMeet: r.person_to_meet || '',
    gatePassNo: r.gate_pass_no || '',
    checkInTime: r.check_in_time || '',
    checkOutTime: r.check_out_time || '',
    status: r.status || 'In-School',
    vehicleNo: r.vehicle_no || '',
    badgeNo: r.badge_no || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapMedicalRecordRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    studentId: r.student_id || '',
    studentName: r.student_name || '',
    rollNo: r.roll_no || '',
    grade: r.grade || '',
    bloodGroup: r.blood_group || 'B+',
    vaccinationStatus: r.vaccination_status || 'Up to Date',
    allergies: r.allergies || 'None',
    chronicConditions: r.chronic_conditions || 'None',
    emergencyContact: r.emergency_contact || '',
    doctorName: r.doctor_name || '',
    lastCheckupDate: r.last_checkup_date || '',
    medicalAlert: Boolean(r.medical_alert),
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapDisciplinaryIncidentRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    studentId: r.student_id || '',
    studentName: r.student_name || '',
    rollNo: r.roll_no || '',
    grade: r.grade || '',
    date: r.incident_date || '',
    category: r.category || 'Discipline',
    description: r.description || '',
    severity: r.severity || 'Low',
    actionTaken: r.action_taken || '',
    fineAmount: Number(r.fine_amount || 0),
    parentNotified: Boolean(r.parent_notified),
    status: r.status || 'Open',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapAssetRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    assetCode: r.asset_code || '',
    name: r.name || '',
    category: r.category || 'Other',
    location: r.location || '',
    quantity: Number(r.quantity || 0),
    unitValue: Number(r.unit_value || 0),
    condition: r.condition_status || 'Good',
    custodian: r.custodian || '',
    lastServiced: r.last_serviced || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapStockLogRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    refNo: r.ref_no || '',
    assetId: r.asset_id || '',
    assetCode: r.asset_code || '',
    assetName: r.asset_name || '',
    category: r.category || '',
    location: r.location || '',
    direction: r.direction || 'IN',
    qtyChange: Number(r.qty_change || 0),
    previousQty: Number(r.previous_qty || 0),
    newQty: Number(r.new_qty || 0),
    unitValue: Number(r.unit_value || 0),
    totalValue: Number(r.total_value || 0),
    handledBy: r.handled_by || '',
    source: r.source || 'manual',
    notes: r.notes || '',
    timestamp: r.logged_at || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapExpenseRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    title: r.title || '',
    category: r.category || 'Operations',
    amount: Number(r.amount || 0),
    vendor: r.vendor || '',
    date: r.expense_date || '',
    paymentMode: r.payment_mode || 'Cash',
    receiptNo: r.receipt_no || '',
    description: r.description || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapEventRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    title: r.title || '',
    description: r.description || '',
    category: r.category || 'Academic',
    eventDate: r.event_date || '',
    eventTime: r.event_time || '',
    venue: r.venue || '',
    chiefGuest: r.chief_guest || '',
    organizerName: r.organizer_name || '',
    status: r.status || 'Planning',
    allocatedBudget: Number(r.allocated_budget || 0),
    sponsorCollections: Number(r.sponsor_collections || 0),
    ticketCollections: Number(r.ticket_collections || 0),
    totalExpenses: Number(r.total_expenses || 0),
    netSurplusOrDeficit: Number(r.net_surplus_or_deficit || 0),
    coordinatorTeacher: r.coordinator_teacher || '',
    assignedTeachers: safeStringArray(r.assigned_teachers_json),
    subTasks: safeJsonArray(r.sub_tasks_json),
    expenseItems: safeJsonArray(r.expense_items_json),
    isPublishedToPortals: Boolean(r.is_published_to_portals),
    publishedAt: r.published_at || '',
    attendingStudentsCount: Number(r.attending_students_count || 0),
    attendingParentsCount: Number(r.attending_parents_count || 0),
    dressCode: r.dress_code || '',
    studentRsvpd: Boolean(r.student_rsvpd),
    parentRsvpd: Boolean(r.parent_rsvpd),
    readReceipts: safeJsonArray(r.read_receipts_json),
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapCampusFeedRow(r) {
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    authorName: r.author_name || '',
    authorRole: r.author_role || 'Admin',
    authorDesignation: r.author_designation || '',
    authorDepartment: r.author_department || '',
    authorStaffId: r.author_staff_id || '',
    dispatchRefNo: r.dispatch_ref_no || '',
    title: r.title || '',
    content: r.content || '',
    category: r.category || 'Announcement',
    purposeCategory: r.purpose_category || r.category || '',
    targetClass: r.target_class || 'All Classes',
    targetAudience: r.target_audience || 'All Parents & Students',
    urgency: r.urgency || 'Normal',
    postedAt: r.posted_at || '',
    totalExpectedRecipients: Number(r.total_expected_recipients || 0),
    readReceipts: safeJsonArray(r.read_receipts_json),
    likesCount: Number(r.likes_count || 0),
    isLiked: Boolean(r.is_liked),
    commentsCount: Number(r.comments_count || 0),
    isPinned: Boolean(r.is_pinned),
    attachedFileUrl: r.attached_file_url || '',
    acknowledgedByStudent: Boolean(r.acknowledged_by_student),
    acknowledgedByParent: Boolean(r.acknowledged_by_parent),
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapInspectionRow(r) {
  const rt = r.round_time || '';
  const uc = r.uniform_check || r.uniform_discipline || 'Satisfactory';
  const ud = r.uniform_discipline || r.uniform_check || 'Satisfactory';
  const cs = Number(r.cleanliness_score ?? r.cleanliness_rating ?? 9);
  const cr = Number(r.cleanliness_rating ?? r.cleanliness_score ?? 9);
  const nt = r.notes || r.remarks || '';
  const rm = r.remarks || r.notes || '';
  const insp = r.inspector_name || r.logged_by || '';
  const lby = r.logged_by || r.inspector_name || '';
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    time: rt,
    roundTime: rt,
    wing: r.wing || '',
    location: r.location || '',
    uniformCheck: uc,
    uniformDiscipline: ud,
    teacherPunctuality: r.teacher_punctuality || 'On Time',
    cleanlinessScore: cs,
    cleanlinessRating: cr,
    notes: nt,
    remarks: rm,
    actionRequired: r.action_required || '',
    inspectorName: insp,
    loggedBy: lby,
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function mapSyllabusRow(r) {
  const pct = Number(r.percentage || 0);
  const tName = r.teacher_name || '';
  return {
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    grade: r.grade || '',
    subject: r.subject || '',
    teacher: tName,
    teacherName: tName,
    totalChapters: Number(r.total_chapters || 0),
    completedChapters: Number(r.completed_chapters || 0),
    percentage: pct,
    completedPercentage: pct,
    status: r.status || 'On Track',
    lastReviewed: r.last_reviewed || '',
    examPortionCovered: Boolean(r.exam_portion_covered),
    targetExam: r.target_exam || '',
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  };
}

export function ensureNormalizedWorkspaceTables(sqliteDb) {
  if (!sqliteDb) return;
  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_school_timetables (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        period TEXT DEFAULT '',
        time_slot TEXT DEFAULT '',
        day_of_week TEXT DEFAULT 'Monday',
        subject TEXT NOT NULL DEFAULT '',
        teacher_id TEXT DEFAULT '',
        teacher_name TEXT DEFAULT '',
        room TEXT DEFAULT '',
        grade TEXT DEFAULT '',
        section TEXT DEFAULT '',
        topic TEXT DEFAULT '',
        delivery_mode TEXT DEFAULT 'auto',
        last_held_date TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_transport_routes (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        route_name TEXT NOT NULL DEFAULT '',
        vehicle_no TEXT DEFAULT '',
        driver_name TEXT DEFAULT '',
        driver_phone TEXT DEFAULT '',
        monthly_fee REAL DEFAULT 0,
        capacity INTEGER DEFAULT 0,
        enrolled_students INTEGER DEFAULT 0,
        status TEXT DEFAULT 'Active',
        notes TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_library_books (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        isbn TEXT DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        author TEXT DEFAULT '',
        category TEXT DEFAULT 'General',
        genre TEXT DEFAULT '',
        subject TEXT DEFAULT '',
        academic_grade_level TEXT DEFAULT '',
        tags_json TEXT DEFAULT '[]',
        total_copies INTEGER DEFAULT 1,
        available_copies INTEGER DEFAULT 1,
        rack_no TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_library_circulation (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        issue_no TEXT DEFAULT '',
        book_id TEXT NOT NULL DEFAULT '',
        book_title TEXT DEFAULT '',
        isbn TEXT DEFAULT '',
        borrower_type TEXT DEFAULT 'Student',
        borrower_name TEXT NOT NULL DEFAULT '',
        borrower_id TEXT DEFAULT '',
        grade_or_dept TEXT DEFAULT '',
        issue_date TEXT DEFAULT '',
        due_date TEXT DEFAULT '',
        return_date TEXT DEFAULT '',
        status TEXT DEFAULT 'Issued',
        overdue_days INTEGER DEFAULT 0,
        fine_amount REAL DEFAULT 0,
        condition_notes TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_hostel_rooms (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        room_no TEXT NOT NULL DEFAULT '',
        floor TEXT DEFAULT '',
        capacity INTEGER DEFAULT 0,
        occupied INTEGER DEFAULT 0,
        warden TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        mess_fee REAL DEFAULT 0,
        status TEXT DEFAULT 'Available',
        resident_students_json TEXT DEFAULT '[]',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_payroll (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        staff_id TEXT DEFAULT '',
        staff_name TEXT NOT NULL DEFAULT '',
        role_title TEXT DEFAULT '',
        month TEXT NOT NULL DEFAULT '',
        base_salary REAL DEFAULT 0,
        allowances REAL DEFAULT 0,
        deductions REAL DEFAULT 0,
        net_payable REAL DEFAULT 0,
        status TEXT DEFAULT 'Processing',
        payment_method TEXT DEFAULT 'Bank Transfer',
        disbursed_date TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_alumni (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        name TEXT NOT NULL DEFAULT '',
        roll_no TEXT DEFAULT '',
        batch_year TEXT DEFAULT '',
        matric_class TEXT DEFAULT '',
        slc_number TEXT DEFAULT '',
        institute TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        email TEXT DEFAULT '',
        achievements TEXT DEFAULT '',
        gpa TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_school_timetables_scope ON local_school_timetables (tenant_id, branch_id, wing_id, grade, day_of_week);
      CREATE INDEX IF NOT EXISTS idx_school_transport_scope ON local_school_transport_routes (tenant_id, branch_id, wing_id, status);
      CREATE INDEX IF NOT EXISTS idx_school_lib_books_scope ON local_school_library_books (tenant_id, branch_id, wing_id, category);
      CREATE INDEX IF NOT EXISTS idx_school_lib_books_isbn ON local_school_library_books (tenant_id, isbn);
      CREATE INDEX IF NOT EXISTS idx_school_lib_circ_scope ON local_school_library_circulation (tenant_id, branch_id, wing_id, status);
      CREATE INDEX IF NOT EXISTS idx_school_lib_circ_borrower ON local_school_library_circulation (tenant_id, borrower_id);
      CREATE INDEX IF NOT EXISTS idx_school_lib_circ_book ON local_school_library_circulation (tenant_id, book_id);
      CREATE INDEX IF NOT EXISTS idx_school_hostel_scope ON local_school_hostel_rooms (tenant_id, branch_id, wing_id, status);
      CREATE INDEX IF NOT EXISTS idx_school_payroll_scope ON local_school_payroll (tenant_id, branch_id, wing_id, month, status);
      CREATE INDEX IF NOT EXISTS idx_school_payroll_staff ON local_school_payroll (tenant_id, staff_id);
      CREATE INDEX IF NOT EXISTS idx_school_alumni_scope ON local_school_alumni (tenant_id, branch_id, wing_id, batch_year);
      CREATE INDEX IF NOT EXISTS idx_school_alumni_slc ON local_school_alumni (tenant_id, slc_number);

      CREATE TABLE IF NOT EXISTS local_school_visitor_passes (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        visitor_name TEXT NOT NULL DEFAULT '',
        cnic_or_phone TEXT DEFAULT '',
        purpose TEXT DEFAULT '',
        person_to_meet TEXT DEFAULT '',
        gate_pass_no TEXT DEFAULT '',
        check_in_time TEXT DEFAULT '',
        check_out_time TEXT DEFAULT '',
        status TEXT DEFAULT 'In-School',
        vehicle_no TEXT DEFAULT '',
        badge_no TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_medical_records (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        student_id TEXT DEFAULT '',
        student_name TEXT NOT NULL DEFAULT '',
        roll_no TEXT DEFAULT '',
        grade TEXT DEFAULT '',
        blood_group TEXT DEFAULT 'B+',
        vaccination_status TEXT DEFAULT 'Up to Date',
        allergies TEXT DEFAULT 'None',
        chronic_conditions TEXT DEFAULT 'None',
        emergency_contact TEXT DEFAULT '',
        doctor_name TEXT DEFAULT '',
        last_checkup_date TEXT DEFAULT '',
        medical_alert INTEGER DEFAULT 0,
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_disciplinary_incidents (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        student_id TEXT DEFAULT '',
        student_name TEXT NOT NULL DEFAULT '',
        roll_no TEXT DEFAULT '',
        grade TEXT DEFAULT '',
        incident_date TEXT DEFAULT '',
        category TEXT DEFAULT 'Discipline',
        description TEXT DEFAULT '',
        severity TEXT DEFAULT 'Low',
        action_taken TEXT DEFAULT '',
        fine_amount REAL DEFAULT 0,
        parent_notified INTEGER DEFAULT 0,
        status TEXT DEFAULT 'Open',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_assets (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        asset_code TEXT DEFAULT '',
        name TEXT NOT NULL DEFAULT '',
        category TEXT DEFAULT 'Other',
        location TEXT DEFAULT '',
        quantity INTEGER DEFAULT 1,
        unit_value REAL DEFAULT 0,
        condition_status TEXT DEFAULT 'Good',
        custodian TEXT DEFAULT '',
        last_serviced TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_stock_logs (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        ref_no TEXT DEFAULT '',
        asset_id TEXT DEFAULT '',
        asset_code TEXT DEFAULT '',
        asset_name TEXT NOT NULL DEFAULT '',
        category TEXT DEFAULT '',
        location TEXT DEFAULT '',
        direction TEXT DEFAULT 'IN',
        qty_change INTEGER DEFAULT 0,
        previous_qty INTEGER DEFAULT 0,
        new_qty INTEGER DEFAULT 0,
        unit_value REAL DEFAULT 0,
        total_value REAL DEFAULT 0,
        handled_by TEXT DEFAULT '',
        source TEXT DEFAULT 'manual',
        notes TEXT DEFAULT '',
        logged_at TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_expenses (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        title TEXT NOT NULL DEFAULT '',
        category TEXT DEFAULT 'Operations',
        amount REAL DEFAULT 0,
        vendor TEXT DEFAULT '',
        expense_date TEXT DEFAULT '',
        payment_mode TEXT DEFAULT 'Cash',
        receipt_no TEXT DEFAULT '',
        description TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_events (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        title TEXT NOT NULL DEFAULT '',
        description TEXT DEFAULT '',
        category TEXT DEFAULT 'Academic',
        event_date TEXT DEFAULT '',
        event_time TEXT DEFAULT '',
        venue TEXT DEFAULT '',
        chief_guest TEXT DEFAULT '',
        organizer_name TEXT DEFAULT '',
        status TEXT DEFAULT 'Planning',
        allocated_budget REAL DEFAULT 0,
        sponsor_collections REAL DEFAULT 0,
        ticket_collections REAL DEFAULT 0,
        total_expenses REAL DEFAULT 0,
        net_surplus_or_deficit REAL DEFAULT 0,
        coordinator_teacher TEXT DEFAULT '',
        assigned_teachers_json TEXT DEFAULT '[]',
        sub_tasks_json TEXT DEFAULT '[]',
        expense_items_json TEXT DEFAULT '[]',
        is_published_to_portals INTEGER DEFAULT 0,
        published_at TEXT DEFAULT '',
        attending_students_count INTEGER DEFAULT 0,
        attending_parents_count INTEGER DEFAULT 0,
        dress_code TEXT DEFAULT '',
        student_rsvpd INTEGER DEFAULT 0,
        parent_rsvpd INTEGER DEFAULT 0,
        read_receipts_json TEXT DEFAULT '[]',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_campus_feed (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        author_name TEXT NOT NULL DEFAULT '',
        author_role TEXT DEFAULT 'Admin',
        author_designation TEXT DEFAULT '',
        author_department TEXT DEFAULT '',
        author_staff_id TEXT DEFAULT '',
        dispatch_ref_no TEXT DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        content TEXT DEFAULT '',
        category TEXT DEFAULT 'Announcement',
        purpose_category TEXT DEFAULT '',
        target_class TEXT DEFAULT 'All Classes',
        target_audience TEXT DEFAULT 'All Parents & Students',
        urgency TEXT DEFAULT 'Normal',
        posted_at TEXT DEFAULT '',
        total_expected_recipients INTEGER DEFAULT 0,
        read_receipts_json TEXT DEFAULT '[]',
        likes_count INTEGER DEFAULT 0,
        is_liked INTEGER DEFAULT 0,
        comments_count INTEGER DEFAULT 0,
        is_pinned INTEGER DEFAULT 0,
        attached_file_url TEXT DEFAULT '',
        acknowledged_by_student INTEGER DEFAULT 0,
        acknowledged_by_parent INTEGER DEFAULT 0,
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_inspections (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        round_time TEXT DEFAULT '',
        wing TEXT DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        uniform_discipline TEXT DEFAULT 'Satisfactory',
        uniform_check TEXT DEFAULT 'Satisfactory',
        teacher_punctuality TEXT DEFAULT 'On Time',
        cleanliness_rating INTEGER DEFAULT 9,
        cleanliness_score INTEGER DEFAULT 9,
        remarks TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        action_required TEXT DEFAULT '',
        logged_by TEXT DEFAULT '',
        inspector_name TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_syllabus (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        grade TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        teacher_name TEXT DEFAULT '',
        total_chapters INTEGER DEFAULT 1,
        completed_chapters INTEGER DEFAULT 0,
        percentage INTEGER DEFAULT 0,
        status TEXT DEFAULT 'On Track',
        last_reviewed TEXT DEFAULT '',
        exam_portion_covered INTEGER DEFAULT 0,
        target_exam TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_school_visitors_scope ON local_school_visitor_passes (tenant_id, branch_id, wing_id, status);
      CREATE INDEX IF NOT EXISTS idx_school_medical_scope ON local_school_medical_records (tenant_id, branch_id, wing_id, student_id);
      CREATE INDEX IF NOT EXISTS idx_school_disciplinary_scope ON local_school_disciplinary_incidents (tenant_id, branch_id, wing_id, student_id, status);
      CREATE INDEX IF NOT EXISTS idx_school_assets_scope ON local_school_assets (tenant_id, branch_id, wing_id, category, asset_code);
      CREATE INDEX IF NOT EXISTS idx_school_stock_logs_scope ON local_school_stock_logs (tenant_id, branch_id, wing_id, asset_id, direction);
      CREATE INDEX IF NOT EXISTS idx_school_expenses_scope ON local_school_expenses (tenant_id, branch_id, wing_id, category, expense_date);
      CREATE INDEX IF NOT EXISTS idx_school_events_scope ON local_school_events (tenant_id, branch_id, wing_id, status, is_published_to_portals);
      CREATE INDEX IF NOT EXISTS idx_school_campus_feed_scope ON local_school_campus_feed (tenant_id, branch_id, wing_id, is_pinned, target_audience);
      CREATE INDEX IF NOT EXISTS idx_school_inspections_scope ON local_school_inspections (tenant_id, branch_id, wing_id, round_time);
      CREATE INDEX IF NOT EXISTS idx_school_syllabus_scope ON local_school_syllabus (tenant_id, branch_id, wing_id, grade, subject);
    `);
  } catch {}
}

function upsertTimetables(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_timetables WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_timetables (
      id, tenant_id, branch_id, wing_id, period, time_slot, day_of_week, subject,
      teacher_id, teacher_name, room, grade, section, topic, delivery_mode, last_held_date, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('TT', raw.id);
    const delivery = ['auto', 'physical', 'hybrid', 'online'].includes(String(raw.deliveryMode || '').toLowerCase())
      ? String(raw.deliveryMode).toLowerCase()
      : 'auto';
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.period, 64),
      safeStr(raw.time ?? raw.timeSlot, 64),
      safeStr(raw.day ?? raw.dayOfWeek, 32, 'Monday'),
      safeStr(raw.subject, 200),
      safeStr(raw.teacherId, 120),
      safeStr(raw.teacher ?? raw.teacherName, 200),
      safeStr(raw.room, 120),
      safeStr(raw.grade, 120),
      safeStr(raw.section, 64),
      safeStr(raw.topic, 500),
      delivery,
      safeStr(raw.lastHeldDate, 64),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertTransportRoutes(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_transport_routes WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_transport_routes (
      id, tenant_id, branch_id, wing_id, route_name, vehicle_no, driver_name, driver_phone,
      monthly_fee, capacity, enrolled_students, status, notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('TR', raw.id);
    const status = raw.status === 'Maintenance' ? 'Maintenance' : 'Active';
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.routeName, 200),
      safeStr(raw.vehicleNo, 100),
      safeStr(raw.driverName, 200),
      safeStr(raw.driverPhone, 64),
      safeNum(raw.monthlyFee, 0, 0),
      safeInt(raw.capacity, 0, 0),
      safeInt(raw.enrolledStudents, 0, 0),
      status,
      safeStr(raw.notes, 500),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertLibraryBooks(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_library_books WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_library_books (
      id, tenant_id, branch_id, wing_id, isbn, title, author, category, genre, subject,
      academic_grade_level, tags_json, total_copies, available_copies, rack_no, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('BK', raw.id);
    const total = safeInt(raw.totalCopies, 1, 0);
    const avail = safeInt(raw.availableCopies !== undefined ? raw.availableCopies : total, total, 0, total);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.isbn, 64),
      safeStr(raw.title, 250),
      safeStr(raw.author, 200),
      safeStr(raw.category, 120, 'General'),
      safeStr(raw.genre, 120),
      safeStr(raw.subject, 120),
      safeStr(raw.academicGradeLevel, 120),
      JSON.stringify(safeStringArray(raw.tags)),
      total,
      avail,
      safeStr(raw.rackNo, 64),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertLibraryCirculation(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_library_circulation WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_library_circulation (
      id, tenant_id, branch_id, wing_id, issue_no, book_id, book_title, isbn,
      borrower_type, borrower_name, borrower_id, grade_or_dept, issue_date, due_date,
      return_date, status, overdue_days, fine_amount, condition_notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('CIRC', raw.id);
    const status = ['Issued', 'Returned', 'Overdue'].includes(raw.status) ? raw.status : 'Issued';
    const bType = raw.borrowerType === 'Faculty' ? 'Faculty' : 'Student';
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.issueNo, 100),
      safeStr(raw.bookId, 120),
      safeStr(raw.bookTitle, 250),
      safeStr(raw.isbn, 64),
      bType,
      safeStr(raw.borrowerName, 200),
      safeStr(raw.borrowerId, 120),
      safeStr(raw.gradeOrDept, 120),
      safeStr(raw.issueDate, 64),
      safeStr(raw.dueDate, 64),
      safeStr(raw.returnDate, 64),
      status,
      safeInt(raw.overdueDays, 0, 0),
      safeNum(raw.fineAmount, 0, 0),
      safeStr(raw.conditionNotes, 500),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertHostelRooms(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_hostel_rooms WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_hostel_rooms (
      id, tenant_id, branch_id, wing_id, room_no, floor, capacity, occupied,
      warden, phone, mess_fee, status, resident_students_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('HST', raw.id);
    const status = ['Available', 'Full', 'Maintenance'].includes(raw.status) ? raw.status : 'Available';
    const residents = safeStringArray(raw.residentStudents);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.roomNo, 64),
      safeStr(raw.floor, 64),
      safeInt(raw.capacity, 0, 0),
      safeInt(raw.occupied !== undefined ? raw.occupied : residents.length, 0, 0),
      safeStr(raw.warden, 200),
      safeStr(raw.phone, 64),
      safeNum(raw.messFee, 0, 0),
      status,
      JSON.stringify(residents),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertPayroll(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_payroll WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_payroll (
      id, tenant_id, branch_id, wing_id, staff_id, staff_name, role_title, month,
      base_salary, allowances, deductions, net_payable, status, payment_method,
      disbursed_date, notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('PAY', raw.id);
    const base = safeNum(raw.baseSalary, 0, 0);
    const allow = safeNum(raw.allowances, 0, 0);
    const deduct = safeNum(raw.deductions, 0, 0);
    const net = raw.netPayable !== undefined ? safeNum(raw.netPayable, Math.max(0, base + allow - deduct), 0) : Math.max(0, base + allow - deduct);
    const status = ['Paid', 'Processing', 'Hold'].includes(raw.status) ? raw.status : 'Processing';
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.staffId, 120),
      safeStr(raw.staffName, 200),
      safeStr(raw.role ?? raw.roleTitle, 120),
      safeStr(raw.month, 64),
      base,
      allow,
      deduct,
      net,
      status,
      safeStr(raw.paymentMethod, 64, 'Bank Transfer'),
      safeStr(raw.disbursedDate, 64),
      safeStr(raw.notes, 500),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertAlumni(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_alumni WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_alumni (
      id, tenant_id, branch_id, wing_id, name, roll_no, batch_year, matric_class,
      slc_number, institute, phone, email, achievements, gpa, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('ALM', raw.id);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.name, 200),
      safeStr(raw.rollNo, 64),
      safeStr(raw.batchYear, 32),
      safeStr(raw.matricClass, 120),
      safeStr(raw.slcNumber, 120),
      safeStr(raw.institute, 200),
      safeStr(raw.phone, 64),
      safeStr(raw.email, 200),
      safeStr(raw.achievements, 500),
      safeStr(raw.gpa, 32),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertVisitorPasses(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_visitor_passes WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_visitor_passes (
      id, tenant_id, branch_id, wing_id, visitor_name, cnic_or_phone, purpose,
      person_to_meet, gate_pass_no, check_in_time, check_out_time, status,
      vehicle_no, badge_no, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('VIS', raw.id);
    const status = ['In-School', 'Checked-Out', 'Flagged'].includes(raw.status) ? raw.status : 'In-School';
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.visitorName, 200),
      safeStr(raw.cnicOrPhone, 120),
      safeStr(raw.purpose, 250),
      safeStr(raw.personToMeet, 200),
      safeStr(raw.gatePassNo, 120),
      safeStr(raw.checkInTime, 64),
      safeStr(raw.checkOutTime, 64),
      status,
      safeStr(raw.vehicleNo, 64),
      safeStr(raw.badgeNo, 64),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertMedicalRecords(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_medical_records WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_medical_records (
      id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade,
      blood_group, vaccination_status, allergies, chronic_conditions,
      emergency_contact, doctor_name, last_checkup_date, medical_alert, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('MED', raw.id);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.studentId, 120),
      safeStr(raw.studentName, 200),
      safeStr(raw.rollNo, 64),
      safeStr(raw.grade, 120),
      safeStr(raw.bloodGroup, 16, 'B+'),
      safeStr(raw.vaccinationStatus, 64, 'Up to Date'),
      safeStr(raw.allergies, 500, 'None'),
      safeStr(raw.chronicConditions, 500, 'None'),
      safeStr(raw.emergencyContact, 120),
      safeStr(raw.doctorName, 200),
      safeStr(raw.lastCheckupDate, 64),
      raw.medicalAlert ? 1 : 0,
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertDisciplinaryIncidents(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_disciplinary_incidents WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_disciplinary_incidents (
      id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade,
      incident_date, category, description, severity, action_taken, fine_amount,
      parent_notified, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('DISC', raw.id);
    const severity = ['Low', 'Medium', 'High', 'Severe'].includes(raw.severity) ? raw.severity : 'Low';
    const status = ['Open', 'Resolved', 'Under Review'].includes(raw.status) ? raw.status : 'Open';
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.studentId, 120),
      safeStr(raw.studentName, 200),
      safeStr(raw.rollNo, 64),
      safeStr(raw.grade, 120),
      safeStr(raw.date ?? raw.incidentDate, 64),
      safeStr(raw.category, 120, 'Discipline'),
      safeStr(raw.description, 1000),
      severity,
      safeStr(raw.actionTaken, 500),
      safeNum(raw.fineAmount, 0, 0),
      raw.parentNotified ? 1 : 0,
      status,
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertAssets(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_assets WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_assets (
      id, tenant_id, branch_id, wing_id, asset_code, name, category, location,
      quantity, unit_value, condition_status, custodian, last_serviced, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('AST', raw.id);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.assetCode, 120),
      safeStr(raw.name, 250),
      safeStr(raw.category, 120, 'Other'),
      safeStr(raw.location, 250),
      safeInt(raw.quantity, 1, 0),
      safeNum(raw.unitValue, 0, 0),
      safeStr(raw.condition ?? raw.conditionStatus, 64, 'Good'),
      safeStr(raw.custodian, 200),
      safeStr(raw.lastServiced, 64),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertStockLogs(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_stock_logs WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_stock_logs (
      id, tenant_id, branch_id, wing_id, ref_no, asset_id, asset_code, asset_name,
      category, location, direction, qty_change, previous_qty, new_qty, unit_value,
      total_value, handled_by, source, notes, logged_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('STKLOG', raw.id);
    const direction = String(raw.direction || '').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const qtyChange = safeInt(raw.qtyChange, 0, 0);
    const unitVal = safeNum(raw.unitValue, 0, 0);
    const totalVal = raw.totalValue !== undefined ? safeNum(raw.totalValue, qtyChange * unitVal, 0) : qtyChange * unitVal;
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.refNo, 120),
      safeStr(raw.assetId, 120),
      safeStr(raw.assetCode, 120),
      safeStr(raw.assetName, 250),
      safeStr(raw.category, 120),
      safeStr(raw.location, 250),
      direction,
      qtyChange,
      safeInt(raw.previousQty, 0, 0),
      safeInt(raw.newQty, 0, 0),
      unitVal,
      totalVal,
      safeStr(raw.handledBy, 200),
      safeStr(raw.source, 32, 'manual'),
      safeStr(raw.notes, 1000),
      safeStr(raw.timestamp ?? raw.loggedAt, 64, now),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertExpenses(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_expenses WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_expenses (
      id, tenant_id, branch_id, wing_id, title, category, amount, vendor,
      expense_date, payment_mode, receipt_no, description, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('EXP', raw.id);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.title, 250),
      safeStr(raw.category, 120, 'Operations'),
      safeNum(raw.amount, 0, 0),
      safeStr(raw.vendor, 250),
      safeStr(raw.date ?? raw.expenseDate, 64),
      safeStr(raw.paymentMode, 64, 'Cash'),
      safeStr(raw.receiptNo, 120),
      safeStr(raw.description, 1000),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertEvents(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_events WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_events (
      id, tenant_id, branch_id, wing_id, title, description, category, event_date, event_time,
      venue, chief_guest, organizer_name, status, allocated_budget, sponsor_collections,
      ticket_collections, total_expenses, net_surplus_or_deficit, coordinator_teacher,
      assigned_teachers_json, sub_tasks_json, expense_items_json, is_published_to_portals,
      published_at, attending_students_count, attending_parents_count, dress_code,
      student_rsvpd, parent_rsvpd, read_receipts_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('EVT', raw.id);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.title, 250),
      safeStr(raw.description, 2000),
      safeStr(raw.category, 120, 'Academic'),
      safeStr(raw.eventDate, 64),
      safeStr(raw.eventTime, 64),
      safeStr(raw.venue, 250),
      safeStr(raw.chiefGuest, 250),
      safeStr(raw.organizerName, 250),
      safeStr(raw.status, 64, 'Planning'),
      safeNum(raw.allocatedBudget, 0, 0),
      safeNum(raw.sponsorCollections, 0, 0),
      safeNum(raw.ticketCollections, 0, 0),
      safeNum(raw.totalExpenses, 0, 0),
      safeNum(raw.netSurplusOrDeficit, 0),
      safeStr(raw.coordinatorTeacher, 250),
      JSON.stringify(safeStringArray(raw.assignedTeachers)),
      JSON.stringify(Array.isArray(raw.subTasks) ? raw.subTasks : safeJsonArray(raw.subTasks)),
      JSON.stringify(Array.isArray(raw.expenseItems) ? raw.expenseItems : safeJsonArray(raw.expenseItems)),
      raw.isPublishedToPortals ? 1 : 0,
      safeStr(raw.publishedAt, 64),
      safeInt(raw.attendingStudentsCount, 0, 0),
      safeInt(raw.attendingParentsCount, 0, 0),
      safeStr(raw.dressCode, 250),
      raw.studentRsvpd ? 1 : 0,
      raw.parentRsvpd ? 1 : 0,
      JSON.stringify(Array.isArray(raw.readReceipts) ? raw.readReceipts : safeJsonArray(raw.readReceipts)),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertCampusFeed(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_campus_feed WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_campus_feed (
      id, tenant_id, branch_id, wing_id, author_name, author_role, author_designation,
      author_department, author_staff_id, dispatch_ref_no, title, content, category,
      purpose_category, target_class, target_audience, urgency, posted_at,
      total_expected_recipients, read_receipts_json, likes_count, is_liked,
      comments_count, is_pinned, attached_file_url, acknowledged_by_student,
      acknowledged_by_parent, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('FEED', raw.id);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.authorName, 200),
      safeStr(raw.authorRole, 64, 'Admin'),
      safeStr(raw.authorDesignation, 120),
      safeStr(raw.authorDepartment, 120),
      safeStr(raw.authorStaffId, 120),
      safeStr(raw.dispatchRefNo, 120),
      safeStr(raw.title, 250),
      safeStr(raw.content, 5000),
      safeStr(raw.category || raw.purposeCategory, 120, 'Announcement'),
      safeStr(raw.purposeCategory || raw.category, 120),
      safeStr(raw.targetClass, 120, 'All Classes'),
      safeStr(raw.targetAudience, 120, 'All Parents & Students'),
      safeStr(raw.urgency, 32, 'Normal'),
      safeStr(raw.postedAt, 64),
      safeInt(raw.totalExpectedRecipients, 0, 0),
      JSON.stringify(Array.isArray(raw.readReceipts) ? raw.readReceipts : safeJsonArray(raw.readReceipts)),
      safeInt(raw.likesCount, 0, 0),
      raw.isLiked ? 1 : 0,
      safeInt(raw.commentsCount, 0, 0),
      raw.isPinned ? 1 : 0,
      safeStr(raw.attachedFileUrl, 1000),
      raw.acknowledgedByStudent ? 1 : 0,
      raw.acknowledgedByParent ? 1 : 0,
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertInspections(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_inspections WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_inspections (
      id, tenant_id, branch_id, wing_id, round_time, wing, location,
      uniform_discipline, uniform_check, teacher_punctuality, cleanliness_rating,
      cleanliness_score, remarks, notes, action_required, logged_by, inspector_name, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('RND', raw.id);
    const rt = safeStr(raw.roundTime ?? raw.time, 64);
    const uc = safeStr(raw.uniformCheck ?? raw.uniformDiscipline, 64, 'Satisfactory');
    const ud = safeStr(raw.uniformDiscipline ?? raw.uniformCheck, 64, uc);
    const score = safeInt(raw.cleanlinessScore ?? raw.cleanlinessRating, 9, 1, 10);
    const noteText = safeStr(raw.notes ?? raw.remarks, 1000);
    const insp = safeStr(raw.inspectorName ?? raw.loggedBy, 200);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      rt,
      safeStr(raw.wing, 120),
      safeStr(raw.location, 250),
      ud,
      uc,
      safeStr(raw.teacherPunctuality, 64, 'On Time'),
      score,
      score,
      safeStr(raw.remarks ?? raw.notes, 1000, noteText),
      noteText,
      safeStr(raw.actionRequired, 500),
      safeStr(raw.loggedBy ?? raw.inspectorName, 200, insp),
      insp,
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

function upsertSyllabus(sqliteDb, tid, items, { mode = 'ignore', defaultBranchId = DEFAULT_BRANCH_ID, defaultWingId = DEFAULT_WING_ID } = {}) {
  const now = new Date().toISOString();
  if (mode === 'replace') {
    sqliteDb.prepare('DELETE FROM local_school_syllabus WHERE tenant_id = ?').run(tid);
  }
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : 'INSERT OR REPLACE';
  const stmt = sqliteDb.prepare(`
    ${verb} INTO local_school_syllabus (
      id, tenant_id, branch_id, wing_id, grade, subject, teacher_name,
      total_chapters, completed_chapters, percentage, status, last_reviewed,
      exam_portion_covered, target_exam, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const id = makeId('SYL', raw.id);
    const totalCh = safeInt(raw.totalChapters, 1, 1);
    const compCh = safeInt(raw.completedChapters, 0, 0, totalCh);
    const computedPct = Math.round((compCh / Math.max(1, totalCh)) * 100);
    const pct = safeInt(raw.percentage ?? raw.completedPercentage, computedPct, 0, 100);
    const info = stmt.run(
      id,
      tid,
      safeStr(raw.branchId, 120, defaultBranchId),
      safeStr(raw.wingId, 120, defaultWingId),
      safeStr(raw.grade, 120),
      safeStr(raw.subject, 200),
      safeStr(raw.teacherName ?? raw.teacher, 200),
      totalCh,
      compCh,
      pct,
      safeStr(raw.status, 64, 'On Track'),
      safeStr(raw.lastReviewed, 64),
      raw.examPortionCovered ? 1 : 0,
      safeStr(raw.targetExam, 120),
      now
    );
    count += Number(info.changes || 0);
  }
  return count;
}

export function isStaffInternalAudience(targetAudience) {
  const aud = String(targetAudience || '').toLowerCase();
  const mentionsStaff = aud.includes('teacher') || aud.includes('staff') || aud.includes('faculty') || aud.includes('internal');
  const mentionsPublic = aud.includes('all') || aud.includes('parent') || aud.includes('student') || aud.includes('both');
  return mentionsStaff && !mentionsPublic;
}

export function stripNormalizedKeysFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const copy = { ...payload };
  for (const key of NORMALIZED_WORKSPACE_KEYS) {
    delete copy[key];
  }
  return copy;
}

export function payloadHasLegacyNormalizedKeys(payload) {
  if (!payload || typeof payload !== 'object') return false;
  return NORMALIZED_WORKSPACE_KEYS.some((k) => Array.isArray(payload[k]));
}

export function migrateTenantWorkspaceBlob(sqliteDb, tenantId) {
  const migrated = {
    timetables: 0,
    transportRoutes: 0,
    libraryBooks: 0,
    libraryCirculations: 0,
    hostelRooms: 0,
    staffPayrolls: 0,
    alumniList: 0,
    visitorGatePasses: 0,
    studentMedicalRecords: 0,
    disciplinaryIncidents: 0,
    schoolAssets: 0,
    stockInOutLogs: 0,
    schoolExpenses: 0,
    schoolEventsList: 0,
    campusFeedPosts: 0,
    dailyInspectionLogs: 0,
    syllabusTracker: 0,
    strippedBlob: false
  };
  if (!sqliteDb || !tenantId) return migrated;
  const row = sqliteDb
    .prepare('SELECT tenant_id, school_name, payload_json FROM local_school_workspaces WHERE tenant_id = ?')
    .get(tenantId);
  if (!row || !row.payload_json) return migrated;

  let payload;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    return migrated;
  }
  if (!payload || typeof payload !== 'object') return migrated;
  const hasAnyKey = NORMALIZED_WORKSPACE_KEYS.some((k) => Object.prototype.hasOwnProperty.call(payload, k));
  if (!hasAnyKey) return migrated;

  runAtomicSqliteTx(sqliteDb, () => {
    if (Array.isArray(payload.timetables) && payload.timetables.length > 0) {
      migrated.timetables = upsertTimetables(sqliteDb, tenantId, payload.timetables, { mode: 'ignore' });
    }
    if (Array.isArray(payload.transportRoutes) && payload.transportRoutes.length > 0) {
      migrated.transportRoutes = upsertTransportRoutes(sqliteDb, tenantId, payload.transportRoutes, { mode: 'ignore' });
    }
    if (Array.isArray(payload.libraryBooks) && payload.libraryBooks.length > 0) {
      migrated.libraryBooks = upsertLibraryBooks(sqliteDb, tenantId, payload.libraryBooks, { mode: 'ignore' });
    }
    const circItems = Array.isArray(payload.libraryCirculations)
      ? payload.libraryCirculations
      : Array.isArray(payload.libraryCirculation)
        ? payload.libraryCirculation
        : null;
    if (circItems && circItems.length > 0) {
      migrated.libraryCirculations = upsertLibraryCirculation(sqliteDb, tenantId, circItems, { mode: 'ignore' });
    }
    if (Array.isArray(payload.hostelRooms) && payload.hostelRooms.length > 0) {
      migrated.hostelRooms = upsertHostelRooms(sqliteDb, tenantId, payload.hostelRooms, { mode: 'ignore' });
    }
    if (Array.isArray(payload.staffPayrolls) && payload.staffPayrolls.length > 0) {
      migrated.staffPayrolls = upsertPayroll(sqliteDb, tenantId, payload.staffPayrolls, { mode: 'ignore' });
    }
    const alumniItems = Array.isArray(payload.alumniList)
      ? payload.alumniList
      : Array.isArray(payload.alumni)
        ? payload.alumni
        : null;
    if (alumniItems && alumniItems.length > 0) {
      migrated.alumniList = upsertAlumni(sqliteDb, tenantId, alumniItems, { mode: 'ignore' });
    }
    if (Array.isArray(payload.visitorGatePasses) && payload.visitorGatePasses.length > 0) {
      migrated.visitorGatePasses = upsertVisitorPasses(sqliteDb, tenantId, payload.visitorGatePasses, { mode: 'ignore' });
    }
    if (Array.isArray(payload.studentMedicalRecords) && payload.studentMedicalRecords.length > 0) {
      migrated.studentMedicalRecords = upsertMedicalRecords(sqliteDb, tenantId, payload.studentMedicalRecords, { mode: 'ignore' });
    }
    if (Array.isArray(payload.disciplinaryIncidents) && payload.disciplinaryIncidents.length > 0) {
      migrated.disciplinaryIncidents = upsertDisciplinaryIncidents(sqliteDb, tenantId, payload.disciplinaryIncidents, { mode: 'ignore' });
    }
    if (Array.isArray(payload.schoolAssets) && payload.schoolAssets.length > 0) {
      migrated.schoolAssets = upsertAssets(sqliteDb, tenantId, payload.schoolAssets, { mode: 'ignore' });
    }
    if (Array.isArray(payload.stockInOutLogs) && payload.stockInOutLogs.length > 0) {
      migrated.stockInOutLogs = upsertStockLogs(sqliteDb, tenantId, payload.stockInOutLogs, { mode: 'ignore' });
    }
    if (Array.isArray(payload.schoolExpenses) && payload.schoolExpenses.length > 0) {
      migrated.schoolExpenses = upsertExpenses(sqliteDb, tenantId, payload.schoolExpenses, { mode: 'ignore' });
    }
    if (Array.isArray(payload.schoolEventsList) && payload.schoolEventsList.length > 0) {
      migrated.schoolEventsList = upsertEvents(sqliteDb, tenantId, payload.schoolEventsList, { mode: 'ignore' });
    }
    if (Array.isArray(payload.campusFeedPosts) && payload.campusFeedPosts.length > 0) {
      migrated.campusFeedPosts = upsertCampusFeed(sqliteDb, tenantId, payload.campusFeedPosts, { mode: 'ignore' });
    }
    if (Array.isArray(payload.dailyInspectionLogs) && payload.dailyInspectionLogs.length > 0) {
      migrated.dailyInspectionLogs = upsertInspections(sqliteDb, tenantId, payload.dailyInspectionLogs, { mode: 'ignore' });
    }
    if (Array.isArray(payload.syllabusTracker) && payload.syllabusTracker.length > 0) {
      migrated.syllabusTracker = upsertSyllabus(sqliteDb, tenantId, payload.syllabusTracker, { mode: 'ignore' });
    }
    const lean = stripNormalizedKeysFromPayload(payload);
    sqliteDb
      .prepare('UPDATE local_school_workspaces SET payload_json = ?, updated_at = ? WHERE tenant_id = ?')
      .run(JSON.stringify(lean), new Date().toISOString(), tenantId);
    migrated.strippedBlob = true;
  });

  return migrated;
}

export function migrateAllLegacyWorkspaces(sqliteDb) {
  if (!sqliteDb) return 0;
  let tenantsMigrated = 0;
  try {
    const rows = sqliteDb.prepare('SELECT tenant_id FROM local_school_workspaces').all();
    for (const r of rows) {
      const res = migrateTenantWorkspaceBlob(sqliteDb, r.tenant_id);
      if (res.strippedBlob) tenantsMigrated += 1;
    }
  } catch {}
  return tenantsMigrated;
}

export function syncNormalizedCollectionsFromWorkspace(sqliteDb, tenantId, payload, options = {}) {
  const {
    allowTimetables = false,
    allowPayroll = false,
    allowGeneral = false,
    allowExpenses = false,
    defaultBranchId = DEFAULT_BRANCH_ID,
    defaultWingId = DEFAULT_WING_ID
  } = options;

  const leanPayload = stripNormalizedKeysFromPayload(payload);
  const synced = {};
  if (!sqliteDb || !payload || typeof payload !== 'object') {
    return { leanPayload, synced };
  }

  const hasTimetables = allowTimetables && Array.isArray(payload.timetables);
  const hasTransport = allowGeneral && Array.isArray(payload.transportRoutes);
  const hasBooks = allowGeneral && Array.isArray(payload.libraryBooks);
  const circArr = Array.isArray(payload.libraryCirculations)
    ? payload.libraryCirculations
    : Array.isArray(payload.libraryCirculation)
      ? payload.libraryCirculation
      : null;
  const hasCirc = allowGeneral && circArr !== null;
  const hasHostel = allowGeneral && Array.isArray(payload.hostelRooms);
  const hasPayroll = allowPayroll && Array.isArray(payload.staffPayrolls);
  const alumniArr = Array.isArray(payload.alumniList)
    ? payload.alumniList
    : Array.isArray(payload.alumni)
      ? payload.alumni
      : null;
  const hasAlumni = allowGeneral && alumniArr !== null;

  const hasVisitors = allowGeneral && Array.isArray(payload.visitorGatePasses);
  const hasMedical = allowGeneral && Array.isArray(payload.studentMedicalRecords);
  const hasDisciplinary = allowGeneral && Array.isArray(payload.disciplinaryIncidents);
  const hasAssets = allowGeneral && Array.isArray(payload.schoolAssets);
  const hasStockLogs = allowGeneral && Array.isArray(payload.stockInOutLogs);
  const hasExpenses = (allowGeneral || allowExpenses) && Array.isArray(payload.schoolExpenses);
  const hasEvents = allowGeneral && Array.isArray(payload.schoolEventsList);
  const hasCampusFeed = allowGeneral && Array.isArray(payload.campusFeedPosts);
  const hasInspections = allowGeneral && Array.isArray(payload.dailyInspectionLogs);
  const hasSyllabus = allowGeneral && Array.isArray(payload.syllabusTracker);

  if (
    hasTimetables || hasTransport || hasBooks || hasCirc || hasHostel || hasPayroll || hasAlumni ||
    hasVisitors || hasMedical || hasDisciplinary || hasAssets || hasStockLogs || hasExpenses ||
    hasEvents || hasCampusFeed || hasInspections || hasSyllabus
  ) {
    runAtomicSqliteTx(sqliteDb, () => {
      const opts = { mode: 'replace', defaultBranchId, defaultWingId };
      if (hasTimetables) synced.timetables = upsertTimetables(sqliteDb, tenantId, payload.timetables, opts);
      if (hasTransport) synced.transportRoutes = upsertTransportRoutes(sqliteDb, tenantId, payload.transportRoutes, opts);
      if (hasBooks) synced.libraryBooks = upsertLibraryBooks(sqliteDb, tenantId, payload.libraryBooks, opts);
      if (hasCirc) synced.libraryCirculations = upsertLibraryCirculation(sqliteDb, tenantId, circArr, opts);
      if (hasHostel) synced.hostelRooms = upsertHostelRooms(sqliteDb, tenantId, payload.hostelRooms, opts);
      if (hasPayroll) synced.staffPayrolls = upsertPayroll(sqliteDb, tenantId, payload.staffPayrolls, opts);
      if (hasAlumni) synced.alumniList = upsertAlumni(sqliteDb, tenantId, alumniArr, opts);
      if (hasVisitors) synced.visitorGatePasses = upsertVisitorPasses(sqliteDb, tenantId, payload.visitorGatePasses, opts);
      if (hasMedical) synced.studentMedicalRecords = upsertMedicalRecords(sqliteDb, tenantId, payload.studentMedicalRecords, opts);
      if (hasDisciplinary) synced.disciplinaryIncidents = upsertDisciplinaryIncidents(sqliteDb, tenantId, payload.disciplinaryIncidents, opts);
      if (hasAssets) synced.schoolAssets = upsertAssets(sqliteDb, tenantId, payload.schoolAssets, opts);
      if (hasStockLogs) synced.stockInOutLogs = upsertStockLogs(sqliteDb, tenantId, payload.stockInOutLogs, opts);
      if (hasExpenses) synced.schoolExpenses = upsertExpenses(sqliteDb, tenantId, payload.schoolExpenses, opts);
      if (hasEvents) synced.schoolEventsList = upsertEvents(sqliteDb, tenantId, payload.schoolEventsList, opts);
      if (hasCampusFeed) synced.campusFeedPosts = upsertCampusFeed(sqliteDb, tenantId, payload.campusFeedPosts, opts);
      if (hasInspections) synced.dailyInspectionLogs = upsertInspections(sqliteDb, tenantId, payload.dailyInspectionLogs, opts);
      if (hasSyllabus) synced.syllabusTracker = upsertSyllabus(sqliteDb, tenantId, payload.syllabusTracker, opts);
    });
  }

  return { leanPayload, synced };
}

export function hydrateWorkspaceWithNormalizedCollections(sqliteDb, tenantId, baseWorkspace, access = {}) {
  if (!sqliteDb || !tenantId) return baseWorkspace;
  const {
    role = 'owner',
    isOwner = true,
    scopeSql = { sql: '', params: [] },
    rowIso = null
  } = access;

  if (baseWorkspace && payloadHasLegacyNormalizedKeys(baseWorkspace)) {
    migrateTenantWorkspaceBlob(sqliteDb, tenantId);
  }

  const cleanBase = baseWorkspace ? stripNormalizedKeysFromPayload(baseWorkspace) : null;
  const queryTable = (table, mapper, orderBy = 'created_at ASC, id ASC') => {
    try {
      const rows = sqliteDb
        .prepare(`SELECT * FROM ${table} WHERE tenant_id = ?${scopeSql.sql} ORDER BY ${orderBy}`)
        .all(tenantId, ...scopeSql.params);
      return rows.map(mapper);
    } catch {
      return [];
    }
  };

  const normalizedRole = String(role || '').toLowerCase();
  const isFamily = normalizedRole === 'student' || normalizedRole === 'parent';
  const canViewAllPayroll = isOwner || normalizedRole === 'principal' || normalizedRole === 'accountant';
  const canViewExpenses = isOwner || normalizedRole === 'principal' || normalizedRole === 'accountant';

  const filterByFamilyStudent = (rows) => {
    if (normalizedRole === 'student' && rowIso?.isRealNonOwner) {
      const linked = String(rowIso.linkedEntityId || '').trim();
      return linked ? rows.filter((r) => String(r.studentId || '').trim() === linked) : [];
    }
    if (normalizedRole === 'parent' && rowIso?.isRealNonOwner) {
      const rawAllowed = rowIso.allowedStudentIds ?? rowIso.linkedStudentIds ?? [];
      const allowedIds = new Set(Array.from(rawAllowed).map((s) => String(s).trim()).filter(Boolean));
      return rows.filter((r) => allowedIds.has(String(r.studentId || '').trim()));
    }
    return rows;
  };

  const timetables = queryTable('local_school_timetables', mapTimetableRow);
  const transportRoutes = queryTable('local_school_transport_routes', mapTransportRouteRow);
  const libraryBooks = queryTable('local_school_library_books', mapLibraryBookRow);

  let libraryCirculations = queryTable('local_school_library_circulation', mapLibraryCirculationRow);
  if (normalizedRole === 'student' && rowIso?.isRealNonOwner) {
    const linked = String(rowIso.linkedEntityId || '').trim();
    libraryCirculations = linked ? libraryCirculations.filter((c) => c.borrowerId === linked) : [];
  } else if (normalizedRole === 'parent' && rowIso?.isRealNonOwner) {
    const rawAllowed = rowIso.allowedStudentIds ?? rowIso.linkedStudentIds ?? [];
    const allowedIds = new Set(Array.from(rawAllowed).map((s) => String(s).trim()).filter(Boolean));
    libraryCirculations = libraryCirculations.filter((c) => allowedIds.has(c.borrowerId));
  }

  const hostelRooms = isFamily ? [] : queryTable('local_school_hostel_rooms', mapHostelRoomRow);

  let staffPayrolls = [];
  if (canViewAllPayroll) {
    staffPayrolls = queryTable('local_school_payroll', mapPayrollRow);
  } else if (normalizedRole === 'teacher' && rowIso?.isRealNonOwner && rowIso.linkedEntityId) {
    const ownId = String(rowIso.linkedEntityId).trim();
    staffPayrolls = queryTable('local_school_payroll', mapPayrollRow).filter((p) => p.staffId === ownId);
  }

  const alumniList = isFamily ? [] : queryTable('local_school_alumni', mapAlumniRow);

  const visitorGatePasses = isFamily ? [] : queryTable('local_school_visitor_passes', mapVisitorPassRow);
  const studentMedicalRecords = filterByFamilyStudent(queryTable('local_school_medical_records', mapMedicalRecordRow));
  const disciplinaryIncidents = filterByFamilyStudent(queryTable('local_school_disciplinary_incidents', mapDisciplinaryIncidentRow));
  const schoolAssets = isFamily ? [] : queryTable('local_school_assets', mapAssetRow);
  const stockInOutLogs = isFamily ? [] : queryTable('local_school_stock_logs', mapStockLogRow);
  const schoolExpenses = canViewExpenses ? queryTable('local_school_expenses', mapExpenseRow) : [];

  let schoolEventsList = queryTable('local_school_events', mapEventRow);
  if (isFamily) {
    schoolEventsList = schoolEventsList
      .filter((e) => e.isPublishedToPortals || ['Published', 'In Progress', 'Completed'].includes(e.status))
      .map((e) => ({
        ...e,
        allocatedBudget: 0,
        sponsorCollections: 0,
        ticketCollections: 0,
        totalExpenses: 0,
        netSurplusOrDeficit: 0,
        expenseItems: []
      }));
  }

  let campusFeedPosts = queryTable('local_school_campus_feed', mapCampusFeedRow);
  if (isFamily) {
    campusFeedPosts = campusFeedPosts.filter((p) => !isStaffInternalAudience(p.targetAudience));
  }

  const dailyInspectionLogs = isFamily ? [] : queryTable('local_school_inspections', mapInspectionRow);
  const syllabusTracker = queryTable('local_school_syllabus', mapSyllabusRow);

  const hasAnyRows =
    timetables.length > 0 ||
    transportRoutes.length > 0 ||
    libraryBooks.length > 0 ||
    libraryCirculations.length > 0 ||
    hostelRooms.length > 0 ||
    staffPayrolls.length > 0 ||
    alumniList.length > 0 ||
    visitorGatePasses.length > 0 ||
    studentMedicalRecords.length > 0 ||
    disciplinaryIncidents.length > 0 ||
    schoolAssets.length > 0 ||
    stockInOutLogs.length > 0 ||
    schoolExpenses.length > 0 ||
    schoolEventsList.length > 0 ||
    campusFeedPosts.length > 0 ||
    dailyInspectionLogs.length > 0 ||
    syllabusTracker.length > 0;

  if (!cleanBase && !hasAnyRows) {
    return null;
  }

  const out = cleanBase ? { ...cleanBase } : { tenantId };
  if (timetables.length > 0) out.timetables = timetables;
  if (transportRoutes.length > 0) out.transportRoutes = transportRoutes;
  if (libraryBooks.length > 0) out.libraryBooks = libraryBooks;
  if (libraryCirculations.length > 0) out.libraryCirculations = libraryCirculations;
  if (hostelRooms.length > 0) out.hostelRooms = hostelRooms;
  if (staffPayrolls.length > 0) out.staffPayrolls = staffPayrolls;
  if (alumniList.length > 0) out.alumniList = alumniList;
  if (visitorGatePasses.length > 0) out.visitorGatePasses = visitorGatePasses;
  if (studentMedicalRecords.length > 0) out.studentMedicalRecords = studentMedicalRecords;
  if (disciplinaryIncidents.length > 0) out.disciplinaryIncidents = disciplinaryIncidents;
  if (schoolAssets.length > 0) out.schoolAssets = schoolAssets;
  if (stockInOutLogs.length > 0) out.stockInOutLogs = stockInOutLogs;
  if (schoolExpenses.length > 0) out.schoolExpenses = schoolExpenses;
  if (schoolEventsList.length > 0) out.schoolEventsList = schoolEventsList;
  if (campusFeedPosts.length > 0) out.campusFeedPosts = campusFeedPosts;
  if (dailyInspectionLogs.length > 0) out.dailyInspectionLogs = dailyInspectionLogs;
  if (syllabusTracker.length > 0) out.syllabusTracker = syllabusTracker;

  return out;
}
