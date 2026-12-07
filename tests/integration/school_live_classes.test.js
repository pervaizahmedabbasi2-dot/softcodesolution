import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import WebSocket from 'ws';
import { createApp } from '../../server.js';
import { createTenantScopedFetch } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;
const fetch = createTenantScopedFetch(() => runtime);

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-live-int-'));
  sqliteDbPath = path.join(tempDir, 'test_live_classes.db');

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    rateLimitMaxPerMin: 2000,
    quiet: true
  });

  await new Promise((resolve) => {
    server = http.createServer(runtime.app);
    runtime.attachLiveSignaling(server);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (runtime?.close) {
    runtime.close();
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('School Live Classes: Timetable sync, Filhal Access delegation & expiry, class scope, stealth observe, substitute, attendance commit & recordings', async () => {
  const tid = 'tenant-live-classes-test';
  const today = new Date().toISOString().slice(0, 10);

  // 1. Default policy fetch + Owner updates to full_remote
  const policyRes = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'owner' }
  });
  assert.equal(policyRes.status, 200);
  const policyJson = await policyRes.json();
  assert.equal(policyJson.ok, true);
  assert.equal(policyJson.policy.campusOperatingMode, 'hybrid');
  assert.equal(policyJson.policy.allowOwnerStealthObserve, true);
  assert.equal(policyJson.policy.allowPrincipalStealthObserve, false);

  const nonOwnerPolicyUpdate = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'principal' },
    body: JSON.stringify({ campusOperatingMode: 'full_remote' })
  });
  assert.equal(nonOwnerPolicyUpdate.status, 403);

  const ownerPolicyUpdate = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({ campusOperatingMode: 'full_remote', teacherLateAlertMinutes: 4 })
  });
  assert.equal(ownerPolicyUpdate.status, 200);
  const updatedPolicy = await ownerPolicyUpdate.json();
  assert.equal(updatedPolicy.policy.campusOperatingMode, 'full_remote');
  assert.equal(updatedPolicy.policy.teacherLateAlertMinutes, 4);

  // 2. Sync timetable -> auto-creates scheduled classrooms cleanly (idempotent)
  const syncRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/sync-timetable`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
    body: JSON.stringify({
      scheduledDate: today,
      timetables: [
        { id: 'TT-PHY-10A', period: 'Period 1', time: '08:00 AM - 08:45 AM', grade: 'Class 10', section: 'A', subject: 'Physics', teacherId: 'TCH-01', teacher: 'Prof. Rehan Alvi' },
        { id: 'TT-MTH-08B', period: 'Period 2', time: '09:00 AM - 09:45 AM', grade: 'Class 8', section: 'B', subject: 'Mathematics', teacherId: 'TCH-02', teacher: 'Ms. Ayesha Khan' }
      ]
    })
  });
  assert.equal(syncRes.status, 201);
  const syncJson = await syncRes.json();
  assert.equal(syncJson.createdCount, 2);
  const physicsRoom = syncJson.rooms.find((r) => r.subject === 'Physics');
  assert.ok(physicsRoom?.id);

  // 3. Dynamic Owner Delegation ("Filhal Access"): Lock teachers globally -> Teacher blocked -> Filhal grant for TCH-01 -> Expired grant blocked -> Kill switch
  const disableTeachersRes = await fetch(`${baseUrl}/api/school/live-classes/access-control`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({
      roleAccess: {
        teacher: { enabled: false, canGoLiveTimetable: false, canScheduleExtraClass: false }
      }
    })
  });
  assert.equal(disableTeachersRes.status, 200);

  const blockedTeacherCreate = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-01', 'x-user-name': 'Prof. Rehan Alvi' },
    body: JSON.stringify({ title: 'Extra Optics Revision', roomType: 'extra_class', targetGrade: 'Class 10', subject: 'Physics' })
  });
  assert.equal(blockedTeacherCreate.status, 403);

  // Grant Filhal temporary access only to TCH-01 valid for 2 hours
  const futureExpiry = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  const filhalGrantRes = await fetch(`${baseUrl}/api/school/live-classes/access-control`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({
      userOverride: {
        userId: 'TCH-01',
        userName: 'Prof. Rehan Alvi',
        role: 'teacher',
        enabled: true,
        preset: 'filhal_full',
        expiresAt: futureExpiry,
        permissions: {
          enabled: true,
          canGoLiveTimetable: true,
          canScheduleExtraClass: true,
          canHostParentPtm: false,
          canRecordLecture: true,
          canCommitVirtualAttendance: true
        }
      }
    })
  });
  assert.equal(filhalGrantRes.status, 200);

  // TCH-01 can now start timetable class and create extra_class, while TCH-02 stays locked
  const teacherStartRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-01', 'x-user-name': 'Prof. Rehan Alvi' }
  });
  assert.equal(teacherStartRes.status, 200);
  assert.equal((await teacherStartRes.json()).room.status, 'live');

  const tch2BlockedRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-02', 'x-user-name': 'Ms. Ayesha Khan' },
    body: JSON.stringify({ title: 'Math Drill', roomType: 'extra_class', targetGrade: 'Class 8' })
  });
  assert.equal(tch2BlockedRes.status, 403);

  // Expired Filhal grant for TCH-03 should return LIVE_ACCESS_EXPIRED on /rooms GET and 403 on POST
  const pastExpiry = new Date(Date.now() - 60 * 1000).toISOString();
  await fetch(`${baseUrl}/api/school/live-classes/access-control`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
    body: JSON.stringify({
      userOverride: {
        userId: 'TCH-03',
        userName: 'Sir Bilal',
        role: 'teacher',
        enabled: true,
        expiresAt: pastExpiry,
        permissions: { enabled: true, canGoLiveTimetable: true }
      }
    })
  });
  const expiredTeacherRooms = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-03', 'x-user-name': 'Sir Bilal' }
  });
  assert.equal(expiredTeacherRooms.status, 403);
  assert.equal((await expiredTeacherRooms.json()).error, 'LIVE_ACCESS_EXPIRED');

  // 4. Student class scope & silent observe enforcement
  const grade10StudentJoin = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/join-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tid,
      'x-user-role': 'student',
      'x-user-id': 'STU-1001',
      'x-user-name': 'Zayan Ahmed',
      'x-student-grade': 'Class 10'
    },
    body: JSON.stringify({ grade: 'Class 10' })
  });
  assert.equal(grade10StudentJoin.status, 200);
  const stuJoinJson = await grade10StudentJoin.json();
  assert.ok(stuJoinJson.joinToken);
  assert.equal(stuJoinJson.isStealthObserver, false);

  const grade8StudentJoin = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/join-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tid,
      'x-user-role': 'student',
      'x-user-id': 'STU-8001',
      'x-user-name': 'Hamza Ali',
      'x-student-grade': 'Class 8'
    },
    body: JSON.stringify({ grade: 'Class 8' })
  });
  assert.equal(grade8StudentJoin.status, 403);
  assert.equal((await grade8StudentJoin.json()).error, 'CLASS_SCOPE_FORBIDDEN');

  const studentStealthAttempt = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/join-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tid,
      'x-user-role': 'student',
      'x-user-id': 'STU-1001',
      'x-user-name': 'Zayan Ahmed',
      'x-student-grade': 'Class 10'
    },
    body: JSON.stringify({ observeMode: 'silent' })
  });
  assert.equal(studentStealthAttempt.status, 403);
  assert.equal((await studentStealthAttempt.json()).error, 'STEALTH_OBSERVE_FORBIDDEN');

  // Parent gets read-only childClassStatuses for ward's grade, but cannot join scheduled_class directly
  const parentRoomsRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    headers: {
      'x-tenant-id': tid,
      'x-user-role': 'parent',
      'x-user-id': 'PAR-1001',
      'x-student-grade': 'Class 10',
      'x-child-id': 'STU-1001',
      'x-child-name': 'Zayan Ahmed'
    }
  });
  assert.equal(parentRoomsRes.status, 200);
  const parentRoomsJson = await parentRoomsRes.json();
  assert.ok(Array.isArray(parentRoomsJson.childClassStatuses));
  const wardStatus = parentRoomsJson.childClassStatuses.find((s) => s.roomId === physicsRoom.id);
  assert.ok(wardStatus);
  assert.equal(wardStatus.childJoined, true);

  const parentClassJoinForbidden = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/join-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'parent', 'x-user-id': 'PAR-1001' },
    body: JSON.stringify({})
  });
  assert.equal(parentClassJoinForbidden.status, 403);
  assert.equal((await parentClassJoinForbidden.json()).error, 'PARENT_ROOM_FORBIDDEN');

  // 5. Owner Silent Observe succeeds cleanly; Principal blocked until Owner explicitly enables allowPrincipalStealthObserve + canSilentObserve
  const ownerStealthRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/join-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({ observeMode: 'silent' })
  });
  assert.equal(ownerStealthRes.status, 200);
  const ownerStealth = await ownerStealthRes.json();
  assert.equal(ownerStealth.isStealthObserver, true);
  assert.equal(ownerStealth.canPublish, false);

  const principalStealthBlocked = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/join-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'principal', 'x-user-id': 'PRN-01', 'x-user-name': 'Dr. Tariq' },
    body: JSON.stringify({ observeMode: 'silent' })
  });
  assert.equal(principalStealthBlocked.status, 403);

  // 6. Teacher cannot moderate another teacher's room
  const ownerMeetingRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({ title: 'Principals Council', roomType: 'owner_meeting', targetRole: 'principal', startImmediately: true })
  });
  assert.equal(ownerMeetingRes.status, 201);
  const ownerMeeting = (await ownerMeetingRes.json()).room;

  const teacherControlOtherRoom = await fetch(`${baseUrl}/api/school/live-classes/rooms/${ownerMeeting.id}/controls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-01', 'x-user-name': 'Prof. Rehan Alvi' },
    body: JSON.stringify({ action: 'end_room' })
  });
  assert.equal(teacherControlOtherRoom.status, 403);

  // 7. Substitute assignment, attendance commit, recording creation & Principal/Owner approval, and Kill-Switch
  const subRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/substitute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'principal', 'x-user-id': 'PRN-01', 'x-user-name': 'Dr. Tariq' },
    body: JSON.stringify({ substituteTeacherId: 'TCH-09', substituteTeacherName: 'Dr. Salman Raza' })
  });
  assert.equal(subRes.status, 200);
  assert.equal((await subRes.json()).room.hostName, 'Dr. Salman Raza');

  const attCommitRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/attendance-commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-01', 'x-user-name': 'Prof. Rehan Alvi' }
  });
  assert.equal(attCommitRes.status, 200);
  const attCommit = await attCommitRes.json();
  assert.equal(attCommit.committedCount, 1);

  const recCreateRes = await fetch(`${baseUrl}/api/school/live-classes/recordings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-01', 'x-user-name': 'Prof. Rehan Alvi' },
    body: JSON.stringify({ roomId: physicsRoom.id, title: 'Class 10 Physics Lecture 1', grade: 'Class 10', subject: 'Physics', durationSeconds: 2400, fileUrl: 'https://vault.softcodesolution.pk/lec-1.mp4' })
  });
  assert.equal(recCreateRes.status, 201);
  const recCreated = (await recCreateRes.json()).recording;
  assert.equal(recCreated.approvalStatus, 'pending');

  // Student sees 0 recordings before approval, 1 after Owner approval
  const stuRecBefore = await fetch(`${baseUrl}/api/school/live-classes/recordings`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'student' }
  });
  assert.equal((await stuRecBefore.json()).recordings.length, 0);

  const recApproveRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${recCreated.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({ approvalStatus: 'approved' })
  });
  assert.equal(recApproveRes.status, 200);

  const stuRecAfter = await fetch(`${baseUrl}/api/school/live-classes/recordings`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'student' }
  });
  assert.equal((await stuRecAfter.json()).recordings.length, 1);

  // Room controls + end_room
  const lockRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/controls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
    body: JSON.stringify({ action: 'lock' })
  });
  assert.equal((await lockRes.json()).room.isLocked, true);

  const endRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${physicsRoom.id}/controls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
    body: JSON.stringify({ action: 'end_room' })
  });
  assert.equal((await endRes.json()).room.status, 'ended');

  // Emergency Kill Switch revokes all delegated access + clears Filhal overrides
  const killRes = await fetch(`${baseUrl}/api/school/live-classes/access-control`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({ revokeAllDelegated: true })
  });
  assert.equal(killRes.status, 200);
  const killJson = await killRes.json();
  assert.equal(killJson.revokedAll, true);
  assert.equal(killJson.policy.roleAccess.principal.enabled, false);
  assert.equal(killJson.policy.roleAccess.teacher.enabled, false);
  assert.deepEqual(killJson.policy.operatorOverrides, {});

  const tch1AfterKill = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-01', 'x-user-name': 'Prof. Rehan Alvi' }
  });
  assert.equal(tch1AfterKill.status, 403);
});

test('School Live Room WebSocket (/ws/live-room): Token auth, hidden Stealth Observer, SDP relay, whiteboard strokes & chat persistence', async () => {
  const tid = 'tenant-live-ws-test';
  const wsBase = baseUrl.replace(/^http/, 'ws');

  // Create live Owner Meeting & mint tokens
  const createRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-WS-1', 'x-user-name': 'Sir Farhan' },
    body: JSON.stringify({ title: 'Grade 10 Math Live', roomType: 'scheduled_class', targetGrade: 'Class 10', startImmediately: true })
  });
  assert.equal(createRes.status, 201);
  const room = (await createRes.json()).room;

  const teacherJoin = await (await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/join-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-WS-1', 'x-user-name': 'Sir Farhan' },
    body: JSON.stringify({})
  })).json();

  const studentJoin = await (await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/join-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'student', 'x-user-id': 'STU-WS-1', 'x-user-name': 'Zoya Ali', 'x-student-grade': 'Class 10' },
    body: JSON.stringify({ grade: 'Class 10' })
  })).json();

  const ownerStealthJoin = await (await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/join-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-id': 'OWN-WS-1', 'x-user-name': 'Malik Sahib' },
    body: JSON.stringify({ observeMode: 'silent' })
  })).json();

  // 1. Invalid token rejected with 4001
  const badWsCloseCode = await new Promise((resolve) => {
    const ws = new WebSocket(`${wsBase}/ws/live-room?token=bad.jwt.token`);
    ws.on('close', (code) => resolve(code));
  });
  assert.equal(badWsCloseCode, 4001);

  const connectAndWait = (token) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsBase}/ws/live-room?token=${encodeURIComponent(token)}`);
      const inbox = [];
      ws.on('message', (buf) => {
        const msg = JSON.parse(String(buf));
        inbox.push(msg);
        if (msg.type === 'room:state') resolve({ ws, state: msg, inbox });
      });
      ws.on('error', reject);
    });

  const teacherClient = await connectAndWait(teacherJoin.joinToken);
  const studentClient = await connectAndWait(studentJoin.joinToken);
  const stealthClient = await connectAndWait(ownerStealthJoin.joinToken);

  await new Promise((r) => setTimeout(r, 80));

  // Verify student NEVER saw peer:joined for stealth observer
  const joinedForStealth = studentClient.inbox.filter((m) => m.type === 'peer:joined' && m.peer?.role === 'owner');
  assert.equal(joinedForStealth.length, 0);
  assert.equal(stealthClient.state.isStealthObserver, true);
  assert.equal(stealthClient.state.roster.length, 2);

  // 2. Teacher sends whiteboard stroke + keyboard text block + wb:undo + chat -> Student & Stealth receive; Stealth cannot send chat
  teacherClient.ws.send(JSON.stringify({
    type: 'wb:stroke',
    stroke: { id: 'STRK-1', kind: 'stroke', points: [[10, 10], [40, 50]], color: '#111827', width: 3 }
  }));
  teacherClient.ws.send(JSON.stringify({
    type: 'wb:stroke',
    stroke: { id: 'WBT-1', kind: 'text', points: [[44, 80]], color: '#0f172a', width: 2, text: 'E = mc^2', x: 44, y: 80, fontSize: 24, maxWidth: 872, lineHeight: 34 }
  }));
  teacherClient.ws.send(JSON.stringify({
    type: 'wb:undo',
    removedId: 'WBT-1'
  }));
  teacherClient.ws.send(JSON.stringify({
    type: 'chat:send',
    id: 'CHAT-WS-1',
    message: 'Welcome to Calculus Lesson 1'
  }));
  stealthClient.ws.send(JSON.stringify({
    type: 'chat:send',
    message: 'Should be blocked'
  }));

  await new Promise((r) => setTimeout(r, 100));

  assert.ok(studentClient.inbox.some((m) => m.type === 'wb:stroke' && m.stroke?.id === 'STRK-1'));
  assert.ok(studentClient.inbox.some((m) => m.type === 'wb:stroke' && m.stroke?.kind === 'text' && m.stroke?.text === 'E = mc^2'));
  assert.ok(studentClient.inbox.some((m) => m.type === 'wb:undo' && m.removedId === 'WBT-1'));
  assert.ok(studentClient.inbox.some((m) => m.type === 'chat:message' && m.chat?.message === 'Welcome to Calculus Lesson 1'));
  assert.ok(stealthClient.inbox.some((m) => m.type === 'error' && m.error === 'STEALTH_READONLY'));

  teacherClient.ws.close();
  studentClient.ws.close();
  stealthClient.ws.close();
});

