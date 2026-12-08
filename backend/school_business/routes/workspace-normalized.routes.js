import crypto from 'node:crypto';
import {
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID
} from '../models/school.seed.js';
import {
  runAtomicSqliteTx,
  safeStr,
  safeNum,
  safeInt,
  safeStringArray,
  mapTimetableRow,
  mapTransportRouteRow,
  mapLibraryBookRow,
  mapLibraryCirculationRow,
  mapHostelRoomRow,
  mapPayrollRow,
  mapAlumniRow,
  migrateTenantWorkspaceBlob
} from '../services/workspace-normalizer.js';

function parsePagination(query = {}) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const rawLimit = Number.parseInt(String(query.limit || '100'), 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, rawLimit) : 100;
  const offset = (page - 1) * limit;
  const search = safeStr(query.search || query.q || '', 120);
  return { page, limit, offset, search };
}

function makeRecordId(prefix, rawId) {
  const clean = safeStr(rawId, 120);
  if (clean) return clean;
  return `${prefix}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

export function registerWorkspaceNormalizedRoutes(router, ctx) {
  const {
    sqliteDb,
    resolveTenantId,
    OWNER_ROLES,
    resolveUserRole,
    requireOwnerRole,
    rejectRestrictedRole,
    resolveBranchWingScope,
    sendScopeError,
    assertRecordScopeAllowed,
    buildScopeSql,
    resolveRowIsolation,
    recordAudit
  } = ctx;

  const requireDb = (res) => {
    if (!sqliteDb) {
      res.status(503).json({ ok: false, error: 'DATABASE_UNAVAILABLE', message: 'SQLite database is not initialized.' });
      return false;
    }
    return true;
  };

  const allowRoles = (allowedSet) => (req, res, next) => {
    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    if (isOwner || allowedSet.has(role)) return next();
    return res.status(403).json({
      ok: false,
      error: 'ROLE_FORBIDDEN',
      message: `Role '${role}' is not authorized for this operation.`
    });
  };

  const adminRoles = new Set(['principal']);
  const libraryWriteRoles = new Set(['principal', 'teacher']);
  const staffReadRoles = new Set(['principal', 'accountant', 'teacher']);

  const sendScopeCheckIfDenied = (res, scope, row) => {
    const err = assertRecordScopeAllowed(scope, row);
    if (err) {
      res.status(err.status || 403).json({ ok: false, error: err.error || 'SCOPE_FORBIDDEN', message: err.message });
      return true;
    }
    return false;
  };

  // Explicit Owner-only migration & normalized summary reporting
  router.post('/workspace/migrate-normalized', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const migrated = migrateTenantWorkspaceBlob(sqliteDb, tid);
    recordAudit(tid, {
      operatorRole: resolveUserRole(req) || 'owner',
      actionType: 'WORKSPACE_MIGRATE_NORMALIZED',
      category: 'System',
      entityId: tid,
      entityDescription: 'Migrated legacy workspace JSON arrays into normalized SQL tables',
      details: JSON.stringify(migrated),
      severity: 'info'
    });
    res.json({ ok: true, tenantId: tid, migrated });
  });

  router.get('/workspace/normalized-summary', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const countOf = (table) =>
      Number(
        sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE tenant_id = ?${scopeSql.sql}`).get(tid, ...scopeSql.params)?.cnt || 0
      );

    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    const canSeePayrollTotals = isOwner || role === 'principal' || role === 'accountant';

    const payrollAgg = canSeePayrollTotals
      ? sqliteDb
          .prepare(
            `SELECT COUNT(*) AS cnt,
                    COALESCE(SUM(net_payable), 0) AS total_net,
                    COALESCE(SUM(CASE WHEN status = 'Paid' THEN net_payable ELSE 0 END), 0) AS total_paid
             FROM local_school_payroll WHERE tenant_id = ?${scopeSql.sql}`
          )
          .get(tid, ...scopeSql.params)
      : { cnt: 0, total_net: 0, total_paid: 0 };

    const activeLoans = Number(
      sqliteDb
        .prepare(
          `SELECT COUNT(*) AS cnt FROM local_school_library_circulation
           WHERE tenant_id = ?${scopeSql.sql} AND status IN ('Issued', 'Overdue')`
        )
        .get(tid, ...scopeSql.params)?.cnt || 0
    );

    const hostelAgg = sqliteDb
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(capacity), 0) AS capacity, COALESCE(SUM(occupied), 0) AS occupied
         FROM local_school_hostel_rooms WHERE tenant_id = ?${scopeSql.sql}`
      )
      .get(tid, ...scopeSql.params);

    const expensesAgg = canSeePayrollTotals
      ? sqliteDb
          .prepare(
            `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total_amount
             FROM local_school_expenses WHERE tenant_id = ?${scopeSql.sql}`
          )
          .get(tid, ...scopeSql.params)
      : { cnt: 0, total_amount: 0 };

    res.json({
      ok: true,
      tenantId: tid,
      summary: {
        timetablesCount: countOf('local_school_timetables'),
        transportRoutesCount: countOf('local_school_transport_routes'),
        libraryBooksCount: countOf('local_school_library_books'),
        libraryCirculationCount: countOf('local_school_library_circulation'),
        activeLibraryLoans: activeLoans,
        hostelRoomsCount: Number(hostelAgg?.cnt || 0),
        hostelCapacity: Number(hostelAgg?.capacity || 0),
        hostelOccupied: Number(hostelAgg?.occupied || 0),
        payrollCount: Number(payrollAgg?.cnt || 0),
        payrollTotalNet: Number(payrollAgg?.total_net || 0),
        payrollTotalPaid: Number(payrollAgg?.total_paid || 0),
        alumniCount: countOf('local_school_alumni'),
        visitorPassesCount: countOf('local_school_visitor_passes'),
        medicalRecordsCount: countOf('local_school_medical_records'),
        disciplinaryIncidentsCount: countOf('local_school_disciplinary_incidents'),
        assetsCount: countOf('local_school_assets'),
        stockLogsCount: countOf('local_school_stock_logs'),
        expensesCount: Number(expensesAgg?.cnt || 0),
        expensesTotalAmount: Number(expensesAgg?.total_amount || 0),
        eventsCount: countOf('local_school_events'),
        campusFeedCount: countOf('local_school_campus_feed'),
        inspectionsCount: countOf('local_school_inspections'),
        syllabusCount: countOf('local_school_syllabus')
      }
    });
  });

  // -------------------------------------------------------------------------
  // 1. TIMETABLES (/api/school/timetables)
  // -------------------------------------------------------------------------
  router.get('/timetables', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const grade = safeStr(req.query.grade, 120);
    const day = safeStr(req.query.day || req.query.dayOfWeek, 32);
    const teacherId = safeStr(req.query.teacherId, 120);
    if (grade) {
      where.push('LOWER(grade) = LOWER(?)');
      params.push(grade);
    }
    if (day) {
      where.push('LOWER(day_of_week) = LOWER(?)');
      params.push(day);
    }
    if (teacherId) {
      where.push('teacher_id = ?');
      params.push(teacherId);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(subject) LIKE ? OR LOWER(teacher_name) LIKE ? OR LOWER(grade) LIKE ? OR LOWER(room) LIKE ?)');
      params.push(like, like, like, like);
    }

    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_timetables WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_timetables WHERE ${whereSql} ORDER BY day_of_week ASC, time_slot ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapTimetableRow), timetables: rows.map(mapTimetableRow) });
  });

  router.post('/timetables', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const subject = safeStr(b.subject, 200);
    if (!subject) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'subject is required.' });
    const id = makeRecordId('TT', b.id);
    const delivery = ['auto', 'physical', 'hybrid', 'online'].includes(String(b.deliveryMode || '').toLowerCase())
      ? String(b.deliveryMode).toLowerCase()
      : 'auto';
    const now = new Date().toISOString();
    const branchId = safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID);
    const wingId = safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_timetables (
          id, tenant_id, branch_id, wing_id, period, time_slot, day_of_week, subject,
          teacher_id, teacher_name, room, grade, section, topic, delivery_mode, last_held_date, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          branch_id = excluded.branch_id, wing_id = excluded.wing_id, period = excluded.period,
          time_slot = excluded.time_slot, day_of_week = excluded.day_of_week, subject = excluded.subject,
          teacher_id = excluded.teacher_id, teacher_name = excluded.teacher_name, room = excluded.room,
          grade = excluded.grade, section = excluded.section, topic = excluded.topic,
          delivery_mode = excluded.delivery_mode, last_held_date = excluded.last_held_date, updated_at = excluded.updated_at
      `)
      .run(
        id, tid, branchId, wingId,
        safeStr(b.period, 64),
        safeStr(b.time ?? b.timeSlot, 64),
        safeStr(b.day ?? b.dayOfWeek, 32, 'Monday'),
        subject,
        safeStr(b.teacherId, 120),
        safeStr(b.teacher ?? b.teacherName, 200),
        safeStr(b.room, 120),
        safeStr(b.grade, 120),
        safeStr(b.section, 64),
        safeStr(b.topic, 500),
        delivery,
        safeStr(b.lastHeldDate, 64),
        now
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_timetables WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapTimetableRow(saved), timetable: mapTimetableRow(saved) });
  });

  router.put('/timetables/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_timetables WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Timetable entry not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const delivery = b.deliveryMode !== undefined
      ? (['auto', 'physical', 'hybrid', 'online'].includes(String(b.deliveryMode).toLowerCase()) ? String(b.deliveryMode).toLowerCase() : existing.delivery_mode)
      : existing.delivery_mode;
    sqliteDb
      .prepare(`
        UPDATE local_school_timetables SET
          period = ?, time_slot = ?, day_of_week = ?, subject = ?, teacher_id = ?, teacher_name = ?,
          room = ?, grade = ?, section = ?, topic = ?, delivery_mode = ?, last_held_date = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.period !== undefined ? safeStr(b.period, 64) : existing.period,
        (b.time !== undefined || b.timeSlot !== undefined) ? safeStr(b.time ?? b.timeSlot, 64) : existing.time_slot,
        (b.day !== undefined || b.dayOfWeek !== undefined) ? safeStr(b.day ?? b.dayOfWeek, 32, 'Monday') : existing.day_of_week,
        b.subject !== undefined ? safeStr(b.subject, 200) : existing.subject,
        b.teacherId !== undefined ? safeStr(b.teacherId, 120) : existing.teacher_id,
        (b.teacher !== undefined || b.teacherName !== undefined) ? safeStr(b.teacher ?? b.teacherName, 200) : existing.teacher_name,
        b.room !== undefined ? safeStr(b.room, 120) : existing.room,
        b.grade !== undefined ? safeStr(b.grade, 120) : existing.grade,
        b.section !== undefined ? safeStr(b.section, 64) : existing.section,
        b.topic !== undefined ? safeStr(b.topic, 500) : existing.topic,
        delivery,
        b.lastHeldDate !== undefined ? safeStr(b.lastHeldDate, 64) : existing.last_held_date,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_timetables WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapTimetableRow(saved), timetable: mapTimetableRow(saved) });
  });

  router.delete('/timetables/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_timetables WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Timetable entry not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_timetables WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 2. TRANSPORT ROUTES (/api/school/transport-routes)
  // -------------------------------------------------------------------------
  router.get('/transport-routes', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);
    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const status = safeStr(req.query.status, 32);
    if (status) {
      where.push('LOWER(status) = LOWER(?)');
      params.push(status);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(route_name) LIKE ? OR LOWER(vehicle_no) LIKE ? OR LOWER(driver_name) LIKE ?)');
      params.push(like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_transport_routes WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_transport_routes WHERE ${whereSql} ORDER BY route_name ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapTransportRouteRow), routes: rows.map(mapTransportRouteRow) });
  });

  router.post('/transport-routes', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const routeName = safeStr(b.routeName, 200);
    if (!routeName) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'routeName is required.' });
    const id = makeRecordId('TR', b.id);
    const status = b.status === 'Maintenance' ? 'Maintenance' : 'Active';
    sqliteDb
      .prepare(`
        INSERT INTO local_school_transport_routes (
          id, tenant_id, branch_id, wing_id, route_name, vehicle_no, driver_name, driver_phone,
          monthly_fee, capacity, enrolled_students, status, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          branch_id = excluded.branch_id, wing_id = excluded.wing_id, route_name = excluded.route_name,
          vehicle_no = excluded.vehicle_no, driver_name = excluded.driver_name, driver_phone = excluded.driver_phone,
          monthly_fee = excluded.monthly_fee, capacity = excluded.capacity, enrolled_students = excluded.enrolled_students,
          status = excluded.status, notes = excluded.notes, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        routeName,
        safeStr(b.vehicleNo, 100),
        safeStr(b.driverName, 200),
        safeStr(b.driverPhone, 64),
        safeNum(b.monthlyFee, 0, 0),
        safeInt(b.capacity, 0, 0),
        safeInt(b.enrolledStudents, 0, 0),
        status,
        safeStr(b.notes, 500),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_transport_routes WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapTransportRouteRow(saved), route: mapTransportRouteRow(saved) });
  });

  router.put('/transport-routes/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_transport_routes WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Transport route not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_transport_routes SET
          route_name = ?, vehicle_no = ?, driver_name = ?, driver_phone = ?,
          monthly_fee = ?, capacity = ?, enrolled_students = ?, status = ?, notes = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.routeName !== undefined ? safeStr(b.routeName, 200) : existing.route_name,
        b.vehicleNo !== undefined ? safeStr(b.vehicleNo, 100) : existing.vehicle_no,
        b.driverName !== undefined ? safeStr(b.driverName, 200) : existing.driver_name,
        b.driverPhone !== undefined ? safeStr(b.driverPhone, 64) : existing.driver_phone,
        b.monthlyFee !== undefined ? safeNum(b.monthlyFee, existing.monthly_fee, 0) : existing.monthly_fee,
        b.capacity !== undefined ? safeInt(b.capacity, existing.capacity, 0) : existing.capacity,
        b.enrolledStudents !== undefined ? safeInt(b.enrolledStudents, existing.enrolled_students, 0) : existing.enrolled_students,
        b.status !== undefined ? (b.status === 'Maintenance' ? 'Maintenance' : 'Active') : existing.status,
        b.notes !== undefined ? safeStr(b.notes, 500) : existing.notes,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_transport_routes WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapTransportRouteRow(saved), route: mapTransportRouteRow(saved) });
  });

  router.delete('/transport-routes/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_transport_routes WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Transport route not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_transport_routes WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 3. LIBRARY BOOKS (/api/school/library-books)
  // -------------------------------------------------------------------------
  router.get('/library-books', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);
    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const category = safeStr(req.query.category, 120);
    if (category) {
      where.push('LOWER(category) = LOWER(?)');
      params.push(category);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(isbn) LIKE ? OR LOWER(rack_no) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_library_books WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_library_books WHERE ${whereSql} ORDER BY title ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapLibraryBookRow), books: rows.map(mapLibraryBookRow) });
  });

  router.post('/library-books', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const title = safeStr(b.title, 250);
    if (!title) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'title is required.' });
    const id = makeRecordId('BK', b.id);
    const total = safeInt(b.totalCopies, 1, 0);
    const avail = safeInt(b.availableCopies !== undefined ? b.availableCopies : total, total, 0, total);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_library_books (
          id, tenant_id, branch_id, wing_id, isbn, title, author, category, genre, subject,
          academic_grade_level, tags_json, total_copies, available_copies, rack_no, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          isbn = excluded.isbn, title = excluded.title, author = excluded.author,
          category = excluded.category, genre = excluded.genre, subject = excluded.subject,
          academic_grade_level = excluded.academic_grade_level, tags_json = excluded.tags_json,
          total_copies = excluded.total_copies, available_copies = excluded.available_copies,
          rack_no = excluded.rack_no, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.isbn, 64),
        title,
        safeStr(b.author, 200),
        safeStr(b.category, 120, 'General'),
        safeStr(b.genre, 120),
        safeStr(b.subject, 120),
        safeStr(b.academicGradeLevel, 120),
        JSON.stringify(safeStringArray(b.tags)),
        total,
        avail,
        safeStr(b.rackNo, 64),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_library_books WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapLibraryBookRow(saved), book: mapLibraryBookRow(saved) });
  });

  router.put('/library-books/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_library_books WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Library book not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const total = b.totalCopies !== undefined ? safeInt(b.totalCopies, existing.total_copies, 0) : existing.total_copies;
    const avail = b.availableCopies !== undefined
      ? safeInt(b.availableCopies, existing.available_copies, 0, total)
      : Math.min(existing.available_copies, total);
    sqliteDb
      .prepare(`
        UPDATE local_school_library_books SET
          isbn = ?, title = ?, author = ?, category = ?, genre = ?, subject = ?,
          academic_grade_level = ?, tags_json = ?, total_copies = ?, available_copies = ?,
          rack_no = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.isbn !== undefined ? safeStr(b.isbn, 64) : existing.isbn,
        b.title !== undefined ? safeStr(b.title, 250) : existing.title,
        b.author !== undefined ? safeStr(b.author, 200) : existing.author,
        b.category !== undefined ? safeStr(b.category, 120, 'General') : existing.category,
        b.genre !== undefined ? safeStr(b.genre, 120) : existing.genre,
        b.subject !== undefined ? safeStr(b.subject, 120) : existing.subject,
        b.academicGradeLevel !== undefined ? safeStr(b.academicGradeLevel, 120) : existing.academic_grade_level,
        b.tags !== undefined ? JSON.stringify(safeStringArray(b.tags)) : existing.tags_json,
        total,
        avail,
        b.rackNo !== undefined ? safeStr(b.rackNo, 64) : existing.rack_no,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_library_books WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapLibraryBookRow(saved), book: mapLibraryBookRow(saved) });
  });

  router.delete('/library-books/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_library_books WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Library book not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_library_books WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 4. LIBRARY CIRCULATION (/api/school/library-circulation)
  // -------------------------------------------------------------------------
  router.get('/library-circulation', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rowIso = resolveRowIsolation(req, tid);
    const role = resolveUserRole(req);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    if (role === 'student' && rowIso?.isRealNonOwner) {
      const linked = safeStr(rowIso.linkedEntityId, 120);
      if (!linked) return res.json({ ok: true, tenantId: tid, total: 0, page, limit, items: [], circulations: [] });
      where.push('borrower_id = ?');
      params.push(linked);
    } else if (role === 'parent' && rowIso?.isRealNonOwner) {
      const rawAllowed = rowIso.allowedStudentIds ?? rowIso.linkedStudentIds ?? req?.user?.linkedStudentIds ?? [];
      const ids = Array.from(rawAllowed).map((s) => safeStr(s, 120)).filter(Boolean);
      if (ids.length === 0) return res.json({ ok: true, tenantId: tid, total: 0, page, limit, items: [], circulations: [] });
      where.push(`borrower_id IN (${ids.map(() => '?').join(',')})`);
      params.push(...ids);
    }

    const status = safeStr(req.query.status, 32);
    const borrowerId = safeStr(req.query.borrowerId, 120);
    if (status) {
      where.push('LOWER(status) = LOWER(?)');
      params.push(status);
    }
    if (borrowerId && !(role === 'student' && rowIso?.isRealNonOwner) && !(role === 'parent' && rowIso?.isRealNonOwner)) {
      where.push('borrower_id = ?');
      params.push(borrowerId);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(book_title) LIKE ? OR LOWER(borrower_name) LIKE ? OR LOWER(issue_no) LIKE ? OR LOWER(isbn) LIKE ?)');
      params.push(like, like, like, like);
    }

    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_library_circulation WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_library_circulation WHERE ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapLibraryCirculationRow), circulations: rows.map(mapLibraryCirculationRow) });
  });

  router.post('/library-circulation', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const bookId = safeStr(b.bookId, 120);
    const borrowerName = safeStr(b.borrowerName, 200);
    if (!borrowerName) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'borrowerName is required.' });
    const status = ['Issued', 'Returned', 'Overdue'].includes(b.status) ? b.status : 'Issued';
    const bType = b.borrowerType === 'Faculty' ? 'Faculty' : 'Student';
    const id = makeRecordId('CIRC', b.id);
    const issueNo = safeStr(b.issueNo, 100) || `ISS-${Date.now().toString(36).toUpperCase()}`;

    try {
      const saved = runAtomicSqliteTx(sqliteDb, () => {
        let bookTitle = safeStr(b.bookTitle, 250);
        let isbn = safeStr(b.isbn, 64);
        if (bookId) {
          const book = sqliteDb.prepare('SELECT * FROM local_school_library_books WHERE tenant_id = ? AND id = ?').get(tid, bookId);
          if (book) {
            if (!bookTitle) bookTitle = book.title || '';
            if (!isbn) isbn = book.isbn || '';
            if (status === 'Issued' || status === 'Overdue') {
              if (Number(book.available_copies || 0) < 1) {
                const err = new Error('No available copies left for this book.');
                err.status = 409;
                err.code = 'NO_AVAILABLE_COPIES';
                throw err;
              }
              sqliteDb
                .prepare('UPDATE local_school_library_books SET available_copies = available_copies - 1, updated_at = ? WHERE tenant_id = ? AND id = ?')
                .run(new Date().toISOString(), tid, bookId);
            }
          }
        }
        sqliteDb
          .prepare(`
            INSERT INTO local_school_library_circulation (
              id, tenant_id, branch_id, wing_id, issue_no, book_id, book_title, isbn,
              borrower_type, borrower_name, borrower_id, grade_or_dept, issue_date, due_date,
              return_date, status, overdue_days, fine_amount, condition_notes, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            id, tid,
            safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
            safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
            issueNo,
            bookId,
            bookTitle,
            isbn,
            bType,
            borrowerName,
            safeStr(b.borrowerId, 120),
            safeStr(b.gradeOrDept, 120),
            safeStr(b.issueDate, 64, new Date().toISOString().slice(0, 10)),
            safeStr(b.dueDate, 64),
            safeStr(b.returnDate, 64),
            status,
            safeInt(b.overdueDays, 0, 0),
            safeNum(b.fineAmount, 0, 0),
            safeStr(b.conditionNotes, 500),
            new Date().toISOString()
          );
        return sqliteDb.prepare('SELECT * FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?').get(tid, id);
      });
      res.status(201).json({ ok: true, item: mapLibraryCirculationRow(saved), circulation: mapLibraryCirculationRow(saved) });
    } catch (err) {
      if (err?.status === 409) {
        return res.status(409).json({ ok: false, error: err.code || 'CONFLICT', message: err.message });
      }
      throw err;
    }
  });

  router.put('/library-circulation/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Circulation record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const nextStatus = b.status !== undefined && ['Issued', 'Returned', 'Overdue'].includes(b.status) ? b.status : existing.status;

    try {
      const saved = runAtomicSqliteTx(sqliteDb, () => {
        const wasOut = existing.status === 'Issued' || existing.status === 'Overdue';
        const isOut = nextStatus === 'Issued' || nextStatus === 'Overdue';
        if (existing.book_id && wasOut && !isOut) {
          sqliteDb
            .prepare(`
              UPDATE local_school_library_books
              SET available_copies = MIN(total_copies, available_copies + 1), updated_at = ?
              WHERE tenant_id = ? AND id = ?
            `)
            .run(new Date().toISOString(), tid, existing.book_id);
        } else if (existing.book_id && !wasOut && isOut) {
          const book = sqliteDb.prepare('SELECT available_copies FROM local_school_library_books WHERE tenant_id = ? AND id = ?').get(tid, existing.book_id);
          if (book && Number(book.available_copies || 0) < 1) {
            const err = new Error('No available copies left to re-issue this book.');
            err.status = 409;
            err.code = 'NO_AVAILABLE_COPIES';
            throw err;
          }
          sqliteDb
            .prepare('UPDATE local_school_library_books SET available_copies = MAX(0, available_copies - 1), updated_at = ? WHERE tenant_id = ? AND id = ?')
            .run(new Date().toISOString(), tid, existing.book_id);
        }
        const returnDate = nextStatus === 'Returned' && !existing.return_date && b.returnDate === undefined
          ? new Date().toISOString().slice(0, 10)
          : (b.returnDate !== undefined ? safeStr(b.returnDate, 64) : existing.return_date);
        sqliteDb
          .prepare(`
            UPDATE local_school_library_circulation SET
              due_date = ?, return_date = ?, status = ?, overdue_days = ?, fine_amount = ?, condition_notes = ?, updated_at = ?
            WHERE tenant_id = ? AND id = ?
          `)
          .run(
            b.dueDate !== undefined ? safeStr(b.dueDate, 64) : existing.due_date,
            returnDate,
            nextStatus,
            b.overdueDays !== undefined ? safeInt(b.overdueDays, existing.overdue_days, 0) : existing.overdue_days,
            b.fineAmount !== undefined ? safeNum(b.fineAmount, existing.fine_amount, 0) : existing.fine_amount,
            b.conditionNotes !== undefined ? safeStr(b.conditionNotes, 500) : existing.condition_notes,
            new Date().toISOString(),
            tid,
            req.params.id
          );
        return sqliteDb.prepare('SELECT * FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
      });
      res.json({ ok: true, item: mapLibraryCirculationRow(saved), circulation: mapLibraryCirculationRow(saved) });
    } catch (err) {
      if (err?.status === 409) {
        return res.status(409).json({ ok: false, error: err.code || 'CONFLICT', message: err.message });
      }
      throw err;
    }
  });

  router.delete('/library-circulation/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Circulation record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    runAtomicSqliteTx(sqliteDb, () => {
      if (existing.book_id && (existing.status === 'Issued' || existing.status === 'Overdue')) {
        sqliteDb
          .prepare('UPDATE local_school_library_books SET available_copies = MIN(total_copies, available_copies + 1), updated_at = ? WHERE tenant_id = ? AND id = ?')
          .run(new Date().toISOString(), tid, existing.book_id);
      }
      sqliteDb.prepare('DELETE FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    });
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  router.post('/library-circulation/remind', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const circulationIds = Array.isArray(b.circulationIds) ? b.circulationIds : [];
    const channel = String(b.channel || 'WHATSAPP').toUpperCase();
    const dryRun = Boolean(b.dryRun);

    const logs = [];
    for (const cId of circulationIds) {
      const circ = sqliteDb.prepare('SELECT * FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?').get(tid, cId);
      if (!circ) continue;
      const logId = 'LAL-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900);
      const borrowerName = String(circ.borrower_name || 'Borrower');
      const bookTitle = String(circ.book_title || 'Book');
      const fineAmount = Number(circ.fine_amount || 0);
      const status = dryRun ? 'DRY_RUN_READY' : 'DISPATCHED';
      const branchId = circ.branch_id || scope.writeBranchId;
      const wingId = circ.wing_id || scope.writeWingId;

      if (!dryRun) {
        try {
          sqliteDb.prepare(`
            INSERT INTO local_school_library_alert_logs
            (id, tenant_id, branch_id, wing_id, circulation_id, borrower_id, borrower_name, book_title, fine_amount, channel, status, sent_at, is_synced)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 0)
          `).run(logId, tid, branchId, wingId, circ.id, circ.borrower_id, borrowerName, bookTitle, fineAmount, channel, status);
        } catch (e) {
          console.warn('[Library Alert Log] Insert error:', e.message);
        }
      }

      logs.push({
        id: logId,
        circulationId: circ.id,
        borrowerId: circ.borrower_id,
        borrowerName,
        bookTitle,
        fineAmount,
        channel,
        status,
        sentAt: new Date().toISOString()
      });
    }

    res.json({ ok: true, total: logs.length, logs });
  });

  router.get('/library-circulation/alerts', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);

    let rows = [];
    try {
      rows = sqliteDb.prepare(`
        SELECT * FROM local_school_library_alert_logs
        WHERE tenant_id = ?${scopeSql.sql}
        ORDER BY sent_at DESC, id DESC
      `).all(tid, ...scopeSql.params);
    } catch {
      rows = [];
    }

    const logs = rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      branchId: r.branch_id,
      wingId: r.wing_id,
      circulationId: r.circulation_id,
      borrowerId: r.borrower_id,
      borrowerName: r.borrower_name,
      bookTitle: r.book_title,
      fineAmount: Number(r.fine_amount || 0),
      channel: r.channel,
      status: r.status,
      sentAt: r.sent_at
    }));

    res.json({ ok: true, tenantId: tid, total: logs.length, logs });
  });

  // -------------------------------------------------------------------------
  // 5. HOSTEL ROOMS (/api/school/hostel-rooms)
  // -------------------------------------------------------------------------
  router.get('/hostel-rooms', allowRoles(staffReadRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);
    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const status = safeStr(req.query.status, 32);
    if (status) {
      where.push('LOWER(status) = LOWER(?)');
      params.push(status);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(room_no) LIKE ? OR LOWER(floor) LIKE ? OR LOWER(warden) LIKE ?)');
      params.push(like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_hostel_rooms WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_hostel_rooms WHERE ${whereSql} ORDER BY room_no ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapHostelRoomRow), rooms: rows.map(mapHostelRoomRow) });
  });

  router.post('/hostel-rooms', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const roomNo = safeStr(b.roomNo, 64);
    if (!roomNo) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'roomNo is required.' });
    const id = makeRecordId('HST', b.id);
    const residents = safeStringArray(b.residentStudents);
    const status = ['Available', 'Full', 'Maintenance'].includes(b.status) ? b.status : 'Available';
    sqliteDb
      .prepare(`
        INSERT INTO local_school_hostel_rooms (
          id, tenant_id, branch_id, wing_id, room_no, floor, capacity, occupied,
          warden, phone, mess_fee, status, resident_students_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          room_no = excluded.room_no, floor = excluded.floor, capacity = excluded.capacity,
          occupied = excluded.occupied, warden = excluded.warden, phone = excluded.phone,
          mess_fee = excluded.mess_fee, status = excluded.status,
          resident_students_json = excluded.resident_students_json, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        roomNo,
        safeStr(b.floor, 64),
        safeInt(b.capacity, 0, 0),
        safeInt(b.occupied !== undefined ? b.occupied : residents.length, 0, 0),
        safeStr(b.warden, 200),
        safeStr(b.phone, 64),
        safeNum(b.messFee, 0, 0),
        status,
        JSON.stringify(residents),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_hostel_rooms WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapHostelRoomRow(saved), room: mapHostelRoomRow(saved) });
  });

  router.put('/hostel-rooms/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_hostel_rooms WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Hostel room not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const residentsJson = b.residentStudents !== undefined ? JSON.stringify(safeStringArray(b.residentStudents)) : existing.resident_students_json;
    sqliteDb
      .prepare(`
        UPDATE local_school_hostel_rooms SET
          room_no = ?, floor = ?, capacity = ?, occupied = ?, warden = ?, phone = ?,
          mess_fee = ?, status = ?, resident_students_json = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.roomNo !== undefined ? safeStr(b.roomNo, 64) : existing.room_no,
        b.floor !== undefined ? safeStr(b.floor, 64) : existing.floor,
        b.capacity !== undefined ? safeInt(b.capacity, existing.capacity, 0) : existing.capacity,
        b.occupied !== undefined ? safeInt(b.occupied, existing.occupied, 0) : existing.occupied,
        b.warden !== undefined ? safeStr(b.warden, 200) : existing.warden,
        b.phone !== undefined ? safeStr(b.phone, 64) : existing.phone,
        b.messFee !== undefined ? safeNum(b.messFee, existing.mess_fee, 0) : existing.mess_fee,
        b.status !== undefined && ['Available', 'Full', 'Maintenance'].includes(b.status) ? b.status : existing.status,
        residentsJson,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_hostel_rooms WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapHostelRoomRow(saved), room: mapHostelRoomRow(saved) });
  });

  router.delete('/hostel-rooms/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_hostel_rooms WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Hostel room not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_hostel_rooms WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 6. PAYROLL (/api/school/payroll) — Owner-controlled mutations, strict PII reads
  // -------------------------------------------------------------------------
  router.get('/payroll', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    const rowIso = resolveRowIsolation(req, tid);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }

    if (!isOwner && role === 'teacher') {
      const ownId = safeStr(rowIso?.linkedEntityId, 120);
      if (!ownId) return res.json({ ok: true, tenantId: tid, total: 0, page, limit, items: [], payroll: [] });
      where.push('staff_id = ?');
      params.push(ownId);
    }

    const month = safeStr(req.query.month, 64);
    const status = safeStr(req.query.status, 32);
    if (month) {
      where.push('LOWER(month) = LOWER(?)');
      params.push(month);
    }
    if (status) {
      where.push('LOWER(status) = LOWER(?)');
      params.push(status);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(staff_name) LIKE ? OR LOWER(staff_id) LIKE ? OR LOWER(role_title) LIKE ?)');
      params.push(like, like, like);
    }

    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_payroll WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_payroll WHERE ${whereSql} ORDER BY month DESC, staff_name ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapPayrollRow), payroll: rows.map(mapPayrollRow) });
  });

  router.post('/payroll', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const staffName = safeStr(b.staffName, 200);
    const month = safeStr(b.month, 64);
    if (!staffName || !month) {
      return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'staffName and month are required.' });
    }
    const id = makeRecordId('PAY', b.id);
    const base = safeNum(b.baseSalary, 0, 0);
    const allow = safeNum(b.allowances, 0, 0);
    const deduct = safeNum(b.deductions, 0, 0);
    const net = b.netPayable !== undefined ? safeNum(b.netPayable, Math.max(0, base + allow - deduct), 0) : Math.max(0, base + allow - deduct);
    const status = ['Paid', 'Processing', 'Hold'].includes(b.status) ? b.status : 'Processing';
    sqliteDb
      .prepare(`
        INSERT INTO local_school_payroll (
          id, tenant_id, branch_id, wing_id, staff_id, staff_name, role_title, month,
          base_salary, allowances, deductions, net_payable, status, payment_method,
          disbursed_date, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          staff_id = excluded.staff_id, staff_name = excluded.staff_name, role_title = excluded.role_title,
          month = excluded.month, base_salary = excluded.base_salary, allowances = excluded.allowances,
          deductions = excluded.deductions, net_payable = excluded.net_payable, status = excluded.status,
          payment_method = excluded.payment_method, disbursed_date = excluded.disbursed_date,
          notes = excluded.notes, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.staffId, 120),
        staffName,
        safeStr(b.role ?? b.roleTitle, 120),
        month,
        base, allow, deduct, net,
        status,
        safeStr(b.paymentMethod, 64, 'Bank Transfer'),
        safeStr(b.disbursedDate, 64),
        safeStr(b.notes, 500),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_payroll WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapPayrollRow(saved), payroll: mapPayrollRow(saved) });
  });

  router.put('/payroll/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_payroll WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Payroll record not found.' });
    const b = req.body || {};
    const base = b.baseSalary !== undefined ? safeNum(b.baseSalary, existing.base_salary, 0) : existing.base_salary;
    const allow = b.allowances !== undefined ? safeNum(b.allowances, existing.allowances, 0) : existing.allowances;
    const deduct = b.deductions !== undefined ? safeNum(b.deductions, existing.deductions, 0) : existing.deductions;
    const net = b.netPayable !== undefined ? safeNum(b.netPayable, Math.max(0, base + allow - deduct), 0) : Math.max(0, base + allow - deduct);
    sqliteDb
      .prepare(`
        UPDATE local_school_payroll SET
          staff_id = ?, staff_name = ?, role_title = ?, month = ?,
          base_salary = ?, allowances = ?, deductions = ?, net_payable = ?,
          status = ?, payment_method = ?, disbursed_date = ?, notes = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.staffId !== undefined ? safeStr(b.staffId, 120) : existing.staff_id,
        b.staffName !== undefined ? safeStr(b.staffName, 200) : existing.staff_name,
        (b.role !== undefined || b.roleTitle !== undefined) ? safeStr(b.role ?? b.roleTitle, 120) : existing.role_title,
        b.month !== undefined ? safeStr(b.month, 64) : existing.month,
        base, allow, deduct, net,
        b.status !== undefined && ['Paid', 'Processing', 'Hold'].includes(b.status) ? b.status : existing.status,
        b.paymentMethod !== undefined ? safeStr(b.paymentMethod, 64, 'Bank Transfer') : existing.payment_method,
        b.disbursedDate !== undefined ? safeStr(b.disbursedDate, 64) : existing.disbursed_date,
        b.notes !== undefined ? safeStr(b.notes, 500) : existing.notes,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_payroll WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapPayrollRow(saved), payroll: mapPayrollRow(saved) });
  });

  router.delete('/payroll/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_payroll WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Payroll record not found.' });
    sqliteDb.prepare('DELETE FROM local_school_payroll WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 7. ALUMNI / SLC ARCHIVE (/api/school/alumni)
  // -------------------------------------------------------------------------
  router.get('/alumni', allowRoles(staffReadRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);
    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const batchYear = safeStr(req.query.batchYear, 32);
    if (batchYear) {
      where.push('batch_year = ?');
      params.push(batchYear);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(name) LIKE ? OR LOWER(roll_no) LIKE ? OR LOWER(slc_number) LIKE ? OR LOWER(institute) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_alumni WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_alumni WHERE ${whereSql} ORDER BY batch_year DESC, name ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: rows.map(mapAlumniRow), alumni: rows.map(mapAlumniRow) });
  });

  router.post('/alumni', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const name = safeStr(b.name, 200);
    if (!name) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'name is required.' });
    const id = makeRecordId('ALM', b.id);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_alumni (
          id, tenant_id, branch_id, wing_id, name, roll_no, batch_year, matric_class,
          slc_number, institute, phone, email, achievements, gpa, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          name = excluded.name, roll_no = excluded.roll_no, batch_year = excluded.batch_year,
          matric_class = excluded.matric_class, slc_number = excluded.slc_number,
          institute = excluded.institute, phone = excluded.phone, email = excluded.email,
          achievements = excluded.achievements, gpa = excluded.gpa, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        name,
        safeStr(b.rollNo, 64),
        safeStr(b.batchYear, 32),
        safeStr(b.matricClass, 120),
        safeStr(b.slcNumber, 120),
        safeStr(b.institute, 200),
        safeStr(b.phone, 64),
        safeStr(b.email, 200),
        safeStr(b.achievements, 500),
        safeStr(b.gpa, 32),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_alumni WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapAlumniRow(saved), alumni: mapAlumniRow(saved) });
  });

  router.put('/alumni/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_alumni WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Alumni record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_alumni SET
          name = ?, roll_no = ?, batch_year = ?, matric_class = ?, slc_number = ?,
          institute = ?, phone = ?, email = ?, achievements = ?, gpa = ?, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.name !== undefined ? safeStr(b.name, 200) : existing.name,
        b.rollNo !== undefined ? safeStr(b.rollNo, 64) : existing.roll_no,
        b.batchYear !== undefined ? safeStr(b.batchYear, 32) : existing.batch_year,
        b.matricClass !== undefined ? safeStr(b.matricClass, 120) : existing.matric_class,
        b.slcNumber !== undefined ? safeStr(b.slcNumber, 120) : existing.slc_number,
        b.institute !== undefined ? safeStr(b.institute, 200) : existing.institute,
        b.phone !== undefined ? safeStr(b.phone, 64) : existing.phone,
        b.email !== undefined ? safeStr(b.email, 200) : existing.email,
        b.achievements !== undefined ? safeStr(b.achievements, 500) : existing.achievements,
        b.gpa !== undefined ? safeStr(b.gpa, 32) : existing.gpa,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_alumni WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapAlumniRow(saved), alumni: mapAlumniRow(saved) });
  });

  router.delete('/alumni/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_alumni WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Alumni record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_alumni WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });
}
