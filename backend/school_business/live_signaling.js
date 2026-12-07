import crypto from 'crypto';
import { WebSocketServer } from 'ws';
import { isStrictSecretsRequired } from '../auth_security/crypto_vault.js';

let fallbackEphemeralSecret = '';

export function getLiveTokenSecret() {
  const fromEnv = String(process.env.SCS_LIVE_ROOM_SECRET || process.env.SCS_SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (isStrictSecretsRequired()) {
    throw new Error('Strict secrets mode requires SCS_LIVE_ROOM_SECRET or SCS_SESSION_SECRET.');
  }
  if (!fallbackEphemeralSecret) {
    fallbackEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackEphemeralSecret;
}

export function signLiveRoomToken(payloadObj = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'SCS-LIVE' })).toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({
    ...payloadObj,
    iat: nowSec,
    exp: nowSec + 7200
  })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyLiveRoomToken(token) {
  const raw = String(token || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) return { valid: false, error: 'MALFORMED_TOKEN' };
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: 'INVALID_SIGNATURE' };
  }

  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims.roomId || !claims.userId || (claims.exp && Number(claims.exp) < nowSec)) {
      return { valid: false, error: 'TOKEN_EXPIRED' };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false, error: 'INVALID_CLAIMS' };
  }
}

export function signLiveKitAccessToken({
  apiKey,
  apiSecret,
  roomName,
  identity,
  name = '',
  metadata = '',
  canPublish = false,
  canSubscribe = true,
  hidden = false,
  ttlSeconds = 7200
} = {}) {
  const key = String(apiKey || '').trim();
  const secret = String(apiSecret || '').trim();
  const room = String(roomName || '').trim();
  const sub = String(identity || '').trim();
  if (!key || !secret || !room || !sub) return '';

  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const claims = {
    iss: key,
    sub,
    nbf: nowSec - 5,
    exp: nowSec + Math.max(60, Number(ttlSeconds || 7200)),
    name: String(name || sub).slice(0, 120),
    ...(metadata ? { metadata: String(metadata).slice(0, 1024) } : {}),
    video: {
      roomJoin: true,
      room,
      canPublish: Boolean(canPublish),
      canSubscribe: canSubscribe !== false,
      canPublishData: !hidden,
      hidden: Boolean(hidden)
    }
  };
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function signRecordingMediaToken({
  recordingId,
  tenantId,
  role = 'owner',
  branchId = 'ALL',
  wingId = 'ALL',
  ttlSeconds = 14400
} = {}) {
  const rid = String(recordingId || '').trim();
  const tid = String(tenantId || '').trim();
  if (!rid || !tid) return '';
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'SCS-MEDIA' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      recordingId: rid,
      tenantId: tid,
      role: String(role || 'owner').trim().toLowerCase(),
      branchId: String(branchId || 'ALL').trim(),
      wingId: String(wingId || 'ALL').trim(),
      iat: nowSec,
      exp: nowSec + Math.max(60, Number(ttlSeconds || 14400))
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyRecordingMediaToken(token) {
  const raw = String(token || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) return { valid: false, error: 'MALFORMED_TOKEN' };
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: 'INVALID_SIGNATURE' };
  }
  try {
    const hdr = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    if (hdr?.typ !== 'SCS-MEDIA') return { valid: false, error: 'INVALID_TOKEN_TYPE' };
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims?.recordingId || !claims?.tenantId || (claims.exp && Number(claims.exp) < nowSec)) {
      return { valid: false, error: 'TOKEN_EXPIRED' };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false, error: 'INVALID_CLAIMS' };
  }
}

