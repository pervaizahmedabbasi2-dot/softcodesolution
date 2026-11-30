# SoftCode School ERP — Live Classes, Executive Meetings & Remote "School From Home" Master Plan & AI Handover

> **Purpose of This Document:**  
> Complete product design, RBAC logic, technical architecture, and step-by-step implementation blueprint for adding **Live Classes, Owner/Principal Live Meetings, and Full School-From-Home Operations** into the existing School Management ERP.  
> **AI Continuity / Handover Guarantee:** Every phase below uses strict checklists (`[ ]` / `[x]`), exact verified repository file paths, data schemas, and a **Resume State Tracker** so work can continue seamlessly across sessions, accounts, or network interruptions without losing context.

---

## 1. Resume & Handover Tracker (For Owner & Next AI Session)

| Field | Value |
|---|---|
| **Feature Initiative** | Live Classes, Multi-Role Video Meetings & Remote School-From-Home Command |
| **Overall Status** | `COMPLETED — ALL 6 ROLES + TURN/LIVEKIT + SERVER QUOTA VAULT VERIFIED & LIVE` |
| **Completed So Far** | Phase 0 (Audit & Plan) + Phase 1 (SQLite + PostgreSQL RLS + Go Parity + REST + Filhal Access + Tests) + Phase 2 (`/ws/live-room` WebSocket + WebRTC Mesh + LiveKit SFU Adapter + TURN/ICE Restart + Camera/Mic On-Demand + 2-Way Class Self-Test + Live Recording + Quick Poll + PNG Whiteboard Notes Export + In-Stage Lock/Chat) + Phase 3 (Owner Live Classes Hub, Overview Command Strip, Storage Quota/Auto-Expiry Policy & Role-Preview Switcher) + Phase 4 (Principal, Teacher + Cross-Device Recordings Vault, Student, Parent & Accountant Invite-Only Briefings Portals) + Phase 5 (Cloud Sync, `firestore.rules`/`firebase-blueprint.json` & Late/Absentee Alerts) + Phase 6 (Build, Lint, 6/6 Integration Tests + Live HTTP Verification) |
| **Next Exact Step** | `All Node.js/Angular features complete & deduplicated. Optional External Infra for scale: enter TURN/LiveKit credentials in Owner Policy or deployment .env. Full Go backend parity remains deferred until final PostgreSQL/Go cutover.` |
| **Target Codebase Areas** | `server.js`, `backend/school_business/*`, `frontend/src/app/businesses/school_business/*`, `firestore.rules`, `firebase-blueprint.json` |

### Instructions for Any AI Resuming This Task
1. Read this entire file first before editing any code.
2. Inspect the **Phase Checklist (Section 7)** and find the first `[ ]` unchecked step.
3. Verify current workspace state with `compile_applet` / `lint_applet` before starting if prior phases were partially completed.
4. After completing each sub-step, mark `[x]` in this file and update the **Next Exact Step** row in the table above.
5. Follow Angular 21 zoneless/AOT rules (`@if`/`@for`, no `ngModel` where reactive/signal state is required, no `@angular/animations`, no `Math`/`Date`/regex in HTML templates, keep `appSchoolTable` out of compact overview cards).

---

## 2. Executive Vision: How Live Classes + "School From Home" Works in Your Software

Your software already has **6 portals** (`owner`, `principal`, `teacher`, `student`, `parent`, `accountant`), **Multi-Branch & Multi-Wing Scoping** (`branchId`, `wingId`), **Timetable**, **Attendance Policy + Camera/Biometric Attendance**, **Substitutions**, **Homework & Lesson Plans**, **Exam Moderation**, **Fee Challans / Online Verification**, and **Notices**.

Instead of building a separate disconnected video app, **Live Classes & Executive Meetings** plug directly into these existing engines:

