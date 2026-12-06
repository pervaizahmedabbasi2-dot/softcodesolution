import { doc, setDoc } from '../../auth_security/firebase_admin_db.js';

export function createLiveMediaService({ sqliteDb, db }) {
  const sanitizeTurnUrlsString = (raw) => {
    return String(raw || '')
      .split(',')
      .map((u) => u.trim())
      .filter((u) => /^turns?:[a-zA-Z0-9._:-]+(\?.*)?$/i.test(u))
      .slice(0, 6)
      .join(', ');
  };

  const getDefaultLiveClassPolicy = () => ({
    campusOperatingMode: 'hybrid', // 'on_campus' | 'hybrid' | 'full_remote'
    autoMarkAttendanceMinPct: 60,
    requireFaceCheckOnJoin: false,
    allowOwnerStealthObserve: true,
    allowPrincipalStealthObserve: false,
    defaultAllowStudentCam: true,
    defaultAllowStudentChat: true,
    feeDefaulterLivePolicy: 'banner_warn', // 'allow' | 'banner_warn' | 'block_require_grace'
    teacherLateAlertMinutes: 5,
    mediaTransport: {
      preferredProvider: 'auto', // 'auto' | 'webrtc_ws' | 'livekit'
      sfuAutoThreshold: 12,
      iceTransportPolicy: 'all', // 'all' | 'relay'
      turnUrls: '',
      turnUsername: '',
      turnCredential: ''
    },
    recordingVault: {
      autoUploadToServer: true,
      retentionDays: 1, // 0 = manual delete only; 1 (24h default) .. 90 days auto-expiry
      maxStorageQuotaMb: 1024, // 1 GB default quota per school tenant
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
        canRecordLecture: true,
        canShareScreenAndWhiteboard: true,
        canCommitVirtualAttendance: true
      }
    },
    operatorOverrides: {}
  });

  const mergeLiveClassPolicy = (raw = {}) => {
    const def = getDefaultLiveClassPolicy();
    const src = raw && typeof raw === 'object' ? raw : {};
    const mt = src.mediaTransport && typeof src.mediaTransport === 'object' ? src.mediaTransport : {};
    const rv = src.recordingVault && typeof src.recordingVault === 'object' ? src.recordingVault : {};
    return {
      campusOperatingMode: ['on_campus', 'hybrid', 'full_remote'].includes(String(src.campusOperatingMode || ''))
        ? String(src.campusOperatingMode)
        : def.campusOperatingMode,
      autoMarkAttendanceMinPct: Number.isFinite(Number(src.autoMarkAttendanceMinPct))
        ? Math.max(10, Math.min(100, Number(src.autoMarkAttendanceMinPct)))
        : def.autoMarkAttendanceMinPct,
      requireFaceCheckOnJoin: typeof src.requireFaceCheckOnJoin === 'boolean' ? src.requireFaceCheckOnJoin : def.requireFaceCheckOnJoin,
      allowOwnerStealthObserve: typeof src.allowOwnerStealthObserve === 'boolean' ? src.allowOwnerStealthObserve : def.allowOwnerStealthObserve,
      allowPrincipalStealthObserve: typeof src.allowPrincipalStealthObserve === 'boolean' ? src.allowPrincipalStealthObserve : def.allowPrincipalStealthObserve,
      defaultAllowStudentCam: typeof src.defaultAllowStudentCam === 'boolean' ? src.defaultAllowStudentCam : def.defaultAllowStudentCam,
      defaultAllowStudentChat: typeof src.defaultAllowStudentChat === 'boolean' ? src.defaultAllowStudentChat : def.defaultAllowStudentChat,
      feeDefaulterLivePolicy: ['allow', 'banner_warn', 'block_require_grace'].includes(String(src.feeDefaulterLivePolicy || ''))
        ? String(src.feeDefaulterLivePolicy)
        : def.feeDefaulterLivePolicy,
      teacherLateAlertMinutes: Number.isFinite(Number(src.teacherLateAlertMinutes))
        ? Math.max(1, Math.min(60, Number(src.teacherLateAlertMinutes)))
        : def.teacherLateAlertMinutes,
      mediaTransport: {
        preferredProvider: ['auto', 'webrtc_ws', 'livekit'].includes(String(mt.preferredProvider || ''))
          ? String(mt.preferredProvider)
          : def.mediaTransport.preferredProvider,
        sfuAutoThreshold: Number.isFinite(Number(mt.sfuAutoThreshold))
          ? Math.max(2, Math.min(200, Number(mt.sfuAutoThreshold)))
          : def.mediaTransport.sfuAutoThreshold,
        iceTransportPolicy: ['all', 'relay'].includes(String(mt.iceTransportPolicy || ''))
          ? String(mt.iceTransportPolicy)
          : def.mediaTransport.iceTransportPolicy,
        turnUrls: sanitizeTurnUrlsString(mt.turnUrls),
        turnUsername: String(mt.turnUsername || '').trim().slice(0, 120),
        turnCredential: String(mt.turnCredential || '').trim().slice(0, 200)
      },
      recordingVault: {
        autoUploadToServer: typeof rv.autoUploadToServer === 'boolean' ? rv.autoUploadToServer : def.recordingVault.autoUploadToServer,
        retentionDays: Number.isFinite(Number(rv.retentionDays))
          ? Math.max(0, Math.min(90, Math.round(Number(rv.retentionDays))))
          : def.recordingVault.retentionDays,
        maxStorageQuotaMb: Number.isFinite(Number(rv.maxStorageQuotaMb))
          ? Math.max(1, Math.min(51200, Math.round(Number(rv.maxStorageQuotaMb))))
          : def.recordingVault.maxStorageQuotaMb,
        autoEvictOldestWhenFull: typeof rv.autoEvictOldestWhenFull === 'boolean' ? rv.autoEvictOldestWhenFull : def.recordingVault.autoEvictOldestWhenFull
      },
      roleAccess: {
        principal: { ...def.roleAccess.principal, ...(src.roleAccess?.principal || {}) },
        teacher: { ...def.roleAccess.teacher, ...(src.roleAccess.teacher || {}) }
      },
      operatorOverrides: src.operatorOverrides && typeof src.operatorOverrides === 'object' ? src.operatorOverrides : {}
    };
  };

  const resolveLiveMediaConfig = (policy, { room = null, activeParticipants = 0 } = {}) => {
    const stunListRaw = String(process.env.LIVE_STUN_URLS || process.env.LIVE_STUN_URL || '').trim();
    const stunUrls = stunListRaw
      ? stunListRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'];

    const iceServers = stunUrls.map((u) => ({ urls: u }));

    const envTurnRaw = String(process.env.LIVE_TURN_URLS || process.env.LIVE_TURN_URL || '').trim();
    if (envTurnRaw) {
      const envTurnUrls = envTurnRaw.split(',').map((s) => s.trim()).filter(Boolean);
      if (envTurnUrls.length > 0) {
        iceServers.push({
          urls: envTurnUrls.length === 1 ? envTurnUrls[0] : envTurnUrls,
          username: String(process.env.LIVE_TURN_USER || '').trim(),
          credential: String(process.env.LIVE_TURN_PASS || '').trim()
        });
      }
    }

    const policyTurnRaw = sanitizeTurnUrlsString(policy?.mediaTransport?.turnUrls || '');
    if (policyTurnRaw) {
      const policyTurnUrls = policyTurnRaw.split(',').map((s) => s.trim()).filter(Boolean);
      if (policyTurnUrls.length > 0) {
        iceServers.push({
          urls: policyTurnUrls.length === 1 ? policyTurnUrls[0] : policyTurnUrls,
          username: String(policy?.mediaTransport?.turnUsername || '').trim(),
          credential: String(policy?.mediaTransport?.turnCredential || '').trim()
        });
      }
    }

    const turnConfigured = iceServers.some((srv) => {
      const urls = Array.isArray(srv.urls) ? srv.urls : [srv.urls];
      return urls.some((u) => /^turns?:/i.test(String(u || '')));
    });

    const livekitUrl = String(process.env.LIVEKIT_URL || '').trim();
    const livekitApiKey = String(process.env.LIVEKIT_API_KEY || '').trim();
    const livekitApiSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
    const livekitConfigured = Boolean(livekitUrl && livekitApiKey && livekitApiSecret);

    const envProvider = String(process.env.LIVE_MEDIA_PROVIDER || '').trim().toLowerCase();
    const policyProvider = String(policy?.mediaTransport?.preferredProvider || 'auto').trim().toLowerCase();
    const requestedProvider = envProvider || policyProvider || 'auto';
    const sfuThreshold = Math.max(
      2,
      Number(process.env.LIVEKIT_SFU_PARTICIPANT_THRESHOLD || policy?.mediaTransport?.sfuAutoThreshold || 12)
    );

    let provider = 'webrtc_ws';
    if (livekitConfigured) {
      if (requestedProvider === 'livekit') {
        provider = 'livekit';
      } else if (
        requestedProvider === 'auto' &&
        (String(room?.room_type || '').toLowerCase() === 'assembly' || activeParticipants >= sfuThreshold)
      ) {
        provider = 'livekit';
      }
    }

    const iceTransportPolicy =
      policy?.mediaTransport?.iceTransportPolicy === 'relay' && turnConfigured ? 'relay' : 'all';

    return {
      provider,
      wsPath: '/ws/live-room',
      iceServers,
      iceTransportPolicy,
      livekitUrl: provider === 'livekit' ? livekitUrl : '',
      livekitApiKey,
      livekitApiSecret,
      livekitConfigured,
      turnConfigured,
      sfuThreshold
    };
  };

  const sanitizeLivePolicyForClient = (policy) => {
    const mediaMeta = resolveLiveMediaConfig(policy, {});
    const mt = policy.mediaTransport || {};
    const rv = policy.recordingVault || {};
    return {
      ...policy,
      mediaTransport: {
        preferredProvider: mt.preferredProvider || 'auto',
        sfuAutoThreshold: Number(mt.sfuAutoThreshold || 12),
        iceTransportPolicy: mt.iceTransportPolicy || 'all',
        turnUrls: mt.turnUrls || '',
        turnUsername: mt.turnUsername || '',
        turnCredential: '',
        hasTurnCredential: Boolean(mt.turnCredential),
        turnConfigured: mediaMeta.turnConfigured,
        livekitConfigured: mediaMeta.livekitConfigured
      },
      recordingVault: {
        autoUploadToServer: rv.autoUploadToServer !== false,
        retentionDays: Number.isFinite(Number(rv.retentionDays)) ? Number(rv.retentionDays) : 1,
        maxStorageQuotaMb: Number(rv.maxStorageQuotaMb || 1024),
        autoEvictOldestWhenFull: rv.autoEvictOldestWhenFull !== false
      }
    };
  };

  const readLiveClassPolicy = (tid) => {
    if (!sqliteDb) return getDefaultLiveClassPolicy();
    try {
      const row = sqliteDb.prepare('SELECT * FROM local_school_live_policies WHERE tenant_id = ?').get(tid);
      if (!row) return getDefaultLiveClassPolicy();
      const roleAccess = JSON.parse(row.role_access_json || '{}');
      const operatorOverrides = JSON.parse(row.operator_overrides_json || '{}');
      const mediaTransport = JSON.parse(row.media_transport_json || '{}');
      const recordingVault = JSON.parse(row.recording_vault_json || '{}');
      return {
        ...mergeLiveClassPolicy({
          campusOperatingMode: row.campus_operating_mode,
          autoMarkAttendanceMinPct: row.auto_mark_attendance_min_pct,
          requireFaceCheckOnJoin: Boolean(row.require_face_check_on_join),
          allowOwnerStealthObserve: Boolean(row.allow_owner_stealth_observe),
          allowPrincipalStealthObserve: Boolean(row.allow_principal_stealth_observe),
          defaultAllowStudentCam: Boolean(row.default_allow_student_cam),
          defaultAllowStudentChat: Boolean(row.default_allow_student_chat),
          feeDefaulterLivePolicy: row.fee_defaulter_live_policy,
          teacherLateAlertMinutes: row.teacher_late_alert_minutes,
          mediaTransport,
          recordingVault,
          roleAccess,
          operatorOverrides
        }),
        updatedBy: row.updated_by || 'School Owner',
        updatedAt: row.updated_at || ''
      };
    } catch {
      return getDefaultLiveClassPolicy();
    }
  };

  const saveLiveClassPolicy = (tid, policy, actorName = 'School Owner') => {
    const merged = mergeLiveClassPolicy(policy);
    const nowIso = new Date().toISOString();
    sqliteDb.prepare(`
      INSERT OR REPLACE INTO local_school_live_policies (
        tenant_id, campus_operating_mode, auto_mark_attendance_min_pct,
        require_face_check_on_join, allow_owner_stealth_observe, allow_principal_stealth_observe,
        default_allow_student_cam, default_allow_student_chat, fee_defaulter_live_policy,
        teacher_late_alert_minutes, role_access_json, operator_overrides_json, media_transport_json, recording_vault_json,
        updated_by, is_synced, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      tid,
      merged.campusOperatingMode,
      merged.autoMarkAttendanceMinPct,
      merged.requireFaceCheckOnJoin ? 1 : 0,
      merged.allowOwnerStealthObserve ? 1 : 0,
      merged.allowPrincipalStealthObserve ? 1 : 0,
      merged.defaultAllowStudentCam ? 1 : 0,
      merged.defaultAllowStudentChat ? 1 : 0,
      merged.feeDefaulterLivePolicy,
      merged.teacherLateAlertMinutes,
      JSON.stringify(merged.roleAccess),
      JSON.stringify(merged.operatorOverrides),
      JSON.stringify(merged.mediaTransport),
      JSON.stringify(merged.recordingVault),
      actorName,
      nowIso
    );
    const publicPolicy = sanitizeLivePolicyForClient({ ...merged, updatedBy: actorName, updatedAt: nowIso });
    if (db) {
      setDoc(doc(db, 'school_live_policies', tid), {
        tenant_id: tid,
        ...publicPolicy,
        updatedBy: actorName,
        updatedAt: nowIso
      }, { merge: true }).catch(() => {});
    }
    return publicPolicy;
  };

  return {
    sanitizeTurnUrlsString,
    getDefaultLiveClassPolicy,
    mergeLiveClassPolicy,
    resolveLiveMediaConfig,
    sanitizeLivePolicyForClient,
    readLiveClassPolicy,
    saveLiveClassPolicy
  };
}