export function signPaymentProofToken({
  txnId,
  tenantId,
  branchId = 'ALL',
  wingId = 'ALL',
  ttlSeconds = 3600
} = {}) {
  const pid = String(txnId || '').trim();
  const tid = String(tenantId || '').trim();
  if (!pid || !tid) return '';
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'SCS-PROOF' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      txnId: pid,
      tenantId: tid,
      branchId: String(branchId || 'ALL').trim(),
      wingId: String(wingId || 'ALL').trim(),
      iat: nowSec,
      exp: nowSec + Math.max(60, Number(ttlSeconds || 3600))
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyPaymentProofToken(token) {
  const raw = String(token || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) return { valid: false, error: 'MALFORMED_TOKEN' };
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getLiveTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: 'INVALID_SIGNATURE' };
  }
  try {
    const hdr = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    if (hdr?.typ !== 'SCS-PROOF') return { valid: false, error: 'INVALID_TOKEN_TYPE' };
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims?.txnId || !claims?.tenantId || (claims.exp && Number(claims.exp) < nowSec)) {
      return { valid: false, error: 'TOKEN_EXPIRED' };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false, error: 'INVALID_CLAIMS' };
  }
}

export function attachLiveRoomSignaling({ httpServer, sqliteDb = null } = {}) {
  if (!httpServer) return null;

  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
  const rooms = new Map(); // roomId -> Map<peerId, peerEntry>
  const roomStrokes = new Map(); // roomId -> Array<stroke>
  const roomPolls = new Map(); // roomId -> { id, question, launchedBy, options: Array<{ id, label, voterIds }> }
  const WHITEBOARD_TTL_MS = 24 * 3600 * 1000;

  const ensureWhiteboardTable = () => {
    if (!sqliteDb) return;
    try {
      sqliteDb.exec(`
        CREATE TABLE IF NOT EXISTS local_school_live_whiteboards (
          room_id TEXT PRIMARY KEY,
          tenant_id TEXT DEFAULT 'tenant-root-platform',
          strokes_json TEXT NOT NULL DEFAULT '[]',
          items_count INTEGER DEFAULT 0,
          updated_by TEXT DEFAULT '',
          expires_at TEXT NOT NULL,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
    } catch {}
  };
  ensureWhiteboardTable();

  const loadRoomStrokes = (roomId, tenantId) => {
    if (roomStrokes.has(roomId)) {
      return roomStrokes.get(roomId) || [];
    }
    if (!sqliteDb) return [];
    try {
      const nowIso = new Date().toISOString();
      const row = sqliteDb
        .prepare('SELECT strokes_json, expires_at FROM local_school_live_whiteboards WHERE room_id = ? AND tenant_id = ?')
        .get(roomId, tenantId);
      if (!row) return [];
      if (row.expires_at && row.expires_at <= nowIso) {
        sqliteDb.prepare('DELETE FROM local_school_live_whiteboards WHERE room_id = ?').run(roomId);
        return [];
      }
      const parsed = JSON.parse(String(row.strokes_json || '[]'));
      const list = Array.isArray(parsed) ? parsed : [];
      roomStrokes.set(roomId, list);
      return list;
    } catch {
      return [];
    }
  };

  const persistRoomStrokes = (roomId, tenantId, strokes, updatedBy = '') => {
    if (!sqliteDb) return;
    try {
      const list = Array.isArray(strokes) ? strokes : [];
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + WHITEBOARD_TTL_MS).toISOString();
      sqliteDb.prepare(`
        INSERT INTO local_school_live_whiteboards (room_id, tenant_id, strokes_json, items_count, updated_by, expires_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(room_id) DO UPDATE SET
          strokes_json = excluded.strokes_json,
          items_count = excluded.items_count,
          updated_by = excluded.updated_by,
          expires_at = excluded.expires_at,
          updated_at = excluded.updated_at
      `).run(roomId, tenantId, JSON.stringify(list), list.length, String(updatedBy || '').slice(0, 120), expiresAt, nowIso);
    } catch {}
  };

  const sendSafe = (ws, payload) => {
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {}
  };

  const getRoomMap = (roomId) => {
    if (!rooms.has(roomId)) rooms.set(roomId, new Map());
    return rooms.get(roomId);
  };

  const toPublicPeer = (peer) => ({
    peerId: peer.peerId,
    userId: peer.userId,
    userName: peer.userName,
    role: peer.role,
    canPublish: peer.canPublish,
    canPublishAudio: peer.canPublishAudio,
    handRaised: peer.handRaised,
    audioEnabled: peer.audioEnabled,
    videoEnabled: peer.videoEnabled,
    screenSharing: peer.screenSharing,
    isMutedByHost: peer.isMutedByHost,
    joinedAt: peer.joinedAt
  });

  const getVisibleRoster = (roomId) => {
    const rMap = rooms.get(roomId);
    if (!rMap) return [];
    const list = [];
    for (const peer of rMap.values()) {
      if (!peer.isStealthObserver) {
        list.push(toPublicPeer(peer));
      }
    }
    return list;
  };

  const broadcastRoom = (roomId, payload, { excludePeerId = '', includeStealth = true } = {}) => {
    const rMap = rooms.get(roomId);
    if (!rMap) return;
    for (const peer of rMap.values()) {
      if (excludePeerId && peer.peerId === excludePeerId) continue;
      if (!includeStealth && peer.isStealthObserver) continue;
      sendSafe(peer.ws, payload);
    }
  };

  const authenticatePeer = (ws, token) => {
    const check = verifyLiveRoomToken(token);
    if (!check.valid) {
      sendSafe(ws, { type: 'error', error: check.error, message: 'Invalid or expired room join token.' });
      try { ws.close(4001, check.error); } catch {}
      return null;
    }

    const c = check.claims;
    const roomId = String(c.roomId);
    const rMap = getRoomMap(roomId);
    const peerId = `${c.userId}-${crypto.randomBytes(3).toString('hex')}`;
    const isStealthObserver = Boolean(c.isStealthObserver);

    const peer = {
      peerId,
      ws,
      roomId,
      tenantId: String(c.tenantId || 'tenant-root-platform'),
      userId: String(c.userId),
      userName: String(c.userName || c.role || 'Participant').slice(0, 120),
      role: String(c.role || 'student').toLowerCase(),
      isStealthObserver,
      canPublish: !isStealthObserver && Boolean(c.canPublish),
      canPublishAudio: !isStealthObserver && Boolean(c.canPublishAudio ?? c.canPublish),
      handRaised: false,
      audioEnabled: false,
      videoEnabled: !isStealthObserver && Boolean(c.canPublish),
      screenSharing: false,
      isMutedByHost: false,
      joinedAt: new Date().toISOString()
    };

    rMap.set(peerId, peer);

    // Load recent chat history from SQLite if available
    let chatHistory = [];
    if (sqliteDb) {
      try {
        chatHistory = sqliteDb
          .prepare('SELECT id, sender_id AS senderId, sender_name AS senderName, sender_role AS senderRole, message, is_pinned AS isPinned, created_at AS createdAt FROM local_school_live_chat_logs WHERE room_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 60')
          .all(roomId, peer.tenantId)
          .reverse();
      } catch {}
    }

    const strokes = loadRoomStrokes(roomId, peer.tenantId);
    const activePoll = roomPolls.get(roomId) || null;

    sendSafe(ws, {
      type: 'room:state',
      selfPeerId: peerId,
      roomId,
      isStealthObserver,
      canPublish: peer.canPublish,
      canPublishAudio: peer.canPublishAudio,
      roster: getVisibleRoster(roomId),
      chatHistory,
      whiteboardStrokes: strokes,
      activePoll
    });

    // Notify room peers ONLY if this peer is NOT a stealth observer
    if (!isStealthObserver) {
      broadcastRoom(
        roomId,
        { type: 'peer:joined', peer: toPublicPeer(peer) },
        { excludePeerId: peerId, includeStealth: true }
      );
    }

    return peer;
  };

  wss.on('connection', (ws, req) => {
    let activePeer = null;
    try {
      const url = new URL(req.url || '/ws/live-room', 'http://localhost');
      const queryToken = url.searchParams.get('token');
      if (queryToken) {
        activePeer = authenticatePeer(ws, queryToken);
      }
    } catch {}

    ws.on('message', (rawBuf) => {
      let msg;
      try {
        msg = JSON.parse(String(rawBuf || ''));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const type = String(msg.type || '').trim();
      if (!activePeer) {
        if (type === 'join' && msg.token) {
          activePeer = authenticatePeer(ws, msg.token);
        } else {
          sendSafe(ws, { type: 'error', error: 'AUTH_REQUIRED', message: 'Authenticate with join token first.' });
        }
        return;
      }

      const roomId = activePeer.roomId;
      const rMap = rooms.get(roomId);
      if (!rMap) return;

      if (type === 'ping') {
        sendSafe(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'signal:offer' || type === 'signal:answer' || type === 'signal:ice') {
        const targetPeerId = String(msg.targetPeerId || '').trim();
        const targetPeer = rMap.get(targetPeerId);
        if (!targetPeer) return;
        sendSafe(targetPeer.ws, {
          type,
          fromPeerId: activePeer.peerId,
          fromUserName: activePeer.isStealthObserver ? '' : activePeer.userName,
          fromRole: activePeer.isStealthObserver ? '' : activePeer.role,
          sdp: msg.sdp || null,
          candidate: msg.candidate || null
        });
        return;
      }

      if (type === 'media:state') {
        if (activePeer.isStealthObserver) return;
        if (typeof msg.audioEnabled === 'boolean') {
          if (msg.audioEnabled && activePeer.isMutedByHost) {
            activePeer.audioEnabled = false;
            sendSafe(ws, { type: 'peer:force_muted', by: 'Host' });
          } else {
            activePeer.audioEnabled = msg.audioEnabled && activePeer.canPublishAudio;
          }
        }
        if (typeof msg.videoEnabled === 'boolean') activePeer.videoEnabled = msg.videoEnabled && activePeer.canPublish;
        if (typeof msg.screenSharing === 'boolean') activePeer.screenSharing = msg.screenSharing && activePeer.canPublish;
        broadcastRoom(roomId, { type: 'peer:updated', peer: toPublicPeer(activePeer) }, { excludePeerId: '' });
        return;
      }

      if (type === 'hand:raise') {
        if (activePeer.isStealthObserver) return;
        activePeer.handRaised = Boolean(msg.raised);
        broadcastRoom(roomId, { type: 'peer:updated', peer: toPublicPeer(activePeer) }, { excludePeerId: '' });
        return;
      }

      if (type === 'chat:send') {
        if (activePeer.isStealthObserver) {
          sendSafe(ws, { type: 'error', error: 'STEALTH_READONLY', message: 'Silent Observers cannot send chat messages.' });
          return;
        }
        const text = String(msg.message || '').trim().slice(0, 600);
        if (!text) return;
        const chatId = String(msg.id || `CHT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 80);
        const createdAt = new Date().toISOString();
        if (sqliteDb) {
          try {
            sqliteDb.prepare(`
              INSERT OR IGNORE INTO local_school_live_chat_logs (id, room_id, tenant_id, sender_id, sender_name, sender_role, message, is_pinned, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
            `).run(chatId, roomId, activePeer.tenantId, activePeer.userId, activePeer.userName, activePeer.role, text, createdAt);
          } catch {}
        }
        broadcastRoom(roomId, {
          type: 'chat:message',
          chat: {
            id: chatId,
            senderId: activePeer.userId,
            senderName: activePeer.userName,
            senderRole: activePeer.role,
            message: text,
            isPinned: false,
            createdAt
          }
        });
        return;
      }

      const isModerator = ['owner', 'super_admin', 'client_admin', 'admin', 'principal', 'teacher'].includes(activePeer.role) && !activePeer.isStealthObserver;

      if (type === 'wb:stroke') {
        if (!isModerator) return;
        const stroke = msg.stroke;
        if (!stroke || typeof stroke !== 'object') return;
        const list = [...loadRoomStrokes(roomId, activePeer.tenantId)];
        if (stroke.id && list.some((item) => item && item.id === stroke.id)) {
          return;
        }
        list.push(stroke);
        if (list.length > 1500) list.splice(0, list.length - 1500);
        roomStrokes.set(roomId, list);
        persistRoomStrokes(roomId, activePeer.tenantId, list, activePeer.userName);
        broadcastRoom(roomId, { type: 'wb:stroke', stroke }, { excludePeerId: activePeer.peerId });
        return;
      }

      if (type === 'wb:undo') {
        if (!isModerator) return;
        const list = [...loadRoomStrokes(roomId, activePeer.tenantId)];
        let removedId = String(msg.removedId || '').trim();
        if (removedId) {
          const idx = list.findIndex((item) => item && item.id === removedId);
          if (idx >= 0) {
            list.splice(idx, 1);
          } else if (list.length > 0) {
            const popped = list.pop();
            removedId = popped?.id || '';
          }
        } else if (list.length > 0) {
          const popped = list.pop();
          removedId = popped?.id || '';
        }
        roomStrokes.set(roomId, list);
        persistRoomStrokes(roomId, activePeer.tenantId, list, activePeer.userName);
        broadcastRoom(roomId, { type: 'wb:undo', removedId }, { excludePeerId: activePeer.peerId });
        return;
      }

      if (type === 'wb:clear') {
        if (!isModerator) return;
        roomStrokes.set(roomId, []);
        persistRoomStrokes(roomId, activePeer.tenantId, [], activePeer.userName);
        broadcastRoom(roomId, { type: 'wb:clear' }, { excludePeerId: activePeer.peerId });
        return;
      }

      if (type === 'poll:launch') {
        if (!isModerator) return;
        const question = String(msg.question || '').trim().slice(0, 240);
        const rawOptions = Array.isArray(msg.options) ? msg.options.slice(0, 6) : [];
        const options = rawOptions
          .map((label, idx) => ({
            id: `opt-${idx + 1}`,
            label: String(label || '').trim().slice(0, 80),
            voterIds: []
          }))
          .filter((o) => o.label);
        if (!question || options.length < 2) return;
        const poll = {
          id: `POLL-${Date.now()}`,
          question,
          launchedBy: activePeer.userName,
          options
        };
        roomPolls.set(roomId, poll);
        broadcastRoom(roomId, { type: 'poll:updated', poll });
        return;
      }

      if (type === 'poll:vote') {
        if (activePeer.isStealthObserver) return;
        const poll = roomPolls.get(roomId);
        const optId = String(msg.optionId || '').trim();
        if (!poll || !optId) return;
        const voterKey = String(activePeer.userId || activePeer.peerId);
        for (const opt of poll.options) {
          opt.voterIds = opt.voterIds.filter((v) => v !== voterKey);
          if (opt.id === optId) {
            opt.voterIds.push(voterKey);
          }
        }
        broadcastRoom(roomId, { type: 'poll:updated', poll });
        return;
      }

      if (type === 'poll:close') {
        if (!isModerator) return;
        roomPolls.delete(roomId);
        broadcastRoom(roomId, { type: 'poll:updated', poll: null });
        return;
      }

      if (type === 'room:policy_sync') {
        if (!isModerator) return;
        broadcastRoom(roomId, {
          type: 'room:policy_sync',
          isLocked: typeof msg.isLocked === 'boolean' ? msg.isLocked : undefined,
          allowChat: typeof msg.allowChat === 'boolean' ? msg.allowChat : undefined,
          by: activePeer.userName
        });
        return;
      }

      if (type === 'host:control') {
        const canControl = ['owner', 'super_admin', 'client_admin', 'admin', 'principal', 'teacher'].includes(activePeer.role);
        if (!canControl) return;
        const action = String(msg.action || '').trim();
        const targetPeerId = String(msg.targetPeerId || '').trim();

        if (action === 'mute_all') {
          for (const p of rMap.values()) {
            if (p.role === 'student') {
              p.audioEnabled = false;
              p.isMutedByHost = true;
            }
          }
          broadcastRoom(roomId, { type: 'room:muted_all', by: activePeer.userName });
          broadcastRoom(roomId, { type: 'room:roster', roster: getVisibleRoster(roomId) });
        } else if (action === 'mute_peer' && targetPeerId) {
          const target = rMap.get(targetPeerId);
          if (target) {
            target.audioEnabled = false;
            target.isMutedByHost = true;
            sendSafe(target.ws, { type: 'peer:force_muted', by: activePeer.userName });
            broadcastRoom(roomId, { type: 'peer:updated', peer: toPublicPeer(target) });
          }
        } else if (action === 'unmute_peer' && targetPeerId) {
          const target = rMap.get(targetPeerId);
          if (target) {
            target.isMutedByHost = false;
            target.canPublishAudio = true;
            sendSafe(target.ws, { type: 'peer:unmuted_by_host', by: activePeer.userName });
            broadcastRoom(roomId, { type: 'peer:updated', peer: toPublicPeer(target) });
          }
        } else if (action === 'unmute_all') {
          for (const p of rMap.values()) {
            if (p.role === 'student') {
              p.isMutedByHost = false;
            }
          }
          broadcastRoom(roomId, { type: 'room:unmuted_all', by: activePeer.userName });
          broadcastRoom(roomId, { type: 'room:roster', roster: getVisibleRoster(roomId) });
        } else if (action === 'kick_peer' && targetPeerId) {
          const target = rMap.get(targetPeerId);
          if (target) {
            sendSafe(target.ws, { type: 'room:kicked', reason: 'Removed by Host/Owner' });
            try { target.ws.close(4003, 'Kicked by moderator'); } catch {}
          }
        } else if (action === 'end_room') {
          const finalStrokes = loadRoomStrokes(roomId, activePeer.tenantId);
          if (finalStrokes.length > 0) {
            persistRoomStrokes(roomId, activePeer.tenantId, finalStrokes, activePeer.userName);
          }
          broadcastRoom(roomId, { type: 'room:ended', by: activePeer.userName });
          for (const p of rMap.values()) {
            try { p.ws.close(1000, 'Room ended by host'); } catch {}
          }
          rooms.delete(roomId);
          roomStrokes.delete(roomId);
          roomPolls.delete(roomId);
        }
      }
    });

    ws.on('close', () => {
      if (!activePeer) return;
      const roomId = activePeer.roomId;
      const rMap = rooms.get(roomId);
      if (rMap) {
        rMap.delete(activePeer.peerId);
        if (!activePeer.isStealthObserver) {
          broadcastRoom(roomId, { type: 'peer:left', peerId: activePeer.peerId }, { excludePeerId: '' });
        }
        if (rMap.size === 0) {
          rooms.delete(roomId);
        }
      }
      if (sqliteDb && activePeer.userId) {
        try {
          sqliteDb.prepare(
            'UPDATE local_school_live_participants SET left_at = ? WHERE room_id = ? AND tenant_id = ? AND user_id = ? AND left_at = \'\''
          ).run(new Date().toISOString(), roomId, activePeer.tenantId, activePeer.userId);
        } catch {}
      }
    });
  });

  const handleUpgrade = (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== '/ws/live-room') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      try { socket.destroy(); } catch {}
    }
  };

  httpServer.on('upgrade', handleUpgrade);

  return {
    wss,
    rooms,
    close: () => {
      httpServer.off('upgrade', handleUpgrade);
      for (const client of wss.clients) {
        try { client.close(1001, 'Server shutting down'); } catch {}
      }
      try { wss.close(); } catch {}
    }
  };
}