1. **Scheduled Timetable Classes (Class-Wise & Teacher-Wise):**  
   Every period in `timetables` (`Period 1: 08:00 AM - 08:45 AM • Class 10-A • Physics • Prof. Rehan Alvi`) automatically becomes a live-ready classroom when Remote School / Hybrid Mode is active (or scheduled manually).
2. **Ad-Hoc & Scheduled Executive Meetings (Owner & Principal):**  
   The School Owner (Malik) or Principal can launch instant or scheduled live meetings targeted at:
   - **All Teachers / Specific Department**
   - **Principals & Wing Heads Only**
   - **Parents Townhall / Individual Guardian PTM**
   - **Whole Campus Assembly / Specific Class Students**
   - **Accountant & Admin Staff Briefing**
3. **Full "Operate School From Home" Command:**  
   When the campus closes physically (weather, holiday, emergency, or online academy branch), every core operation shifts online automatically while keeping the Owner in total control from home.

---

## 3. UI & Navigation Placement (Exact Locations)

### A. Sidebar Navigation (`Live Classes`)
- **File:** `frontend/src/app/businesses/school_business/school-dashboard/school-dashboard.component.html`
- **Owner Sidebar (`MAIN` or `ACADEMICS` group):**
  - Add a dedicated button: `Live Classes` (`setTab('live_classes')`), styled identically to existing `.scs-nav-3d-idle` / active indigo gradient items, with a live count indicator showing active streams (e.g., `3 Live` in emerald/rose dot).
- **Principal, Teacher, Student & Parent Portals:**
  - Add matching `Live Classes` / `Online Classroom` navigation tab or top-strip quick card inside each portal (`@if (currentPortalRole === 'principal' | 'teacher' | 'student' | 'parent')`).

### B. Owner Overview Placement (`Overview` Tab)
Right below the top KPI strip (or beside Quick Actions in Overview), add a sleek **Live Campus Command & Online Classes Strip** inside `.apple-card scs-surface-3d`:
- **Live Telemetry:** Active Classes Running Now (`N`), Total Students Online (`N / Total`), Teachers On-Time (`%`), Next Scheduled Meeting.
- **Live Class Ticker (Top 3 Ongoing/Upcoming):** Class, Subject, Teacher, Joined Count (`26/30`), Status (`Live Now` / `Starting in 10m` / `Teacher Late`), with **1-Click `Silent Observe`** and **`Join as Host`** buttons for the Owner.
- **Quick Launch Owner Buttons:**
  1. `Start Owner Meeting` (opens Meeting Launcher modal: pick audience — Teachers, Principal, Parents, Students, Staff, or Custom Branch/Wing)
  2. `Open Live Classes Hub` (`setTab('live_classes')`)
  3. `Remote School Policy` (toggle Campus Mode: `On-Campus`, `Hybrid`, `Full Remote WFH`)

---

## 4. Complete Role-by-Role Logic & RBAC Matrix

| Capability | Owner (Malik) | Principal | Teacher | Student | Parent | Accountant |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Global Live Command Grid (All Branches/Wings)** | Full Control | Assigned Branch/Wing | Own Classes Only | Own Class Only | Child's Status Only | Meeting Invite Only |
| **Host Instant Meeting (Staff/Parents/Students)** | Any Role / Custom | Faculty, Parents, Students | Own Class / PTM Slot | No | No | Finance Review (if invited) |
| **Start Class-Wise Live Period (Timetable)** | Any Class (Override) | Any Wing Class (Override) | Assigned Periods + Extra | No | No | No |
| **Silent Observe Mode (Watch Without Disruption)** | Yes (Hidden / Stealth Audit) | Yes (Assigned Branch/Wing) | No | No | No | No |
| **Intervene / Co-Host / Mute / End Any Room** | Yes (Master Override) | Wing Rooms Only | Own Room Only | No | No | No |
| **Assign Live Substitute Teacher** | Yes | Yes | No | No | No | No |
| **Join Live Class** | Yes | Yes | Assigned Class | Own Grade/Section Only | PTM / Briefings Only | Briefings Only |
| **Auto-Mark Virtual Attendance** | Audit / Override | Audit / Approve | Trigger / Verify | Auto on Join + Camera Policy | View Real-Time Status | No |
| **Access Class Recordings Vault** | All Branches & Audit | Wing Recordings & Approve | Own Class Recordings | Own Class Approved Replays | Child's Missed Class Replays | No |
| **Remote School Policy & Security Locks** | Master Governance | View Only | View Only | N/A | N/A | Fee Gate Advisory |

