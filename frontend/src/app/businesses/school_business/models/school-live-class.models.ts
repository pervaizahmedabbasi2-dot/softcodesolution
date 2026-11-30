export type LiveCampusOperatingMode = 'on_campus' | 'hybrid' | 'full_remote';
export type LiveRoomType = 'scheduled_class' | 'extra_class' | 'owner_meeting' | 'ptm' | 'assembly';
export type LiveRoomStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type LiveFeeDefaulterPolicy = 'allow' | 'banner_warn' | 'block_require_grace';

export interface LivePrincipalRolePermissions {
  enabled: boolean;
  canHostMeetings: boolean;
  canStartOrOverrideClass: boolean;
  canSilentObserve: boolean;
  canAssignLiveSubstitute: boolean;
  canMuteOrEndRooms: boolean;
  canApproveRecordings: boolean;
}

export interface LiveTeacherRolePermissions {
  enabled: boolean;
  canGoLiveTimetable: boolean;
  canScheduleExtraClass: boolean;
  canHostParentPtm: boolean;
  canRecordLecture: boolean;
  canShareScreenAndWhiteboard: boolean;
  canCommitVirtualAttendance: boolean;
}

export interface LiveAccessGrantRecord {
  userId: string;
  userName: string;
  role: 'principal' | 'teacher';
  enabled: boolean;
  preset: string;
  permissions: Partial<LivePrincipalRolePermissions & LiveTeacherRolePermissions>;
  expiresAt?: string;
  grantedBy?: string;
  grantedAt?: string;
}

export interface LiveMediaTransportPolicy {
  preferredProvider: 'auto' | 'webrtc_ws' | 'livekit';
  sfuAutoThreshold: number;
  iceTransportPolicy: 'all' | 'relay';
  turnUrls: string;
  turnUsername: string;
  turnCredential?: string;
  clearTurnCredential?: boolean;
  hasTurnCredential?: boolean;
  turnConfigured?: boolean;
  livekitConfigured?: boolean;
}

export interface LiveRecordingVaultPolicy {
  autoUploadToServer: boolean;
  retentionDays: number;
  maxStorageQuotaMb: number;
  autoEvictOldestWhenFull: boolean;
}

export interface LiveRecordingStorageSummary {
  usedBytes: number;
  quotaBytes: number;
  usedPct: number;
  serverFilesCount: number;
  retentionDays: number;
  autoUploadToServer: boolean;
  autoEvictOldestWhenFull: boolean;
}

export interface LivePolicyRecord {
  campusOperatingMode: LiveCampusOperatingMode;
  autoMarkAttendanceMinPct: number;
  requireFaceCheckOnJoin: boolean;
  allowOwnerStealthObserve: boolean;
  allowPrincipalStealthObserve: boolean;
  defaultAllowStudentCam: boolean;
  defaultAllowStudentChat: boolean;
  feeDefaulterLivePolicy: LiveFeeDefaulterPolicy;
  teacherLateAlertMinutes: number;
  mediaTransport?: LiveMediaTransportPolicy;
  recordingVault?: LiveRecordingVaultPolicy;
  roleAccess: {
    principal: LivePrincipalRolePermissions;
    teacher: LiveTeacherRolePermissions;
  };
  operatorOverrides: Record<string, LiveAccessGrantRecord>;
  updatedBy?: string;
  updatedAt?: string;
}

export interface LiveEffectiveAccess {
  role: string;
  isOwner: boolean;
  allowed: boolean;
  overrideActive: boolean;
  overrideExpired: boolean;
  expiresAt: string;
  permissions: Record<string, boolean>;
}

export interface LiveRoomRecord {
  id: string;
  tenantId: string;
  branchId: string;
  wingId: string;
  roomCode: string;
  title: string;
  roomType: LiveRoomType;
  hostUserId: string;
  hostName: string;
  hostRole: string;
  substituteTeacherId?: string;
  substituteTeacherName?: string;
  targetRole: string;
  targetGrade: string;
  targetSection: string;
  subject: string;
  timetableId?: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  status: LiveRoomStatus;
  isLocked: boolean;
  allowStudentMic: boolean;
  allowStudentCam: boolean;
  allowChat: boolean;
  recordEnabled: boolean;
  startedAt?: string;
  endedAt?: string;
  createdAt?: string;
  activeParticipantsCount?: number;
  attendedCount?: number;
  branchName?: string;
  wingName?: string;
  whiteboardCount?: number;
  whiteboardExpiresAt?: string;
}

export interface LiveRecordingRecord {
  id: string;
  roomId: string;
  tenantId?: string;
  branchId?: string;
  wingId?: string;
  title: string;
  grade: string;
  subject: string;
  teacherName: string;
  durationSeconds: number;
  fileUrl: string;
  playableUrl?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  storageProvider: string;
  approvalStatus: 'pending' | 'approved' | 'archived';
  approvedBy?: string;
  expiresAt?: string;
  createdAt?: string;
}

export interface LivePeerInfo {
  peerId: string;
  userId: string;
  userName: string;
  role: string;
  canPublish: boolean;
  canPublishAudio?: boolean;
  handRaised: boolean;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  isMutedByHost: boolean;
  joinedAt: string;
}

export interface LiveChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  message: string;
  isPinned?: boolean;
  createdAt: string;
}

export interface LiveWhiteboardStroke {
  id: string;
  kind?: 'stroke' | 'text' | 'eraser';
  points: [number, number][];
  color: string;
  width: number;
  authorName?: string;
  text?: string;
  x?: number;
  y?: number;
  fontSize?: number;
  maxWidth?: number;
  lineHeight?: number;
  createdAt?: number;
}

export interface LivePollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface LiveClassroomPoll {
  id: string;
  question: string;
  launchedBy: string;
  options: LivePollOption[];
}

export interface LiveJoinTokenResponse {
  ok: boolean;
  participantId: string;
  joinToken: string;
  livekitToken?: string;
  isStealthObserver: boolean;
  canPublish: boolean;
  canPublishAudio?: boolean;
  mediaConfig: {
    provider: string;
    wsPath: string;
    iceServers: RTCIceServer[];
    iceTransportPolicy?: RTCIceTransportPolicy;
    livekitUrl?: string;
    sfuRoomName?: string;
    livekitConfigured?: boolean;
    turnConfigured?: boolean;
  };
  room: LiveRoomRecord;
}

export interface LiveChildClassStatus {
  roomId: string;
  roomCode: string;
  title: string;
  subject: string;
  grade: string;
  section: string;
  teacherName: string;
  branchName?: string;
  wingName?: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  startedAt?: string;
  endedAt?: string;
  roomStatus: LiveRoomStatus;
  childJoined: boolean;
  childJoinedAt?: string;
  attendanceMarked?: boolean;
  whiteboardCount?: number;
  whiteboardExpiresAt?: string;
}

export interface LiveRoomWhiteboardResponse {
  ok: boolean;
  error?: string;
  message?: string;
  room?: LiveRoomRecord;
  strokes: LiveWhiteboardStroke[];
  itemsCount: number;
  updatedBy?: string;
  expiresAt?: string;
  updatedAt?: string;
}

export interface LiveRequestContext {
  tenantId: string;
  role: string;
  userId?: string;
  userName?: string;
  branchId?: string;
  wingId?: string;
  wingLocked?: boolean;
  studentGrade?: string;
  childId?: string;
  childName?: string;
}
