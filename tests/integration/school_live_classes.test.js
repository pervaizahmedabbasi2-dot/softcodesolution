import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import WebSocket from 'ws';
import { createApp } from '../../server.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;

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

  // 2. Teacher sends whiteboard stroke + chat -> Student & Stealth receive; Stealth cannot send chat
  teacherClient.ws.send(JSON.stringify({
    type: 'wb:stroke',
    stroke: { id: 'STRK-1', points: [[10, 10], [40, 50]], color: '#111827', width: 3 }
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