### Detailed Workflow per Role

#### 1. School Owner (Malik — "Sub K Uper Nazar" & Master Governance)
- **Live Classrooms Radar:** Real-time cards for every period running across Lahore, Islamabad, Karachi campuses & wings (`Senior`, `Middle`, `Primary`, `Montessori`). Instantly highlights if a scheduled teacher has **not started class within 5 minutes** of timetable start (`Teacher Late / Unattended`).
- **Two Supervision Modes:**
  - **Silent Observe:** Owner enters the live stream with camera/mic disabled and hidden from student participant list (logged in institutional audit trail as `Owner Quality Audit`) to inspect teaching quality and student discipline.
  - **Executive Join / Co-Host:** Owner clicks `Take Mic` or `Join Visibly` to address the class, congratulate students, or talk to the teacher live.
- **Owner Live Meetings Studio:** One-click room creation for:
  - *Principals Council* (multi-campus leadership sync)
  - *Faculty Briefing* (all teachers or specific subject/wing)
  - *Parent Townhall / Fee & Result Briefing*
  - *Student Assembly / Motivation Session*
  - *1-on-1 Confidential Room* (with any Principal, Teacher, Accountant, or Parent)
- **Room Governance Controls:** Lock room after 10 minutes, Force-Mute All, Disable Student Private Chat, Enable Mandatory Recording, Kill/End Room immediately.

#### 2. Principal Directorate
- Monitors their scoped Branch/Wing live schedule in real time.
- **1-Click Live Substitute:** If a teacher is absent or delayed >5 mins, Principal assigns an available substitute teacher directly from the existing `substitutions` engine — the live room link automatically transfers host rights to the substitute teacher and notifies students.
- Hosts **Department / Syllabus Review Meetings** and reviews recorded lectures before marking them `Published for Students`.

#### 3. Teacher Portal
- Sees **Today's Live Periods** auto-generated from `timetables` + button to schedule **Extra / Remedial Class** for any assigned grade/section.
- **Inside Live Classroom:**
  - Camera, Mic, Screen Share (PDF/Slides/Code), Built-in **Interactive Whiteboard** (canvas drawing + equations).
  - **Live Attendance Sheet:** When students enter the room, attendance is automatically queued (`Online Present` + join timestamp + duration %). Teacher verifies and locks attendance with 1 click -> saves directly to `local_school_attendance`.
  - **Hand-Raise Queue, Quick Poll / MCQ Check, Moderated Chat.**
  - **End & Publish:** Ending class optionally saves the recording + attached notes/homework into the Student Portal (`teacherHomeworks` / `teacherStudyMaterials`).

#### 4. Student Portal
- **Strict Scope Security:** Student only sees rooms matching their `branchId`, `wingId`, `grade`, and `section` (plus `All Students` Owner/Principal Assemblies). Cannot guess or join another class's room URL because join tokens are minted server-side.
- **Optional Fee/Policy Guard (Configurable by Owner):** Owner decides whether fee-defaulter students get normal access, a soft reminder banner, or require Principal Grace Pass.
- **Live Experience:** Join button activates 5 minutes before period starts; optional 1-second camera face check (reusing existing `@vladmandic/face-api` / `attendancePolicy` if Owner enables strict virtual verification); raise hand, download shared slides, watch approved recordings if absent.

