import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns/promises';
import net from 'node:net';
import { doc, setDoc, deleteDoc } from '../../auth_security/firebase_admin_db.js';
import { DEFAULT_BRANCH_ID, DEFAULT_WING_ID } from '../models/school.seed.js';
import {
  signLiveKitAccessToken,
  signLiveRoomToken,
  signRecordingMediaToken,
  verifyRecordingMediaToken
} from '../live_signaling.js';
import {
  createMediaStorageAdapter,
  normalizeMediaObjectKey,
  parseMediaStorageUri
} from '../../ops/media_storage.js';

const LIVE_RECORDINGS_VAULT_DIR = path.resolve(process.cwd(), 'backend', 'school_business', 'recordings_vault');
try {
  fs.mkdirSync(LIVE_RECORDINGS_VAULT_DIR, { recursive: true });
} catch {}

const ALLOWED_RECORDING_MIMES = {
  'video/webm': { ext: 'webm', mimeType: 'video/webm' },
  'video/mp4': { ext: 'mp4', mimeType: 'video/mp4' },
  'video/x-matroska': { ext: 'mkv', mimeType: 'video/x-matroska' },
  'audio/webm': { ext: 'webm', mimeType: 'audio/webm' },
  'application/octet-stream': { ext: 'webm', mimeType: 'video/webm' }
};

function parseRecordingMime(rawHeader) {
  const base = String(rawHeader || '').split(';')[0].trim().toLowerCase();
  return ALLOWED_RECORDING_MIMES[base] || null;
}

const streamHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });
const streamHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });

function isDisallowedIpAddress(ipRaw) {
  const ip = String(ipRaw || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;
  if (ip === '::1' || ip === '::') return true;
  if (ip.startsWith('::ffff:')) {
    return isDisallowedIpAddress(ip.slice(7));
  }
  const ipType = net.isIP(ip);
  if (ipType === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (ipType === 6) {
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicMediaUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) throw new Error('STREAM_URL_REQUIRED');
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('STREAM_URL_INVALID');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('STREAM_PROTOCOL_FORBIDDEN');
  }
  if (parsed.username || parsed.password) {
    parsed.username = '';
    parsed.password = '';
  }
  const host = String(parsed.hostname || '').trim().toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('STREAM_HOST_FORBIDDEN');
  }
  if (net.isIP(host)) {
    if (isDisallowedIpAddress(host)) throw new Error('STREAM_IP_FORBIDDEN');
    return parsed;
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('STREAM_DNS_UNREACHABLE');
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('STREAM_DNS_UNREACHABLE');
  }
  for (const rec of records) {
    if (isDisallowedIpAddress(rec.address)) {
      throw new Error('STREAM_IP_FORBIDDEN');
    }
  }
  return parsed;
}

