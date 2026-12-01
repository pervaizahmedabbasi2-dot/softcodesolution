import { DEFAULT_BRANCH_ID, DEFAULT_WING_ID } from '../models/school.seed.js';

export function registerAcademicsCommsRoutes(router, ctx) {
  const {
    sqliteDb, db, getCollectionDocs, memorySeedData, vault,
    resolveTenantId, OWNER_ROLES, resolveUserRole, requireOwnerRole, rejectRestrictedRole,
    defaultStudentsSeed, defaultFeesSeed, defaultTeachersSeed, dec, enc,
    normalizeScopeVal, isWingLockedHeader, resolveBranchWingScope, sendScopeError, assertRecordScopeAllowed, buildScopeSql,
    mapBranchRow, mapWingRow, ensureTenantBranchesAndWings, getBranchWingNameMaps, recordAudit,
    mapStudentRow, mapFeeRow, mapTeacherRow, mapStaffRow, mapPrincipalRow, mapPaymentTransactionRow,
    sanitizeTurnUrlsString, getDefaultLiveClassPolicy, mergeLiveClassPolicy, resolveLiveMediaConfig,
    sanitizeLivePolicyForClient, readLiveClassPolicy, saveLiveClassPolicy
  } = ctx;

  router.get('/exams', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    let list = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_exams WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        list = rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id || tid,
          branchId: r.branch_id || DEFAULT_BRANCH_ID,
          wingId: r.wing_id || DEFAULT_WING_ID,
          examCode: r.exam_code,
          title: r.title,
          grade: r.grade,
          subject: r.subject,
          totalMarks: r.total_marks,
          passingMarks: r.passing_marks,
          examDate: r.exam_date,
          isSynced: r.is_synced === 1
        }));
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, exams: list });
  });

  router.post('/exams', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const totalMarks = Number(b.totalMarks ?? 100);
    const passingMarks = Number(b.passingMarks ?? 40);
    if (!Number.isFinite(totalMarks) || totalMarks <= 0 || !Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > totalMarks) {
      return res.status(400).json({ ok: false, message: 'Invalid totalMarks or passingMarks values.' });
    }
    const examId = b.id || ('EXM-' + Date.now());
    const examCode = b.examCode || (`EXM-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`);
    const title = String(b.title || 'Term Examination');
    const grade = String(b.grade || 'Grade 10');
    const subject = String(b.subject || 'General Science');
    const examDate = String(b.examDate || new Date().toISOString().split('T')[0]);
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_exams (id, tenant_id, branch_id, wing_id, exam_code, title, grade, subject, total_marks, passing_marks, exam_date, is_synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(examId, tid, branchId, wingId, examCode, title, grade, subject, totalMarks, passingMarks, examDate);
    }

    res.status(201).json({
      ok: true,
      message: `Exam schedule ${title} created for ${grade}`,
      exam: { id: examId, tenantId: tid, branchId, wingId, examCode, title, grade, subject, totalMarks, passingMarks, examDate }
    });
  });

  router.get('/results', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    let list = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_results WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        list = rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id || tid,
          branchId: r.branch_id || DEFAULT_BRANCH_ID,
          wingId: r.wing_id || DEFAULT_WING_ID,
          examId: r.exam_id,
          studentId: r.student_id,
          rollNo: r.roll_no,
          studentName: dec(r.tenant_id || tid, r.student_name),
          grade: r.grade,
          subject: r.subject,
          marksObtained: r.marks_obtained,
          totalMarks: r.total_marks,
          percentage: r.percentage,
          gradeLetter: r.grade_letter,
          remarks: r.remarks,
          isSynced: r.is_synced === 1
        }));
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, results: list });
  });

  router.post('/results', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const marksObtained = Number(b.marksObtained);
    const totalMarks = Number(b.totalMarks ?? 100);
    if (!Number.isFinite(totalMarks) || totalMarks <= 0 || !Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > totalMarks) {
      return res.status(400).json({ ok: false, message: 'marksObtained must be between 0 and totalMarks.' });
    }
    const resId = b.id || ('RES-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90));
    const examId = String(b.examId || 'EXM-101');
    const studentId = String(b.studentId || 'STD-1001');
    const rollNo = String(b.rollNo || 'SCH-2026-01');
    const studentName = String(b.studentName || '').trim() || 'Student';
    const grade = String(b.grade || 'Grade 10');
    const subject = String(b.subject || 'Mathematics');
    const percentage = Math.round((marksObtained / totalMarks) * 100);
    const gradeLetter = percentage >= 90 ? 'A+' : percentage >= 80 ? 'A' : percentage >= 70 ? 'B' : percentage >= 60 ? 'C' : percentage >= 40 ? 'D' : 'F';
    const remarks = String(b.remarks || (percentage >= 80 ? 'Exemplary Result' : percentage >= 50 ? 'Satisfactory Performance' : 'Requires Extra Coaching'));
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_results
        (id, tenant_id, branch_id, wing_id, exam_id, student_id, roll_no, student_name, grade, subject, marks_obtained, total_marks, percentage, grade_letter, remarks, is_synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(resId, tid, branchId, wingId, examId, studentId, rollNo, enc(tid, studentName), grade, subject, marksObtained, totalMarks, percentage, gradeLetter, remarks);
    }

    res.status(201).json({
      ok: true,
      message: `Result & Report Card generated for ${studentName} (${rollNo}): ${gradeLetter} (${percentage}%)`,
      result: { id: resId, tenantId: tid, branchId, wingId, examId, studentId, rollNo, studentName, grade, subject, marksObtained, totalMarks, percentage, gradeLetter, remarks }
    });
  });

  const ALLOWED_ATTACHMENT_MIME = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]);

  const MAX_ATTACHMENT_DATA_CHARS = 4800000; // ~3.5MB file after base64 overhead

  const sanitizeSafeExternalUrl = (raw) => {
    const val = String(raw || '').trim();
    if (!val) return '';
    try {
      const parsed = new URL(val);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {}
    return null;
  };

  const sanitizeAttachment = (input = {}) => {
    const name = String(input.attachmentName || '').trim().replace(/[\r\n<>:"/\\|?*]/g, '_').slice(0, 140);
    const type = String(input.attachmentType || '').trim().toLowerCase();
    const data = String(input.attachmentData || '').trim();
    if (!data && !name) {
      return { ok: true, attachmentName: '', attachmentType: '', attachmentData: '' };
    }
    if (data) {
      if (data.length > MAX_ATTACHMENT_DATA_CHARS) {
        return { ok: false, message: 'Attachment size exceeds 3.5 MB limit. Please upload a smaller file.' };
      }
      const match = /^data:([a-z0-9.+/-]+);base64,[A-Za-z0-9+/=]+$/i.exec(data);
      if (!match) {
        return { ok: false, message: 'Invalid attachment payload format.' };
      }
      const detectedMime = match[1].toLowerCase();
      if (!ALLOWED_ATTACHMENT_MIME.has(detectedMime)) {
        return { ok: false, message: `Unsupported attachment type (${detectedMime}). Allowed: PDF, PNG, JPG, WEBP, TXT, DOC/DOCX.` };
      }
      return { ok: true, attachmentName: name || 'attachment', attachmentType: detectedMime, attachmentData: data };
    }
    if (type && !ALLOWED_ATTACHMENT_MIME.has(type)) {
      return { ok: false, message: `Unsupported attachment type (${type}).` };
    }
    return { ok: true, attachmentName: name, attachmentType: type, attachmentData: '' };
  };

  router.get('/homework', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_homework WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    const countMap = new Map();
    if (sqliteDb) {
      try {
        const subCounts = sqliteDb.prepare(`SELECT homework_id, COUNT(*) AS cnt FROM local_school_homework_submissions WHERE tenant_id = ?${scopeSql.sql} GROUP BY homework_id`).all(tid, ...scopeSql.params);
        for (const sc of subCounts) countMap.set(sc.homework_id, Number(sc.cnt || 0));
      } catch {}
    }
    res.json({
      ok: true,
      homework: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        title: r.title,
        subject: r.subject,
        grade: r.grade,
        section: r.section || 'All Sections',
        chapterTopic: r.chapter_topic || '',
        assignedDate: r.assigned_date,
        dueDate: r.due_date,
        dueTime: r.due_time || '11:59 PM',
        submissionMode: r.submission_mode || 'Online Upload + Written',
        priority: r.priority || 'Normal',
        estimatedMinutes: Number(r.estimated_minutes ?? 30),
        externalLink: r.external_link || '',
        description: r.description,
        teacherName: r.teacher_name,
        teacherId: r.teacher_id || '',
        attachmentName: r.attachment_name || '',
        attachmentType: r.attachment_type || '',
        attachmentData: r.attachment_data || '',
        resourceKind: r.resource_kind || 'Homework',
        maxMarks: Number(r.max_marks ?? 10),
        status: r.status || 'Active',
        submissionsCount: Math.max(Number(r.submissions_count || 0), countMap.get(r.id) || 0),
        totalCount: Number(r.total_count || 30)
      }))
    });
  });

  router.post('/homework', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const h = req.body || {};
    if (!String(h.title || '').trim() || !String(h.subject || '').trim() || !String(h.description || '').trim()) {
      return res.status(400).json({ ok: false, message: 'Homework title, subject, and description are required.' });
    }
    const att = sanitizeAttachment(h);
    if (!att.ok) return res.status(400).json({ ok: false, message: att.message });

    const safeLink = h.externalLink ? sanitizeSafeExternalUrl(h.externalLink) : '';
    if (safeLink === null) {
      return res.status(400).json({ ok: false, message: 'Reference link must start with https:// or http://' });
    }

    const maxMarks = Number(h.maxMarks ?? 10);
    if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) {
      return res.status(400).json({ ok: false, message: 'maxMarks must be between 1 and 1000.' });
    }

    const estMinsRaw = Number(h.estimatedMinutes ?? 30);
    const estimatedMinutes = Number.isFinite(estMinsRaw) && estMinsRaw >= 5 && estMinsRaw <= 600 ? Math.round(estMinsRaw) : 30;

    const item = {
      id: h.id || ('HW-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      title: String(h.title).trim(),
      subject: String(h.subject).trim(),
      grade: String(h.grade || 'Class 10-A').trim(),
      section: String(h.section || 'All Sections').trim(),
      chapterTopic: String(h.chapterTopic || '').trim(),
      assignedDate: String(h.assignedDate || new Date().toISOString().split('T')[0]),
      dueDate: String(h.dueDate || new Date(Date.now() + 86400000).toISOString().split('T')[0]),
      dueTime: String(h.dueTime || '11:59 PM').trim(),
      submissionMode: String(h.submissionMode || 'Online Upload + Written').trim(),
      priority: String(h.priority || 'Normal').trim(),
      estimatedMinutes,
      externalLink: safeLink || '',
      description: String(h.description).trim(),
      teacherName: String(h.teacherName || 'Faculty'),
      teacherId: String(h.teacherId || ''),
      attachmentName: att.attachmentName,
      attachmentType: att.attachmentType,
      attachmentData: att.attachmentData,
      resourceKind: String(h.resourceKind || 'Homework'),
      maxMarks,
      status: String(h.status || 'Active'),
      submissionsCount: Number(h.submissionsCount || 0),
      totalCount: Number(h.totalCount || 30)
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_homework
        (id, tenant_id, branch_id, wing_id, title, subject, grade, section, chapter_topic, assigned_date, due_date, due_time, submission_mode, priority, estimated_minutes, external_link, description, teacher_name, teacher_id, attachment_name, attachment_type, attachment_data, resource_kind, max_marks, status, submissions_count, total_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        item.id, tid, item.branchId, item.wingId, item.title, item.subject, item.grade, item.section, item.chapterTopic,
        item.assignedDate, item.dueDate, item.dueTime, item.submissionMode, item.priority, item.estimatedMinutes, item.externalLink,
        item.description, item.teacherName, item.teacherId,
        item.attachmentName, item.attachmentType, item.attachmentData,
        item.resourceKind, item.maxMarks, item.status,
        item.submissionsCount, item.totalCount
      );
    }
    res.status(201).json({ ok: true, homework: item });
  });

  router.put('/homework/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT * FROM local_school_homework WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Homework not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const h = req.body || {};
    const att = (h.attachmentData !== undefined || h.attachmentName !== undefined)
      ? sanitizeAttachment(h)
      : { ok: true, attachmentName: existing.attachment_name || '', attachmentType: existing.attachment_type || '', attachmentData: existing.attachment_data || '' };
    if (!att.ok) return res.status(400).json({ ok: false, message: att.message });

    const safeLink = h.externalLink !== undefined
      ? (h.externalLink ? sanitizeSafeExternalUrl(h.externalLink) : '')
      : (existing.external_link || '');
    if (safeLink === null) {
      return res.status(400).json({ ok: false, message: 'Reference link must start with https:// or http://' });
    }

    const estMinsRaw = Number(h.estimatedMinutes ?? existing.estimated_minutes ?? 30);
    const estimatedMinutes = Number.isFinite(estMinsRaw) && estMinsRaw >= 5 && estMinsRaw <= 600 ? Math.round(estMinsRaw) : 30;
    const nextBranchId = normalizeScopeVal(h.branchId ?? h.branch_id) ? scope.writeBranchId : (existing.branch_id || DEFAULT_BRANCH_ID);
    const nextWingId = normalizeScopeVal(h.wingId ?? h.wing_id) ? scope.writeWingId : (existing.wing_id || DEFAULT_WING_ID);

    const next = {
      branchId: nextBranchId,
      wingId: nextWingId,
      title: String(h.title ?? existing.title).trim(),
      subject: String(h.subject ?? existing.subject).trim(),
      grade: String(h.grade ?? existing.grade).trim(),
      section: String(h.section ?? existing.section ?? 'All Sections').trim(),
      chapterTopic: String(h.chapterTopic ?? existing.chapter_topic ?? '').trim(),
      assignedDate: String(h.assignedDate ?? existing.assigned_date ?? '').trim(),
      dueDate: String(h.dueDate ?? existing.due_date).trim(),
      dueTime: String(h.dueTime ?? existing.due_time ?? '11:59 PM').trim(),
      submissionMode: String(h.submission_mode ?? h.submissionMode ?? existing.submission_mode ?? 'Online Upload + Written').trim(),
      priority: String(h.priority ?? existing.priority ?? 'Normal').trim(),
      estimatedMinutes,
      externalLink: safeLink || '',
      description: String(h.description ?? existing.description).trim(),
      teacherName: String(h.teacherName ?? existing.teacher_name ?? 'Faculty').trim(),
      resourceKind: String(h.resourceKind ?? existing.resource_kind ?? 'Homework'),
      maxMarks: Number(h.maxMarks ?? existing.max_marks ?? 10),
      status: String(h.status ?? existing.status ?? 'Active'),
      attachmentName: att.attachmentName,
      attachmentType: att.attachmentType,
      attachmentData: att.attachmentData
    };

    sqliteDb.prepare(`
      UPDATE local_school_homework
      SET branch_id = ?, wing_id = ?, title = ?, subject = ?, grade = ?, section = ?, chapter_topic = ?, assigned_date = ?, due_date = ?, due_time = ?, submission_mode = ?, priority = ?, estimated_minutes = ?, external_link = ?, description = ?, teacher_name = ?, resource_kind = ?, max_marks = ?, status = ?, attachment_name = ?, attachment_type = ?, attachment_data = ?
      WHERE id = ? AND tenant_id = ?
    `).run(
      next.branchId, next.wingId, next.title, next.subject, next.grade, next.section, next.chapterTopic,
      next.assignedDate, next.dueDate, next.dueTime, next.submissionMode, next.priority, next.estimatedMinutes, next.externalLink,
      next.description, next.teacherName,
      next.resourceKind, next.maxMarks, next.status,
      next.attachmentName, next.attachmentType, next.attachmentData,
      req.params.id, tid
    );
    res.json({ ok: true, id: req.params.id, homework: { id: req.params.id, ...next } });
  });

  router.delete('/homework/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_homework WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (existing) {
      const scopeErr = assertRecordScopeAllowed(scope, existing);
      if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    }
    sqliteDb.prepare('DELETE FROM local_school_homework_submissions WHERE homework_id = ? AND tenant_id = ?').run(req.params.id, tid);
    sqliteDb.prepare('DELETE FROM local_school_homework WHERE id = ? AND tenant_id = ?').run(req.params.id, tid);
    res.json({ ok: true, id: req.params.id });
  });

  const mapSubmissionRow = (r, tid) => ({
    id: r.id,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    homeworkId: r.homework_id,
    studentId: r.student_id,
    rollNo: r.roll_no || '',
    studentName: dec(tid, r.student_name),
    grade: r.grade || '',
    answerText: r.answer_text || '',
    attachmentName: r.attachment_name || '',
    attachmentType: r.attachment_type || '',
    attachmentData: r.attachment_data || '',
    externalLink: r.external_link || '',
    status: r.status || 'Submitted',
    marksObtained: r.marks_obtained !== null && r.marks_obtained !== undefined ? Number(r.marks_obtained) : null,
    maxMarks: Number(r.max_marks ?? 10),
    teacherRemarks: r.teacher_remarks || '',
    reviewedBy: r.reviewed_by || '',
    reviewedAt: r.reviewed_at || '',
    submittedAt: r.submitted_at || ''
  });

  router.get('/homework-submissions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.json({ ok: true, submissions: [] });
    const scopeSql = buildScopeSql(scope);
    const hwId = String(req.query?.homeworkId || '').trim();
    const stuId = String(req.query?.studentId || '').trim();
    let rows = [];
    if (hwId) {
      rows = sqliteDb.prepare(`SELECT * FROM local_school_homework_submissions WHERE tenant_id = ? AND homework_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, hwId, ...scopeSql.params);
    } else if (stuId) {
      rows = sqliteDb.prepare(`SELECT * FROM local_school_homework_submissions WHERE tenant_id = ? AND student_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, stuId, ...scopeSql.params);
    } else {
      rows = sqliteDb.prepare(`SELECT * FROM local_school_homework_submissions WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
    }
    res.json({ ok: true, submissions: rows.map((r) => mapSubmissionRow(r, tid)) });
  });

  router.get('/homework/:id/submissions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_homework_submissions WHERE tenant_id = ? AND homework_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, req.params.id, ...scopeSql.params)
      : [];
    res.json({ ok: true, submissions: rows.map((r) => mapSubmissionRow(r, tid)) });
  });

  router.post('/homework/:id/submit', rejectRestrictedRole(['accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const homeworkId = String(req.params.id || '').trim();
    const b = req.body || {};
    const studentId = String(b.studentId || '').trim();
    const studentName = String(b.studentName || '').trim();
    if (!homeworkId || !studentId || !studentName) {
      return res.status(400).json({ ok: false, message: 'homeworkId, studentId, and studentName are required.' });
    }
    if (!String(b.answerText || '').trim() && !String(b.attachmentData || '').trim() && !String(b.externalLink || '').trim()) {
      return res.status(400).json({ ok: false, message: 'Please provide homework text answer, file attachment, or submission link.' });
    }
    const att = sanitizeAttachment(b);
    if (!att.ok) return res.status(400).json({ ok: false, message: att.message });

    const safeLink = b.externalLink ? sanitizeSafeExternalUrl(b.externalLink) : '';
    if (safeLink === null) {
      return res.status(400).json({ ok: false, message: 'External link must start with https:// or http://' });
    }

    const hwRow = sqliteDb ? sqliteDb.prepare('SELECT max_marks, branch_id, wing_id FROM local_school_homework WHERE id = ? AND tenant_id = ?').get(homeworkId, tid) : null;
    if (hwRow) {
      const scopeErr = assertRecordScopeAllowed(scope, hwRow);
      if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    }

    let existingSub = null;
    if (sqliteDb) {
      existingSub = sqliteDb.prepare(
        'SELECT id FROM local_school_homework_submissions WHERE tenant_id = ? AND homework_id = ? AND student_id = ?'
      ).get(tid, homeworkId, studentId);
    }

    const subId = existingSub?.id || b.id || ('HSUB-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90));
    const submittedAt = new Date().toISOString();
    const maxMarks = Number(b.maxMarks ?? hwRow?.max_marks ?? 10);
    const branchId = hwRow?.branch_id || scope.writeBranchId;
    const wingId = hwRow?.wing_id || scope.writeWingId;

    const submission = {
      id: subId,
      branchId,
      wingId,
      homeworkId,
      studentId,
      rollNo: String(b.rollNo || '').trim(),
      studentName,
      grade: String(b.grade || '').trim(),
      answerText: String(b.answerText || '').trim(),
      attachmentName: att.attachmentName,
      attachmentType: att.attachmentType,
      attachmentData: att.attachmentData,
      externalLink: safeLink || '',
      status: 'Submitted',
      marksObtained: null,
      maxMarks,
      teacherRemarks: '',
      reviewedBy: '',
      reviewedAt: '',
      submittedAt
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_homework_submissions
        (id, tenant_id, branch_id, wing_id, homework_id, student_id, roll_no, student_name, grade, answer_text, attachment_name, attachment_type, attachment_data, external_link, status, marks_obtained, max_marks, teacher_remarks, reviewed_by, reviewed_at, submitted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', NULL, ?, '', '', '', ?)
      `).run(
        submission.id, tid, branchId, wingId, homeworkId, studentId, submission.rollNo, enc(tid, studentName),
        submission.grade, submission.answerText, submission.attachmentName, submission.attachmentType,
        submission.attachmentData, submission.externalLink, maxMarks, submittedAt
      );
      const cntRow = sqliteDb.prepare(
        'SELECT COUNT(*) AS cnt FROM local_school_homework_submissions WHERE tenant_id = ? AND homework_id = ?'
      ).get(tid, homeworkId);
      sqliteDb.prepare('UPDATE local_school_homework SET submissions_count = ? WHERE id = ? AND tenant_id = ?')
        .run(Number(cntRow?.cnt || 1), homeworkId, tid);
    }

    res.status(201).json({ ok: true, submission });
  });

  router.put('/homework/submissions/:subId/review', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT * FROM local_school_homework_submissions WHERE id = ? AND tenant_id = ?').get(req.params.subId, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Submission record not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const b = req.body || {};
    const status = ['Checked', 'Approved', 'Needs Revision', 'Submitted'].includes(String(b.status))
      ? String(b.status)
      : 'Checked';
    const maxMarks = Number(b.maxMarks ?? existing.max_marks ?? 10);
    let marksObtained = null;
    if (b.marksObtained !== null && b.marksObtained !== undefined && b.marksObtained !== '') {
      const m = Number(b.marksObtained);
      if (!Number.isFinite(m) || m < 0 || m > maxMarks) {
        return res.status(400).json({ ok: false, message: `marksObtained must be between 0 and ${maxMarks}.` });
      }
      marksObtained = m;
    }
    const teacherRemarks = String(b.teacherRemarks || '').trim();
    const reviewedBy = String(b.reviewedBy || req.headers['x-user-name'] || 'Subject Faculty').trim();
    const reviewedAt = new Date().toISOString();

    sqliteDb.prepare(`
      UPDATE local_school_homework_submissions
      SET status = ?, marks_obtained = ?, teacher_remarks = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ? AND tenant_id = ?
    `).run(status, marksObtained, teacherRemarks, reviewedBy, reviewedAt, req.params.subId, tid);

    res.json({
      ok: true,
      submission: {
        ...mapSubmissionRow(existing, tid),
        status,
        marksObtained,
        teacherRemarks,
        reviewedBy,
        reviewedAt
      }
    });
  });

  router.get('/study-materials', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_study_materials WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      materials: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        title: r.title,
        subject: r.subject,
        grade: r.grade,
        materialType: r.material_type || 'Class Notes',
        description: r.description || '',
        attachmentName: r.attachment_name || '',
        attachmentType: r.attachment_type || '',
        attachmentData: r.attachment_data || '',
        externalUrl: r.external_url || '',
        fileSize: r.file_size || '',
        uploadedBy: r.uploaded_by || 'Faculty',
        teacherId: r.teacher_id || '',
        downloadsCount: Number(r.downloads_count || 0),
        createdAt: r.created_at || ''
      }))
    });
  });

  router.post('/study-materials', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const m = req.body || {};
    if (!String(m.title || '').trim() || !String(m.subject || '').trim()) {
      return res.status(400).json({ ok: false, message: 'Material title and subject are required.' });
    }
    const att = sanitizeAttachment(m);
    if (!att.ok) return res.status(400).json({ ok: false, message: att.message });
    const safeUrl = m.externalUrl ? sanitizeSafeExternalUrl(m.externalUrl) : '';
    if (safeUrl === null) {
      return res.status(400).json({ ok: false, message: 'Resource URL must start with https:// or http://' });
    }
    const item = {
      id: m.id || ('MAT-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      title: String(m.title).trim(),
      subject: String(m.subject).trim(),
      grade: String(m.grade || 'Class 10-A').trim(),
      materialType: String(m.materialType || 'Class Notes'),
      description: String(m.description || '').trim(),
      attachmentName: att.attachmentName,
      attachmentType: att.attachmentType,
      attachmentData: att.attachmentData,
      externalUrl: safeUrl || '',
      fileSize: String(m.fileSize || (att.attachmentData ? `${Math.max(1, Math.round(att.attachmentData.length * 0.75 / 1024))} KB` : 'Link')),
      uploadedBy: String(m.uploadedBy || req.headers['x-user-name'] || 'Faculty'),
      teacherId: String(m.teacherId || ''),
      downloadsCount: Number(m.downloadsCount || 0),
      createdAt: new Date().toISOString().split('T')[0]
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_study_materials
        (id, tenant_id, branch_id, wing_id, title, subject, grade, material_type, description, attachment_name, attachment_type, attachment_data, external_url, file_size, uploaded_by, teacher_id, downloads_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        item.id, tid, item.branchId, item.wingId, item.title, item.subject, item.grade, item.materialType, item.description,
        item.attachmentName, item.attachmentType, item.attachmentData, item.externalUrl,
        item.fileSize, item.uploadedBy, item.teacherId, item.downloadsCount
      );
    }
    res.status(201).json({ ok: true, material: item });
  });

  router.put('/study-materials/:id/download', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.json({ ok: true });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_study_materials WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (existing) {
      const scopeErr = assertRecordScopeAllowed(scope, existing);
      if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    }
    sqliteDb.prepare('UPDATE local_school_study_materials SET downloads_count = COALESCE(downloads_count, 0) + 1 WHERE id = ? AND tenant_id = ?')
      .run(req.params.id, tid);
    res.json({ ok: true, id: req.params.id });
  });

  router.delete('/study-materials/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_study_materials WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (existing) {
      const scopeErr = assertRecordScopeAllowed(scope, existing);
      if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    }
    sqliteDb.prepare('DELETE FROM local_school_study_materials WHERE id = ? AND tenant_id = ?').run(req.params.id, tid);
    res.json({ ok: true, id: req.params.id });
  });

  router.get('/messages', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_messages WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      messages: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        sender: dec(tid, r.sender),
        senderRole: r.sender_role || 'parent',
        recipient: dec(tid, r.recipient),
        childId: r.child_id || '',
        studentName: dec(tid, r.student_name),
        subject: r.subject,
        message: dec(tid, r.message),
        date: r.date || '',
        reply: r.reply ? dec(tid, r.reply) : '',
        replyBy: r.reply_by || '',
        replyDate: r.reply_date || '',
        status: r.status || 'Open'
      }))
    });
  });

  router.post('/messages', rejectRestrictedRole(['accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    if (!String(b.subject || '').trim() || !String(b.message || '').trim()) {
      return res.status(400).json({ ok: false, message: 'Message subject and body are required.' });
    }
    const item = {
      id: b.id || ('MSG-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      sender: String(b.sender || 'Portal User').trim(),
      senderRole: String(b.senderRole || resolveUserRole(req) || 'parent'),
      recipient: String(b.recipient || 'Faculty').trim(),
      childId: String(b.childId || '').trim(),
      studentName: String(b.studentName || '').trim(),
      subject: String(b.subject).trim(),
      message: String(b.message).trim(),
      date: String(b.date || new Date().toISOString().split('T')[0]),
      reply: String(b.reply || '').trim(),
      replyBy: String(b.replyBy || '').trim(),
      replyDate: String(b.replyDate || '').trim(),
      status: String(b.reply ? 'Replied' : 'Open')
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_messages
        (id, tenant_id, branch_id, wing_id, sender, sender_role, recipient, child_id, student_name, subject, message, date, reply, reply_by, reply_date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        item.id, tid, item.branchId, item.wingId, enc(tid, item.sender), item.senderRole, enc(tid, item.recipient),
        item.childId, enc(tid, item.studentName), item.subject, enc(tid, item.message),
        item.date, item.reply ? enc(tid, item.reply) : '', item.replyBy, item.replyDate, item.status
      );
    }
    res.status(201).json({ ok: true, message: item });
  });

  router.put('/messages/:id/reply', rejectRestrictedRole(['student', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_messages WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Message not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    const reply = String(req.body?.reply || '').trim();
    if (!reply) return res.status(400).json({ ok: false, message: 'Reply text is required.' });
    const replyBy = String(req.body?.replyBy || req.headers['x-user-name'] || 'Faculty').trim();
    const replyDate = new Date().toISOString().split('T')[0];
    sqliteDb.prepare(
      'UPDATE local_school_messages SET reply = ?, reply_by = ?, reply_date = ?, status = ? WHERE id = ? AND tenant_id = ?'
    ).run(enc(tid, reply), replyBy, replyDate, 'Replied', req.params.id, tid);
    res.json({ ok: true, id: req.params.id, reply, replyBy, replyDate, status: 'Replied' });
  });

  router.get('/leaves', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_leaves WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      leaves: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        childId: r.child_id, childName: dec(tid, r.child_name),
        fromDate: r.from_date, toDate: r.to_date, reason: dec(tid, r.reason),
        status: r.status, submittedDate: r.submitted_date, leaveType: r.leave_type
      }))
    });
  });

  router.post('/leaves', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const l = req.body || {};
    if (!String(l.fromDate || '').trim() || !String(l.toDate || '').trim() || !String(l.reason || '').trim()) {
      return res.status(400).json({ ok: false, message: 'fromDate, toDate, and reason are required for leave requests.' });
    }
    const reqRole = resolveUserRole(req);
    const isRestrictedSubmitter = reqRole === 'student' || reqRole === 'parent';
    const item = {
      id: l.id || ('LV-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      childId: String(l.childId || 'STD-1'),
      childName: String(l.childName || 'Student'),
      fromDate: String(l.fromDate),
      toDate: String(l.toDate),
      reason: String(l.reason).trim(),
      status: isRestrictedSubmitter ? 'Pending Review' : String(l.status || 'Pending Review'),
      submittedDate: String(l.submittedDate || new Date().toISOString().split('T')[0]),
      leaveType: String(l.leaveType || 'Student Leave')
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_leaves
        (id, tenant_id, branch_id, wing_id, child_id, child_name, from_date, to_date, reason, status, submitted_date, leave_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(item.id, tid, item.branchId, item.wingId, item.childId, enc(tid, item.childName), item.fromDate, item.toDate, enc(tid, item.reason), item.status, item.submittedDate, item.leaveType);
    }
    res.status(201).json({ ok: true, leave: item });
  });

  router.put('/leaves/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_leaves WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Leave request not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('UPDATE local_school_leaves SET status = ? WHERE id = ? AND tenant_id = ?').run(String(req.body?.status || 'Approved'), req.params.id, tid);
    res.json({ ok: true, id: req.params.id, status: req.body?.status || 'Approved' });
  });

  router.get('/concessions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_concessions WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      concessions: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        studentId: r.student_id, studentName: dec(tid, r.student_name), rollNo: r.roll_no,
        grade: r.grade, guardianName: dec(tid, r.guardian_name), guardianOccupation: r.guardian_occupation,
        guardianIncome: r.guardian_income, regularFee: r.regular_fee, revisedFee: r.revised_fee,
        requestedDiscount: r.requested_discount, category: r.category, reason: r.reason,
        status: r.status, approvedBy: r.approved_by
      }))
    });
  });

  router.post('/concessions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const c = req.body || {};
    if (!String(c.studentName || '').trim() || !String(c.grade || '').trim()) {
      return res.status(400).json({ ok: false, message: 'studentName and grade are required.' });
    }
    const reqRole = resolveUserRole(req);
    const canApproveConcession = !reqRole || OWNER_ROLES.has(reqRole) || reqRole === 'principal';
    const item = {
      id: c.id || ('CON-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      studentId: String(c.studentId || ''),
      studentName: String(c.studentName).trim(),
      rollNo: String(c.rollNo || ''),
      grade: String(c.grade).trim(),
      guardianName: String(c.guardianName || ''),
      guardianOccupation: String(c.guardianOccupation || ''),
      guardianIncome: String(c.guardianIncome || ''),
      regularFee: Number(c.regularFee || 0),
      revisedFee: Number(c.revisedFee || 0),
      requestedDiscount: String(c.requestedDiscount || '10%'),
      category: String(c.category || 'Sibling Discount'),
      reason: String(c.reason || ''),
      status: canApproveConcession ? String(c.status || 'Pending Review') : 'Pending Review',
      approvedBy: canApproveConcession ? String(c.approvedBy || '') : ''
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_concessions
        (id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade, guardian_name, guardian_occupation, guardian_income, regular_fee, revised_fee, requested_discount, category, reason, status, approved_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        item.id, tid, item.branchId, item.wingId, item.studentId, enc(tid, item.studentName), item.rollNo, item.grade,
        enc(tid, item.guardianName), item.guardianOccupation, item.guardianIncome,
        item.regularFee, item.revisedFee, item.requestedDiscount, item.category, item.reason, item.status, item.approvedBy
      );
    }
    res.status(201).json({ ok: true, concession: item });
  });

  router.put('/concessions/:id', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_concessions WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Concession record not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    const status = String(req.body?.status || 'Approved');
    const approvedBy = String(req.body?.approvedBy || 'Principal Office');
    sqliteDb.prepare('UPDATE local_school_concessions SET status = ?, approved_by = ? WHERE id = ? AND tenant_id = ?').run(status, approvedBy, req.params.id, tid);
    recordAudit(tid, {
      branchId: existing.branch_id || scope.writeBranchId,
      wingId: existing.wing_id || scope.writeWingId,
      actionType: 'Fee Waiver / Concession',
      category: 'Financial',
      entityId: req.params.id,
      entityDescription: `Concession ${status} by ${approvedBy}`,
      severity: 'Authorized Override'
    });
    res.json({ ok: true, id: req.params.id, status, approvedBy });
  });

  router.get('/complaints', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_complaints WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      complaints: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        parentName: dec(tid, r.parent_name), studentName: dec(tid, r.student_name),
        category: r.category, subject: r.subject, priority: r.priority,
        assignedIncharge: r.assigned_incharge, investigationNotes: r.investigation_notes,
        status: r.status, date: r.date
      }))
    });
  });

  router.post('/complaints', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const c = req.body || {};
    if (!String(c.subject || '').trim()) {
      return res.status(400).json({ ok: false, message: 'Complaint subject is required.' });
    }
    const reqRole = resolveUserRole(req);
    const isRestrictedSubmitter = reqRole === 'student' || reqRole === 'parent';
    const item = {
      id: c.id || ('CMP-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      parentName: String(c.parentName || 'Parent / Guardian'),
      studentName: String(c.studentName || 'Student'),
      category: String(c.category || 'General'),
      subject: String(c.subject).trim(),
      priority: String(c.priority || 'Routine'),
      assignedIncharge: String(c.assignedIncharge || 'Coordinator'),
      investigationNotes: isRestrictedSubmitter ? '' : String(c.investigationNotes || ''),
      status: isRestrictedSubmitter ? 'In Progress' : String(c.status || 'In Progress'),
      date: String(c.date || new Date().toISOString().split('T')[0])
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_complaints
        (id, tenant_id, branch_id, wing_id, parent_name, student_name, category, subject, priority, assigned_incharge, investigation_notes, status, date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(item.id, tid, item.branchId, item.wingId, enc(tid, item.parentName), enc(tid, item.studentName), item.category, item.subject, item.priority, item.assignedIncharge, item.investigationNotes, item.status, item.date);
    }
    res.status(201).json({ ok: true, complaint: item });
  });

  router.put('/complaints/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_complaints WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Complaint not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    const status = String(req.body?.status || 'Resolved');
    const notes = req.body?.investigationNotes;
    sqliteDb.prepare('UPDATE local_school_complaints SET status = ?, investigation_notes = COALESCE(?, investigation_notes) WHERE id = ? AND tenant_id = ?')
      .run(status, notes ?? null, req.params.id, tid);
    res.json({ ok: true, id: req.params.id, status });
  });

  router.get('/lesson-plans', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_lesson_plans WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      lessonPlans: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        teacherId: r.teacher_id,
        teacherName: r.teacher_name,
        subject: r.subject,
        grade: r.grade,
        topic: r.topic,
        objective: r.objective || '',
        learningObjectives: r.objective || '',
        date: r.date,
        period: r.period || '',
        teachingAids: r.teaching_aids || '',
        homeworkAssigned: r.homework_assigned || '',
        status: r.status,
        moderatorNotes: r.moderator_notes || '',
        principalRemarks: r.moderator_notes || ''
      }))
    });
  });

  router.post('/lesson-plans', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const lp = req.body || {};
    if (!String(lp.topic || '').trim() || !String(lp.subject || '').trim()) {
      return res.status(400).json({ ok: false, message: 'Lesson plan subject and topic are required.' });
    }
    const reqRole = resolveUserRole(req);
    const requestedStatus = String(lp.status || 'Planned').trim();
    const normalizedStatus = requestedStatus.toLowerCase();
    if (reqRole === 'teacher' && (normalizedStatus === 'approved' || normalizedStatus === 'revision requested')) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: 'Only School Owner or Principal can approve or request revisions on lesson plans.'
      });
    }
    const cleanObjective = String(lp.objective ?? lp.learningObjectives ?? '').trim();
    const item = {
      id: lp.id || ('LP-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      teacherId: String(lp.teacherId || ''),
      teacherName: String(lp.teacherName || 'Faculty'),
      subject: String(lp.subject).trim(),
      grade: String(lp.grade || 'Class 10-A'),
      topic: String(lp.topic).trim(),
      objective: cleanObjective,
      learningObjectives: cleanObjective,
      date: String(lp.date || new Date().toISOString().split('T')[0]),
      period: String(lp.period || ''),
      teachingAids: String(lp.teachingAids || ''),
      homeworkAssigned: String(lp.homeworkAssigned || ''),
      status: requestedStatus || 'Planned',
      moderatorNotes: String(lp.moderatorNotes ?? lp.principalRemarks ?? '')
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_lesson_plans
        (id, tenant_id, branch_id, wing_id, teacher_id, teacher_name, subject, grade, topic, objective, date, period, teaching_aids, homework_assigned, status, moderator_notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(item.id, tid, item.branchId, item.wingId, item.teacherId, item.teacherName, item.subject, item.grade, item.topic, item.objective, item.date, item.period, item.teachingAids, item.homeworkAssigned, item.status, item.moderatorNotes);
    }
    res.status(201).json({ ok: true, lessonPlan: item });
  });

  router.put('/lesson-plans/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_lesson_plans WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Lesson plan not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    const reqRole = resolveUserRole(req);
    const requestedStatus = String(req.body?.status || (reqRole === 'teacher' ? 'Planned' : 'Approved')).trim();
    const normalizedStatus = requestedStatus.toLowerCase();
    if (reqRole === 'teacher' && (normalizedStatus === 'approved' || normalizedStatus === 'revision requested')) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: 'Only School Owner or Principal can approve or request revisions on lesson plans.'
      });
    }
    sqliteDb.prepare('UPDATE local_school_lesson_plans SET status = ?, moderator_notes = COALESCE(?, moderator_notes) WHERE id = ? AND tenant_id = ?')
      .run(requestedStatus, req.body?.moderatorNotes ?? null, req.params.id, tid);
    res.json({ ok: true, id: req.params.id, status: requestedStatus });
  });

  router.delete('/lesson-plans/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_lesson_plans WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!existing) return res.status(404).json({ ok: false, message: 'Lesson plan not found' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_lesson_plans WHERE id = ? AND tenant_id = ?')
      .run(req.params.id, tid);
    res.json({ ok: true, id: req.params.id });
  });

  router.get('/substitutions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb
      ? sqliteDb.prepare(`SELECT * FROM local_school_substitutions WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params)
      : [];
    res.json({
      ok: true,
      substitutions: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        absentTeacher: r.absent_teacher, substituteTeacher: r.substitute_teacher,
        grade: r.grade, subject: r.subject, period: r.period, date: r.date, notes: r.notes, status: r.status
      }))
    });
  });

  router.post('/substitutions', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const s = req.body || {};
    if (!String(s.absentTeacher || '').trim() || !String(s.substituteTeacher || '').trim()) {
      return res.status(400).json({ ok: false, message: 'absentTeacher and substituteTeacher are required.' });
    }
    const item = {
      id: s.id || ('SUB-' + Date.now()),
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      absentTeacher: String(s.absentTeacher).trim(),
      substituteTeacher: String(s.substituteTeacher).trim(),
      grade: String(s.grade || 'Grade 10'),
      subject: String(s.subject || 'Assigned Cover'),
      period: String(s.period || 'Period 1'),
      date: String(s.date || new Date().toISOString().split('T')[0]),
      notes: String(s.notes || ''),
      status: String(s.status || 'Confirmed Cover')
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_substitutions
        (id, tenant_id, branch_id, wing_id, absent_teacher, substitute_teacher, grade, subject, period, date, notes, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(item.id, tid, item.branchId, item.wingId, item.absentTeacher, item.substituteTeacher, item.grade, item.subject, item.period, item.date, item.notes, item.status);
    }
    res.status(201).json({ ok: true, substitution: item });
  });
}