#### 5. Parent Portal
- **Live Ward Tracker:** Parent sees live status card: *"Zayan Ahmed Khan joined Class 10-A Physics at 08:01 AM (Live with Prof. Rehan Alvi)"* or *"Absent from Period 2 — Alert sent"*.
- **Parent PTM & Owner Briefings:** Parents receive instant portal + SMS/WhatsApp invite to join scheduled Parent-Teacher Conferences or Owner Townhalls directly inside their Parent Portal without needing Zoom/Google Meet external links.

### Dynamic Owner Delegation ("Filhal Access" — On-Demand Role & Individual Grants)

Exactly like the existing `ownerAttendancePolicy.roleAccess` + `operatorOverrides` pattern in your ERP, **no Principal or Teacher gets permanent unchecked Live Class power unless the Owner permits it.** The Owner gets a dedicated **Live Access & Permissions Matrix** inside **Live Classes -> Governance & Access** (and 1-click quick toggles in Overview):

1. **Master Switch & Instant Kill-Switch:**
   - Owner can toggle **Principal Live Module (`ON / OFF`)** and **Teacher Live Module (`ON / OFF`)** globally or per Branch/Wing at any time.
   - Emergency **`Revoke All Delegated Live Access`** button immediately ends/locks delegated non-Owner rooms if needed.
2. **Role-Level Granular Toggles (Global Defaults for Principals & Teachers):**
   - **Principals (`roleAccess.principal`):**
     - `enabled`: Show/hide `Live Classes` tab in Principal Directorate
     - `canHostMeetings`: Allow hosting Faculty / Parent / Student meetings
     - `canStartOrOverrideClass`: Allow starting or taking over any class room in assigned Branch/Wing
     - `canSilentObserve`: Allow stealth classroom observation (or restrict Silent Observe strictly to Owner Only!)
     - `canAssignLiveSubstitute`: Allow reassigning live host to a substitute teacher
     - `canMuteOrEndRooms`: Allow locking, muting, or ending active rooms
     - `canApproveRecordings`: Allow publishing/archiving class recordings
   - **Teachers (`roleAccess.teacher`):**
     - `enabled`: Show/hide `Live Classes` tab in Teacher Portal
     - `canGoLiveTimetable`: Allow starting scheduled timetable classes
     - `canScheduleExtraClass`: Allow creating extra/remedial live classes outside timetable
     - `canHostParentPtm`: Allow hosting parent PTM rooms
     - `canRecordLecture`: Allow recording classes
     - `canShareScreenAndWhiteboard`: Allow screen-share & interactive board
     - `canCommitVirtualAttendance`: Allow auto-submitting live attendance to `local_school_attendance`
3. **Individual "Filhal Access" Overrides (`operatorOverrides[userId]` + Expiry Timer):**
   - Suppose the Owner wants to give Live Access **right now ("filhal") to only 1 Principal (e.g., Dr. Tahir Malik) or 2 specific Teachers (e.g., Sir Farhan & Engr. Rehan)** while keeping everyone else locked — or give temporary access only for today/this week:
   - Owner picks any Principal or Teacher -> selects **Preset** (`Full Co-Host`, `Timetable Go-Live Only`, `Observe Only`, `Blocked`) or custom checkboxes -> picks **Duration**:
     - `Permanent (Until Revoked)`
     - `Today Only (Auto-Expires Tonight)`
     - `Custom Expiry Date/Time (expiresAt)`
   - **Server-Side Enforcement:** Every `/start`, `/rooms`, `/join-token`, `/controls`, and `/ws/live-room` request checks `resolveEffectiveLivePermission(user, policy)` on the Express/Go backend (including checking `expiresAt > now`). Even if someone tries an API call manually after expiry or revocation, the server rejects it with `403`.
   - **Full Audit Trail:** Every grant, expiry, or revocation logs `grantedBy`, `targetUser`, `permissions`, `expiresAt`, and `timestamp` into `SCHOOL_AUDIT_LOGS`.

---

## 5. Operating the Entire School From Home ("Work-From-Home Mode")

