import crypto from 'node:crypto';
import argon2 from 'argon2';
import { sharedArgon2Guard } from '../../auth_security/surge_shield.js';
import { DEFAULT_BRANCH_ID, DEFAULT_WING_ID } from '../models/school.seed.js';

const VALID_SCHOOL_PORTAL_ROLES = new Set(['principal', 'teacher', 'accountant', 'student', 'parent']);

const parseArrayField = (raw) => {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((x) => String(x || '').trim()).filter(Boolean)));
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.map((x) => String(x || '').trim()).filter(Boolean)));
      }
    } catch {}
    return Array.from(new Set(raw.split(',').map((x) => x.trim()).filter(Boolean)));
  }
  return [];
};

export function registerPortalUsersRoutes(router, ctx) {
  const {
    sqliteDb,
    vault,
    resolveTenantId,
    OWNER_ROLES,
    resolveUserRole,
    requireOwnerRole,
    rejectRestrictedRole,
    dec,
    enc,
    normalizeScopeVal,
    resolveBranchWingScope,
    sendScopeError,
    getBranchWingNameMaps,
    recordAudit,
    mapStudentRow,
    mapTeacherRow,
    resolveRowIsolation,
    redactTeacherForActor
  } = ctx;

  const ARGON2_MEM_COST = Number(process.env.ARGON2_MEMORY_KB) || 262144;

  const hashPortalPassword = async (plain) => {
    return await sharedArgon2Guard.run(() => argon2.hash(plain, {
      type: argon2.argon2id,
      memoryCost: ARGON2_MEM_COST,
      timeCost: 3,
      parallelism: 2,
      hashLength: 32
    }));
  };

  const formatPortalUserDto = (row, tid, nameMaps, parentLinksByUser = null) => {
    const email = row.email ? String(dec(tid, row.email) || row.email).trim().toLowerCase() : '';
    const fullName = row.full_name ? String(dec(tid, row.full_name) || '').trim() : '';
    const schoolRole = String(row.school_role || row.role || 'student').trim().toLowerCase();
    const linkedStudentIds = parseArrayField(row.linked_student_ids_json);
    if (parentLinksByUser && parentLinksByUser.has(row.id)) {
      for (const sid of parentLinksByUser.get(row.id)) {
        if (sid && !linkedStudentIds.includes(sid)) linkedStudentIds.push(sid);
      }
    }
    const linkedEntityId = String(row.linked_entity_id || '').trim();
    if (schoolRole === 'student' && linkedEntityId && !linkedStudentIds.includes(linkedEntityId)) {
      linkedStudentIds.unshift(linkedEntityId);
    }
    const assignedClasses = parseArrayField(row.assigned_classes_json);
    const branchId = String(row.branch_id || DEFAULT_BRANCH_ID).trim() || DEFAULT_BRANCH_ID;
    const wingId = String(row.wing_id || DEFAULT_WING_ID).trim() || DEFAULT_WING_ID;
    const rawStatus = String(row.status || 'active').trim().toLowerCase();
    const uiStatus = rawStatus === 'active' ? 'Active' : 'Suspended';

    return {
      id: row.portal_user_id || row.id,
      userId: row.id,
      portalUserId: row.portal_user_id || row.id,
      tenantId: row.tenant_id || tid,
      name: fullName || email,
      fullName: fullName || email,
      email,
      role: schoolRole,
      schoolRole,
      linkedEntityId,
      linkedEntity: linkedEntityId || (linkedStudentIds.length ? linkedStudentIds.join(', ') : (assignedClasses.length ? assignedClasses.join(', ') : 'General Campus Scope')),
      linkedStudentIds,
      assignedClasses,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : branchId,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : wingId,
      wingScopeLocked: row.wing_scope_locked === 1 || row.wing_scope_locked === true,
      status: uiStatus,
      accountStatus: rawStatus,
      failedLoginCount: Number(row.failed_login_count || 0),
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || ''
    };
  };

  const resolveLinkedStudentRecords = (tid, candidateIds, scope) => {
    if (!sqliteDb || !candidateIds.length) return { ok: true, resolvedIds: [] };
    const resolvedIds = [];
    for (const rawCid of candidateIds) {
      const cid = String(rawCid || '').trim();
      if (!cid) continue;
      const stu = sqliteDb
        .prepare('SELECT id, branch_id, wing_id FROM local_school_students WHERE tenant_id = ? AND (id = ? OR roll_no = ?) LIMIT 1')
        .get(tid, cid, cid);
      if (!stu) {
        return {
          ok: false,
          status: 400,
          error: 'INVALID_LINKED_STUDENT',
          message: `Linked student '${cid}' was not found in this tenant.`
        };
      }
      if (scope.isBranchLocked && stu.branch_id && stu.branch_id !== scope.assignedBranchId) {
        return {
          ok: false,
          status: 403,
          error: 'BRANCH_SCOPE_FORBIDDEN',
          message: `Linked student '${cid}' belongs to branch '${stu.branch_id}', outside your locked branch '${scope.assignedBranchId}'.`
        };
      }
      if (!resolvedIds.includes(stu.id)) resolvedIds.push(stu.id);
    }
    return { ok: true, resolvedIds };
  };

  const syncParentStudentLinks = (tid, parentUserId, studentIds) => {
    if (!sqliteDb) return;
    sqliteDb.prepare('DELETE FROM local_school_parent_student_links WHERE tenant_id = ? AND parent_user_id = ?').run(tid, parentUserId);
    const ins = sqliteDb.prepare(`
      INSERT OR IGNORE INTO local_school_parent_student_links (id, tenant_id, parent_user_id, student_id, relation)
      VALUES (?, ?, ?, ?, 'Parent/Guardian')
    `);
    for (const sid of studentIds) {
      ins.run(`PSL-${crypto.randomUUID()}`, tid, parentUserId, sid);
    }
  };

  const listPortalUsersGuard = rejectRestrictedRole(['teacher', 'accountant', 'student', 'parent']);

  router.get('/portal-users', listPortalUsersGuard, (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const nameMaps = getBranchWingNameMaps(tid);
    const filterRole = String(req.query?.role || '').trim().toLowerCase();

    const rows = sqliteDb.prepare(`
      SELECT id, tenant_id, email, role, full_name, school_role, linked_entity_id,
             linked_student_ids_json, assigned_classes_json, branch_id, wing_id,
             wing_scope_locked, portal_user_id, status, failed_login_count, created_at, updated_at
      FROM auth_users
      WHERE tenant_id = ?
        AND (LOWER(school_role) IN ('principal', 'teacher', 'accountant', 'student', 'parent')
             OR LOWER(role) IN ('principal', 'teacher', 'accountant', 'student', 'parent'))
      ORDER BY created_at DESC
    `).all(tid);

    const links = sqliteDb.prepare('SELECT parent_user_id, student_id FROM local_school_parent_student_links WHERE tenant_id = ?').all(tid);
    const parentLinksByUser = new Map();
    for (const l of links) {
      if (!parentLinksByUser.has(l.parent_user_id)) parentLinksByUser.set(l.parent_user_id, []);
      parentLinksByUser.get(l.parent_user_id).push(l.student_id);
    }

    const users = rows
      .map((r) => formatPortalUserDto(r, tid, nameMaps, parentLinksByUser))
      .filter((u) => {
        if (filterRole && filterRole !== 'all' && u.schoolRole !== filterRole) return false;
        if (scope.branchFilter && u.branchId && u.branchId !== 'ALL' && u.branchId !== scope.branchFilter) return false;
        if (scope.wingFilter && u.wingScopeLocked && u.wingId && u.wingId !== 'ALL' && u.wingId !== scope.wingFilter) return false;
        return true;
      });

    res.json({ ok: true, tenantId: tid, portalUsers: users });
  });

  router.post('/portal-users', listPortalUsersGuard, async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const callerRole = resolveUserRole(req) || 'owner';
    const isOwner = OWNER_ROLES.has(callerRole);
    const b = req.body || {};

    const emailLower = String(b.email || '').trim().toLowerCase();
    if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailLower)) {
      return res.status(400).json({ ok: false, message: 'Valid email address is required.' });
    }
    const password = String(b.password || '').trim();
    if (password.length < 8) {
      return res.status(400).json({ ok: false, message: 'Password must be at least 8 characters long.' });
    }
    const fullName = String(b.fullName || b.name || '').trim();
    if (!fullName) {
      return res.status(400).json({ ok: false, message: 'Full name is required.' });
    }

    const requestedRole = String(b.schoolRole || b.role || '').trim().toLowerCase();
    if (!VALID_SCHOOL_PORTAL_ROLES.has(requestedRole)) {
      return res.status(403).json({
        ok: false,
        error: 'INVALID_OR_PRIVILEGED_PORTAL_ROLE',
        message: 'Only principal, teacher, accountant, student, or parent portal roles can be provisioned.'
      });
    }
    if (!isOwner && requestedRole === 'principal') {
      return res.status(403).json({
        ok: false,
        error: 'OWNER_ONLY_FORBIDDEN',
        message: 'Only the School Business Owner can provision Principal accounts.'
      });
    }

    const branchId = normalizeScopeVal(b.branchId ?? b.branch_id) || scope.writeBranchId || DEFAULT_BRANCH_ID;
    const wingId = normalizeScopeVal(b.wingId ?? b.wing_id) || scope.writeWingId || DEFAULT_WING_ID;
    if (scope.isBranchLocked && branchId !== scope.assignedBranchId) {
      return res.status(403).json({
        ok: false,
        error: 'BRANCH_SCOPE_FORBIDDEN',
        message: `Cannot provision user outside locked branch '${scope.assignedBranchId}'.`
      });
    }
    if (scope.isWingLocked && wingId !== scope.assignedWingId) {
      return res.status(403).json({
        ok: false,
        error: 'WING_SCOPE_FORBIDDEN',
        message: `Cannot provision user outside locked wing '${scope.assignedWingId}'.`
      });
    }

    const emailBlindIdx = vault.blindIndex(emailLower, 'email');
    const existing = sqliteDb
      .prepare("SELECT id FROM auth_users WHERE (email_blind_idx IS NOT NULL AND email_blind_idx != '' AND email_blind_idx = ?) OR LOWER(email) = ? LIMIT 1")
      .get(emailBlindIdx, emailLower);
    if (existing) {
      return res.status(409).json({
        ok: false,
        error: 'EMAIL_EXISTS',
        message: `An account with email '${emailLower}' already exists.`
      });
    }

    let linkedEntityId = String(b.linkedEntityId || b.staffIdOrRoll || '').trim();
    let linkedStudentIds = parseArrayField(b.linkedStudentIds);
    let assignedClasses = parseArrayField(b.assignedClasses);

    if (requestedRole === 'student') {
      const candidates = linkedEntityId ? [linkedEntityId] : linkedStudentIds;
      if (candidates.length > 0) {
        const check = resolveLinkedStudentRecords(tid, candidates, scope);
        if (!check.ok) return res.status(check.status).json({ ok: false, error: check.error, message: check.message });
        linkedEntityId = check.resolvedIds[0] || linkedEntityId;
        linkedStudentIds = check.resolvedIds;
      }
    } else if (requestedRole === 'parent') {
      const candidates = linkedStudentIds.length > 0
        ? linkedStudentIds
        : parseArrayField(linkedEntityId);
      if (candidates.length > 0) {
        const check = resolveLinkedStudentRecords(tid, candidates, scope);
        if (!check.ok) return res.status(check.status).json({ ok: false, error: check.error, message: check.message });
        linkedStudentIds = check.resolvedIds;
        if (!linkedEntityId && linkedStudentIds.length > 0) linkedEntityId = linkedStudentIds[0];
      }
    } else if (requestedRole === 'teacher') {
      if (linkedEntityId) {
        const tRow = sqliteDb
          .prepare('SELECT id, branch_id, classes, incharge_class FROM local_school_teachers WHERE tenant_id = ? AND (id = ? OR emp_code = ?) LIMIT 1')
          .get(tid, linkedEntityId, linkedEntityId);
        if (!tRow) {
          return res.status(400).json({ ok: false, error: 'INVALID_LINKED_TEACHER', message: `Teacher '${linkedEntityId}' not found in this tenant.` });
        }
        if (scope.isBranchLocked && tRow.branch_id && tRow.branch_id !== scope.assignedBranchId) {
          return res.status(403).json({ ok: false, error: 'BRANCH_SCOPE_FORBIDDEN', message: 'Linked teacher belongs to a different branch.' });
        }
        linkedEntityId = tRow.id;
        if (assignedClasses.length === 0) {
          assignedClasses = parseArrayField([tRow.classes, tRow.incharge_class].filter(Boolean).join(','));
        }
      }
    }

    const passwordHash = await hashPortalPassword(password);
    const id = String(b.userId || b.id || `USR-${crypto.randomUUID()}`).trim();
    const portalUserId = String(b.portalUserId || b.id || id).trim();
    const rawStatus = String(b.status || 'active').trim().toLowerCase();
    const accountStatus = rawStatus === 'suspended' || rawStatus === 'disabled' ? 'suspended' : 'active';
    const wingScopeLocked = b.wingScopeLocked ? 1 : 0;
    const now = new Date().toISOString();

    sqliteDb.prepare(`
      INSERT INTO auth_users (
        id, tenant_id, email, email_blind_idx, password_hash, role,
        full_name, school_role, linked_entity_id, linked_student_ids_json, assigned_classes_json,
        branch_id, wing_id, wing_scope_locked, portal_user_id, status, failed_login_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      id,
      tid,
      enc(tid, emailLower),
      emailBlindIdx,
      passwordHash,
      requestedRole,
      enc(tid, fullName),
      requestedRole,
      linkedEntityId,
      JSON.stringify(linkedStudentIds),
      JSON.stringify(assignedClasses),
      branchId,
      wingId,
      wingScopeLocked,
      portalUserId,
      accountStatus,
      now,
      now
    );

    if (requestedRole === 'parent') {
      syncParentStudentLinks(tid, id, linkedStudentIds);
    }

    const inserted = sqliteDb.prepare('SELECT * FROM auth_users WHERE id = ? AND tenant_id = ?').get(id, tid);
    const nameMaps = getBranchWingNameMaps(tid);
    const userDto = formatPortalUserDto(inserted, tid, nameMaps);

    recordAudit(tid, {
      branchId,
      wingId,
      operatorName: String(req.headers['x-user-name'] || 'School Owner'),
      operatorRole: callerRole,
      actionType: 'Portal User Provisioned',
      category: 'Security',
      entityId: id,
      entityDescription: `${fullName} (${requestedRole.toUpperCase()})`,
      details: `Provisioned Argon2id portal login for ${emailLower} with role=${requestedRole}, branch=${branchId}.`,
      severity: 'Authorized Override'
    });

    res.status(201).json({ ok: true, user: userDto });
  });

  const handleUpdatePortalUser = async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const callerRole = resolveUserRole(req) || 'owner';
    const isOwner = OWNER_ROLES.has(callerRole);
    const targetId = String(req.params.id || '').trim();

    const row = sqliteDb
      .prepare('SELECT * FROM auth_users WHERE tenant_id = ? AND (id = ? OR portal_user_id = ?) LIMIT 1')
      .get(tid, targetId, targetId);
    if (!row) return res.status(404).json({ ok: false, message: 'Portal user not found.' });

    const existingSchoolRole = String(row.school_role || row.role || '').toLowerCase();
    if (!VALID_SCHOOL_PORTAL_ROLES.has(existingSchoolRole)) {
      return res.status(403).json({ ok: false, error: 'OWNER_ONLY_FORBIDDEN', message: 'Cannot modify platform owner account here.' });
    }
    if (!isOwner && existingSchoolRole === 'principal') {
      return res.status(403).json({ ok: false, error: 'OWNER_ONLY_FORBIDDEN', message: 'Principal cannot modify another Principal account.' });
    }
    if (scope.isBranchLocked && row.branch_id && row.branch_id !== scope.assignedBranchId) {
      return res.status(403).json({ ok: false, error: 'BRANCH_SCOPE_FORBIDDEN', message: 'Target user belongs to another branch.' });
    }

    const b = req.body || {};
    let nextRole = existingSchoolRole;
    if (b.schoolRole !== undefined || b.role !== undefined) {
      const reqRole = String(b.schoolRole || b.role || '').trim().toLowerCase();
      if (!VALID_SCHOOL_PORTAL_ROLES.has(reqRole)) {
        return res.status(403).json({ ok: false, error: 'INVALID_OR_PRIVILEGED_PORTAL_ROLE', message: 'Invalid portal role requested.' });
      }
      if (!isOwner && reqRole === 'principal') {
        return res.status(403).json({ ok: false, error: 'OWNER_ONLY_FORBIDDEN', message: 'Only Owner can assign Principal role.' });
      }
      nextRole = reqRole;
    }

    let nextEmailEnc = row.email;
    let nextEmailBlind = row.email_blind_idx;
    if (b.email !== undefined) {
      const emailLower = String(b.email || '').trim().toLowerCase();
      if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailLower)) {
        return res.status(400).json({ ok: false, message: 'Valid email address is required.' });
      }
      const newBlind = vault.blindIndex(emailLower, 'email');
      const dup = sqliteDb
        .prepare("SELECT id FROM auth_users WHERE id != ? AND ((email_blind_idx IS NOT NULL AND email_blind_idx != '' AND email_blind_idx = ?) OR LOWER(email) = ?) LIMIT 1")
        .get(row.id, newBlind, emailLower);
      if (dup) {
        return res.status(409).json({ ok: false, error: 'EMAIL_EXISTS', message: `Email '${emailLower}' is already in use.` });
      }
      nextEmailEnc = enc(tid, emailLower);
      nextEmailBlind = newBlind;
    }

    let nextPasswordHash = row.password_hash;
    if (b.password !== undefined && String(b.password || '').trim()) {
      const pw = String(b.password).trim();
      if (pw.length < 8) {
        return res.status(400).json({ ok: false, message: 'Password must be at least 8 characters long.' });
      }
      nextPasswordHash = await hashPortalPassword(pw);
    }

    const nextFullName = b.fullName !== undefined || b.name !== undefined
      ? enc(tid, String(b.fullName ?? b.name ?? '').trim())
      : row.full_name;
    const nextBranch = normalizeScopeVal(b.branchId ?? b.branch_id) || row.branch_id || DEFAULT_BRANCH_ID;
    const nextWing = normalizeScopeVal(b.wingId ?? b.wing_id) || row.wing_id || DEFAULT_WING_ID;
    if (scope.isBranchLocked && nextBranch !== scope.assignedBranchId) {
      return res.status(403).json({ ok: false, error: 'BRANCH_SCOPE_FORBIDDEN', message: 'Cannot move user to another branch.' });
    }

    let nextLinkedEntity = b.linkedEntityId !== undefined ? String(b.linkedEntityId || '').trim() : (row.linked_entity_id || '');
    let nextLinkedStudents = b.linkedStudentIds !== undefined
      ? parseArrayField(b.linkedStudentIds)
      : parseArrayField(row.linked_student_ids_json);
    const nextAssignedClasses = b.assignedClasses !== undefined
      ? parseArrayField(b.assignedClasses)
      : parseArrayField(row.assigned_classes_json);

    if (nextRole === 'student' && nextLinkedEntity) {
      const check = resolveLinkedStudentRecords(tid, [nextLinkedEntity], scope);
      if (!check.ok) return res.status(check.status).json({ ok: false, error: check.error, message: check.message });
      nextLinkedEntity = check.resolvedIds[0] || nextLinkedEntity;
      nextLinkedStudents = check.resolvedIds;
    } else if (nextRole === 'parent' && b.linkedStudentIds !== undefined) {
      const check = resolveLinkedStudentRecords(tid, nextLinkedStudents, scope);
      if (!check.ok) return res.status(check.status).json({ ok: false, error: check.error, message: check.message });
      nextLinkedStudents = check.resolvedIds;
    }

    let nextStatus = row.status || 'active';
    if (b.status !== undefined) {
      const rawSt = String(b.status).trim().toLowerCase();
      nextStatus = rawSt === 'suspended' || rawSt === 'disabled' ? 'suspended' : 'active';
    }
    const nextWingLocked = b.wingScopeLocked !== undefined ? (b.wingScopeLocked ? 1 : 0) : (row.wing_scope_locked ? 1 : 0);
    const now = new Date().toISOString();

    sqliteDb.prepare(`
      UPDATE auth_users
      SET email = ?, email_blind_idx = ?, password_hash = ?, role = ?, school_role = ?,
          full_name = ?, linked_entity_id = ?, linked_student_ids_json = ?, assigned_classes_json = ?,
          branch_id = ?, wing_id = ?, wing_scope_locked = ?, status = ?,
          failed_login_count = CASE WHEN ? = 'active' THEN 0 ELSE failed_login_count END,
          updated_at = ?
      WHERE id = ? AND tenant_id = ?
    `).run(
      nextEmailEnc, nextEmailBlind, nextPasswordHash, nextRole, nextRole,
      nextFullName, nextLinkedEntity, JSON.stringify(nextLinkedStudents), JSON.stringify(nextAssignedClasses),
      nextBranch, nextWing, nextWingLocked, nextStatus, nextStatus, now, row.id, tid
    );

    if (nextRole === 'parent') {
      syncParentStudentLinks(tid, row.id, nextLinkedStudents);
    }

    const updated = sqliteDb.prepare('SELECT * FROM auth_users WHERE id = ? AND tenant_id = ?').get(row.id, tid);
    const nameMaps = getBranchWingNameMaps(tid);
    const userDto = formatPortalUserDto(updated, tid, nameMaps);

    recordAudit(tid, {
      branchId: nextBranch,
      wingId: nextWing,
      operatorName: String(req.headers['x-user-name'] || 'School Owner'),
      operatorRole: callerRole,
      actionType: 'Portal User Updated',
      category: 'Security',
      entityId: row.id,
      entityDescription: `${userDto.fullName} (${nextRole.toUpperCase()})`,
      details: `Updated portal account (${userDto.email}) · Status: ${userDto.status}.`,
      severity: 'Authorized Override'
    });

    res.json({ ok: true, user: userDto });
  };

  router.put('/portal-users/:id', listPortalUsersGuard, handleUpdatePortalUser);
  router.patch('/portal-users/:id', listPortalUsersGuard, handleUpdatePortalUser);

  router.patch('/portal-users/:id/status', listPortalUsersGuard, (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const callerRole = resolveUserRole(req) || 'owner';
    const isOwner = OWNER_ROLES.has(callerRole);
    const targetId = String(req.params.id || '').trim();
    const row = sqliteDb
      .prepare('SELECT * FROM auth_users WHERE tenant_id = ? AND (id = ? OR portal_user_id = ?) LIMIT 1')
      .get(tid, targetId, targetId);
    if (!row) return res.status(404).json({ ok: false, message: 'Portal user not found.' });

    const existingSchoolRole = String(row.school_role || row.role || '').toLowerCase();
    if (!VALID_SCHOOL_PORTAL_ROLES.has(existingSchoolRole)) {
      return res.status(403).json({ ok: false, error: 'OWNER_ONLY_FORBIDDEN', message: 'Cannot change status of platform owner account.' });
    }
    if (!isOwner && existingSchoolRole === 'principal') {
      return res.status(403).json({ ok: false, error: 'OWNER_ONLY_FORBIDDEN', message: 'Only Owner can suspend or activate Principal accounts.' });
    }
    if (scope.isBranchLocked && row.branch_id && row.branch_id !== scope.assignedBranchId) {
      return res.status(403).json({ ok: false, error: 'BRANCH_SCOPE_FORBIDDEN', message: 'Target user belongs to another branch.' });
    }

    const rawSt = String(req.body?.status || '').trim().toLowerCase();
    const nextStatus = rawSt === 'suspended' || rawSt === 'disabled' ? 'suspended' : 'active';
    const now = new Date().toISOString();
    sqliteDb.prepare(`
      UPDATE auth_users
      SET status = ?, failed_login_count = CASE WHEN ? = 'active' THEN 0 ELSE failed_login_count END, updated_at = ?
      WHERE id = ? AND tenant_id = ?
    `).run(nextStatus, nextStatus, now, row.id, tid);

    const updated = sqliteDb.prepare('SELECT * FROM auth_users WHERE id = ? AND tenant_id = ?').get(row.id, tid);
    const userDto = formatPortalUserDto(updated, tid, getBranchWingNameMaps(tid));
    res.json({ ok: true, user: userDto });
  });

  router.delete('/portal-users/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const targetId = String(req.params.id || '').trim();
    const row = sqliteDb
      .prepare('SELECT * FROM auth_users WHERE tenant_id = ? AND (id = ? OR portal_user_id = ?) LIMIT 1')
      .get(tid, targetId, targetId);
    if (!row) return res.status(404).json({ ok: false, message: 'Portal user not found.' });

    const existingSchoolRole = String(row.school_role || row.role || '').toLowerCase();
    if (!VALID_SCHOOL_PORTAL_ROLES.has(existingSchoolRole)) {
      return res.status(403).json({ ok: false, error: 'OWNER_ONLY_FORBIDDEN', message: 'Cannot delete primary tenant owner account.' });
    }

    sqliteDb.prepare('DELETE FROM local_school_parent_student_links WHERE tenant_id = ? AND parent_user_id = ?').run(tid, row.id);
    sqliteDb.prepare('DELETE FROM auth_users WHERE id = ? AND tenant_id = ?').run(row.id, tid);

    recordAudit(tid, {
      branchId: row.branch_id || DEFAULT_BRANCH_ID,
      wingId: row.wing_id || DEFAULT_WING_ID,
      operatorName: String(req.headers['x-user-name'] || 'School Owner'),
      operatorRole: 'School Owner',
      actionType: 'Portal User Removed',
      category: 'Security',
      entityId: row.id,
      entityDescription: `Deleted ${existingSchoolRole.toUpperCase()} portal login`,
      details: `Removed portal account ${row.id} from tenant ${tid}.`,
      severity: 'Authorized Override'
    });

    res.json({ ok: true, id: row.id, portalUserId: row.portal_user_id || row.id });
  });

  router.get('/my-portal-profile', (req, res) => {
    const tid = resolveTenantId(req);
    const iso = resolveRowIsolation(req, tid);
    const nameMaps = getBranchWingNameMaps(tid);
    const user = req.user || {};
    const branchId = String(user.branchId || '').trim() || DEFAULT_BRANCH_ID;
    const wingId = String(user.wingId || '').trim() || DEFAULT_WING_ID;

    let studentProfile = null;
    let linkedStudents = [];
    let teacherProfile = null;

    if (sqliteDb) {
      if (iso.allowedStudentIds.length > 0) {
        const placeholders = iso.allowedStudentIds.map(() => '?').join(',');
        const sRows = sqliteDb
          .prepare(`SELECT * FROM local_school_students WHERE tenant_id = ? AND (id IN (${placeholders}) OR roll_no IN (${placeholders}))`)
          .all(tid, ...iso.allowedStudentIds, ...iso.allowedStudentIds);
        linkedStudents = sRows.map((r) => mapStudentRow(r, tid, nameMaps));
        if (iso.effectiveRole === 'student' && linkedStudents.length > 0) {
          studentProfile = linkedStudents[0];
        }
      }
      if (iso.effectiveRole === 'teacher' && iso.linkedEntityId) {
        const tRow = sqliteDb
          .prepare('SELECT * FROM local_school_teachers WHERE tenant_id = ? AND (id = ? OR emp_code = ?) LIMIT 1')
          .get(tid, iso.linkedEntityId, iso.linkedEntityId);
        if (tRow) {
          teacherProfile = redactTeacherForActor(mapTeacherRow(tRow, tid, nameMaps), iso);
        }
      }
    }

    res.json({
      ok: true,
      tenantId: tid,
      profile: {
        id: user.id || '',
        email: user.email || '',
        fullName: user.fullName || String(req.headers['x-user-name'] || ''),
        role: iso.effectiveRole,
        schoolRole: user.schoolRole || iso.effectiveRole,
        branchId,
        branchName: nameMaps.branchName(branchId),
        wingId,
        wingName: nameMaps.wingName(wingId),
        wingScopeLocked: Boolean(user.wingScopeLocked),
        linkedEntityId: iso.linkedEntityId,
        linkedStudentIds: iso.allowedStudentIds,
        assignedClasses: iso.assignedClasses,
        studentProfile,
        linkedStudents,
        teacherProfile
      }
    });
  });
}