test('School Live Stream-Download (/api/school/live-classes/stream-download): SSRF protection & recording access guard', async () => {
  const tid = 'tenant-stream-sec-test';

  // 1. Missing/invalid URL -> 400
  const missingRes = await fetch(`${baseUrl}/api/school/live-classes/stream-download`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'owner' }
  });
  assert.equal(missingRes.status, 400);

  // 2. SSRF Targets (loopback, metadata, private RFC1918, local scheme) -> 403
  const blockedTargets = [
    'http://127.0.0.1:3000/api/health',
    'http://localhost/secret',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal.mp4',
    'http://192.168.1.10/router.bin',
    'http://172.16.0.4/internal',
    'file:///etc/passwd'
  ];
  for (const target of blockedTargets) {
    const res = await fetch(`${baseUrl}/api/school/live-classes/stream-download?url=${encodeURIComponent(target)}`, {
      headers: { 'x-tenant-id': tid, 'x-user-role': 'owner' }
    });
    assert.equal(res.status, 403, `Expected 403 SSRF block for ${target}`);
  }

  // 3. Student blocked from streaming unapproved recording via recordingId
  const recCreate = await fetch(`${baseUrl}/api/school/live-classes/recordings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-STR-1', 'x-user-name': 'Sir Imran' },
    body: JSON.stringify({ title: 'Pending Math Lecture', grade: 'Class 10', subject: 'Math', durationSeconds: 900, fileUrl: 'https://cdn.example.com/lec.mp4' })
  });
  assert.equal(recCreate.status, 201);
  const recId = (await recCreate.json()).recording.id;

  const stuUnapproved = await fetch(`${baseUrl}/api/school/live-classes/stream-download?recordingId=${encodeURIComponent(recId)}`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'student' }
  });
  assert.equal(stuUnapproved.status, 403);
  assert.equal((await stuUnapproved.json()).error, 'RECORDING_NOT_APPROVED');
});

test('School Live Media Transport: TURN server config, credential masking & LiveKit SFU JWT minting', async () => {
  const tid = 'tenant-media-scale-test';
  const prevLkUrl = process.env.LIVEKIT_URL;
  const prevLkKey = process.env.LIVEKIT_API_KEY;
  const prevLkSecret = process.env.LIVEKIT_API_SECRET;
  const prevMediaProv = process.env.LIVE_MEDIA_PROVIDER;

  process.env.LIVEKIT_URL = 'wss://livekit.school.example.pk';
  process.env.LIVEKIT_API_KEY = 'devlk_key_123';
  process.env.LIVEKIT_API_SECRET = 'devlk_secret_key_for_hmac_hs256_verification';

  try {
    // 1. Owner configures TURN + LiveKit SFU mode
    const putPolicy = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
      body: JSON.stringify({
        mediaTransport: {
          preferredProvider: 'livekit',
          sfuAutoThreshold: 15,
          iceTransportPolicy: 'relay',
          turnUrls: 'turn:relay.school.pk:3478?transport=udp,turns:relay.school.pk:5349?transport=tcp',
          turnUsername: 'schoolturn',
          turnCredential: 'SuperSecretTurnPass99'
        }
      })
    });
    assert.equal(putPolicy.status, 200);
    const putJson = await putPolicy.json();
    assert.equal(putJson.policy.mediaTransport.turnConfigured, true);
    assert.equal(putJson.policy.mediaTransport.livekitConfigured, true);
    assert.equal(putJson.policy.mediaTransport.turnCredential, '');
    assert.equal(putJson.policy.mediaTransport.hasTurnCredential, true);

    // 2. Subsequent GET /policy keeps credential masked while reporting hasTurnCredential = true
    const getPolicy = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
      headers: { 'x-tenant-id': tid, 'x-user-role': 'owner' }
    });
    assert.equal(getPolicy.status, 200);
    const getPolicyJson = await getPolicy.json();
    assert.equal(getPolicyJson.policy.mediaTransport.turnCredential, '');
    assert.equal(getPolicyJson.policy.mediaTransport.hasTurnCredential, true);
    assert.equal(getPolicyJson.policy.mediaTransport.preferredProvider, 'livekit');
    assert.equal(getPolicyJson.policy.mediaTransport.iceTransportPolicy, 'relay');

    // Updating another field without sending turnCredential must preserve existing TURN secret
    const keepCredUpdate = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
      body: JSON.stringify({ teacherLateAlertMinutes: 6 })
    });
    assert.equal(keepCredUpdate.status, 200);
    assert.equal((await keepCredUpdate.json()).policy.mediaTransport.hasTurnCredential, true);

    // 3. Create live room and inspect minted LiveKit SFU JWT + TURN ICE servers
    const createRoom = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-SFU-1', 'x-user-name': 'Sir Kamran' },
      body: JSON.stringify({ title: 'Large Chemistry Assembly', roomType: 'scheduled_class', targetGrade: 'Class 10', startImmediately: true })
    });
    assert.equal(createRoom.status, 201);
    const room = (await createRoom.json()).room;

    const teacherJoinRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/join-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-SFU-1', 'x-user-name': 'Sir Kamran' },
      body: JSON.stringify({})
    });
    assert.equal(teacherJoinRes.status, 200);
    const teacherJoin = await teacherJoinRes.json();
    assert.equal(teacherJoin.mediaConfig.provider, 'livekit');
    assert.equal(teacherJoin.mediaConfig.livekitConfigured, true);
    assert.equal(teacherJoin.mediaConfig.turnConfigured, true);
    assert.equal(teacherJoin.mediaConfig.iceTransportPolicy, 'relay');
    assert.equal(teacherJoin.mediaConfig.livekitUrl, 'wss://livekit.school.example.pk');
    assert.ok(teacherJoin.mediaConfig.sfuRoomName);
    assert.ok(teacherJoin.livekitToken);

    const turnIce = teacherJoin.mediaConfig.iceServers.find((s) => JSON.stringify(s.urls || '').includes('turn:relay.school.pk'));
    assert.ok(turnIce);
    assert.equal(turnIce.username, 'schoolturn');
    assert.equal(turnIce.credential, 'SuperSecretTurnPass99');

    // Decode LiveKit HS256 JWT payload and verify claims
    const lkParts = teacherJoin.livekitToken.split('.');
    assert.equal(lkParts.length, 3);
    const lkPayload = JSON.parse(Buffer.from(lkParts[1], 'base64url').toString('utf8'));
    assert.equal(lkPayload.iss, 'devlk_key_123');
    assert.equal(lkPayload.video?.roomJoin, true);
    assert.equal(lkPayload.video?.room, teacherJoin.mediaConfig.sfuRoomName);
    assert.equal(lkPayload.video?.canPublish, true);
    assert.equal(lkPayload.video?.hidden, false);

    // Owner Stealth Observer receives hidden=true & canPublish=false in LiveKit SFU JWT
    const stealthJoinRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/join-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-id': 'OWN-SFU-1', 'x-user-name': 'Owner Audit' },
      body: JSON.stringify({ observeMode: 'silent' })
    });
    assert.equal(stealthJoinRes.status, 200);
    const stealthJoin = await stealthJoinRes.json();
    assert.equal(stealthJoin.isStealthObserver, true);
    const stealthPayload = JSON.parse(Buffer.from(stealthJoin.livekitToken.split('.')[1], 'base64url').toString('utf8'));
    assert.equal(stealthPayload.video?.hidden, true);
    assert.equal(stealthPayload.video?.canPublish, false);
    assert.equal(stealthPayload.video?.canPublishData, false);
  } finally {
    if (prevLkUrl === undefined) delete process.env.LIVEKIT_URL; else process.env.LIVEKIT_URL = prevLkUrl;
    if (prevLkKey === undefined) delete process.env.LIVEKIT_API_KEY; else process.env.LIVEKIT_API_KEY = prevLkKey;
    if (prevLkSecret === undefined) delete process.env.LIVEKIT_API_SECRET; else process.env.LIVEKIT_API_SECRET = prevLkSecret;
    if (prevMediaProv === undefined) delete process.env.LIVE_MEDIA_PROVIDER; else process.env.LIVE_MEDIA_PROVIDER = prevMediaProv;
  }
});

test('School Live Recording Upload & Range Streaming: binary upload, approval guard & HTTP 206 Partial Content', async () => {
  const tid = 'tenant-recording-vault-test';
  const sampleVideo = Buffer.from('WEBM-LECTURE-BINARY-PAYLOAD-0123456789ABCDEF-CHUNK-END');
  let uploadedFilePath = '';

  try {
    // 1. Disallowed MIME type rejected with 415
    const badMimeRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=BadMime`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/html', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-REC-1', 'x-user-name': 'Sir Tariq' },
      body: Buffer.from('<html>not-video</html>')
    });
    assert.equal(badMimeRes.status, 415);

    // 2. Empty video body rejected with 400
    const emptyRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=EmptyVideo`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-REC-1', 'x-user-name': 'Sir Tariq' },
      body: Buffer.alloc(0)
    });
    assert.equal(emptyRes.status, 400);

    // 3. Valid Teacher WebM lecture upload stores binary in server vault
    const uploadRes = await fetch(
      `${baseUrl}/api/school/live-classes/recordings/upload?title=${encodeURIComponent('Cross-Device Chemistry Replay')}&grade=${encodeURIComponent('Class 10')}&subject=Chemistry&durationSeconds=180`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'video/webm;codecs=vp8,opus', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-REC-1', 'x-user-name': 'Sir Tariq' },
        body: sampleVideo
      }
    );
    assert.equal(uploadRes.status, 201);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.ok, true);
    const rec = uploadJson.recording;
    assert.equal(rec.storageProvider, 'local_vault');
    assert.equal(rec.approvalStatus, 'pending');
    assert.equal(rec.mimeType, 'video/webm');
    assert.equal(rec.fileSizeBytes, sampleVideo.length);
    assert.ok(rec.playableUrl.startsWith(`/api/school/live-classes/recordings/${rec.id}/media?mt=`));

    uploadedFilePath = path.resolve(process.cwd(), 'backend/school_business/recordings_vault', tid, `${rec.id}.webm`);
    assert.equal(fs.existsSync(uploadedFilePath), true);

    // 4. Student cannot stream pending recording directly OR via signed student token
    const stuDirectDenied = await fetch(`${baseUrl}${rec.fileUrl}`, {
      headers: { 'x-tenant-id': tid, 'x-user-role': 'student' }
    });
    assert.equal(stuDirectDenied.status, 403);
    assert.equal((await stuDirectDenied.json()).error, 'RECORDING_NOT_APPROVED');

    // 5. Owner approves recording -> Student receives signed playableUrl and streams full + 206 Partial Content
    const approveRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${rec.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Malik Sahib' },
      body: JSON.stringify({ approvalStatus: 'approved' })
    });
    assert.equal(approveRes.status, 200);

    const stuListRes = await fetch(`${baseUrl}/api/school/live-classes/recordings`, {
      headers: { 'x-tenant-id': tid, 'x-user-role': 'student' }
    });
    assert.equal(stuListRes.status, 200);
    const stuRec = (await stuListRes.json()).recordings.find((r) => r.id === rec.id);
    assert.ok(stuRec?.playableUrl);

    // Full GET with signed ?mt= token (simulating HTML <video src="..."> with zero custom headers)
    const fullPlayRes = await fetch(`${baseUrl}${stuRec.playableUrl}`);
    assert.equal(fullPlayRes.status, 200);
    assert.equal(fullPlayRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(fullPlayRes.headers.get('content-type'), 'video/webm');
    const fullBuf = Buffer.from(await fullPlayRes.arrayBuffer());
    assert.deepEqual(fullBuf, sampleVideo);

    // Partial HTTP Range request (206 Partial Content for seeking)
    const rangeRes = await fetch(`${baseUrl}${stuRec.playableUrl}`, {
      headers: { Range: 'bytes=0-11' }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-range'), `bytes 0-11/${sampleVideo.length}`);
    const rangeBuf = Buffer.from(await rangeRes.arrayBuffer());
    assert.deepEqual(rangeBuf, sampleVideo.subarray(0, 12));

    // Stream-download proxy also serves local vault file directly with HTTP 206 Range
    const streamDlRes = await fetch(`${baseUrl}/api/school/live-classes/stream-download?recordingId=${encodeURIComponent(rec.id)}`, {
      headers: { 'x-tenant-id': tid, 'x-user-role': 'student', Range: 'bytes=5-15' }
    });
    assert.equal(streamDlRes.status, 206);
    assert.deepEqual(Buffer.from(await streamDlRes.arrayBuffer()), sampleVideo.subarray(5, 16));
  } finally {
    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      fs.unlinkSync(uploadedFilePath);
    }
  }
});

test('School Live Recording Vault Quota, Auto-Eviction, Auto-Expiry & Manual Delete', async () => {
  const tid = 'tenant-recording-quota-test';
  const chunkA = Buffer.alloc(600 * 1024, 0x41); // ~600 KB
  const chunkB = Buffer.alloc(600 * 1024, 0x42); // ~600 KB (together 1.2 MB > 1 MB quota)
  const chunkHuge = Buffer.alloc(1100 * 1024, 0x43); // ~1.1 MB > 1 MB single file quota
  const createdIds = [];

  const cleanupDiskForId = (id) => {
    const p = path.resolve(process.cwd(), 'backend/school_business/recordings_vault', tid, `${id}.webm`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  };

  try {
    // 0. Fresh tenant default policy enforces 1-day (24-hour) video auto-expiry
    const defaultPolicyRes = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
      headers: { 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Owner Quota' }
    });
    assert.equal(defaultPolicyRes.status, 200);
    const defaultPolicy = (await defaultPolicyRes.json()).policy;
    assert.equal(defaultPolicy.recordingVault.retentionDays, 1);

    // 1. Owner configures 1 MB quota, 24h (1-day) retention, autoUpload paused, autoEvict OFF
    const policyPutRes = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Owner Quota' },
      body: JSON.stringify({
        recordingVault: {
          autoUploadToServer: false,
          retentionDays: 1,
          maxStorageQuotaMb: 1,
          autoEvictOldestWhenFull: false
        }
      })
    });
    assert.equal(policyPutRes.status, 200);
    const savedPolicy = (await policyPutRes.json()).policy;
    assert.equal(savedPolicy.recordingVault.autoUploadToServer, false);
    assert.equal(savedPolicy.recordingVault.retentionDays, 1);
    assert.equal(savedPolicy.recordingVault.maxStorageQuotaMb, 1);
    assert.equal(savedPolicy.recordingVault.autoEvictOldestWhenFull, false);

    // 2. Upload single file larger than total quota -> 413 FILE_EXCEEDS_QUOTA
    const tooLargeRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=OversizeLecture`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-Q1', 'x-user-name': 'Teacher A' },
      body: chunkHuge
    });
    assert.equal(tooLargeRes.status, 413);
    assert.equal((await tooLargeRes.json()).error, 'FILE_EXCEEDS_QUOTA');

    // 3. Upload first ~600 KB recording -> succeeds (201) with expiresAt stamped (~24 hours) & storageSummary updated
    const beforeUploadMs = Date.now();
    const up1Res = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=LectureOne`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-Q1', 'x-user-name': 'Teacher A' },
      body: chunkA
    });
    assert.equal(up1Res.status, 201);
    const up1 = await up1Res.json();
    createdIds.push(up1.recording.id);
    assert.ok(up1.recording.expiresAt);
    const expiryDeltaMs = Date.parse(up1.recording.expiresAt) - beforeUploadMs;
    assert.ok(expiryDeltaMs > 23 * 3600000 && expiryDeltaMs <= 25 * 3600000);
    assert.equal(up1.storageSummary.usedBytes, chunkA.length);
    assert.equal(up1.storageSummary.serverFilesCount, 1);
    assert.equal(up1.storageSummary.autoUploadToServer, false);
    assert.equal(up1.storageSummary.retentionDays, 1);

    const file1Path = path.resolve(process.cwd(), 'backend/school_business/recordings_vault', tid, `${up1.recording.id}.webm`);
    assert.equal(fs.existsSync(file1Path), true);

    // 4. With autoEvictOldestWhenFull=false, second ~600 KB upload returns 413 STORAGE_QUOTA_EXCEEDED
    const blockedRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=LectureTwoBlocked`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-Q1', 'x-user-name': 'Teacher A' },
      body: chunkB
    });
    assert.equal(blockedRes.status, 413);
    assert.equal((await blockedRes.json()).error, 'STORAGE_QUOTA_EXCEEDED');

    // 5. Enable autoEvictOldestWhenFull=true -> second upload automatically evicts LectureOne from disk & DB
    const evictOnRes = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
      body: JSON.stringify({
        recordingVault: {
          autoEvictOldestWhenFull: true
        }
      })
    });
    assert.equal(evictOnRes.status, 200);

    const up2Res = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=LectureTwoEvictsOne`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm', 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-Q1', 'x-user-name': 'Teacher A' },
      body: chunkB
    });
    assert.equal(up2Res.status, 201);
    const up2 = await up2Res.json();
    createdIds.push(up2.recording.id);
    assert.equal(up2.evictedCount, 1);
    assert.equal(up2.freedBytes, chunkA.length);
    assert.equal(up2.storageSummary.usedBytes, chunkB.length);
    assert.equal(up2.storageSummary.serverFilesCount, 1);
    assert.equal(fs.existsSync(file1Path), false);

    const file2Path = path.resolve(process.cwd(), 'backend/school_business/recordings_vault', tid, `${up2.recording.id}.webm`);
    assert.equal(fs.existsSync(file2Path), true);

    // 6. RBAC on DELETE: Student and another Teacher cannot delete Teacher A's recording
    const stuDelRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${up2.recording.id}`, {
      method: 'DELETE',
      headers: { 'x-tenant-id': tid, 'x-user-role': 'student', 'x-user-id': 'STU-1', 'x-user-name': 'Student X' }
    });
    assert.equal(stuDelRes.status, 403);

    const otherTeacherDelRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${up2.recording.id}`, {
      method: 'DELETE',
      headers: { 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-Q2', 'x-user-name': 'Teacher B' }
    });
    assert.equal(otherTeacherDelRes.status, 403);

    // Uploader Teacher CAN delete their own recording and free server disk
    const ownDelRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${up2.recording.id}`, {
      method: 'DELETE',
      headers: { 'x-tenant-id': tid, 'x-user-role': 'teacher', 'x-user-id': 'TCH-Q1', 'x-user-name': 'Teacher A' }
    });
    assert.equal(ownDelRes.status, 200);
    const ownDelJson = await ownDelRes.json();
    assert.equal(ownDelJson.ok, true);
    assert.equal(ownDelJson.freedBytes, chunkB.length);
    assert.equal(ownDelJson.storageSummary.usedBytes, 0);
    assert.equal(fs.existsSync(file2Path), false);

    // 7. Archive + manual cleanup (`purge_archived`) removes archived file & row
    const up3Res = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=ArchivedLecture`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm', 'x-tenant-id': tid, 'x-user-role': 'owner', 'x-user-name': 'Owner Quota' },
      body: chunkA
    });
    assert.equal(up3Res.status, 201);
    const up3 = await up3Res.json();
    createdIds.push(up3.recording.id);

    const archivePatchRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${up3.recording.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
      body: JSON.stringify({ approvalStatus: 'archived' })
    });
    assert.equal(archivePatchRes.status, 200);

    const cleanupRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
      body: JSON.stringify({ mode: 'purge_archived' })
    });
    assert.equal(cleanupRes.status, 200);
    const cleanupJson = await cleanupRes.json();
    assert.equal(cleanupJson.purgedCount, 1);
    assert.equal(cleanupJson.freedBytes, chunkA.length);
    assert.equal(cleanupJson.storageSummary.usedBytes, 0);
    assert.equal(fs.existsSync(path.resolve(process.cwd(), 'backend/school_business/recordings_vault', tid, `${up3.recording.id}.webm`)), false);
  } finally {
    for (const id of createdIds) {
      cleanupDiskForId(id);
    }
  }
});

test('Unified Timetable Sync: weekday matching and physical-only slot exclusion', async () => {
  const tid = 'tenant-unified-tt-sync';
  const mondayDate = '2026-11-30'; // Monday
  const res = await fetch(`${baseUrl}/api/school/live-classes/rooms/sync-timetable`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tid, 'x-user-role': 'owner' },
    body: JSON.stringify({
      scheduledDate: mondayDate,
      timetables: [
        { id: 'TT-U-DAILY', day: 'Daily', period: 'Period 1', time: '08:00 AM - 08:45 AM', grade: 'Class 10-A', subject: 'Advanced Mathematics', teacherId: 'TCH-001', teacher: 'Prof. Tariq Mehmood', deliveryMode: 'auto' },
        { id: 'TT-U-MON', day: 'Monday', period: 'Period 2', time: '08:45 AM - 09:30 AM', grade: 'Class 10-A', subject: 'Applied Mathematics', teacherId: 'TCH-001', teacher: 'Prof. Tariq Mehmood', deliveryMode: 'hybrid' },
        { id: 'TT-U-TUE', day: 'Tuesday', period: 'Period 3', time: '09:30 AM - 10:15 AM', grade: 'Class 10-A', subject: 'Statistics', teacherId: 'TCH-001', teacher: 'Prof. Tariq Mehmood', deliveryMode: 'auto' },
        { id: 'TT-U-PHYS', day: 'Monday', period: 'Period 4', time: '10:15 AM - 11:00 AM', grade: 'Class 10-A', subject: 'Chemistry Lab', teacherId: 'TCH-004', teacher: 'Ms. Hira Naeem', deliveryMode: 'physical' }
      ]
    })
  });
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.createdCount, 2);
  assert.equal(json.skippedDayCount, 1);
  assert.equal(json.skippedPhysicalCount, 1);
  const subjects = json.rooms.map((r) => r.subject);
  assert.ok(subjects.includes('Advanced Mathematics'));
  assert.ok(subjects.includes('Applied Mathematics'));
  assert.equal(subjects.includes('Statistics'), false);
  assert.equal(subjects.includes('Chemistry Lab'), false);
});

test('Whiteboard 24h Persistence, Post-End Access/RBAC, Campus/Wing Location Summary & Auto-Expiry', async () => {
  const tid = 'tenant-wb-24h-persist';
  const wsBase = baseUrl.replace(/^http/, 'ws');
  const today = new Date().toISOString().slice(0, 10);

  // 1. Create and immediately start a Physics class in Lahore Main Campus / Senior & O-Level Wing
  const createRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tid,
      'x-branch-id': 'BR-LHR-01',
      'x-wing-id': 'WNG-LHR-SNR',
      'x-user-role': 'teacher',
      'x-user-id': 'TCH-WB-9',
      'x-user-name': 'Prof. Tariq Mehmood'
    },
    body: JSON.stringify({
      title: 'Class 9-B Physics (Laws of Motion)',
      roomType: 'scheduled_class',
      targetGrade: 'Class 9',
      targetSection: 'B',
      subject: 'Physics',
      scheduledDate: today,
      startTime: '09:00 AM',
      endTime: '09:45 AM',
      startImmediately: true
    })
  });
  assert.equal(createRes.status, 201);
  const room = (await createRes.json()).room;
  assert.equal(room.status, 'live');
  assert.equal(room.branchId, 'BR-LHR-01');
  assert.equal(room.wingId, 'WNG-LHR-SNR');

  // 2. Teacher joins via WebSocket and writes both hand-drawn stroke & typed keyboard note
  const teacherJoin = await (await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/join-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tid,
      'x-branch-id': 'BR-LHR-01',
      'x-wing-id': 'WNG-LHR-SNR',
      'x-user-role': 'teacher',
      'x-user-id': 'TCH-WB-9',
      'x-user-name': 'Prof. Tariq Mehmood'
    },
    body: JSON.stringify({})
  })).json();
  assert.ok(teacherJoin.joinToken);

  const ws = new WebSocket(`${wsBase}/ws/live-room?token=${encodeURIComponent(teacherJoin.joinToken)}`);
  await new Promise((resolve, reject) => {
    ws.on('message', (buf) => {
      const msg = JSON.parse(String(buf));
      if (msg.type === 'room:state') resolve(msg);
    });
    ws.on('error', reject);
  });

  ws.send(JSON.stringify({
    type: 'wb:stroke',
    stroke: { id: 'WB-HAND-1', kind: 'stroke', points: [[20, 30], [120, 60]], color: '#1d4ed8', width: 4 }
  }));
  ws.send(JSON.stringify({
    type: 'wb:stroke',
    stroke: { id: 'WB-KEY-1', kind: 'text', points: [[44, 120]], color: '#0f172a', width: 2, text: 'F = ma (Newton 2nd Law)', x: 44, y: 120, fontSize: 22, maxWidth: 872, lineHeight: 32 }
  }));

  await new Promise((r) => setTimeout(r, 120));

  // End room cleanly via WS + REST control so post-end 24h retention applies
  ws.send(JSON.stringify({ type: 'host:control', action: 'end_room' }));
  await new Promise((r) => setTimeout(r, 80));
  ws.close();

  const endRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/controls`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tid,
      'x-branch-id': 'BR-LHR-01',
      'x-wing-id': 'WNG-LHR-SNR',
      'x-user-role': 'teacher',
      'x-user-id': 'TCH-WB-9',
      'x-user-name': 'Prof. Tariq Mehmood'
    },
    body: JSON.stringify({ action: 'end_room' })
  });
  assert.equal(endRes.status, 200);
  assert.equal((await endRes.json()).room.status, 'ended');

  // 3. Rooms directory surfaces endedToday summary, Campus/Wing names, teacher, and 24h whiteboard metadata
  const ownerRoomsRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'owner' }
  });
  assert.equal(ownerRoomsRes.status, 200);
  const ownerRoomsJson = await ownerRoomsRes.json();
  assert.ok(ownerRoomsJson.summary.endedToday >= 1);
  assert.ok(ownerRoomsJson.summary.withNotesCount >= 1);

  const endedRoom = ownerRoomsJson.rooms.find((r) => r.id === room.id);
  assert.ok(endedRoom);
  assert.equal(endedRoom.status, 'ended');
  assert.equal(endedRoom.branchName, 'Lahore Main Campus');
  assert.equal(endedRoom.wingName, 'Senior & O-Level Wing');
  assert.equal(endedRoom.whiteboardCount, 2);
  assert.ok(endedRoom.whiteboardExpiresAt);
  const ttlDeltaMs = Date.parse(endedRoom.whiteboardExpiresAt) - Date.now();
  assert.ok(ttlDeltaMs > 23 * 3600000 && ttlDeltaMs <= 25 * 3600000);

  // 4. Same-grade student (Class 9) can read saved board notes after class ends; Class 7 student is blocked
  const stu9WbRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/whiteboard`, {
    headers: {
      'x-tenant-id': tid,
      'x-user-role': 'student',
      'x-user-id': 'STU-901',
      'x-student-grade': 'Class 9'
    }
  });
  assert.equal(stu9WbRes.status, 200);
  const stu9Wb = await stu9WbRes.json();
  assert.equal(stu9Wb.ok, true);
  assert.equal(stu9Wb.itemsCount, 2);
  assert.equal(stu9Wb.strokes.length, 2);
  assert.equal(stu9Wb.strokes[0].id, 'WB-HAND-1');
  assert.equal(stu9Wb.strokes[1].text, 'F = ma (Newton 2nd Law)');
  assert.equal(stu9Wb.room.branchName, 'Lahore Main Campus');
  assert.equal(stu9Wb.room.wingName, 'Senior & O-Level Wing');

  const stu7WbRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/whiteboard`, {
    headers: {
      'x-tenant-id': tid,
      'x-user-role': 'student',
      'x-user-id': 'STU-701',
      'x-student-grade': 'Class 7'
    }
  });
  assert.equal(stu7WbRes.status, 403);
  assert.equal((await stu7WbRes.json()).error, 'CLASS_SCOPE_FORBIDDEN');

  // Parent portal receives childClassStatuses with campus/wing & whiteboardCount
  const parentRoomsRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    headers: {
      'x-tenant-id': tid,
      'x-user-role': 'parent',
      'x-user-id': 'PAR-901',
      'x-student-grade': 'Class 9',
      'x-child-id': 'STU-901',
      'x-child-name': 'Bilal Tariq'
    }
  });
  assert.equal(parentRoomsRes.status, 200);
  const parentJson = await parentRoomsRes.json();
  const childStatus = parentJson.childClassStatuses.find((s) => s.roomId === room.id);
  assert.ok(childStatus);
  assert.equal(childStatus.branchName, 'Lahore Main Campus');
  assert.equal(childStatus.wingName, 'Senior & O-Level Wing');
  assert.equal(childStatus.whiteboardCount, 2);
  assert.equal(childStatus.roomStatus, 'ended');

  // 5. Simulate >24h expiration in SQLite -> automatic purge removes expired whiteboard notes
  const pastIso = new Date(Date.now() - 60000).toISOString();
  runtime.sqliteDb
    .prepare('UPDATE local_school_live_whiteboards SET expires_at = ? WHERE room_id = ? AND tenant_id = ?')
    .run(pastIso, room.id, tid);

  const expiredWbRes = await fetch(`${baseUrl}/api/school/live-classes/rooms/${room.id}/whiteboard`, {
    headers: {
      'x-tenant-id': tid,
      'x-user-role': 'student',
      'x-user-id': 'STU-901',
      'x-student-grade': 'Class 9'
    }
  });
  assert.equal(expiredWbRes.status, 200);
  const expiredWbJson = await expiredWbRes.json();
  assert.equal(expiredWbJson.itemsCount, 0);
  assert.deepEqual(expiredWbJson.strokes, []);

  const afterPurgeRoomsRes = await fetch(`${baseUrl}/api/school/live-classes/rooms`, {
    headers: { 'x-tenant-id': tid, 'x-user-role': 'owner' }
  });
  assert.equal(afterPurgeRoomsRes.status, 200);
  const purgedRoom = (await afterPurgeRoomsRes.json()).rooms.find((r) => r.id === room.id);
  assert.ok(purgedRoom);
  assert.equal(purgedRoom.whiteboardCount, 0);
});