When the Owner activates **Remote School Mode (`FULL_REMOTE` or `HYBRID`)** in Settings / Live Classes Governance:
1. **Virtual Morning Check-In:** Teachers, Principals, and Staff check in from home via Laptop/Mobile Camera Self-Punch (using the existing `attendancePolicy.categories.*.allowSelfCheckIn` + liveness verification).
2. **Timetable -> Live Auto-Routing:** Every timetable slot displays `Join Live Room` across Teacher & Student portals automatically.
3. **Automated Absentee Follow-Up:** 10 minutes into Period 1, students who haven't joined appear on Principal/Parent exception feed for instant SMS/WhatsApp alert.
4. **Online Fee Challans & Digital Treasury:** Parents download A4 bank/Raast challans and upload payment slips; Accountant Desk verifies slips from home and submits **Daily Closing** to Owner for remote approval.
5. **Online Assessments & Homework:** Teachers assign/grade homework (`teacherHomeworks`), publish study material (`teacherStudyMaterials`), conduct live oral/viva exams in breakout rooms, and publish DMCs (`exams` -> `class_results`).
6. **Digital Library & Notices:** Students read e-books (`libraryDigitalResources`) and receive instant campus circulars (`Latest Notices` + read receipts).

---

## 6. Technical Architecture (Matched to This Exact Codebase)

### A. Real-Time Signaling & Media Strategy (2-Tier Scalable Design)

We wrap `server.js` with `http.createServer(app)` and expose a clean **Media Provider Adapter** on the Angular frontend (`LiveRoomTransportService`):

1. **Tier 1 — Built-In Zero-Cost Native WebRTC + Express WebSocket (`ws`) Signaling (Default Ready Out-of-Box):**
   - **Backend (`server.js`):** Add `ws` WebSocket server attached to `/ws/live-room` alongside Express on port `3000`. Handles room presence, SDP offer/answer relay, ICE candidates, hand-raise events, chat messages, mute commands, and Owner stealth-observe signaling.
   - **STUN/TURN:** Configurable via `.env.example` (`LIVE_STUN_URL`, `LIVE_TURN_URL`, `LIVE_TURN_USER`, `LIVE_TURN_PASS`) so connections work reliably across home broadband & 4G/PTCL NATs.
   - **Best For:** Executive Meetings (2–15 participants), PTMs, Staff Briefings, and small/medium classes (up to ~20 streams).
2. **Tier 2 — Enterprise SFU Mode via LiveKit Adapter (For 30–500+ Student Classes & Server Recording):**
   - **Why:** Browser mesh WebRTC slows down above ~15–20 simultaneous video feeds. With an SFU (LiveKit Server — open source, self-hostable or cloud), 100+ students receive 1 relayed teacher stream smoothly with near-zero CPU load and server-side MP4 recording.
   - **Clean Upgrade Path:** `POST /api/school/live-classes/rooms/:id/join-token` issues a short-lived signed JWT (`roomId`, `userId`, `role`, `hiddenObserve: boolean`, `canPublish: boolean`). Switching from Tier 1 WebRTC to Tier 2 LiveKit only changes env config (`LIVE_MEDIA_PROVIDER=livekit`), requiring **zero UI rewrite**.

### B. Security & Anti-Leak Rules
- **Signed Room Tokens:** Every join request validates tenant, branch/wing, portal role, and room schedule on the backend before returning signaling authorization.
- **No Unauthenticated Room URLs:** Students cannot share a URL for a stranger to enter — only authenticated enrolled accounts matching the room's `targetGrade` / `targetSection` / `invitedUserIds` can connect.
- **Owner Stealth Audit Protection:** When `mode === 'silent_observe'`, the server enforces `role === 'owner' || role === 'principal'`, strips `publishAudio`/`publishVideo` permissions, and omits the observer from student-visible participant broadcasts.

