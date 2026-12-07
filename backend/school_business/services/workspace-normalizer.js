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
  'alumni'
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

  if (hasTimetables || hasTransport || hasBooks || hasCirc || hasHostel || hasPayroll || hasAlumni) {
    runAtomicSqliteTx(sqliteDb, () => {
      const opts = { mode: 'replace', defaultBranchId, defaultWingId };
      if (hasTimetables) synced.timetables = upsertTimetables(sqliteDb, tenantId, payload.timetables, opts);
      if (hasTransport) synced.transportRoutes = upsertTransportRoutes(sqliteDb, tenantId, payload.transportRoutes, opts);
      if (hasBooks) synced.libraryBooks = upsertLibraryBooks(sqliteDb, tenantId, payload.libraryBooks, opts);
      if (hasCirc) synced.libraryCirculations = upsertLibraryCirculation(sqliteDb, tenantId, circArr, opts);
      if (hasHostel) synced.hostelRooms = upsertHostelRooms(sqliteDb, tenantId, payload.hostelRooms, opts);
      if (hasPayroll) synced.staffPayrolls = upsertPayroll(sqliteDb, tenantId, payload.staffPayrolls, opts);
      if (hasAlumni) synced.alumniList = upsertAlumni(sqliteDb, tenantId, alumniArr, opts);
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

  const timetables = queryTable('local_school_timetables', mapTimetableRow);
  const transportRoutes = queryTable('local_school_transport_routes', mapTransportRouteRow);
  const libraryBooks = queryTable('local_school_library_books', mapLibraryBookRow);

  let libraryCirculations = queryTable('local_school_library_circulation', mapLibraryCirculationRow);
  if (normalizedRole === 'student' && rowIso?.isRealNonOwner) {
    const linked = String(rowIso.linkedEntityId || '').trim();
    libraryCirculations = linked ? libraryCirculations.filter((c) => c.borrowerId === linked) : [];
  } else if (normalizedRole === 'parent' && rowIso?.isRealNonOwner) {
    const allowedIds = new Set((rowIso.linkedStudentIds || []).map((s) => String(s).trim()).filter(Boolean));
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

  const hasAnyRows =
    timetables.length > 0 ||
    transportRoutes.length > 0 ||
    libraryBooks.length > 0 ||
    libraryCirculations.length > 0 ||
    hostelRooms.length > 0 ||
    staffPayrolls.length > 0 ||
    alumniList.length > 0;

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

  return out;
}