export function registerLiveClassesRoutes(router, ctx) {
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

  const mediaStorage = createMediaStorageAdapter({ recordingsDir: LIVE_RECORDINGS_VAULT_DIR });

  const resolveEffectiveLivePermission = (tid, rawRole, userId = '', actorName = '') => {
    const role = String(rawRole || '').trim().toLowerCase() || 'owner';
    const policy = readLiveClassPolicy(tid);

    if (OWNER_ROLES.has(role)) {
      return {
        role: 'owner',
        isOwner: true,
        allowed: true,
        overrideActive: false,
        overrideExpired: false,
        expiresAt: '',
        permissions: {
          enabled: true,
          canHostMeetings: true,
          canStartOrOverrideClass: true,
          canSilentObserve: Boolean(policy.allowOwnerStealthObserve),
          canAssignLiveSubstitute: true,
          canMuteOrEndRooms: true,
          canApproveRecordings: true,
          canGoLiveTimetable: true,
          canScheduleExtraClass: true,
          canHostParentPtm: true,
          canRecordLecture: true,
          canShareScreenAndWhiteboard: true,
          canCommitVirtualAttendance: true
        },
        policy
      };
    }

    if (role === 'student' || role === 'parent' || role === 'accountant' || role === 'staff') {
      return {
        role,
        isOwner: false,
        allowed: true,
        overrideActive: false,
        overrideExpired: false,
        expiresAt: '',
        permissions: {
          enabled: true,
          canHostMeetings: false,
          canStartOrOverrideClass: false,
          canSilentObserve: false,
          canAssignLiveSubstitute: false,
          canMuteOrEndRooms: false,
          canApproveRecordings: false,
          canGoLiveTimetable: false,
          canScheduleExtraClass: false,
          canHostParentPtm: false,
          canRecordLecture: false,
          canShareScreenAndWhiteboard: false,
          canCommitVirtualAttendance: false
        },
        policy
      };
    }

    const baseRolePerms = role === 'principal'
      ? { ...policy.roleAccess.principal }
      : { ...policy.roleAccess.teacher };

    const overrides = policy.operatorOverrides || {};
    const uidKey = String(userId || '').trim();
    const nameKey = String(actorName || '').trim().toLowerCase();
    const matchedOverride =
      (uidKey && overrides[uidKey]) ||
      (nameKey && Object.values(overrides).find((o) => String(o?.userName || '').trim().toLowerCase() === nameKey)) ||
      null;

    let overrideActive = false;
    let overrideExpired = false;
    let expiresAt = '';
    let mergedPerms = { ...baseRolePerms };

    if (matchedOverride && typeof matchedOverride === 'object') {
      const exp = String(matchedOverride.expiresAt || '').trim();
      const expMs = exp ? Date.parse(exp) : NaN;
      if (exp && Number.isFinite(expMs) && expMs <= Date.now()) {
        overrideExpired = true;
      } else {
        overrideActive = true;
        expiresAt = exp;
        mergedPerms = {
          ...mergedPerms,
          ...(matchedOverride.permissions || {}),
          enabled: typeof matchedOverride.enabled === 'boolean'
            ? matchedOverride.enabled
            : (typeof matchedOverride.permissions?.enabled === 'boolean' ? matchedOverride.permissions.enabled : mergedPerms.enabled)
        };
      }
    }

    if (role === 'principal' && !policy.allowPrincipalStealthObserve) {
      mergedPerms.canSilentObserve = false;
    }

    return {
      role,
      isOwner: false,
      allowed: Boolean(mergedPerms.enabled),
      overrideActive,
      overrideExpired,
      expiresAt,
      permissions: mergedPerms,
      policy
    };
  };

  const mapLiveRoomRow = (r, tid) => ({
    id: r.id,
    tenantId: r.tenant_id || tid,
    branchId: r.branch_id || DEFAULT_BRANCH_ID,
    wingId: r.wing_id || DEFAULT_WING_ID,
    roomCode: r.room_code,
    title: r.title,
    roomType: r.room_type || 'scheduled_class',
    hostUserId: r.host_user_id || '',
    hostName: r.host_name,
    hostRole: r.host_role || 'owner',
    substituteTeacherId: r.substitute_teacher_id || '',
    substituteTeacherName: r.substitute_teacher_name || '',
    targetRole: r.target_role || 'student',
    targetGrade: r.target_grade || '',
    targetSection: r.target_section || '',
    subject: r.subject || '',
    timetableId: r.timetable_id || '',
    scheduledDate: r.scheduled_date,
    startTime: r.start_time || '08:00',
    endTime: r.end_time || '08:45',
    status: r.status || 'scheduled',
    isLocked: Boolean(r.is_locked),
    allowStudentMic: Boolean(r.allow_student_mic),
    allowStudentCam: Boolean(r.allow_student_cam),
    allowChat: Boolean(r.allow_chat),
    recordEnabled: Boolean(r.record_enabled),
    startedAt: r.started_at || '',
    endedAt: r.ended_at || '',
    createdAt: r.created_at || ''
  });

  const normalizeSafeMediaUrl = (raw) => {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (val.startsWith('/')) return val.slice(0, 500);
    try {
      const parsed = new URL(val);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString().slice(0, 500);
    } catch {}
    return '';
  };

  const normalizeGradeToken = (raw) =>
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^class\s+/, '')
      .replace(/^grade\s+/, '')
      .replace(/\s+/g, ' ');

  const gradesMatchScope = (studentGradeRaw, roomGradeRaw) => {
    const roomNorm = normalizeGradeToken(roomGradeRaw);
    if (!roomNorm || roomNorm === 'all' || roomNorm === 'all classes' || roomNorm === 'campus-wide') return true;
    const stuNorm = normalizeGradeToken(studentGradeRaw);
    if (!stuNorm) return false;
    if (stuNorm === roomNorm) return true;
    const stuBase = stuNorm.split('-')[0].trim();
    const roomBase = roomNorm.split('-')[0].trim();
    if (roomNorm.includes('-')) return stuNorm === roomNorm;
    return stuBase === roomBase;
  };

  router.get('/live-classes/policy', (req, res) => {
    const tid = resolveTenantId(req);
    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || req.query.userId || '').trim();
    const actorName = String(req.headers['x-user-name'] || req.query.actorName || '').trim();
    const resolved = resolveEffectiveLivePermission(tid, role, userId, actorName);
    res.json({
      ok: true,
      policy: sanitizeLivePolicyForClient(resolved.policy),
      effectiveAccess: {
        role: resolved.role,
        isOwner: resolved.isOwner,
        allowed: resolved.allowed,
        overrideActive: resolved.overrideActive,
        overrideExpired: resolved.overrideExpired,
        expiresAt: resolved.expiresAt,
        permissions: resolved.permissions
      }
    });
  });

  router.put('/live-classes/policy', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const actorName = String(req.headers['x-user-name'] || req.body?.updatedBy || 'School Owner').trim();
    const existing = readLiveClassPolicy(tid);
    const incoming = req.body?.policy || req.body || {};
    const incomingMt = incoming.mediaTransport && typeof incoming.mediaTransport === 'object' ? incoming.mediaTransport : null;
    const incomingRv = incoming.recordingVault && typeof incoming.recordingVault === 'object' ? incoming.recordingVault : null;
    const saved = saveLiveClassPolicy(tid, {
      ...existing,
      ...incoming,
      mediaTransport: incomingMt
        ? {
            ...existing.mediaTransport,
            ...incomingMt,
            turnCredential:
              incomingMt.turnCredential && incomingMt.turnCredential !== '••••••••'
                ? incomingMt.turnCredential
                : (incomingMt.clearTurnCredential ? '' : existing.mediaTransport?.turnCredential || '')
          }
        : existing.mediaTransport,
      recordingVault: incomingRv
        ? {
            ...existing.recordingVault,
            ...incomingRv
          }
        : existing.recordingVault,
      roleAccess: {
        principal: { ...existing.roleAccess.principal, ...(incoming.roleAccess?.principal || {}) },
        teacher: { ...existing.roleAccess.teacher, ...(incoming.roleAccess?.teacher || {}) }
      },
      operatorOverrides: incoming.operatorOverrides && typeof incoming.operatorOverrides === 'object'
        ? incoming.operatorOverrides
        : existing.operatorOverrides
    }, actorName);

    recordAudit(tid, {
      operatorName: actorName,
      operatorRole: 'School Owner',
      actionType: 'Live Classes Governance Policy Updated',
      category: 'Administrative',
      entityId: 'LIVE-CLASS-POLICY',
      entityDescription: `Operating Mode=${saved.campusOperatingMode}, FeePolicy=${saved.feeDefaulterLivePolicy}`,
      details: `PrincipalEnabled=${Boolean(saved.roleAccess.principal.enabled)}, TeacherEnabled=${Boolean(saved.roleAccess.teacher.enabled)}`,
      severity: 'Authorized Override'
    });

    res.json({ ok: true, policy: saved });
  });

  router.put('/live-classes/access-control', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const actorName = String(req.headers['x-user-name'] || req.body?.updatedBy || 'School Owner').trim();
    const body = req.body || {};
    const existing = readLiveClassPolicy(tid);
    const nextPolicy = {
      ...existing,
      roleAccess: {
        principal: { ...existing.roleAccess.principal },
        teacher: { ...existing.roleAccess.teacher }
      },
      operatorOverrides: { ...(existing.operatorOverrides || {}) }
    };

    if (body.revokeAllDelegated === true) {
      nextPolicy.roleAccess.principal = {
        ...nextPolicy.roleAccess.principal,
        enabled: false,
        canHostMeetings: false,
        canStartOrOverrideClass: false,
        canSilentObserve: false,
        canAssignLiveSubstitute: false,
        canMuteOrEndRooms: false,
        canApproveRecordings: false
      };
      nextPolicy.roleAccess.teacher = {
        ...nextPolicy.roleAccess.teacher,
        enabled: false,
        canGoLiveTimetable: false,
        canScheduleExtraClass: false,
        canHostParentPtm: false,
        canRecordLecture: false,
        canCommitVirtualAttendance: false
      };
      nextPolicy.operatorOverrides = {};
      const saved = saveLiveClassPolicy(tid, nextPolicy, actorName);
      recordAudit(tid, {
        operatorName: actorName,
        operatorRole: 'School Owner',
        actionType: 'Emergency Revoke All Delegated Live Access',
        category: 'Security',
        entityId: 'LIVE-KILL-SWITCH',
        entityDescription: 'All Principal & Teacher Live Classes access revoked immediately by Owner',
        details: 'Global roleAccess disabled and per-user overrides cleared.',
        severity: 'Critical Override'
      });
      return res.json({ ok: true, revokedAll: true, policy: saved });
    }

    if (body.roleAccess && typeof body.roleAccess === 'object') {
      if (body.roleAccess.principal) {
        nextPolicy.roleAccess.principal = { ...nextPolicy.roleAccess.principal, ...body.roleAccess.principal };
      }
      if (body.roleAccess.teacher) {
        nextPolicy.roleAccess.teacher = { ...nextPolicy.roleAccess.teacher, ...body.roleAccess.teacher };
      }
    }

    if (body.userOverride && typeof body.userOverride === 'object') {
      const uid = String(body.userOverride.userId || '').trim();
      if (!uid) {
        return res.status(400).json({ ok: false, error: 'INVALID_USER_ID', message: 'userOverride.userId is required.' });
      }
      if (body.userOverride.remove === true) {
        delete nextPolicy.operatorOverrides[uid];
      } else {
        const targetRole = String(body.userOverride.role || 'teacher').trim().toLowerCase() === 'principal' ? 'principal' : 'teacher';
        nextPolicy.operatorOverrides[uid] = {
          userId: uid,
          userName: String(body.userOverride.userName || uid).trim().slice(0, 120),
          role: targetRole,
          enabled: body.userOverride.enabled !== false,
          preset: String(body.userOverride.preset || 'custom').trim().slice(0, 40),
          permissions: body.userOverride.permissions && typeof body.userOverride.permissions === 'object'
            ? body.userOverride.permissions
            : { ...(targetRole === 'principal' ? nextPolicy.roleAccess.principal : nextPolicy.roleAccess.teacher), enabled: body.userOverride.enabled !== false },
          expiresAt: String(body.userOverride.expiresAt || '').trim(),
          grantedBy: actorName,
          grantedAt: new Date().toISOString()
        };
      }
    }

    const saved = saveLiveClassPolicy(tid, nextPolicy, actorName);
    recordAudit(tid, {
      operatorName: actorName,
      operatorRole: 'School Owner',
      actionType: 'Live Classes Delegation Updated',
      category: 'Administrative',
      entityId: body.userOverride?.userId || 'ROLE-MATRIX',
      entityDescription: body.userOverride
        ? `Updated Filhal Live Access override for ${body.userOverride.userName || body.userOverride.userId}`
        : 'Updated Principal/Teacher global Live Classes permissions',
      details: `OverridesCount=${Object.keys(saved.operatorOverrides || {}).length}`,
      severity: 'Authorized Override'
    });

    res.json({ ok: true, policy: saved });
  });

  const purgeExpiredWhiteboards = (tid) => {
    if (!sqliteDb) return;
    try {
      const nowIso = new Date().toISOString();
      if (tid) {
        sqliteDb
          .prepare('DELETE FROM local_school_live_whiteboards WHERE tenant_id = ? AND expires_at != \'\' AND expires_at <= ?')
          .run(tid, nowIso);
      } else {
        sqliteDb
          .prepare('DELETE FROM local_school_live_whiteboards WHERE expires_at != \'\' AND expires_at <= ?')
          .run(nowIso);
      }
    } catch {}
  };

  router.get('/live-classes/rooms', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    purgeExpiredWhiteboards(tid);

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || req.query.userId || '').trim();
    const actorName = String(req.headers['x-user-name'] || req.query.actorName || '').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

    if ((role === 'principal' || role === 'teacher') && !access.allowed) {
      return res.status(403).json({
        ok: false,
        error: access.overrideExpired ? 'LIVE_ACCESS_EXPIRED' : 'LIVE_ACCESS_DISABLED',
        message: access.overrideExpired
          ? 'Your temporary Live Classes grant has expired. Ask the School Owner to renew it.'
          : `Live Classes access is currently disabled for '${role}' by the School Owner.`
      });
    }

    const scopeSql = buildScopeSql(scope);
    const statusFilter = String(req.query.status || '').trim().toLowerCase();
    const dateFilter = String(req.query.date || '').trim();
    const studentGrade = String(req.headers['x-student-grade'] || req.query.grade || '').trim();

    let sql = `SELECT * FROM local_school_live_rooms WHERE tenant_id = ?${scopeSql.sql}`;
    const params = [tid, ...scopeSql.params];
    if (statusFilter && statusFilter !== 'all') {
      sql += ' AND LOWER(status) = ?';
      params.push(statusFilter);
    }
    if (dateFilter) {
      sql += ' AND scheduled_date = ?';
      params.push(dateFilter);
    }
    sql += ' ORDER BY CASE WHEN status = \'live\' THEN 0 WHEN status = \'scheduled\' THEN 1 ELSE 2 END, scheduled_date DESC, start_time ASC LIMIT 200';

    const rows = sqliteDb.prepare(sql).all(...params);
    const { branchName, wingName } = getBranchWingNameMaps(tid);
    const participantsCountStmt = sqliteDb.prepare(
      'SELECT COUNT(*) AS cnt FROM local_school_live_participants WHERE tenant_id = ? AND room_id = ? AND is_stealth_observer = 0 AND left_at = \'\''
    );
    const attendedCountStmt = sqliteDb.prepare(
      'SELECT COUNT(DISTINCT user_id) AS cnt FROM local_school_live_participants WHERE tenant_id = ? AND room_id = ? AND role = \'student\' AND is_stealth_observer = 0'
    );
    const wbMetaStmt = sqliteDb.prepare(
      'SELECT items_count, expires_at FROM local_school_live_whiteboards WHERE tenant_id = ? AND room_id = ? AND (expires_at = \'\' OR expires_at > ?)'
    );
    const nowIso = new Date().toISOString();

    const mappedRows = rows.map((r) => {
      const mapped = mapLiveRoomRow(r, tid);
      const cntRow = participantsCountStmt.get(tid, mapped.id);
      const attRow = attendedCountStmt.get(tid, mapped.id);
      let wbRow = null;
      try {
        wbRow = wbMetaStmt.get(tid, mapped.id, nowIso);
      } catch {}
      return {
        ...mapped,
        branchName: branchName(mapped.branchId),
        wingName: wingName(mapped.wingId),
        activeParticipantsCount: Number(cntRow?.cnt || 0),
        attendedCount: Number(attRow?.cnt || 0),
        whiteboardCount: Number(wbRow?.items_count || 0),
        whiteboardExpiresAt: String(wbRow?.expires_at || '')
      };
    });

    const rooms = mappedRows.filter((room) => {
      if (role === 'student') {
        const tRole = String(room.targetRole || 'student').toLowerCase();
        if (tRole !== 'student' && tRole !== 'all') return false;
        if (room.targetGrade && studentGrade && !gradesMatchScope(studentGrade, room.targetGrade)) return false;
      }
      if (role === 'parent') {
        const tRole = String(room.targetRole || '').toLowerCase();
        if (tRole !== 'parent' && tRole !== 'all' && room.roomType !== 'ptm') return false;
      }
      if (role === 'accountant' || role === 'fee_clerk' || role === 'bursar') {
        const tRole = String(room.targetRole || '').toLowerCase();
        if (tRole !== 'accountant' && tRole !== 'all') return false;
      }
      return true;
    });

    let childClassStatuses = [];
    if (role === 'parent') {
      const childId = String(req.headers['x-child-id'] || '').trim();
      const childName = String(req.headers['x-child-name'] || '').trim().toLowerCase();
      childClassStatuses = mappedRows
        .filter((room) => {
          if (room.roomType !== 'scheduled_class' && room.roomType !== 'extra_class') return false;
          if (studentGrade && room.targetGrade && !gradesMatchScope(studentGrade, room.targetGrade)) return false;
          return true;
        })
        .slice(0, 20)
        .map((room) => {
          const studentParts = sqliteDb
            .prepare('SELECT user_id, user_name, joined_at, attendance_marked FROM local_school_live_participants WHERE tenant_id = ? AND room_id = ? AND role = \'student\' AND is_stealth_observer = 0')
            .all(tid, room.id);
          const match = studentParts.find((p) =>
            (childId && String(p.user_id || '').trim() === childId) ||
            (childName && String(p.user_name || '').trim().toLowerCase() === childName)
          );
          return {
            roomId: room.id,
            roomCode: room.roomCode,
            title: room.title,
            subject: room.subject || 'Class Session',
            grade: room.targetGrade || studentGrade || '',
            section: room.targetSection || '',
            teacherName: room.substituteTeacherName || room.hostName || 'Assigned Teacher',
            branchName: room.branchName || '',
            wingName: room.wingName || '',
            scheduledDate: room.scheduledDate,
            startTime: room.startTime,
            endTime: room.endTime,
            startedAt: room.startedAt || '',
            endedAt: room.endedAt || '',
            roomStatus: room.status,
            childJoined: Boolean(match),
            childJoinedAt: match?.joined_at || '',
            attendanceMarked: Boolean(match?.attendance_marked),
            whiteboardCount: Number(room.whiteboardCount || 0),
            whiteboardExpiresAt: room.whiteboardExpiresAt || ''
          };
        });
    }

    const todayIso = nowIso.slice(0, 10);
    res.json({
      ok: true,
      rooms,
      childClassStatuses,
      summary: {
        liveNow: rooms.filter((r) => r.status === 'live').length,
        scheduled: rooms.filter((r) => r.status === 'scheduled').length,
        ended: rooms.filter((r) => r.status === 'ended').length,
        endedToday: rooms.filter((r) => r.status === 'ended' && r.scheduledDate === todayIso).length,
        withNotesCount: rooms.filter((r) => Number(r.whiteboardCount || 0) > 0).length,
        totalParticipantsOnline: rooms.reduce((sum, r) => sum + r.activeParticipantsCount, 0)
      }
    });
  });

  router.get('/live-classes/rooms/:id/whiteboard', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    purgeExpiredWhiteboards(tid);

    const roomId = String(req.params.id || '').trim();
    const row = sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?').get(roomId, tid);
    if (!row) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Live room not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || req.query.userId || '').trim();
    const actorName = String(req.headers['x-user-name'] || req.query.actorName || '').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if ((role === 'principal' || role === 'teacher') && !access.allowed) {
      return res.status(403).json({ ok: false, error: 'LIVE_ACCESS_DISABLED', message: 'Live Classes access is disabled.' });
    }

    const callerGrade = String(req.headers['x-student-grade'] || req.query.grade || '').trim();
    if (role === 'student') {
      const tRole = String(row.target_role || 'student').toLowerCase();
      if (tRole !== 'student' && tRole !== 'all') {
        return res.status(403).json({ ok: false, error: 'STUDENT_ROOM_FORBIDDEN', message: 'Room notes are restricted.' });
      }
      if (row.target_grade && !gradesMatchScope(callerGrade, row.target_grade)) {
        return res.status(403).json({
          ok: false,
          error: 'CLASS_SCOPE_FORBIDDEN',
          message: `These board notes belong to ${row.target_grade}. Students cannot open other classes.`
        });
      }
    } else if (role === 'parent') {
      const tRole = String(row.target_role || '').toLowerCase();
      const isStudentClass = row.room_type === 'scheduled_class' || row.room_type === 'extra_class';
      if (!isStudentClass && tRole !== 'parent' && tRole !== 'all' && row.room_type !== 'ptm') {
        return res.status(403).json({ ok: false, error: 'PARENT_ROOM_FORBIDDEN', message: 'Notes restricted.' });
      }
      if (isStudentClass && callerGrade && row.target_grade && !gradesMatchScope(callerGrade, row.target_grade)) {
        return res.status(403).json({ ok: false, error: 'CLASS_SCOPE_FORBIDDEN', message: 'Notes restricted to ward class.' });
      }
    }

    const nowIso = new Date().toISOString();
    let wbRow = null;
    try {
      wbRow = sqliteDb
        .prepare('SELECT strokes_json, items_count, updated_by, expires_at, updated_at FROM local_school_live_whiteboards WHERE room_id = ? AND tenant_id = ? AND (expires_at = \'\' OR expires_at > ?)')
        .get(roomId, tid, nowIso);
    } catch {}

    let strokes = [];
    if (wbRow?.strokes_json) {
      try {
        const parsed = JSON.parse(String(wbRow.strokes_json));
        if (Array.isArray(parsed)) strokes = parsed;
      } catch {}
    }

    const { branchName, wingName } = getBranchWingNameMaps(tid);
    const mapped = mapLiveRoomRow(row, tid);
    res.json({
      ok: true,
      room: {
        ...mapped,
        branchName: branchName(mapped.branchId),
        wingName: wingName(mapped.wingId)
      },
      strokes,
      itemsCount: strokes.length,
      updatedBy: String(wbRow?.updated_by || ''),
      expiresAt: String(wbRow?.expires_at || ''),
      updatedAt: String(wbRow?.updated_at || '')
    });
  });

  router.post('/live-classes/rooms', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || req.body?.hostUserId || '').trim();
    const actorName = String(req.headers['x-user-name'] || req.body?.hostName || (OWNER_ROLES.has(role) ? 'School Owner' : role)).trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

    if (!access.isOwner) {
      if (role !== 'principal' && role !== 'teacher') {
        return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: `Role '${role}' cannot create live rooms.` });
      }
      if (!access.allowed) {
        return res.status(403).json({ ok: false, error: 'LIVE_ACCESS_DISABLED', message: `Live Classes access disabled for ${role}.` });
      }
    }

    const body = req.body || {};
    const roomType = ['scheduled_class', 'extra_class', 'owner_meeting', 'ptm', 'assembly'].includes(String(body.roomType || ''))
      ? String(body.roomType)
      : 'scheduled_class';

    if (!access.isOwner) {
      if (role === 'teacher') {
        if (roomType === 'owner_meeting' || roomType === 'assembly') {
          return res.status(403).json({ ok: false, error: 'TEACHER_MEETING_FORBIDDEN', message: 'Teachers cannot launch Owner/Assembly executive rooms.' });
        }
        if (roomType === 'ptm' && !access.permissions.canHostParentPtm) {
          return res.status(403).json({ ok: false, error: 'PTM_PERMISSION_DENIED', message: 'Parent PTM hosting is not enabled for your account.' });
        }
        if (roomType === 'extra_class' && !access.permissions.canScheduleExtraClass) {
          return res.status(403).json({ ok: false, error: 'EXTRA_CLASS_PERMISSION_DENIED', message: 'Extra live class creation is disabled by School Owner.' });
        }
        if (roomType === 'scheduled_class' && !access.permissions.canGoLiveTimetable) {
          return res.status(403).json({ ok: false, error: 'TIMETABLE_LIVE_DENIED', message: 'Timetable live permission is currently disabled by School Owner.' });
        }
      }
      if (role === 'principal') {
        if ((roomType === 'owner_meeting' || roomType === 'ptm' || roomType === 'assembly') && !access.permissions.canHostMeetings) {
          return res.status(403).json({ ok: false, error: 'PRINCIPAL_MEETING_DENIED', message: 'Meeting hosting permission is currently disabled by School Owner.' });
        }
        if ((roomType === 'scheduled_class' || roomType === 'extra_class') && !access.permissions.canStartOrOverrideClass) {
          return res.status(403).json({ ok: false, error: 'PRINCIPAL_CLASS_DENIED', message: 'Class room override permission is disabled by School Owner.' });
        }
      }
    }

    const title = String(body.title || '').trim().slice(0, 140);
    if (!title) {
      return res.status(400).json({ ok: false, error: 'TITLE_REQUIRED', message: 'Room title is required.' });
    }

    const id = `LIVE-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const roomCode = `SCS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const scheduledDate = String(body.scheduledDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 20);
    const startNow = Boolean(body.startImmediately);
    const status = startNow ? 'live' : 'scheduled';
    const nowIso = new Date().toISOString();

    sqliteDb.prepare(`
      INSERT INTO local_school_live_rooms (
        id, tenant_id, branch_id, wing_id, room_code, title, room_type,
        host_user_id, host_name, host_role, target_role, target_grade, target_section,
        subject, timetable_id, scheduled_date, start_time, end_time, status,
        is_locked, allow_student_mic, allow_student_cam, allow_chat, record_enabled,
        started_at, is_synced, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      tid,
      scope.writeBranchId,
      scope.writeWingId,
      roomCode,
      title,
      roomType,
      userId || role,
      actorName,
      access.isOwner ? 'owner' : role,
      String(body.targetRole || (roomType === 'ptm' ? 'parent' : 'student')).trim().toLowerCase().slice(0, 40),
      String(body.targetGrade || '').trim().slice(0, 40),
      String(body.targetSection || '').trim().slice(0, 40),
      String(body.subject || '').trim().slice(0, 80),
      String(body.timetableId || '').trim().slice(0, 80),
      scheduledDate,
      String(body.startTime || '08:00').trim().slice(0, 20),
      String(body.endTime || '08:45').trim().slice(0, 20),
      status,
      body.allowStudentMic ? 1 : 0,
      body.allowStudentCam !== undefined ? (body.allowStudentCam ? 1 : 0) : (access.policy.defaultAllowStudentCam ? 1 : 0),
      body.allowChat !== undefined ? (body.allowChat ? 1 : 0) : (access.policy.defaultAllowStudentChat ? 1 : 0),
      body.recordEnabled ? 1 : 0,
      startNow ? nowIso : '',
      nowIso
    );

    const created = mapLiveRoomRow(sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ?').get(id), tid);
    if (db) {
      setDoc(doc(db, 'school_live_rooms', id), { ...created, tenant_id: tid }, { merge: true }).catch(() => {});
    }
    res.status(201).json({ ok: true, room: created });
  });

  router.post('/live-classes/rooms/sync-timetable', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || '').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if (!access.isOwner && !(role === 'principal' && access.allowed && access.permissions.canStartOrOverrideClass)) {
      return res.status(403).json({ ok: false, error: 'SYNC_TIMETABLE_FORBIDDEN', message: 'Only Owner or permitted Principal can sync timetable live rooms.' });
    }

    const body = req.body || {};
    const scheduledDate = String(body.scheduledDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 20);
    const parsedDate = new Date(`${scheduledDate}T12:00:00Z`);
    const weekdayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const targetWeekday = Number.isNaN(parsedDate.getTime()) ? '' : weekdayNames[parsedDate.getUTCDay()];
    const ignoreDayFilter = body.ignoreDayFilter === true;
    const periods = Array.isArray(body.timetables) ? body.timetables : [];
    const createdRooms = [];
    let skippedPhysicalCount = 0;
    let skippedDayCount = 0;
    const nowIso = new Date().toISOString();

    for (const tt of periods.slice(0, 120)) {
      const ttId = String(tt?.id || '').trim();
      if (!ttId) continue;
      const slotDay = String(tt?.day || '').trim().toLowerCase();
      if (!ignoreDayFilter && slotDay && slotDay !== 'daily' && slotDay !== 'all' && targetWeekday && slotDay !== targetWeekday) {
        skippedDayCount++;
        continue;
      }
      const deliveryMode = String(tt?.deliveryMode || 'auto').trim().toLowerCase();
      if (deliveryMode === 'physical') {
        skippedPhysicalCount++;
        continue;
      }
      const exists = sqliteDb.prepare(
        'SELECT id FROM local_school_live_rooms WHERE tenant_id = ? AND timetable_id = ? AND scheduled_date = ?'
      ).get(tid, ttId, scheduledDate);
      if (exists) continue;

      const id = `LIVE-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const roomCode = `CLS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const timeParts = String(tt.time || '08:00 AM - 08:45 AM').split('-').map((s) => s.trim());
      const startTime = (timeParts[0] || '08:00 AM').slice(0, 20);
      const endTime = (timeParts[1] || '08:45 AM').slice(0, 20);
      const title = `${tt.subject || 'Subject'} (${tt.period || 'Period'}) — ${tt.grade || 'Class'}`.slice(0, 140);

      sqliteDb.prepare(`
        INSERT INTO local_school_live_rooms (
          id, tenant_id, branch_id, wing_id, room_code, title, room_type,
          host_user_id, host_name, host_role, target_role, target_grade, target_section,
          subject, timetable_id, scheduled_date, start_time, end_time, status,
          allow_student_cam, allow_chat, is_synced, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'scheduled_class', ?, ?, 'teacher', 'student', ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, 0, ?)
      `).run(
        id,
        tid,
        normalizeScopeVal(tt.branchId) || scope.writeBranchId,
        normalizeScopeVal(tt.wingId) || scope.writeWingId,
        roomCode,
        title,
        String(tt.teacherId || tt.teacher || 'teacher').slice(0, 80),
        String(tt.teacher || 'Assigned Teacher').slice(0, 100),
        String(tt.grade || 'Class 10').slice(0, 40),
        String(tt.section || '').slice(0, 40),
        String(tt.subject || 'Class Session').slice(0, 80),
        ttId,
        scheduledDate,
        startTime,
        endTime,
        access.policy.defaultAllowStudentCam ? 1 : 0,
        access.policy.defaultAllowStudentChat ? 1 : 0,
        nowIso
      );
      createdRooms.push(mapLiveRoomRow(sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ?').get(id), tid));
    }

    res.status(201).json({ ok: true, createdCount: createdRooms.length, skippedPhysicalCount, skippedDayCount, rooms: createdRooms });
  });

  router.post('/live-classes/rooms/:id/start', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const roomId = String(req.params.id || '').trim();
    const row = sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?').get(roomId, tid);
    if (!row) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Live room not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || req.body?.userId || '').trim();
    const actorName = String(req.headers['x-user-name'] || req.body?.actorName || '').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

    if (!access.isOwner) {
      if (!access.allowed) {
        return res.status(403).json({ ok: false, error: 'LIVE_ACCESS_DISABLED', message: `Live Classes access disabled for ${role}.` });
      }
      if (role === 'teacher' && !access.permissions.canGoLiveTimetable && row.room_type === 'scheduled_class') {
        return res.status(403).json({ ok: false, error: 'TIMETABLE_LIVE_DENIED', message: 'Timetable Go-Live access disabled by School Owner.' });
      }
      if (role === 'principal' && !access.permissions.canStartOrOverrideClass && !access.permissions.canHostMeetings) {
        return res.status(403).json({ ok: false, error: 'PRINCIPAL_START_DENIED', message: 'Starting live rooms is disabled by School Owner.' });
      }
      if (role !== 'teacher' && role !== 'principal') {
        return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: `Role '${role}' cannot start live rooms.` });
      }
    }

    const nowIso = new Date().toISOString();
    sqliteDb.prepare(
      'UPDATE local_school_live_rooms SET status = \'live\', started_at = CASE WHEN started_at = \'\' THEN ? ELSE started_at END, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?'
    ).run(nowIso, nowIso, roomId, tid);

    const updated = mapLiveRoomRow(sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ?').get(roomId), tid);
    if (db) {
      setDoc(doc(db, 'school_live_rooms', roomId), { ...updated, tenant_id: tid }, { merge: true }).catch(() => {});
    }
    res.json({ ok: true, room: updated });
  });

  router.post('/live-classes/rooms/:id/join-token', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const roomId = String(req.params.id || '').trim();
    const row = sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?').get(roomId, tid);
    if (!row) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Live room not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    if (row.status === 'ended' || row.status === 'cancelled') {
      return res.status(409).json({ ok: false, error: 'ROOM_ENDED', message: 'This live session has already ended.' });
    }

    const role = resolveUserRole(req) || 'owner';
    const body = req.body || {};
    const userId = String(req.headers['x-user-id'] || body.userId || `${role}-${crypto.randomBytes(2).toString('hex')}`).trim();
    const actorName = String(req.headers['x-user-name'] || body.userName || role).trim().slice(0, 120);
    const observeMode = String(body.observeMode || 'visible').trim().toLowerCase();
    const isSilentObserve = observeMode === 'silent';

    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if ((role === 'principal' || role === 'teacher') && !access.allowed) {
      return res.status(403).json({
        ok: false,
        error: access.overrideExpired ? 'LIVE_ACCESS_EXPIRED' : 'LIVE_ACCESS_DISABLED',
        message: 'Your Live Classes access is disabled or expired.'
      });
    }

    if (row.is_locked && !access.isOwner) {
      return res.status(423).json({ ok: false, error: 'ROOM_LOCKED', message: 'Room is currently locked by Host/Owner.' });
    }

    if (isSilentObserve) {
      const ownerCanStealth = access.isOwner && Boolean(access.policy.allowOwnerStealthObserve);
      const principalCanStealth = role === 'principal' && Boolean(access.policy.allowPrincipalStealthObserve) && Boolean(access.permissions.canSilentObserve);
      if (!ownerCanStealth && !principalCanStealth) {
        return res.status(403).json({
          ok: false,
          error: 'STEALTH_OBSERVE_FORBIDDEN',
          message: 'Silent Observe mode is strictly restricted by School Owner policy.'
        });
      }
    }

    const callerGrade = String(req.headers['x-student-grade'] || body.grade || '').trim();
    if (role === 'student') {
      const tRole = String(row.target_role || 'student').toLowerCase();
      if (tRole !== 'student' && tRole !== 'all') {
        return res.status(403).json({ ok: false, error: 'STUDENT_ROOM_FORBIDDEN', message: 'This room is restricted to faculty/parents/staff.' });
      }
      if (row.target_grade && !gradesMatchScope(callerGrade, row.target_grade)) {
        return res.status(403).json({
          ok: false,
          error: 'CLASS_SCOPE_FORBIDDEN',
          message: `This live classroom belongs to ${row.target_grade}. Students cannot join other classes.`
        });
      }
    }

    if (role === 'parent') {
      const tRole = String(row.target_role || '').toLowerCase();
      if (tRole !== 'parent' && tRole !== 'all' && row.room_type !== 'ptm') {
        return res.status(403).json({ ok: false, error: 'PARENT_ROOM_FORBIDDEN', message: 'Parents can only join Parent Briefings, Townhalls, or PTMs.' });
      }
    }

    if (role === 'accountant' || role === 'fee_clerk' || role === 'bursar') {
      const tRole = String(row.target_role || '').toLowerCase();
      if (tRole !== 'accountant' && tRole !== 'all') {
        return res.status(403).json({ ok: false, error: 'ACCOUNTANT_ROOM_FORBIDDEN', message: 'Accountants can only join Staff/Finance Briefings or All-Portal Townhalls.' });
      }
    }

    const nowIso = new Date().toISOString();
    const partId = `LP-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    sqliteDb.prepare(`
      INSERT INTO local_school_live_participants (
        id, room_id, tenant_id, user_id, user_name, role, grade,
        is_stealth_observer, joined_at, left_at, duration_seconds, hand_raised, is_muted_by_host, attendance_marked, is_synced
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, 0, 0, 0, 0)
    `).run(partId, roomId, tid, userId, actorName, role, callerGrade, isSilentObserve ? 1 : 0, nowIso);

    if (isSilentObserve) {
      recordAudit(tid, {
        branchId: row.branch_id,
        wingId: row.wing_id,
        operatorName: actorName,
        operatorRole: access.isOwner ? 'School Owner' : 'Principal',
        actionType: 'Silent Classroom Audit Join',
        category: 'Administrative',
        entityId: roomId,
        entityDescription: `Stealth observe joined ${row.title} (${row.target_grade || 'Meeting'})`,
        details: `Observer=${actorName}, Role=${role}`,
        severity: 'Routine Inspection'
      });
    }

    const activeCntRow = sqliteDb.prepare(
      'SELECT COUNT(*) AS cnt FROM local_school_live_participants WHERE tenant_id = ? AND room_id = ? AND is_stealth_observer = 0 AND left_at = \'\''
    ).get(tid, roomId);
    const activeParticipants = Number(activeCntRow?.cnt || 0) + (isSilentObserve ? 0 : 1);

    const mediaResolved = resolveLiveMediaConfig(access.policy, { room: row, activeParticipants });
    const sfuRoomName = `scs-${tid}-${roomId}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
    const canPublish = !isSilentObserve && (access.isOwner || role === 'principal' || role === 'teacher' || Boolean(row.allow_student_cam));
    const canPublishAudio = !isSilentObserve && (access.isOwner || role === 'principal' || role === 'teacher' || Boolean(row.allow_student_mic) || Boolean(row.allow_student_cam));
    const token = signLiveRoomToken({
      roomId,
      roomCode: row.room_code,
      tenantId: tid,
      userId,
      userName: actorName,
      role,
      isStealthObserver: isSilentObserve,
      canPublish,
      canPublishAudio
    });

    const livekitToken =
      mediaResolved.provider === 'livekit'
        ? signLiveKitAccessToken({
            apiKey: mediaResolved.livekitApiKey,
            apiSecret: mediaResolved.livekitApiSecret,
            roomName: sfuRoomName,
            identity: partId,
            name: actorName,
            metadata: JSON.stringify({ role, userId, peerId: partId }),
            canPublish: canPublish || canPublishAudio,
            canSubscribe: true,
            hidden: isSilentObserve
          })
        : '';

    res.json({
      ok: true,
      participantId: partId,
      joinToken: token,
      livekitToken,
      isStealthObserver: isSilentObserve,
      canPublish,
      canPublishAudio,
      mediaConfig: {
        provider: mediaResolved.provider,
        wsPath: mediaResolved.wsPath,
        iceServers: mediaResolved.iceServers,
        iceTransportPolicy: mediaResolved.iceTransportPolicy,
        livekitUrl: mediaResolved.livekitUrl,
        sfuRoomName: mediaResolved.provider === 'livekit' ? sfuRoomName : '',
        livekitConfigured: mediaResolved.livekitConfigured,
        turnConfigured: mediaResolved.turnConfigured
      },
      room: mapLiveRoomRow(row, tid)
    });
  });

  router.post('/live-classes/rooms/:id/substitute', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || 'Owner/Principal').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if (!access.isOwner && !(role === 'principal' && access.allowed && access.permissions.canAssignLiveSubstitute)) {
      return res.status(403).json({ ok: false, error: 'SUBSTITUTE_FORBIDDEN', message: 'Live teacher substitution is restricted by School Owner.' });
    }

    const roomId = String(req.params.id || '').trim();
    const row = sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?').get(roomId, tid);
    if (!row) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Live room not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const subId = String(req.body?.substituteTeacherId || '').trim().slice(0, 80);
    const subName = String(req.body?.substituteTeacherName || '').trim().slice(0, 120);
    if (!subName) return res.status(400).json({ ok: false, error: 'SUBSTITUTE_REQUIRED', message: 'substituteTeacherName is required.' });

    const nowIso = new Date().toISOString();
    sqliteDb.prepare(`
      UPDATE local_school_live_rooms
      SET substitute_teacher_id = ?, substitute_teacher_name = ?, host_user_id = ?, host_name = ?, updated_at = ?, is_synced = 0
      WHERE id = ? AND tenant_id = ?
    `).run(subId || subName, subName, subId || subName, subName, nowIso, roomId, tid);

    recordAudit(tid, {
      branchId: row.branch_id,
      wingId: row.wing_id,
      operatorName: actorName,
      operatorRole: access.isOwner ? 'School Owner' : 'Principal',
      actionType: 'Live Classroom Substitute Assigned',
      category: 'Academic',
      entityId: roomId,
      entityDescription: `${row.title} transferred to substitute ${subName}`,
      details: `Previous host: ${row.host_name}`,
      severity: 'Authorized Override'
    });

    const updatedSubRoom = mapLiveRoomRow(sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ?').get(roomId), tid);
    if (db) {
      setDoc(doc(db, 'school_live_rooms', roomId), { ...updatedSubRoom, tenant_id: tid }, { merge: true }).catch(() => {});
    }
    res.json({ ok: true, room: updatedSubRoom });
  });

  router.post('/live-classes/rooms/:id/controls', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const roomId = String(req.params.id || '').trim();
    const row = sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?').get(roomId, tid);
    if (!row) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Live room not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || '').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

    if (!access.isOwner) {
      if (role === 'principal' && (!access.allowed || !access.permissions.canMuteOrEndRooms)) {
        return res.status(403).json({ ok: false, error: 'CONTROLS_FORBIDDEN', message: 'Room governance controls are disabled by School Owner.' });
      }
      if (role === 'teacher') {
        if (!access.allowed) {
          return res.status(403).json({ ok: false, error: 'CONTROLS_FORBIDDEN', message: 'Teacher Live access disabled.' });
        }
        const isRoomHost =
          (userId && row.host_user_id === userId) ||
          (actorName && String(row.host_name || '').toLowerCase() === actorName.toLowerCase());
        if (!isRoomHost) {
          return res.status(403).json({ ok: false, error: 'ROOM_HOST_FORBIDDEN', message: 'Teachers can only moderate their own assigned live rooms.' });
        }
      }
      if (role !== 'principal' && role !== 'teacher') {
        return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: 'Students/parents cannot issue host controls.' });
      }
    }

    const action = String(req.body?.action || '').trim().toLowerCase();
    const nowIso = new Date().toISOString();

    if (action === 'lock') {
      sqliteDb.prepare('UPDATE local_school_live_rooms SET is_locked = 1, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(nowIso, roomId, tid);
    } else if (action === 'unlock') {
      sqliteDb.prepare('UPDATE local_school_live_rooms SET is_locked = 0, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(nowIso, roomId, tid);
    } else if (action === 'mute_all') {
      sqliteDb.prepare('UPDATE local_school_live_rooms SET allow_student_mic = 0, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(nowIso, roomId, tid);
      sqliteDb.prepare('UPDATE local_school_live_participants SET is_muted_by_host = 1 WHERE room_id = ? AND tenant_id = ? AND role = \'student\'').run(roomId, tid);
    } else if (action === 'toggle_chat') {
      const nextChat = row.allow_chat ? 0 : 1;
      sqliteDb.prepare('UPDATE local_school_live_rooms SET allow_chat = ?, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(nextChat, nowIso, roomId, tid);
    } else if (action === 'end_room') {
      sqliteDb.prepare('UPDATE local_school_live_rooms SET status = \'ended\', ended_at = ?, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(nowIso, nowIso, roomId, tid);
      sqliteDb.prepare('UPDATE local_school_live_participants SET left_at = ? WHERE room_id = ? AND tenant_id = ? AND left_at = \'\'').run(nowIso, roomId, tid);
      try {
        const wbExpiryIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
        sqliteDb.prepare('UPDATE local_school_live_whiteboards SET expires_at = ?, updated_at = ? WHERE room_id = ? AND tenant_id = ?').run(wbExpiryIso, nowIso, roomId, tid);
      } catch {}
    } else {
      return res.status(400).json({ ok: false, error: 'INVALID_ACTION', message: 'Unsupported control action.' });
    }

    const updated = mapLiveRoomRow(sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ?').get(roomId), tid);
    if (db) {
      setDoc(doc(db, 'school_live_rooms', roomId), { ...updated, tenant_id: tid }, { merge: true }).catch(() => {});
    }
    res.json({ ok: true, action, room: updated });
  });

  router.post('/live-classes/rooms/:id/attendance-commit', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || 'Teacher').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if (!access.isOwner && !(role === 'principal' && access.allowed) && !(role === 'teacher' && access.allowed && access.permissions.canCommitVirtualAttendance)) {
      return res.status(403).json({ ok: false, error: 'ATTENDANCE_COMMIT_FORBIDDEN', message: 'Virtual attendance submission is restricted by School Owner.' });
    }

    const roomId = String(req.params.id || '').trim();
    const row = sqliteDb.prepare('SELECT * FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?').get(roomId, tid);
    if (!row) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND', message: 'Live room not found.' });

    const participants = sqliteDb.prepare(
      'SELECT * FROM local_school_live_participants WHERE room_id = ? AND tenant_id = ? AND role = \'student\' AND is_stealth_observer = 0'
    ).all(roomId, tid);

    const today = row.scheduled_date || new Date().toISOString().slice(0, 10);
    const seenStudents = new Set();
    let committedCount = 0;

    const insAtt = sqliteDb.prepare(`
      INSERT OR REPLACE INTO local_school_attendance (
        id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade,
        member_category, status, date, check_in_time, scheduled_start_time, late_minutes,
        punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'student', 'Present', ?, ?, ?, 0, 'IN', 'Online Live Classroom', 'live_room_auto', 100, ?, ?, ?, 0)
    `);

    for (const p of participants) {
      const stuKey = String(p.user_id || p.user_name);
      if (seenStudents.has(stuKey)) continue;
      seenStudents.add(stuKey);
      const attId = `ATT-LIVE-${roomId}-${stuKey}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 96);
      const checkTime = String(p.joined_at || '').slice(11, 16) || row.start_time || '08:00';
      insAtt.run(
        attId,
        tid,
        row.branch_id,
        row.wing_id,
        p.user_id,
        p.user_id,
        enc(tid, p.user_name),
        p.grade || row.target_grade || 'Class 10',
        today,
        checkTime,
        row.start_time || '08:00',
        `Live Class (${row.room_code})`,
        role,
        `Attended ${row.title}`
      );
      sqliteDb.prepare('UPDATE local_school_live_participants SET attendance_marked = 1 WHERE id = ?').run(p.id);
      committedCount++;
    }

    res.json({ ok: true, roomId, committedCount, date: today });
  });

  const buildPlayableRecordingUrl = (recId, fileUrl, { tid, role, branchId, wingId }) => {
    const raw = String(fileUrl || '').trim();
    if (!raw.startsWith('/api/school/live-classes/recordings/')) return raw;
    const mt = signRecordingMediaToken({
      recordingId: recId,
      tenantId: tid,
      role,
      branchId: branchId || 'ALL',
      wingId: wingId || 'ALL'
    });
    return mt ? `${raw}?mt=${encodeURIComponent(mt)}` : raw;
  };

  const resolveVaultRecordingPath = (filePathName) => {
    const raw = String(filePathName || '').trim();
    if (!raw) return '';
    const key = parseMediaStorageUri(raw) || normalizeMediaObjectKey(raw);
    if (!key) return '';
    const viaAdapter = mediaStorage.resolveLocalPath(key, 'recordings');
    if (viaAdapter) return viaAdapter;
    const resolved = path.resolve(LIVE_RECORDINGS_VAULT_DIR, key);
    if (!resolved.startsWith(LIVE_RECORDINGS_VAULT_DIR + path.sep)) return '';
    return resolved;
  };

  const streamLocalVaultFile = (req, res, absPath, mimeType, downloadFilename = '') => {
    let stat;
    try {
      stat = fs.statSync(absPath);
    } catch {
      return res.status(404).json({ ok: false, error: 'RECORDING_FILE_MISSING', message: 'Recording media file not found on server.' });
    }
    if (!stat.isFile() || stat.size <= 0) {
      return res.status(404).json({ ok: false, error: 'RECORDING_FILE_EMPTY', message: 'Recording file is empty.' });
    }

    const totalSize = stat.size;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimeType || 'video/webm');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Disposition');
    if (downloadFilename) {
      const safeFilename = String(downloadFilename).replace(/[\r\n"\\/:*?<>|]+/g, '_').slice(0, 120) || 'lecture.webm';
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }

    const rangeHeader = String(req.headers.range || '').trim();
    if (rangeHeader) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
      if (!m) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }
      let start = m[1] ? Number(m[1]) : 0;
      let end = m[2] ? Number(m[2]) : totalSize - 1;
      if (!m[1] && m[2]) {
        const suffixLen = Number(m[2]);
        start = Math.max(0, totalSize - suffixLen);
        end = totalSize - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= totalSize || start > end) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }
      const chunkLen = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkLen));
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(absPath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      return stream.pipe(res);
    }

    res.status(200);
    res.setHeader('Content-Length', String(totalSize));
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(absPath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    return stream.pipe(res);
  };

  const unlinkVaultFile = (filePathName, storageProvider = '') => {
    const key = parseMediaStorageUri(filePathName) || normalizeMediaObjectKey(filePathName);
    let freed = 0;
    const absPath = resolveVaultRecordingPath(filePathName);
    if (absPath) {
      try {
        const st = fs.statSync(absPath);
        fs.unlinkSync(absPath);
        freed = Number(st.size || 0);
      } catch {}
    }
    if (key && (storageProvider === 'gcs' || storageProvider === 's3' || mediaStorage.isCloudProvider())) {
      mediaStorage.deleteObject({ key, namespace: 'recordings' }).catch(() => {});
    }
    return freed;
  };

  const deleteVaultRecordingRow = (tid, row, delStmt) => {
    const diskFreed = unlinkVaultFile(row.file_path, row.storage_provider || '');
    const dbBytes = Number(row.file_size_bytes || 0);
    const freedBytes = diskFreed || dbBytes;
    const stmt = delStmt || sqliteDb.prepare('DELETE FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?');
    stmt.run(row.id, tid);
    if (db) {
      deleteDoc(doc(db, 'school_live_recordings', row.id)).catch(() => {});
    }
    return { freedBytes, dbBytes: dbBytes || diskFreed };
  };

  const formatLiveRecordingRecord = (r, { tid, role, scope }) => {
    const fileUrl = r.file_url || '';
    return {
      id: r.id,
      roomId: r.room_id || '',
      tenantId: r.tenant_id || tid,
      branchId: r.branch_id,
      wingId: r.wing_id,
      title: r.title,
      grade: r.grade || '',
      subject: r.subject || '',
      teacherName: r.teacher_name || '',
      durationSeconds: Number(r.duration_seconds || 0),
      fileUrl,
      playableUrl: buildPlayableRecordingUrl(r.id, fileUrl, {
        tid,
        role,
        branchId: scope.isBranchLocked ? scope.assignedBranchId : 'ALL',
        wingId: scope.isWingLocked ? scope.assignedWingId : 'ALL'
      }),
      mimeType: r.mime_type || '',
      fileSizeBytes: Number(r.file_size_bytes || 0),
      storageProvider: r.storage_provider || 'local_vault',
      approvalStatus: r.approval_status || 'pending',
      approvedBy: r.approved_by || '',
      expiresAt: r.expires_at || '',
      createdAt: r.created_at || ''
    };
  };

  const purgeExpiredRecordings = (tid) => {
    if (!sqliteDb) return { purgedCount: 0, freedBytes: 0 };
    const nowIso = new Date().toISOString();
    const expiredRows = sqliteDb
      .prepare("SELECT id, file_path, file_size_bytes, storage_provider FROM local_school_live_recordings WHERE tenant_id = ? AND expires_at != '' AND expires_at <= ?")
      .all(tid, nowIso);
    if (expiredRows.length === 0) return { purgedCount: 0, freedBytes: 0 };

    let purgedCount = 0;
    let freedBytes = 0;
    const delStmt = sqliteDb.prepare('DELETE FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?');
    for (const row of expiredRows) {
      freedBytes += deleteVaultRecordingRow(tid, row, delStmt).freedBytes;
      purgedCount += 1;
    }
    return { purgedCount, freedBytes };
  };

  const getRecordingStorageSummary = (tid, policyInput) => {
    const policy = policyInput || readLiveClassPolicy(tid);
    const rv = policy.recordingVault || {};
    const quotaMb = Math.max(1, Number(rv.maxStorageQuotaMb || 1024));
    const quotaBytes = quotaMb * 1024 * 1024;
    let usedBytes = 0;
    let serverFilesCount = 0;
    if (sqliteDb) {
      const row = sqliteDb
        .prepare("SELECT COALESCE(SUM(file_size_bytes), 0) AS usedBytes, COUNT(*) AS filesCount FROM local_school_live_recordings WHERE tenant_id = ? AND file_path != ''")
        .get(tid);
      usedBytes = Number(row?.usedBytes || 0);
      serverFilesCount = Number(row?.filesCount || 0);
    }
    return {
      usedBytes,
      quotaBytes,
      usedPct: Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10),
      serverFilesCount,
      retentionDays: Number.isFinite(Number(rv.retentionDays)) ? Number(rv.retentionDays) : 1,
      autoUploadToServer: rv.autoUploadToServer !== false,
      autoEvictOldestWhenFull: rv.autoEvictOldestWhenFull !== false,
      storageDriver: mediaStorage.provider
    };
  };

  const enforceRecordingQuotaBeforeUpload = (tid, incomingBytes, policy) => {
    purgeExpiredRecordings(tid);
    const rv = policy?.recordingVault || {};
    const quotaMb = Math.max(1, Number(rv.maxStorageQuotaMb || 1024));
    const quotaBytes = quotaMb * 1024 * 1024;
    if (incomingBytes > quotaBytes) {
      return {
        allowed: false,
        status: 413,
        error: 'FILE_EXCEEDS_QUOTA',
        message: `Video size exceeds the school server storage limit (${quotaMb} MB). Use Link-Only or raise Storage Quota in Owner settings.`
      };
    }

    const statsRow = sqliteDb
      .prepare("SELECT COALESCE(SUM(file_size_bytes), 0) AS usedBytes FROM local_school_live_recordings WHERE tenant_id = ? AND file_path != ''")
      .get(tid);
    let currentUsed = Number(statsRow?.usedBytes || 0);
    if (currentUsed + incomingBytes <= quotaBytes) {
      return { allowed: true, evictedCount: 0, freedBytes: 0 };
    }

    if (rv.autoEvictOldestWhenFull === false) {
      return {
        allowed: false,
        status: 413,
        error: 'STORAGE_QUOTA_EXCEEDED',
        message: `School recording storage quota (${quotaMb} MB) is full. Delete old recordings or enable Auto-Free Oldest Videos.`
      };
    }

    const candidates = sqliteDb
      .prepare("SELECT id, file_path, file_size_bytes, storage_provider FROM local_school_live_recordings WHERE tenant_id = ? AND file_path != '' ORDER BY created_at ASC, rowid ASC")
      .all(tid);
    const delStmt = sqliteDb.prepare('DELETE FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?');
    let evictedCount = 0;
    let freedBytes = 0;
    for (const oldRow of candidates) {
      if (currentUsed + incomingBytes <= quotaBytes) break;
      const { freedBytes: rowFreed, dbBytes } = deleteVaultRecordingRow(tid, oldRow, delStmt);
      currentUsed = Math.max(0, currentUsed - dbBytes);
      freedBytes += rowFreed;
      evictedCount += 1;
    }
    return { allowed: true, evictedCount, freedBytes };
  };

  router.get('/live-classes/recordings', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    purgeExpiredRecordings(tid);
    const policy = readLiveClassPolicy(tid);
    const role = resolveUserRole(req) || 'owner';
    const scopeSql = buildScopeSql(scope);
    const rows = sqliteDb.prepare(
      `SELECT * FROM local_school_live_recordings WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC LIMIT 200`
    ).all(tid, ...scopeSql.params);

    const recordings = rows
      .map((r) => formatLiveRecordingRecord(r, { tid, role, scope }))
      .filter((rec) => {
        if (role === 'student' || role === 'parent') {
          return rec.approvalStatus === 'approved';
        }
        return true;
      });

    res.json({
      ok: true,
      recordings,
      storageSummary: getRecordingStorageSummary(tid, policy)
    });
  });

  router.post('/live-classes/recordings', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || req.body?.teacherName || 'Teacher').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

    if (!access.isOwner && !(role === 'principal' && access.allowed) && !(role === 'teacher' && access.allowed && access.permissions.canRecordLecture)) {
      return res.status(403).json({ ok: false, error: 'RECORDING_FORBIDDEN', message: 'Lecture recording upload is disabled by School Owner.' });
    }

    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 140);
    if (!title) return res.status(400).json({ ok: false, error: 'TITLE_REQUIRED', message: 'Recording title is required.' });

    const id = `REC-VID-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const approvalStatus = access.isOwner ? 'approved' : 'pending';
    const approvedBy = access.isOwner ? actorName : '';
    const safeUrl = normalizeSafeMediaUrl(body.fileUrl);

    sqliteDb.prepare(`
      INSERT INTO local_school_live_recordings (
        id, room_id, tenant_id, branch_id, wing_id, title, grade, subject,
        teacher_name, duration_seconds, file_url, file_path, mime_type, file_size_bytes,
        storage_provider, approval_status, approved_by, is_synced
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 0)
    `).run(
      id,
      String(body.roomId || '').trim().slice(0, 80),
      tid,
      scope.writeBranchId,
      scope.writeWingId,
      title,
      String(body.grade || '').trim().slice(0, 40),
      String(body.subject || '').trim().slice(0, 80),
      String(body.teacherName || actorName).trim().slice(0, 100),
      Math.max(0, Number(body.durationSeconds || 0) || 0),
      safeUrl,
      String(body.mimeType || '').trim().slice(0, 80),
      Math.max(0, Number(body.fileSizeBytes || 0) || 0),
      String(body.storageProvider || 'local_vault').trim().slice(0, 40),
      approvalStatus,
      approvedBy
    );

    const saved = sqliteDb.prepare('SELECT * FROM local_school_live_recordings WHERE id = ?').get(id);
    const recordingPayload = formatLiveRecordingRecord(saved, { tid, role, scope });
    if (db) {
      setDoc(doc(db, 'school_live_recordings', id), { ...recordingPayload, tenant_id: tid, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    res.status(201).json({
      ok: true,
      recording: recordingPayload
    });
  });

  router.post(
    '/live-classes/recordings/upload',
    express.raw({ type: ['video/*', 'audio/*', 'application/octet-stream'], limit: '150mb' }),
    async (req, res) => {
      const tid = resolveTenantId(req);
      const scope = resolveBranchWingScope(req);
      if (scope.errorStatus) return sendScopeError(res, scope);
      if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

      const role = resolveUserRole(req) || 'owner';
      const userId = String(req.headers['x-user-id'] || '').trim();
      const decodeMeta = (v) => {
        const s = String(v || '').trim();
        if (!s) return '';
        try { return decodeURIComponent(s); } catch { return s; }
      };
      const actorName = String(req.headers['x-user-name'] || decodeMeta(req.query?.teacherName) || 'Teacher').trim();
      const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

      if (!access.isOwner && !(role === 'principal' && access.allowed) && !(role === 'teacher' && access.allowed && access.permissions.canRecordLecture)) {
        return res.status(403).json({ ok: false, error: 'RECORDING_FORBIDDEN', message: 'Lecture recording upload is disabled by School Owner.' });
      }

      const mimeInfo = parseRecordingMime(req.headers['content-type']);
      if (!mimeInfo) {
        return res.status(415).json({ ok: false, error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Only video/webm, video/mp4, or audio/webm lecture recordings are allowed.' });
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ ok: false, error: 'EMPTY_MEDIA_BODY', message: 'Non-empty binary recording payload is required.' });
      }

      const policy = access.policy || readLiveClassPolicy(tid);
      const quotaCheck = enforceRecordingQuotaBeforeUpload(tid, req.body.length, policy);
      if (!quotaCheck.allowed) {
        return res.status(quotaCheck.status || 413).json({
          ok: false,
          error: quotaCheck.error,
          message: quotaCheck.message,
          storageSummary: getRecordingStorageSummary(tid, policy)
        });
      }

      const title = (decodeMeta(req.query?.title || req.headers['x-recording-title']) || 'Live Lecture Recording').slice(0, 140);
      const roomId = String(req.query?.roomId || req.headers['x-room-id'] || '').trim().slice(0, 80);
      const grade = decodeMeta(req.query?.grade || req.headers['x-recording-grade']).slice(0, 40);
      const subject = decodeMeta(req.query?.subject || req.headers['x-recording-subject']).slice(0, 80);
      const teacherName = (decodeMeta(req.query?.teacherName || req.headers['x-teacher-name']) || actorName).slice(0, 100);
      const durationSeconds = Math.max(1, Number(req.query?.durationSeconds || req.headers['x-recording-duration'] || 1) || 1);

      const id = `REC-VID-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const safeFileName = `${id}.${mimeInfo.ext}`;
      const objectKey = mediaStorage.buildRecordingKey(tid, safeFileName);

      let storedMedia;
      try {
        storedMedia = await mediaStorage.putObject({
          key: objectKey,
          buffer: req.body,
          contentType: mimeInfo.mimeType,
          namespace: 'recordings'
        });
      } catch {
        return res.status(500).json({ ok: false, error: 'VAULT_WRITE_FAILED', message: 'Unable to store recording media file on server.' });
      }

      const retentionDays = Number.isFinite(Number(policy.recordingVault?.retentionDays))
        ? Number(policy.recordingVault.retentionDays)
        : 1;
      const expiresAt = retentionDays > 0
        ? new Date(Date.now() + retentionDays * 86400000).toISOString()
        : '';

      const approvalStatus = access.isOwner ? 'approved' : 'pending';
      const approvedBy = access.isOwner ? actorName : '';
      const fileUrl = `/api/school/live-classes/recordings/${id}/media`;
      const fileSizeBytes = req.body.length;
      const storageProvider = storedMedia?.storageProvider || 'local_vault';

      sqliteDb.prepare(`
        INSERT INTO local_school_live_recordings (
          id, room_id, tenant_id, branch_id, wing_id, title, grade, subject,
          teacher_name, duration_seconds, file_url, file_path, mime_type, file_size_bytes,
          storage_provider, approval_status, approved_by, expires_at, is_synced
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        id,
        roomId,
        tid,
        scope.writeBranchId,
        scope.writeWingId,
        title,
        grade,
        subject,
        teacherName,
        durationSeconds,
        fileUrl,
        objectKey,
        mimeInfo.mimeType,
        fileSizeBytes,
        storageProvider,
        approvalStatus,
        approvedBy,
        expiresAt
      );

      const savedUpload = sqliteDb.prepare('SELECT * FROM local_school_live_recordings WHERE id = ?').get(id);
      const recordingPayload = formatLiveRecordingRecord(savedUpload, { tid, role, scope });

      if (db) {
        setDoc(doc(db, 'school_live_recordings', id), { ...recordingPayload, tenant_id: tid, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
      }

      res.status(201).json({
        ok: true,
        recording: recordingPayload,
        evictedCount: quotaCheck.evictedCount || 0,
        freedBytes: quotaCheck.freedBytes || 0,
        storageSummary: getRecordingStorageSummary(tid, policy)
      });
    }
  );

  const handleRecordingMediaStream = async (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const recId = String(req.params.id || '').trim();
    const rawMediaToken = String(req.query?.mt || '').trim();

    let tid;
    let role;
    let scope;

    if (rawMediaToken) {
      const verified = verifyRecordingMediaToken(rawMediaToken);
      if (!verified.valid || verified.claims?.recordingId !== recId) {
        return res.status(401).json({ ok: false, error: verified.error || 'MEDIA_TOKEN_INVALID', message: 'Valid media access token required.' });
      }
      tid = String(verified.claims.tenantId);
      role = String(verified.claims.role || 'student').toLowerCase();
      const bId = String(verified.claims.branchId || 'ALL');
      const wId = String(verified.claims.wingId || 'ALL');
      scope = {
        isBranchLocked: bId !== 'ALL',
        assignedBranchId: bId !== 'ALL' ? bId : '',
        isWingLocked: wId !== 'ALL',
        assignedWingId: wId !== 'ALL' ? wId : '',
        writeBranchId: bId !== 'ALL' ? bId : DEFAULT_BRANCH_ID,
        writeWingId: wId !== 'ALL' ? wId : DEFAULT_WING_ID
      };
    } else {
      tid = resolveTenantId(req);
      scope = resolveBranchWingScope(req);
      if (scope.errorStatus) return sendScopeError(res, scope);
      role = resolveUserRole(req) || 'owner';
    }

    const rec = sqliteDb
      .prepare('SELECT id, title, file_path, mime_type, storage_provider, approval_status, branch_id, wing_id FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?')
      .get(recId, tid);
    if (!rec) {
      return res.status(404).json({ ok: false, error: 'RECORDING_NOT_FOUND', message: 'Recording not found.' });
    }

    const scopeErr = assertRecordScopeAllowed(scope, rec);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    if ((role === 'student' || role === 'parent') && rec.approval_status !== 'approved') {
      return res.status(403).json({ ok: false, error: 'RECORDING_NOT_APPROVED', message: 'Recording requires Principal or Owner approval before replay.' });
    }

    const storedProvider = String(rec.storage_provider || '').trim().toLowerCase();
    if ((storedProvider === 'gcs' || storedProvider === 's3') && rec.file_path && mediaStorage.isCloudProvider()) {
      try {
        const signedUrl = mediaStorage.getSignedUrl({
          key: rec.file_path,
          method: req.method === 'HEAD' ? 'HEAD' : 'GET'
        });
        if (signedUrl) {
          res.setHeader('Cache-Control', 'private, max-age=120');
          return res.redirect(302, signedUrl);
        }
        const cloudObj = await mediaStorage.readObjectBuffer({ key: rec.file_path, namespace: 'recordings' });
        if (cloudObj?.buffer) {
          res.setHeader('Content-Type', rec.mime_type || cloudObj.contentType || 'video/webm');
          res.setHeader('Content-Length', String(cloudObj.sizeBytes));
          res.setHeader('X-Content-Type-Options', 'nosniff');
          return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(cloudObj.buffer);
        }
      } catch {}
    }

    const absPath = resolveVaultRecordingPath(rec.file_path);
    if (!absPath) {
      return res.status(404).json({ ok: false, error: 'RECORDING_MEDIA_UNAVAILABLE', message: 'No uploaded video file attached to this recording.' });
    }

    return streamLocalVaultFile(req, res, absPath, rec.mime_type || 'video/webm');
  };

  router.head('/live-classes/recordings/:id/media', handleRecordingMediaStream);

  router.get('/live-classes/recordings/:id/media', handleRecordingMediaStream);

  router.patch('/live-classes/recordings/:id', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || 'School Owner').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if (!access.isOwner && !(role === 'principal' && access.allowed && access.permissions.canApproveRecordings)) {
      return res.status(403).json({ ok: false, error: 'APPROVE_RECORDING_FORBIDDEN', message: 'Only Owner or permitted Principal can approve recordings.' });
    }

    const recId = String(req.params.id || '').trim();
    const existing = sqliteDb.prepare('SELECT * FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?').get(recId, tid);
    if (!existing) return res.status(404).json({ ok: false, error: 'RECORDING_NOT_FOUND', message: 'Recording not found.' });

    const nextStatus = ['approved', 'pending', 'archived'].includes(String(req.body?.approvalStatus || ''))
      ? String(req.body.approvalStatus)
      : 'approved';
    sqliteDb.prepare(
      'UPDATE local_school_live_recordings SET approval_status = ?, approved_by = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?'
    ).run(nextStatus, actorName, recId, tid);

    if (db) {
      setDoc(doc(db, 'school_live_recordings', recId), { id: recId, tenant_id: tid, approvalStatus: nextStatus, approvedBy: actorName, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    res.json({ ok: true, id: recId, approvalStatus: nextStatus, approvedBy: actorName });
  });

  router.delete('/live-classes/recordings/:id', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || '').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);

    const recId = String(req.params.id || '').trim();
    const existing = sqliteDb.prepare('SELECT * FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?').get(recId, tid);
    if (!existing) return res.status(404).json({ ok: false, error: 'RECORDING_NOT_FOUND', message: 'Recording not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const isOwnerOrPrincipal = access.isOwner || (role === 'principal' && access.allowed && access.permissions.canApproveRecordings);
    const isUploaderTeacher =
      role === 'teacher' &&
      access.allowed &&
      access.permissions.canRecordLecture &&
      Boolean(actorName) &&
      String(existing.teacher_name || '').trim().toLowerCase() === actorName.toLowerCase();

    if (!isOwnerOrPrincipal && !isUploaderTeacher) {
      return res.status(403).json({ ok: false, error: 'DELETE_RECORDING_FORBIDDEN', message: 'Only Owner, permitted Principal, or uploader Teacher can delete this recording.' });
    }

    const { freedBytes } = deleteVaultRecordingRow(tid, existing);
    recordAudit(tid, {
      branchId: existing.branch_id,
      wingId: existing.wing_id,
      operatorName: actorName || role,
      operatorRole: access.isOwner ? 'School Owner' : role,
      actionType: 'Live Lecture Recording Deleted',
      category: 'Storage',
      entityId: recId,
      entityDescription: `Deleted recording "${existing.title}"`,
      details: `FreedBytes=${freedBytes}`,
      severity: 'Routine Maintenance'
    });

    res.json({
      ok: true,
      deletedId: recId,
      freedBytes,
      storageSummary: getRecordingStorageSummary(tid)
    });
  });

  router.post('/live-classes/recordings/cleanup', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const role = resolveUserRole(req) || 'owner';
    const userId = String(req.headers['x-user-id'] || '').trim();
    const actorName = String(req.headers['x-user-name'] || 'School Owner').trim();
    const access = resolveEffectiveLivePermission(tid, role, userId, actorName);
    if (!access.isOwner && !(role === 'principal' && access.allowed && access.permissions.canApproveRecordings)) {
      return res.status(403).json({ ok: false, error: 'CLEANUP_FORBIDDEN', message: 'Only Owner or permitted Principal can clean up server recordings.' });
    }

    const mode = String(req.body?.mode || 'expired').trim().toLowerCase();
    const expiredResult = purgeExpiredRecordings(tid);
    let purgedCount = expiredResult.purgedCount;
    let freedBytes = expiredResult.freedBytes;

    if (mode === 'purge_archived') {
      const scopeSql = buildScopeSql(scope);
      const archivedRows = sqliteDb
        .prepare(`SELECT id, file_path, file_size_bytes, storage_provider FROM local_school_live_recordings WHERE tenant_id = ?${scopeSql.sql} AND approval_status = 'archived'`)
        .all(tid, ...scopeSql.params);
      const delStmt = sqliteDb.prepare('DELETE FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?');
      for (const row of archivedRows) {
        freedBytes += deleteVaultRecordingRow(tid, row, delStmt).freedBytes;
        purgedCount += 1;
      }
    }

    res.json({
      ok: true,
      purgedCount,
      freedBytes,
      storageSummary: getRecordingStorageSummary(tid)
    });
  });

  const handleStreamDownload = async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);

    let targetUrl = String(req.query?.url || '').trim();
    const recordingId = String(req.query?.recordingId || '').trim();
    let defaultFilename = String(req.query?.filename || '').trim();

    if (recordingId && sqliteDb) {
      const rec = sqliteDb
        .prepare('SELECT id, title, file_url, file_path, mime_type, storage_provider, approval_status, branch_id, wing_id FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?')
        .get(recordingId, tid);
      if (!rec) {
        return res.status(404).json({ ok: false, error: 'RECORDING_NOT_FOUND', message: 'Recording not found.' });
      }
      const scopeErr = assertRecordScopeAllowed(scope, rec);
      if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
      const role = resolveUserRole(req) || 'owner';
      if ((role === 'student' || role === 'parent') && rec.approval_status !== 'approved') {
        return res.status(403).json({ ok: false, error: 'RECORDING_NOT_APPROVED', message: 'Recording requires approval first.' });
      }
      if (!defaultFilename) {
        const extHint = rec.mime_type === 'video/mp4' ? 'mp4' : 'webm';
        defaultFilename = `${rec.title || rec.id}.${extHint}`;
      }
      const storedProvider = String(rec.storage_provider || '').trim().toLowerCase();
      if ((storedProvider === 'gcs' || storedProvider === 's3') && rec.file_path && mediaStorage.isCloudProvider()) {
        try {
          const signedDownload = mediaStorage.getSignedUrl({
            key: rec.file_path,
            method: req.method === 'HEAD' ? 'HEAD' : 'GET',
            downloadFilename: defaultFilename
          });
          if (signedDownload) {
            return res.redirect(302, signedDownload);
          }
        } catch {}
      }
      const localAbsPath = resolveVaultRecordingPath(rec.file_path);
      if (localAbsPath && fs.existsSync(localAbsPath)) {
        return streamLocalVaultFile(req, res, localAbsPath, rec.mime_type || 'video/webm', defaultFilename);
      }
      if (!targetUrl) {
        targetUrl = String(rec.file_url || '').trim();
      }
    }

    if (!targetUrl) {
      return res.status(400).json({ ok: false, error: 'STREAM_URL_REQUIRED', message: 'Valid remote file URL or recordingId is required.' });
    }

    const safeFilename = (defaultFilename || 'lecture-download.bin')
      .replace(/[\r\n"\\/:*?<>|]+/g, '_')
      .slice(0, 120) || 'lecture-download.bin';

    const openUpstream = async (urlObj, redirectsLeft = 3) =>
      new Promise((resolve, reject) => {
        const isHttps = urlObj.protocol === 'https:';
        const client = isHttps ? https : http;
        const reqHeaders = {
          'User-Agent': 'SoftCode-TurboStream/2.0',
          'Accept-Encoding': 'identity'
        };
        if (req.headers.range && /^bytes=\d*-\d*$/i.test(String(req.headers.range).trim())) {
          reqHeaders['Range'] = String(req.headers.range).trim();
        }
        const upstreamReq = client.request(
          urlObj,
          {
            method: req.method === 'HEAD' ? 'HEAD' : 'GET',
            headers: reqHeaders,
            agent: isHttps ? streamHttpsAgent : streamHttpAgent,
            timeout: 15000
          },
          async (upstreamRes) => {
            const code = upstreamRes.statusCode || 502;
            if (code >= 300 && code < 400 && upstreamRes.headers.location && redirectsLeft > 0) {
              upstreamRes.resume();
              try {
                const nextUrl = new URL(upstreamRes.headers.location, urlObj);
                const checkedNext = await assertSafePublicMediaUrl(nextUrl.toString());
                const redirected = await openUpstream(checkedNext, redirectsLeft - 1);
                resolve(redirected);
              } catch (redirErr) {
                reject(redirErr);
              }
              return;
            }
            resolve(upstreamRes);
          }
        );
        upstreamReq.on('timeout', () => {
          upstreamReq.destroy(new Error('STREAM_UPSTREAM_TIMEOUT'));
        });
        upstreamReq.on('error', reject);
        req.on('close', () => {
          if (!upstreamReq.destroyed) upstreamReq.destroy();
        });
        upstreamReq.end();
      });

    try {
      const safeParsedUrl = await assertSafePublicMediaUrl(targetUrl);
      const upstreamRes = await openUpstream(safeParsedUrl, 3);
      const status = upstreamRes.statusCode || 200;
      res.status(status);
      const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];
      for (const h of passHeaders) {
        if (upstreamRes.headers[h]) res.setHeader(h, upstreamRes.headers[h]);
      }
      if (!upstreamRes.headers['accept-ranges']) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, ETag, Content-Disposition');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (req.method === 'HEAD') {
        upstreamRes.resume();
        return res.end();
      }
      upstreamRes.pipe(res);
    } catch (err) {
      const code = String(err?.message || 'STREAM_FAILED');
      const status =
        code === 'STREAM_URL_REQUIRED' || code === 'STREAM_URL_INVALID'
          ? 400
          : code.includes('FORBIDDEN')
            ? 403
            : 502;
      if (!res.headersSent) {
        res.status(status).json({
          ok: false,
          error: code,
          message: status === 403 ? 'Target download host is blocked by security policy.' : 'Upstream download source unreachable.'
        });
      } else {
        res.end();
      }
    }
  };

  router.head('/live-classes/stream-download', handleStreamDownload);

  router.get('/live-classes/stream-download', handleStreamDownload);
}