### C. Database Tables (`backend/school_business/school_schema.sql`)
1. `local_school_live_rooms` (`id`, `tenant_id`, `branch_id`, `wing_id`, `room_code`, `title`, `room_type` [`scheduled_class` | `extra_class` | `owner_meeting` | `ptm` | `assembly`], `host_user_id`, `host_name`, `host_role`, `target_role`, `target_grade`, `target_section`, `subject`, `timetable_id`, `scheduled_date`, `start_time`, `end_time`, `status` [`scheduled` | `live` | `ended` | `cancelled`], `is_locked`, `allow_student_mic`, `allow_student_cam`, `allow_chat`, `record_enabled`, `started_at`, `ended_at`, `created_at`)
2. `local_school_live_participants` (`id`, `room_id`, `tenant_id`, `user_id`, `user_name`, `role`, `grade`, `is_stealth_observer`, `joined_at`, `left_at`, `duration_seconds`, `hand_raised`, `is_muted_by_host`, `attendance_marked`)
3. `local_school_live_recordings` (`id`, `room_id`, `tenant_id`, `branch_id`, `wing_id`, `title`, `grade`, `subject`, `teacher_name`, `duration_seconds`, `file_url`, `storage_provider`, `approval_status` [`pending` | `approved` | `archived`], `approved_by`, `created_at`)
4. `local_school_live_chat_logs` (`id`, `room_id`, `sender_id`, `sender_name`, `sender_role`, `message`, `is_pinned`, `created_at`)
5. `local_school_live_policies` (`tenant_id`, `campus_operating_mode` [`on_campus` | `hybrid` | `full_remote`], `auto_mark_attendance_min_pct`, `require_face_check_on_join`, `allow_owner_stealth_observe`, `allow_principal_stealth_observe`, `default_allow_student_cam`, `default_allow_student_chat`, `fee_defaulter_live_policy` [`allow` | `banner_warn` | `block_require_grace`], `teacher_late_alert_minutes`, `role_access_json`, `operator_overrides_json`, `updated_at`)

### D. Backend REST + WebSocket Endpoints (`backend/school_business/school.routes.js` & `school.go`)
- `GET /api/school/live-classes/rooms` — Scoped list (filtered by branch/wing, role, date, status)
- `POST /api/school/live-classes/rooms` — Create scheduled/instant class or Owner/Principal meeting (checks dynamic `role_access` + `operator_overrides`)
- `POST /api/school/live-classes/rooms/sync-timetable` — Auto-generate today's class-wise live schedule from `timetables`
- `POST /api/school/live-classes/rooms/:id/start` — Host starts room -> marks `live`, notifies targeted portals
- `POST /api/school/live-classes/rooms/:id/join-token` — Validates RBAC + dynamic grant expiry + scope + policy -> returns room token & ICE/SFU config (supports `observeMode: 'silent' | 'visible'`)
- `POST /api/school/live-classes/rooms/:id/substitute` — Owner/Principal reassigns live host to substitute teacher
- `POST /api/school/live-classes/rooms/:id/controls` — Host/Owner/Principal actions (`lock`, `unlock`, `mute_all`, `end_room`, `toggle_chat`)
- `POST /api/school/live-classes/rooms/:id/attendance-commit` — Commits virtual participants to `local_school_attendance`
- `GET/PUT /api/school/live-classes/policy` — Read/update Remote School & Live Governance policy
- `PUT /api/school/live-classes/access-control` — Owner-only endpoint to grant/revoke role-level Principal/Teacher toggles OR temporary time-bound (`expiresAt`) individual overrides (`operator_overrides_json`) + audit logging
- `GET/POST/PATCH/DELETE /api/school/live-classes/recordings` (+ `POST /recordings/upload`, `GET/HEAD /recordings/:id/media` with HTTP 206 Range, `POST /recordings/cleanup`, `GET/HEAD /stream-download`) — List, binary upload with quota & auto-expiry enforcement, stream/download, approve/archive, and delete recordings
- `WS /ws/live-room` (`server.js`) — Real-time signaling, participant roster, hand-raise, whiteboard strokes, live chat, polls, and host moderation events

---

## 7. Step-by-Step Build Plan & Handover Checklist

### Phase 1: Database Schema, Dynamic Access Policy & Backend APIs
- [x] **1.1** Add the 5 `local_school_live_*` tables (`role_access_json` + `operator_overrides_json` included) + indexes to `backend/school_business/school_schema.sql` (plus runtime auto-migration in `ensureColumnMigrations`).
- [x] **1.2** Add live classes REST endpoints + `resolveEffectiveLivePermission()` (checking Owner role toggles, per-user overrides, and `expiresAt` timer) + `PUT /live-classes/access-control` + `silent_observe` authorization to `backend/school_business/school.routes.js` (with `crypto_vault.js` guard so unapproved/scoped live data isn't leaked).
- [x] **1.3** Add environment keys (`LIVE_MEDIA_PROVIDER`, `LIVE_STUN_URL`, `LIVE_TURN_URL`, `LIVE_TURN_USER`, `LIVE_TURN_PASS`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) to `.env.example` (no secrets).
- [x] **1.4** Mirror schema/endpoints in `backend/school_business/school.go` (for Go parity compliance).
- [x] **1.5** Write backend unit/integration tests (`tests/integration/school_live_classes.test.js`) for room creation, role join restrictions, Owner grant/revoke/expiry overrides, and stealth-observe permission checks — passing.

### Phase 2: Real-Time WebSocket Signaling & WebRTC Engine (`server.js` + Frontend Service)
- [x] **2.1** Install `ws` package (`install_applet_package`) and update `server.js` + `backend/school_business/live_signaling.js` to wrap Express with `http.createServer(app)` and attach `/ws/live-room` signaling hub (rooms map, SDP relay, ICE relay, whiteboard strokes, chat persistence, host kick/mute, stealth observer flag — WebSocket test passing).
- [x] **2.2** Create Angular service `frontend/src/app/businesses/school_business/services/school-live-room.service.ts` + `models/school-live-class.models.ts` managing WebSocket connection, RTCPeerConnection peers, local camera/mic/screen-share streams, whiteboard stroke sync, and clean teardown on leave/end.
- [x] **2.3** Create reusable Live Classroom Stage component `frontend/src/app/businesses/school_business/components/school-live-stage/school-live-stage.component.ts` (Video Grid + Screen Share + Synced Whiteboard Canvas + Moderated Chat + Hand-Raise Queue + Host Moderation Bar + Owner Stealth Audit Banner — compiled cleanly).

### Phase 3: Owner Control Tower, Dynamic Access Manager, Overview Card & Sidebar Entry
- [x] **3.1** Add `'live_classes'` to `SchoolDashboardTab` in `school-dashboard.component.ts` and add **Live Classes** button to Sidebar in `school-dashboard.component.html`.
- [x] **3.2** Add **Live Campus Command & Online Classes** widget to **Owner Overview** (`school-dashboard.component.html`) with live active classes count, quick `Silent Observe` / `Join` actions, `Start Owner Meeting` launcher, `Filhal Access` quick status, and `Remote WFH Mode` status indicator.
- [x] **3.3** Build full **Owner Live Classes Hub (`currentTab === 'live_classes'`)** with 5 sub-tabs:
  1. `Live Monitor Grid` (all running classes across branches/wings + late-teacher alerts + 1-click Silent Observe / Intervene)
  2. `Meetings Studio` (instant/scheduled rooms for Teachers, Principals, Parents, Students, Staff)
  3. `Timetable Auto-Sync` (generate today's class-wise rooms from `timetables` + 1-click Substitute)
  4. `Access & Delegation` (Owner-controlled toggles for Principals & Teachers globally + per-person `Filhal Access` grants with Today / Custom Expiry timer + Emergency Revoke All switch)
  5. `Recordings & Policy` (approved lecture vault + Remote School governance toggles)

### Phase 4: Principal, Teacher, Student & Parent Portal Experiences
- [x] **4.1** **Principal Portal (`currentPortalRole === 'principal'`):** Enforces Owner-granted permissions (`canHostMeetings`, `canSilentObserve`, `canAssignLiveSubstitute`, `canApproveRecordings`, etc.); hides restricted actions cleanly when revoked by Owner.
- [x] **4.2** **Teacher Portal (`currentPortalRole === 'teacher'`):** Enforces Owner-granted permissions (`canGoLiveTimetable`, `canScheduleExtraClass`, `canHostParentPtm`, `canRecordLecture`, `canCommitVirtualAttendance`); shows clear Owner-lock status if disabled + Today's Timetable Live Cards when enabled.
- [x] **4.3** **Student Portal (`currentPortalRole === 'student'`):** Class-locked `My Live Classes Today` schedule + `Join Classroom` + optional camera check-in + approved Lecture Recordings tab + live Quick Poll voting & PNG Whiteboard notes download.
- [x] **4.4** **Parent Portal (`currentPortalRole === 'parent'`):** Child's Live Period Attendance status (`Joined / Not Joined`), Parent Townhall & PTM Room join button, Missed Class Replays link.
- [x] **4.5** **Accountant Portal & Stage Essential Tools:** Added invite-only `Live Briefings` tab + strict backend role scoping (`ACCOUNTANT_ROOM_FORBIDDEN` for student classrooms), real-time `Quick Poll` (`Samajh Aa Gaya?` / `MCQ A/B/C/D` / `Yes/No`) over `/ws/live-room`, browser `MediaRecorder` class recording + Teacher Lecture Vault archive panel, Whiteboard `Save Notes (PNG)`, and in-stage `Lock/Unlock` + `Chat On/Off` moderation controls.

### Phase 5: Firestore Cloud Sync & "School From Home" Automation
- [x] **5.1** Sync `liveRooms`, `livePolicies`, and `liveRecordings` metadata in `syncToCloud` / `loadFromCloud` inside `school-dashboard.component.ts` and validate `firestore.rules` + `firebase-blueprint.json`.
- [x] **5.2** Wire Teacher Late Detection notifications (Owner/Principal bell alert if scheduled live class not started after threshold) and Parent Absentee notification alerts.

### Phase 6: Build, Security Audit & End-to-End Verification
- [x] **6.1** Verify WebRTC multi-tab room flow (Owner Silent Observe + Teacher Host + Student Join + Virtual Attendance Commit + Quick Poll + Recording + Accountant Briefing Scoping + End Room).
- [x] **6.2** Run `compile_applet`, `lint_applet`, `npm test`, and `restart_dev_server` with HTTP 200 & `/api/health` check.
- [x] **6.3** Implemented TURN + ICE Restart + LiveKit SFU (`livekit-client` + HS256 JWT) adapter, cross-device binary lecture upload & HTTP 206 Range streaming, and Server Storage Quota + Auto-Eviction + Auto-Expiry + Manual Delete/Cleanup controls; deduplicated frontend/backend live class helpers and updated this `.md` tracker to `COMPLETED`.

---

## 8. Recommended First Build Order (Minimum Viable Enterprise Release)
If starting incrementally so you get a working system quickly without risking half-finished code:
1. **Sprint 1 (Core Live Hub + Meetings):** Phase 1 (SQLite + REST APIs) -> Phase 2 (WebSocket + WebRTC stage) -> Phase 3 (Sidebar + Overview Card + Owner Meeting Launcher). *Result: Owner can immediately hold real live video meetings with Teachers/Principals/Parents/Students and manage campus from home.*
2. **Sprint 2 (Timetable Classrooms + Auto-Attendance):** Connect `timetables` -> Teacher `Go Live` -> Student class-locked `Join` -> Owner `Silent Observe` -> Auto-attendance commit.
3. **Sprint 3 (WFH Full Automation & Scale):** Recordings Vault, Principal Live Substitution, Parent Live Status, and optional LiveKit SFU config for 100+ student halls.
