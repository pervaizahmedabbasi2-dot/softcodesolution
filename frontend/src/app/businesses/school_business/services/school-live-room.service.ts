import { Injectable, computed, signal } from '@angular/core';
import {
  LocalTrackPublication,
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track
} from 'livekit-client';
import { resolveNativeWebSocketUrl } from '../../../services/native-runtime.service';
import {
  LiveChatMessage,
  LiveChildClassStatus,
  LiveClassroomPoll,
  LiveEffectiveAccess,
  LiveJoinTokenResponse,
  LivePeerInfo,
  LivePolicyRecord,
  LiveRecordingRecord,
  LiveRecordingStorageSummary,
  LiveRequestContext,
  LiveRoomRecord,
  LiveRoomWhiteboardResponse,
  LiveWhiteboardStroke
} from '../models/school-live-class.models';
import { isOwnerAuditReadOnlyActive } from '../utils/owner-audit-readonly.util';
import {
  getActiveDemoToken,
  isActiveDemoSandbox,
  notifyDemoSessionExpired
} from '../utils/demo-sandbox.util';

export type LiveConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';
export type LiveQualityKey = '360p' | '480p' | '720p' | '1080p' | '1440p' | '2160p';
export type LiveQualityPreset = 'auto' | LiveQualityKey;

export interface LiveQualitySpec {
  key: LiveQualityKey;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  fps: number;
  maxBitrate: number;
}

export const LIVE_QUALITY_SPECS: Record<LiveQualityKey, LiveQualitySpec> = {
  '360p': { key: '360p', label: '360p Low Data (Slow Net)', shortLabel: '360p', width: 640, height: 360, fps: 15, maxBitrate: 450_000 },
  '480p': { key: '480p', label: '480p Standard (Mobile)', shortLabel: '480p', width: 854, height: 480, fps: 24, maxBitrate: 900_000 },
  '720p': { key: '720p', label: '720p HD (Recommended)', shortLabel: '720p HD', width: 1280, height: 720, fps: 30, maxBitrate: 2_200_000 },
  '1080p': { key: '1080p', label: '1080p Full HD', shortLabel: '1080p FHD', width: 1920, height: 1080, fps: 30, maxBitrate: 4_500_000 },
  '1440p': { key: '1440p', label: '1440p 2K QHD', shortLabel: '2K 1440p', width: 2560, height: 1440, fps: 30, maxBitrate: 8_000_000 },
  '2160p': { key: '2160p', label: '2160p 4K Ultra HD', shortLabel: '4K UHD', width: 3840, height: 2160, fps: 30, maxBitrate: 14_000_000 }
};

export const LIVE_QUALITY_OPTIONS: Array<{ value: LiveQualityPreset; label: string }> = [
  { value: 'auto', label: 'Auto (Network)' },
  { value: '360p', label: '360p (Slow Net)' },
  { value: '480p', label: '480p SD' },
  { value: '720p', label: '720p HD' },
  { value: '1080p', label: '1080p Full HD' },
  { value: '1440p', label: '1440p 2K' },
  { value: '2160p', label: '2160p 4K UHD' }
];

@Injectable({ providedIn: 'root' })
export class SchoolLiveRoomService {
  readonly activeRoom = signal<LiveRoomRecord | null>(null);
  readonly connectionState = signal<LiveConnectionState>('idle');
  readonly connectionError = signal<string>('');
  readonly mediaNotice = signal<string>('');
  readonly cameraFacing = signal<'user' | 'environment'>('user');
  readonly selfPeerId = signal<string>('');
  readonly isStealthObserver = signal<boolean>(false);
  readonly canPublish = signal<boolean>(false);
  readonly canPublishAudio = signal<boolean>(false);

  readonly streamQuality = signal<LiveQualityPreset>('auto');
  readonly downloadQuality = signal<LiveQualityPreset>('auto');
  readonly autoResolvedQuality = signal<LiveQualityKey>('720p');
  readonly networkSummary = signal<string>('Auto Network');
  readonly effectiveStreamSpec = computed<LiveQualitySpec>(() => this.resolveQualitySpec(this.streamQuality()));
  readonly effectiveDownloadSpec = computed<LiveQualitySpec>(() => this.resolveQualitySpec(this.downloadQuality()));

  readonly roster = signal<LivePeerInfo[]>([]);
  readonly chatMessages = signal<LiveChatMessage[]>([]);
  readonly whiteboardStrokes = signal<LiveWhiteboardStroke[]>([]);
  readonly activePoll = signal<LiveClassroomPoll | null>(null);
  readonly localStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly remoteStreams = signal<Record<string, MediaStream>>({});

  readonly audioEnabled = signal<boolean>(false);
  readonly videoEnabled = signal<boolean>(false);
  readonly screenSharing = signal<boolean>(false);
  readonly handRaised = signal<boolean>(false);
  readonly mutedAllNotice = signal<string>('');

  readonly activeMediaTransport = signal<'webrtc_ws' | 'livekit'>('webrtc_ws');
  readonly turnConfigured = signal<boolean>(false);
  readonly iceTransportMode = signal<'all' | 'relay'>('all');
  readonly mediaTransportDetail = signal<string>('Classroom Audio & Video');
  readonly uploadingRecording = signal<boolean>(false);
  readonly uploadRecordingNotice = signal<string>('');
  readonly autoUploadEnabled = signal<boolean>(true);
  readonly recordingStorageSummary = signal<LiveRecordingStorageSummary | null>(null);

  private ws: WebSocket | null = null;
  private livekitRoom: Room | null = null;
  private peerConnections = new Map<string, RTCPeerConnection>();
  private peerRestartAttempts = new Map<string, number>();
  private peerRestartTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private currentJoinToken = '';
  private currentLivekitUrl = '';
  private currentLivekitToken = '';
  private currentIceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  private currentIceTransportPolicy: RTCIceTransportPolicy = 'all';
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalLeave = false;
  private readonly outboxKey = 'scs_live_offline_outbox_v1';

  constructor() {
    this.loadSavedQualityPreferences();
    this.initNetworkQualityMonitor();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        void this.flushOfflineOutbox();
      });
    }
  }

  private loadSavedQualityPreferences(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const savedStream = localStorage.getItem('scs_live_stream_quality') as LiveQualityPreset | null;
      const savedDownload = localStorage.getItem('scs_live_download_quality') as LiveQualityPreset | null;
      const validSet = new Set<string>(['auto', '360p', '480p', '720p', '1080p', '1440p', '2160p']);
      if (savedStream && validSet.has(savedStream)) this.streamQuality.set(savedStream);
      if (savedDownload && validSet.has(savedDownload)) this.downloadQuality.set(savedDownload);
    } catch {}
  }

  private initNetworkQualityMonitor(): void {
    this.detectNetworkQuality();
    if (typeof navigator !== 'undefined') {
      const conn = (navigator as unknown as { connection?: EventTarget & { effectiveType?: string; downlink?: number; saveData?: boolean } }).connection;
      if (conn && typeof conn.addEventListener === 'function') {
        conn.addEventListener('change', () => {
          this.detectNetworkQuality();
          if (this.streamQuality() === 'auto') {
            void this.applyActiveStreamQuality();
          }
        });
      }
    }
  }

  detectNetworkQuality(): void {
    if (typeof navigator === 'undefined') {
      this.autoResolvedQuality.set('720p');
      this.networkSummary.set('720p HD');
      return;
    }
    const conn = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number; saveData?: boolean } }).connection;
    if (!conn) {
      this.autoResolvedQuality.set('720p');
      this.networkSummary.set('Auto -> 720p HD');
      return;
    }
    const eff = String(conn.effectiveType || '4g').toLowerCase();
    const downlink = Number(conn.downlink || 5);
    const saveData = Boolean(conn.saveData);

    let chosen: LiveQualityKey = '720p';
    if (saveData || eff === 'slow-2g' || eff === '2g' || downlink < 1) {
      chosen = '360p';
    } else if (eff === '3g' || downlink < 2.2) {
      chosen = '480p';
    } else if (downlink >= 8) {
      chosen = '1080p';
    } else {
      chosen = '720p';
    }
    this.autoResolvedQuality.set(chosen);
    this.networkSummary.set(
      `${eff.toUpperCase()}${downlink ? ` ${downlink.toFixed(1)}Mbps` : ''} -> ${LIVE_QUALITY_SPECS[chosen].shortLabel}`
    );
  }

  resolveQualitySpec(preset: LiveQualityPreset): LiveQualitySpec {
    const key: LiveQualityKey = preset === 'auto' ? this.autoResolvedQuality() : preset;
    return LIVE_QUALITY_SPECS[key] || LIVE_QUALITY_SPECS['720p'];
  }

  async setStreamQuality(preset: LiveQualityPreset): Promise<void> {
    this.streamQuality.set(preset);
    if (typeof localStorage !== 'undefined') {
      try { localStorage.setItem('scs_live_stream_quality', preset); } catch {}
    }
    await this.applyActiveStreamQuality();
  }

  setDownloadQuality(preset: LiveQualityPreset): void {
    this.downloadQuality.set(preset);
    if (typeof localStorage !== 'undefined') {
      try { localStorage.setItem('scs_live_download_quality', preset); } catch {}
    }
  }

  private buildCameraVideoConstraints(facing: 'user' | 'environment'): MediaTrackConstraints {
    const spec = this.resolveQualitySpec(this.streamQuality());
    return {
      facingMode: facing,
      width: { ideal: spec.width },
      height: { ideal: spec.height },
      frameRate: { ideal: spec.fps, max: spec.fps }
    };
  }

  private async acquireMicrophoneStream(): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
      if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        return await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      throw err;
    }
  }

  private async acquireCameraStreamWithQuality(facing: 'user' | 'environment', includeAudio: boolean): Promise<MediaStream> {
    const audioConstraint: boolean | MediaTrackConstraints = includeAudio
      ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      : false;
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: this.buildCameraVideoConstraints(facing),
        audio: audioConstraint
      });
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
      if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        return await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: includeAudio });
      }
      throw err;
    }
  }

  private async applyActiveStreamQuality(): Promise<void> {
    const spec = this.resolveQualitySpec(this.streamQuality());
    const localVideoTrack = this.localStream()?.getVideoTracks()[0];
    if (localVideoTrack && typeof localVideoTrack.applyConstraints === 'function') {
      try {
        await localVideoTrack.applyConstraints({
          facingMode: this.cameraFacing(),
          width: { ideal: spec.width },
          height: { ideal: spec.height },
          frameRate: { ideal: spec.fps, max: spec.fps }
        });
      } catch {
        // Ignore if hardware cannot step to ultra-high constraint; sender bitrate still adjusts cleanly
      }
    }
    for (const pc of this.peerConnections.values()) {
      await this.applySenderVideoBitrate(pc);
    }
  }

  private async applySenderVideoBitrate(pc: RTCPeerConnection): Promise<void> {
    const spec = this.resolveQualitySpec(this.streamQuality());
    const videoSenders = pc.getSenders().filter((s) => s.track?.kind === 'video');
    for (const sender of videoSenders) {
      if (typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = spec.maxBitrate;
        params.encodings[0].maxFramerate = spec.fps;
        await sender.setParameters(params);
      } catch {}
    }
  }

  private buildHeaders(ctx: LiveRequestContext, json = true): Record<string, string> {
    const demoActive = isActiveDemoSandbox();
    const h: Record<string, string> = {
      'x-tenant-id': demoActive ? 'demo-school-sandbox' : (ctx.tenantId || 'tenant-root-platform'),
      'x-user-role': ctx.role || 'owner'
    };
    const demoToken = demoActive ? getActiveDemoToken() : '';
    if (demoToken) h['X-SCS-Demo-Token'] = demoToken;
    if (json) h['Content-Type'] = 'application/json';
    if (ctx.userId) h['x-user-id'] = ctx.userId;
    if (ctx.userName) h['x-user-name'] = ctx.userName;
    if (ctx.branchId && ctx.branchId !== 'ALL') h['x-branch-id'] = ctx.branchId;
    if (ctx.wingId && ctx.wingId !== 'ALL') h['x-wing-id'] = ctx.wingId;
    if (ctx.wingLocked) h['x-wing-scope-locked'] = 'true';
    if (ctx.studentGrade) h['x-student-grade'] = ctx.studentGrade;
    if (ctx.childId) h['x-child-id'] = ctx.childId;
    if (ctx.childName) h['x-child-name'] = ctx.childName;
    return h;
  }

  private cacheKeyFor(ctx: LiveRequestContext, slot: string): string {
    return `scs_live_cache_v1:${ctx.tenantId || 'root'}:${ctx.role || 'owner'}:${slot}`;
  }

  private readCache<T>(ctx: LiveRequestContext, slot: string): T | null {
    if (isActiveDemoSandbox()) return null;
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(this.cacheKeyFor(ctx, slot));
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  private writeCache(ctx: LiveRequestContext, slot: string, value: unknown): void {
    if (isActiveDemoSandbox()) return;
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.cacheKeyFor(ctx, slot), JSON.stringify(value));
    } catch {}
  }

  private enqueueOfflineMutation(url: string, headers: Record<string, string>, body: unknown): void {
    if (isActiveDemoSandbox()) return;
    if (typeof localStorage === 'undefined') return;
    try {
      const existing = JSON.parse(localStorage.getItem(this.outboxKey) || '[]') as Array<{
        url: string;
        headers: Record<string, string>;
        body: unknown;
      }>;
      existing.push({ url, headers, body });
      localStorage.setItem(this.outboxKey, JSON.stringify(existing.slice(-30)));
    } catch {}
  }

  async flushOfflineOutbox(): Promise<void> {
    if (isActiveDemoSandbox()) return;
    if (typeof localStorage === 'undefined' || typeof fetch === 'undefined') return;
    try {
      const queue = JSON.parse(localStorage.getItem(this.outboxKey) || '[]') as Array<{
        url: string;
        headers: Record<string, string>;
        body: unknown;
      }>;
      if (!Array.isArray(queue) || queue.length === 0) return;
      const remaining: typeof queue = [];
      for (let i = 0; i < queue.length; i++) {
        const job = queue[i];
        try {
          const res = await this.fetchWithTimeout(job.url, {
            method: 'POST',
            headers: job.headers,
            body: JSON.stringify(job.body)
          }, 4000);
          if (!res.ok) remaining.push(job);
        } catch {
          remaining.push(...queue.slice(i));
          break;
        }
      }
      localStorage.setItem(this.outboxKey, JSON.stringify(remaining));
    } catch {}
  }

  private async liveFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const method = String(init.method || 'GET').trim().toUpperCase();
    const demoActive = isActiveDemoSandbox();
    if (!demoActive && method !== 'GET' && method !== 'HEAD' && isOwnerAuditReadOnlyActive()) {
      const isSilentJoin =
        input.includes('/join-token') &&
        typeof init.body === 'string' &&
        init.body.includes('"observeMode":"silent"');
      if (!isSilentJoin) {
        return new Response(
          JSON.stringify({
            ok: false,
            blockedByAuditReadOnly: true,
            message: 'Audit Read-Only Preview: Live classroom changes are disabled while viewing another role portal.'
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }
    let nextInit = init;
    const demoToken = demoActive ? getActiveDemoToken() : '';
    if (demoToken) {
      const h = new Headers(init.headers || {});
      if (!h.has('X-SCS-Demo-Token')) h.set('X-SCS-Demo-Token', demoToken);
      nextInit = { ...init, headers: h };
    }
    const res = await fetch(input, nextInit);
    if (demoActive && res.status === 410) {
      notifyDemoSessionExpired();
    }
    return res;
  }

  private async fetchWithTimeout(input: string, init: RequestInit, timeoutMs = 4500): Promise<Response> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await this.liveFetch(input, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(t);
    }
  }

  async fetchPolicy(ctx: LiveRequestContext): Promise<{ ok: boolean; policy?: LivePolicyRecord; effectiveAccess?: LiveEffectiveAccess }> {
    try {
      const res = await this.fetchWithTimeout('/api/school/live-classes/policy', {
        headers: this.buildHeaders(ctx, false)
      });
      const json = await res.json();
      if (json?.ok) {
        this.writeCache(ctx, 'policy', json);
        if (json.policy?.recordingVault) {
          this.autoUploadEnabled.set(json.policy.recordingVault.autoUploadToServer !== false);
        }
        void this.flushOfflineOutbox();
      }
      return json;
    } catch {
      const cached = this.readCache<{ ok: boolean; policy?: LivePolicyRecord; effectiveAccess?: LiveEffectiveAccess }>(ctx, 'policy');
      return cached || { ok: false };
    }
  }

  async updatePolicy(ctx: LiveRequestContext, patch: Partial<LivePolicyRecord>): Promise<{ ok: boolean; policy?: LivePolicyRecord; message?: string }> {
    const res = await this.liveFetch('/api/school/live-classes/policy', {
      method: 'PUT',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify(patch)
    });
    const json = await res.json();
    if (json?.ok && json.policy?.recordingVault) {
      this.autoUploadEnabled.set(json.policy.recordingVault.autoUploadToServer !== false);
    }
    return json;
  }

  async updateAccessControl(
    ctx: LiveRequestContext,
    payload: {
      roleAccess?: Partial<LivePolicyRecord['roleAccess']>;
      userOverride?: Record<string, unknown>;
      revokeAllDelegated?: boolean;
      updatedBy?: string;
    }
  ): Promise<{ ok: boolean; revokedAll?: boolean; policy?: LivePolicyRecord; message?: string }> {
    const res = await this.liveFetch('/api/school/live-classes/access-control', {
      method: 'PUT',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async fetchRooms(ctx: LiveRequestContext, filters?: { status?: string; date?: string }): Promise<{
    ok: boolean;
    error?: string;
    message?: string;
    rooms?: LiveRoomRecord[];
    childClassStatuses?: LiveChildClassStatus[];
    summary?: {
      liveNow: number;
      scheduled: number;
      ended: number;
      endedToday?: number;
      withNotesCount?: number;
      totalParticipantsOnline: number;
    };
  }> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.date) params.set('date', filters.date);
    const qs = params.toString() ? `?${params.toString()}` : '';
    try {
      const res = await this.fetchWithTimeout(`/api/school/live-classes/rooms${qs}`, {
        headers: this.buildHeaders(ctx, false)
      });
      const json = await res.json();
      if (json?.ok && !qs) this.writeCache(ctx, 'rooms', json);
      return json;
    } catch {
      const cached = this.readCache<{
        ok: boolean;
        rooms?: LiveRoomRecord[];
        childClassStatuses?: LiveChildClassStatus[];
        summary?: {
          liveNow: number;
          scheduled: number;
          ended: number;
          endedToday?: number;
          withNotesCount?: number;
          totalParticipantsOnline: number;
        };
      }>(ctx, 'rooms');
      return cached || { ok: true, rooms: [], childClassStatuses: [] };
    }
  }

  async fetchRoomWhiteboard(ctx: LiveRequestContext, roomId: string): Promise<LiveRoomWhiteboardResponse> {
    try {
      const res = await this.fetchWithTimeout(
        `/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/whiteboard`,
        { headers: this.buildHeaders(ctx, false) }
      );
      const json = (await res.json()) as LiveRoomWhiteboardResponse;
      if (json?.ok) {
        this.writeCache(ctx, `wb:${roomId}`, json);
      }
      return json;
    } catch {
      const cached = this.readCache<LiveRoomWhiteboardResponse>(ctx, `wb:${roomId}`);
      return cached || { ok: false, strokes: [], itemsCount: 0, message: 'Unable to load saved whiteboard notes.' };
    }
  }

  async createRoom(ctx: LiveRequestContext, payload: Record<string, unknown>): Promise<{ ok: boolean; room?: LiveRoomRecord; error?: string; message?: string }> {
    const res = await this.liveFetch('/api/school/live-classes/rooms', {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async syncTimetable(ctx: LiveRequestContext, timetables: unknown[], scheduledDate?: string): Promise<{ ok: boolean; createdCount?: number; rooms?: LiveRoomRecord[]; message?: string }> {
    const res = await this.liveFetch('/api/school/live-classes/rooms/sync-timetable', {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ timetables, scheduledDate })
    });
    return res.json();
  }

  async startRoom(ctx: LiveRequestContext, roomId: string): Promise<{ ok: boolean; room?: LiveRoomRecord; error?: string; message?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/start`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ userId: ctx.userId, actorName: ctx.userName })
    });
    return res.json();
  }

  async requestJoinToken(
    ctx: LiveRequestContext,
    roomId: string,
    observeMode: 'visible' | 'silent' = 'visible'
  ): Promise<LiveJoinTokenResponse & { error?: string; message?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/join-token`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({
        userId: ctx.userId,
        userName: ctx.userName,
        grade: ctx.studentGrade,
        observeMode
      })
    });
    return res.json();
  }

  async assignSubstitute(ctx: LiveRequestContext, roomId: string, substituteTeacherId: string, substituteTeacherName: string): Promise<{ ok: boolean; room?: LiveRoomRecord; message?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/substitute`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ substituteTeacherId, substituteTeacherName })
    });
    return res.json();
  }

  async sendRoomControl(ctx: LiveRequestContext, roomId: string, action: 'lock' | 'unlock' | 'mute_all' | 'toggle_chat' | 'end_room'): Promise<{ ok: boolean; room?: LiveRoomRecord; message?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/controls`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ action })
    });
    return res.json();
  }

  async commitAttendance(ctx: LiveRequestContext, roomId: string): Promise<{ ok: boolean; committedCount?: number; date?: string; message?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/attendance-commit`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({})
    });
    return res.json();
  }

  async fetchRecordings(ctx: LiveRequestContext): Promise<{ ok: boolean; recordings?: LiveRecordingRecord[]; storageSummary?: LiveRecordingStorageSummary }> {
    try {
      const res = await this.fetchWithTimeout('/api/school/live-classes/recordings', {
        headers: this.buildHeaders(ctx, false)
      });
      const json = await res.json();
      if (json?.ok) {
        this.writeCache(ctx, 'recordings', json);
        if (json.storageSummary) {
          this.recordingStorageSummary.set(json.storageSummary);
          this.autoUploadEnabled.set(json.storageSummary.autoUploadToServer !== false);
        }
      }
      return json;
    } catch {
      const cached = this.readCache<{ ok: boolean; recordings?: LiveRecordingRecord[]; storageSummary?: LiveRecordingStorageSummary }>(ctx, 'recordings');
      return cached || { ok: true, recordings: [] };
    }
  }

  async createRecording(ctx: LiveRequestContext, payload: Record<string, unknown>): Promise<{ ok: boolean; recording?: LiveRecordingRecord; message?: string }> {
    const hdrs = this.buildHeaders(ctx);
    try {
      const res = await this.fetchWithTimeout('/api/school/live-classes/recordings', {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify(payload)
      });
      return await res.json();
    } catch {
      this.enqueueOfflineMutation('/api/school/live-classes/recordings', hdrs, payload);
      const localRec: LiveRecordingRecord = {
        id: `REC-OFF-${Date.now()}`,
        roomId: String(payload['roomId'] || ''),
        tenantId: ctx.tenantId || 'tenant-root-platform',
        branchId: ctx.branchId || 'BR-LHR-01',
        wingId: ctx.wingId || 'WNG-LHR-SR',
        title: String(payload['title'] || 'Offline Archived Lecture'),
        grade: String(payload['grade'] || ''),
        subject: String(payload['subject'] || ''),
        teacherName: String(payload['teacherName'] || ctx.userName || 'Teacher'),
        durationSeconds: Number(payload['durationSeconds'] || 0),
        fileUrl: String(payload['fileUrl'] || ''),
        storageProvider: 'local_vault',
        approvalStatus: ctx.role === 'owner' ? 'approved' : 'pending',
        approvedBy: ctx.role === 'owner' ? (ctx.userName || 'School Owner') : '',
        createdAt: new Date().toISOString()
      };
      const prev = this.readCache<{ ok: boolean; recordings?: LiveRecordingRecord[] }>(ctx, 'recordings')?.recordings || [];
      this.writeCache(ctx, 'recordings', { ok: true, recordings: [localRec, ...prev] });
      return { ok: true, recording: localRec };
    }
  }

  async updateRecordingStatus(ctx: LiveRequestContext, recordingId: string, approvalStatus: 'approved' | 'pending' | 'archived'): Promise<{ ok: boolean; id?: string; approvalStatus?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/recordings/${encodeURIComponent(recordingId)}`, {
      method: 'PATCH',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ approvalStatus })
    });
    return res.json();
  }

  async deleteRecording(ctx: LiveRequestContext, recordingId: string): Promise<{ ok: boolean; deletedId?: string; freedBytes?: number; storageSummary?: LiveRecordingStorageSummary; message?: string }> {
    const res = await this.liveFetch(`/api/school/live-classes/recordings/${encodeURIComponent(recordingId)}`, {
      method: 'DELETE',
      headers: this.buildHeaders(ctx, false)
    });
    const json = await res.json();
    if (json?.ok && json.storageSummary) {
      this.recordingStorageSummary.set(json.storageSummary);
    }
    return json;
  }

  async cleanupRecordings(ctx: LiveRequestContext, mode: 'expired' | 'purge_archived' = 'expired'): Promise<{ ok: boolean; purgedCount?: number; freedBytes?: number; storageSummary?: LiveRecordingStorageSummary; message?: string }> {
    const res = await this.liveFetch('/api/school/live-classes/recordings/cleanup', {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ mode })
    });
    const json = await res.json();
    if (json?.ok && json.storageSummary) {
      this.recordingStorageSummary.set(json.storageSummary);
    }
    return json;
  }

  async uploadRecordingBlob(
    ctx: LiveRequestContext,
    meta: {
      roomId?: string;
      title: string;
      grade?: string;
      subject?: string;
      teacherName?: string;
      durationSeconds?: number;
    },
    blob: Blob
  ): Promise<{ ok: boolean; recording?: LiveRecordingRecord; offlineFallback?: boolean; message?: string }> {
    if (!blob || blob.size === 0) {
      return { ok: false, message: 'Empty recording blob.' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.uploadRecordingNotice.set('Offline right now — saved on your device. Tap Sync to Vault once online.');
      return { ok: false, offlineFallback: true, message: 'Device is offline.' };
    }

    this.uploadingRecording.set(true);
    this.uploadRecordingNotice.set('Uploading lecture recording to School Replay Vault...');
    try {
      const qs = new URLSearchParams();
      if (meta.roomId) qs.set('roomId', meta.roomId);
      qs.set('title', meta.title);
      if (meta.grade) qs.set('grade', meta.grade);
      if (meta.subject) qs.set('subject', meta.subject);
      if (meta.teacherName) qs.set('teacherName', meta.teacherName);
      if (meta.durationSeconds) qs.set('durationSeconds', String(Math.max(1, Math.round(meta.durationSeconds))));

      const headers = this.buildHeaders(ctx, false);
      headers['Content-Type'] = blob.type || 'video/webm';

      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 120_000);
      try {
        const res = await this.liveFetch(`/api/school/live-classes/recordings/upload?${qs.toString()}`, {
          method: 'POST',
          headers,
          body: blob,
          signal: ctrl.signal
        });
        const json = (await res.json()) as {
          ok: boolean;
          recording?: LiveRecordingRecord;
          evictedCount?: number;
          storageSummary?: LiveRecordingStorageSummary;
          message?: string;
        };
        if (json?.storageSummary) {
          this.recordingStorageSummary.set(json.storageSummary);
        }
        if (json?.ok && json.recording) {
          const baseMsg =
            json.recording.approvalStatus === 'approved'
              ? 'Published to Student/Parent Replay Vault!'
              : 'Uploaded to School Vault (awaiting Principal/Owner approval for students).';
          this.uploadRecordingNotice.set(
            json.evictedCount && json.evictedCount > 0
              ? `${baseMsg} (${json.evictedCount} oldest expired/quota video(s) auto-freed).`
              : baseMsg
          );
        } else {
          this.uploadRecordingNotice.set(json?.message || 'Cloud vault upload failed — local copy is safe on your device.');
        }
        return json;
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      this.uploadRecordingNotice.set('Network interrupted during upload — local copy saved safely on your device.');
      return { ok: false, offlineFallback: true, message: 'Upload interrupted.' };
    } finally {
      this.uploadingRecording.set(false);
    }
  }

  async joinRoom(
    ctx: LiveRequestContext,
    roomId: string,
    observeMode: 'visible' | 'silent' = 'visible',
    options?: { skipLocalMedia?: boolean }
  ): Promise<{ ok: boolean; message?: string }> {
    this.leaveRoom();
    this.intentionalLeave = false;
    this.connectionState.set('connecting');
    this.connectionError.set('');
    this.mediaNotice.set('');
    this.mutedAllNotice.set('');
    this.uploadRecordingNotice.set('');

    try {
      const joinRes = await this.requestJoinToken(ctx, roomId, observeMode);
      if (!joinRes.ok || !joinRes.joinToken) {
        this.connectionState.set('error');
        this.connectionError.set(joinRes.message || 'Unable to authorize classroom join.');
        return { ok: false, message: joinRes.message || 'Unable to authorize classroom join.' };
      }

      this.activeRoom.set(joinRes.room);
      this.currentJoinToken = joinRes.joinToken;
      this.isStealthObserver.set(Boolean(joinRes.isStealthObserver));
      const canPubVideo = Boolean(joinRes.canPublish);
      const canPubAudio = Boolean(joinRes.canPublishAudio ?? joinRes.canPublish);
      this.canPublish.set(canPubVideo);
      this.canPublishAudio.set(canPubAudio);
      this.currentIceServers = joinRes.mediaConfig?.iceServers?.length
        ? joinRes.mediaConfig.iceServers
        : [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
          ];
      this.currentIceTransportPolicy = joinRes.mediaConfig?.iceTransportPolicy === 'relay' ? 'relay' : 'all';
      this.iceTransportMode.set(this.currentIceTransportPolicy);
      this.turnConfigured.set(Boolean(joinRes.mediaConfig?.turnConfigured));

      const useLivekit =
        joinRes.mediaConfig?.provider === 'livekit' &&
        Boolean(joinRes.mediaConfig?.livekitUrl) &&
        Boolean(joinRes.livekitToken);
      this.activeMediaTransport.set(useLivekit ? 'livekit' : 'webrtc_ws');
      this.currentLivekitUrl = useLivekit ? String(joinRes.mediaConfig.livekitUrl || '') : '';
      this.currentLivekitToken = useLivekit ? String(joinRes.livekitToken || '') : '';
      this.mediaTransportDetail.set(
        useLivekit
          ? 'High-Scale Classroom Ready'
          : joinRes.mediaConfig?.turnConfigured
            ? 'HD Classroom Connection Ready'
            : 'Live Audio & Video Ready'
      );

      if (!options?.skipLocalMedia && !joinRes.isStealthObserver && (canPubVideo || canPubAudio)) {
        await this.acquireInitialMedia(canPubAudio, canPubVideo);
      }

      this.openSignalingSocket(joinRes.mediaConfig?.wsPath || '/ws/live-room');
      if (useLivekit) {
        void this.connectLiveKitSfu();
      }
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to live session.';
      this.connectionState.set('error');
      this.connectionError.set(msg);
      return { ok: false, message: msg };
    }
  }

  private formatMediaError(err: unknown): string {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'Camera/Mic access blocked by browser or embedded frame. Allow Camera & Mic in browser permissions, or open the Shared App URL in Chrome/Safari and tap Start Video.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera or microphone found on this device. Whiteboard, Screen Share, Chat & watching Teacher video still work live.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Camera is currently busy in another app/tab. Close other camera apps and tap Start Video to retry.';
    }
    return 'Camera/Mic unavailable in this browser context. Tap Start Video or open the Shared App URL in Chrome/Safari.';
  }

  private async acquireInitialMedia(allowAudio = true, allowVideo = true): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.mediaNotice.set('Browser does not expose camera/microphone access here (use HTTPS or open Shared App URL in Chrome/Safari).');
      this.audioEnabled.set(false);
      this.videoEnabled.set(false);
      return;
    }

    const facing = this.cameraFacing();
    let lastError: unknown = null;

    // 1. Try combined video + audio when both are permitted
    if (allowVideo && allowAudio) {
      try {
        const stream = await this.acquireCameraStreamWithQuality(facing, true);
        this.setLocalMediaStream(stream, stream.getAudioTracks().length > 0, stream.getVideoTracks().length > 0);
        this.mediaNotice.set('');
        return;
      } catch (err) {
        lastError = err;
      }
    }

    // 2. Fallback: Camera-only (when video is allowed and mic failed/blocked)
    if (allowVideo) {
      try {
        const videoOnly = await this.acquireCameraStreamWithQuality(facing, false);
        this.setLocalMediaStream(videoOnly, false, videoOnly.getVideoTracks().length > 0);
        if (allowAudio) {
          this.mediaNotice.set('Camera opened without microphone. Tap Unmute Mic if your device has a mic.');
        } else {
          this.mediaNotice.set('');
        }
        return;
      } catch (err) {
        lastError = err;
      }
    }

    // 3. Fallback (or audio-only participant): Mic-only
    if (allowAudio) {
      try {
        const audioOnly = await this.acquireMicrophoneStream();
        this.setLocalMediaStream(audioOnly, audioOnly.getAudioTracks().length > 0, false);
        this.mediaNotice.set(allowVideo ? 'Microphone opened, camera unavailable. Tap Start Video to retry camera.' : '');
        return;
      } catch (err) {
        lastError = err;
      }
    }

    this.audioEnabled.set(false);
    this.videoEnabled.set(false);
    if (lastError) {
      this.mediaNotice.set(this.formatMediaError(lastError));
    }
  }

  private setLocalMediaStream(stream: MediaStream, hasAudio: boolean, hasVideo: boolean): void {
    const prev = this.localStream();
    if (prev && prev !== stream) {
      prev.getTracks().forEach((t) => t.stop());
    }
    this.localStream.set(stream);
    this.audioEnabled.set(hasAudio);
    this.videoEnabled.set(hasVideo);
  }

  async retryMediaCapture(): Promise<void> {
    if (this.isStealthObserver() || (!this.canPublish() && !this.canPublishAudio())) return;
    await this.acquireInitialMedia(this.canPublishAudio(), this.canPublish());
    const local = this.localStream();
    if (local) {
      for (const track of local.getTracks()) {
        await this.attachOutboundTrack(track, local);
      }
    }
    this.emitMediaState();
  }

  private openSignalingSocket(wsPath = '/ws/live-room'): void {
    if (typeof window === 'undefined' || !this.currentJoinToken) return;
    if (isActiveDemoSandbox() || String(this.currentJoinToken).startsWith('demo-room-')) {
      this.connectionState.set('connected');
      this.connectionError.set('');
      this.emitMediaState();
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const wsUrl = resolveNativeWebSocketUrl(wsPath, this.currentJoinToken);
    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      this.connectionState.set('connected');
      this.connectionError.set('');
      this.emitMediaState();
    };

    socket.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data || '{}'));
        this.handleSignalingMessage(msg);
      } catch {}
    };

    socket.onclose = (evt) => {
      if (this.intentionalLeave || evt.code === 4001 || evt.code === 4003 || this.connectionState() === 'ended') {
        return;
      }
      this.connectionState.set('reconnecting');
      this.reconnectTimer = setTimeout(() => {
        if (!this.intentionalLeave && this.currentJoinToken) {
          this.openSignalingSocket(wsPath);
        }
      }, 2200);
    };

    socket.onerror = () => {
      if (this.connectionState() === 'connecting') {
        this.connectionError.set('Live signaling connection interrupted. Retrying...');
      }
    };
  }

  private async connectLiveKitSfu(): Promise<void> {
    if (!this.currentLivekitUrl || !this.currentLivekitToken || typeof window === 'undefined') return;
    if (this.livekitRoom) {
      try { await this.livekitRoom.disconnect(); } catch {}
      this.livekitRoom = null;
    }

    const lkRoom = new Room({
      adaptiveStream: true,
      dynacast: true
    });
    this.livekitRoom = lkRoom;

    const addRemoteTrack = (participant: RemoteParticipant, track: RemoteTrack) => {
      const key = participant.identity || participant.sid;
      if (!key || !track.mediaStreamTrack) return;
      this.remoteStreams.update((map) => {
        const existing = map[key];
        const tracks = existing ? [...existing.getTracks().filter((t) => t.id !== track.mediaStreamTrack.id)] : [];
        tracks.push(track.mediaStreamTrack);
        return { ...map, [key]: new MediaStream(tracks) };
      });
    };

    const removeRemoteTrack = (participant: RemoteParticipant, track: RemoteTrack) => {
      const key = participant.identity || participant.sid;
      if (!key) return;
      this.remoteStreams.update((map) => {
        const existing = map[key];
        if (!existing) return map;
        const remaining = existing.getTracks().filter((t) => t.id !== track.mediaStreamTrack?.id);
        const copy = { ...map };
        if (remaining.length === 0) delete copy[key];
        else copy[key] = new MediaStream(remaining);
        return copy;
      });
    };

    lkRoom.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      addRemoteTrack(participant, track);
    });
    lkRoom.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      removeRemoteTrack(participant, track);
    });
    lkRoom.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      const key = participant.identity || participant.sid;
      if (!key) return;
      this.remoteStreams.update((map) => {
        if (!(key in map)) return map;
        const copy = { ...map };
        delete copy[key];
        return copy;
      });
    });
    lkRoom.on(RoomEvent.Reconnecting, () => {
      this.mediaTransportDetail.set('Reconnecting Classroom Video...');
    });
    lkRoom.on(RoomEvent.Reconnected, () => {
      this.mediaTransportDetail.set('High-Scale Classroom Ready');
    });

    try {
      await lkRoom.connect(this.currentLivekitUrl, this.currentLivekitToken);
      this.mediaTransportDetail.set('Classroom Video Connected');

      if (!this.isStealthObserver() && (this.canPublish() || this.canPublishAudio())) {
        const local = this.localStream();
        if (local) {
          for (const t of local.getTracks()) {
            await this.publishTrackToLiveKit(t);
          }
        }
        const screen = this.screenStream();
        if (screen && this.canPublish()) {
          for (const t of screen.getVideoTracks()) {
            await this.publishTrackToLiveKit(t, Track.Source.ScreenShare);
          }
        }
      }
    } catch {
      this.mediaNotice.set('Video server connection failed — Whiteboard & Chat stay active. Tap Refresh Audio/Video to retry.');
      this.mediaTransportDetail.set('Audio/Video Needs Refresh');
    }
  }

  private async publishTrackToLiveKit(track: MediaStreamTrack, explicitSource?: Track.Source): Promise<void> {
    const allowed = track.kind === 'audio' ? this.canPublishAudio() : this.canPublish();
    if (!this.livekitRoom || this.livekitRoom.state !== 'connected' || this.isStealthObserver() || !allowed) return;
    const source =
      explicitSource ||
      (track.kind === 'audio' ? Track.Source.Microphone : Track.Source.Camera);

    try {
      const existingPub = Array.from(this.livekitRoom.localParticipant.trackPublications.values()).find(
        (pub: LocalTrackPublication) => pub.source === source
      );
      if (existingPub?.track) {
        if (existingPub.track.mediaStreamTrack?.id === track.id) return;
        await this.livekitRoom.localParticipant.unpublishTrack(existingPub.track);
      }
      await this.livekitRoom.localParticipant.publishTrack(track, { source });
    } catch {}
  }

  private async unpublishLiveKitSource(source: Track.Source): Promise<void> {
    if (!this.livekitRoom || this.livekitRoom.state !== 'connected') return;
    try {
      const pub = Array.from(this.livekitRoom.localParticipant.trackPublications.values()).find(
        (p: LocalTrackPublication) => p.source === source
      );
      if (pub?.track) {
        await this.livekitRoom.localParticipant.unpublishTrack(pub.track);
      }
    } catch {}
  }

  async reconnectMedia(): Promise<void> {
    if (this.activeMediaTransport() === 'livekit') {
      await this.connectLiveKitSfu();
      return;
    }
    this.mediaTransportDetail.set('Refreshing Audio & Video...');
    for (const [peerId, pc] of this.peerConnections.entries()) {
      this.peerRestartAttempts.set(peerId, 0);
      await this.attemptIceRestart(peerId, pc);
    }
    if (this.peerConnections.size === 0) {
      const selfId = this.selfPeerId();
      for (const p of this.roster()) {
        if (p.peerId && p.peerId !== selfId) {
          void this.initiateOfferToPeer(p.peerId);
        }
      }
    }
  }

  private handleSignalingMessage(msg: any): void {
    const type = String(msg?.type || '');
    if (type === 'room:state') {
      this.selfPeerId.set(String(msg.selfPeerId || ''));
      this.roster.set(Array.isArray(msg.roster) ? msg.roster : []);
      this.chatMessages.set(Array.isArray(msg.chatHistory) ? msg.chatHistory : []);
      this.whiteboardStrokes.set(Array.isArray(msg.whiteboardStrokes) ? msg.whiteboardStrokes : []);
      this.activePoll.set(msg.activePoll || null);
      if (this.activeMediaTransport() !== 'livekit') {
        const peers: LivePeerInfo[] = Array.isArray(msg.roster) ? msg.roster : [];
        for (const p of peers) {
          if (p.peerId !== msg.selfPeerId) {
            void this.initiateOfferToPeer(p.peerId);
          }
        }
      }
      return;
    }

    if (type === 'peer:joined' && msg.peer) {
      const peer: LivePeerInfo = msg.peer;
      this.roster.update((list) => (list.some((x) => x.peerId === peer.peerId) ? list : [...list, peer]));
      if (this.activeMediaTransport() !== 'livekit' && this.isStealthObserver() && peer.peerId !== this.selfPeerId()) {
        void this.initiateOfferToPeer(peer.peerId);
      }
      return;
    }

    if (type === 'peer:updated' && msg.peer) {
      const peer: LivePeerInfo = msg.peer;
      this.roster.update((list) => list.map((x) => (x.peerId === peer.peerId ? peer : x)));
      return;
    }

    if (type === 'peer:left' && msg.peerId) {
      const pid = String(msg.peerId);
      this.roster.update((list) => list.filter((x) => x.peerId !== pid));
      this.closePeerConnection(pid);
      return;
    }

    if (type === 'room:roster' && Array.isArray(msg.roster)) {
      this.roster.set(msg.roster);
      return;
    }

    if (type === 'chat:message' && msg.chat) {
      const chat: LiveChatMessage = msg.chat;
      this.chatMessages.update((list) => (list.some((c) => c.id === chat.id) ? list : [...list, chat]));
      return;
    }

    if (type === 'wb:stroke' && msg.stroke) {
      const stroke: LiveWhiteboardStroke = msg.stroke;
      this.whiteboardStrokes.update((list) => (list.some((s) => s.id === stroke.id) ? list : [...list, stroke]));
      return;
    }

    if (type === 'wb:undo') {
      const removedId = String(msg.removedId || '').trim();
      this.whiteboardStrokes.update((list) => {
        if (removedId) {
          return list.filter((s) => s.id !== removedId);
        }
        return list.slice(0, -1);
      });
      return;
    }

    if (type === 'wb:clear') {
      this.whiteboardStrokes.set([]);
      return;
    }

    if (type === 'poll:updated') {
      this.activePoll.set(msg.poll || null);
      return;
    }

    if (type === 'room:policy_sync') {
      const current = this.activeRoom();
      if (current) {
        this.activeRoom.set({
          ...current,
          isLocked: typeof msg.isLocked === 'boolean' ? msg.isLocked : current.isLocked,
          allowChat: typeof msg.allowChat === 'boolean' ? msg.allowChat : current.allowChat
        });
      }
      return;
    }

    if (type === 'room:muted_all' || type === 'peer:force_muted') {
      if (!this.isStealthObserver()) {
        const local = this.localStream();
        if (local) {
          local.getAudioTracks().forEach((t) => { t.enabled = false; });
        }
        this.audioEnabled.set(false);
        this.mutedAllNotice.set(`Microphone muted by ${msg.by || 'Host'}`);
      }
      return;
    }

    if (type === 'room:unmuted_all' || type === 'peer:unmuted_by_host') {
      if (!this.isStealthObserver()) {
        this.canPublishAudio.set(true);
        this.mutedAllNotice.set('');
      }
      return;
    }

    if (type === 'room:ended' || type === 'room:kicked') {
      this.connectionState.set('ended');
      this.connectionError.set(type === 'room:kicked' ? (msg.reason || 'Removed from session.') : `Session ended by ${msg.by || 'Host'}.`);
      this.teardownMediaAndPeers();
      return;
    }

    if (this.activeMediaTransport() === 'livekit') return;

    if (type === 'signal:offer' && msg.fromPeerId && msg.sdp) {
      void this.handleRemoteOffer(String(msg.fromPeerId), msg.sdp);
      return;
    }

    if (type === 'signal:answer' && msg.fromPeerId && msg.sdp) {
      const pc = this.peerConnections.get(String(msg.fromPeerId));
      if (pc && pc.signalingState !== 'stable') {
        void pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
      }
      return;
    }

    if (type === 'signal:ice' && msg.fromPeerId && msg.candidate) {
      const pc = this.peerConnections.get(String(msg.fromPeerId));
      if (pc) {
        void pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      }
    }
  }

  private getOrCreatePeerConnection(remotePeerId: string, forIncomingOffer = false): RTCPeerConnection | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const existing = this.peerConnections.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: this.currentIceServers,
      iceTransportPolicy: this.currentIceTransportPolicy
    });
    this.peerConnections.set(remotePeerId, pc);

    const activeMedia = this.screenStream() || this.localStream();
    const audioTrack = this.localStream()?.getAudioTracks()[0] || activeMedia?.getAudioTracks()[0] || null;
    const videoTrack = activeMedia?.getVideoTracks()[0] || null;

    if (!forIncomingOffer) {
      if (!this.isStealthObserver() && (this.canPublish() || this.canPublishAudio())) {
        if (audioTrack && this.canPublishAudio()) {
          pc.addTrack(audioTrack, this.localStream() || activeMedia!);
        } else {
          try { pc.addTransceiver('audio', { direction: this.canPublishAudio() ? 'sendrecv' : 'recvonly' }); } catch {}
        }
        if (videoTrack && activeMedia && this.canPublish()) {
          pc.addTrack(videoTrack, activeMedia);
          void this.applySenderVideoBitrate(pc);
        } else {
          try { pc.addTransceiver('video', { direction: this.canPublish() ? 'sendrecv' : 'recvonly' }); } catch {}
        }
      } else {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {}
      }
    }

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        this.sendWs({ type: 'signal:ice', targetPeerId: remotePeerId, candidate: evt.candidate });
      }
    };

    pc.ontrack = (evt) => {
      const incomingTracks = evt.streams?.[0]?.getTracks()?.length
        ? evt.streams[0].getTracks()
        : [evt.track];
      this.remoteStreams.update((map) => {
        const existing = map[remotePeerId];
        const merged = existing
          ? existing.getTracks().filter((t) => t.readyState !== 'ended' && !incomingTracks.some((inc) => inc.id === t.id))
          : [];
        for (const inc of incomingTracks) {
          if (inc && !merged.some((t) => t.id === inc.id)) {
            merged.push(inc);
          }
        }
        return { ...map, [remotePeerId]: new MediaStream(merged) };
      });
    };

    pc.oniceconnectionstatechange = () => {
      const iceState = pc.iceConnectionState;
      if (iceState === 'connected' || iceState === 'completed') {
        this.peerRestartAttempts.delete(remotePeerId);
        const timer = this.peerRestartTimers.get(remotePeerId);
        if (timer) {
          clearTimeout(timer);
          this.peerRestartTimers.delete(remotePeerId);
        }
        this.mediaTransportDetail.set(
          this.turnConfigured() ? 'HD Classroom Connected' : 'Live Audio & Video Connected'
        );
      } else if (iceState === 'disconnected') {
        if (!this.peerRestartTimers.has(remotePeerId)) {
          this.mediaTransportDetail.set('Weak Signal — Reconnecting...');
          const t = setTimeout(() => {
            this.peerRestartTimers.delete(remotePeerId);
            if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
              void this.attemptIceRestart(remotePeerId, pc);
            }
          }, 1500);
          this.peerRestartTimers.set(remotePeerId, t);
        }
      } else if (iceState === 'failed') {
        void this.attemptIceRestart(remotePeerId, pc);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'closed') {
        this.closePeerConnection(remotePeerId);
      } else if (pc.connectionState === 'failed') {
        void this.attemptIceRestart(remotePeerId, pc);
      }
    };

    return pc;
  }

  private async attemptIceRestart(remotePeerId: string, pc: RTCPeerConnection): Promise<void> {
    if (this.intentionalLeave || pc.signalingState === 'closed') return;
    const attempts = this.peerRestartAttempts.get(remotePeerId) || 0;
    if (attempts >= 2) {
      this.closePeerConnection(remotePeerId);
      return;
    }
    this.peerRestartAttempts.set(remotePeerId, attempts + 1);
    this.mediaTransportDetail.set(`Reconnecting Audio/Video (${attempts + 1}/2)...`);
    try {
      if (typeof pc.restartIce === 'function') {
        pc.restartIce();
      }
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      this.sendWs({ type: 'signal:offer', targetPeerId: remotePeerId, sdp: pc.localDescription });
    } catch {
      this.closePeerConnection(remotePeerId);
    }
  }

  private async initiateOfferToPeer(remotePeerId: string): Promise<void> {
    const pc = this.getOrCreatePeerConnection(remotePeerId);
    if (!pc) return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendWs({ type: 'signal:offer', targetPeerId: remotePeerId, sdp: pc.localDescription });
    } catch {}
  }

  private async handleRemoteOffer(remotePeerId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const isNewPc = !this.peerConnections.has(remotePeerId);
    const pc = this.getOrCreatePeerConnection(remotePeerId, isNewPc);
    if (!pc) return;
    try {
      if (pc.signalingState !== 'stable') {
        try { await pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit); } catch {}
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));

      if (!this.isStealthObserver()) {
        const activeMedia = this.screenStream() || this.localStream();
        const audioTrack = this.localStream()?.getAudioTracks()[0] || activeMedia?.getAudioTracks()[0] || null;
        const videoTrack = activeMedia?.getVideoTracks()[0] || null;

        for (const t of pc.getTransceivers()) {
          const kind = t.receiver?.track?.kind || t.sender?.track?.kind;
          if (kind === 'audio' && this.canPublishAudio()) {
            t.direction = 'sendrecv';
            if (audioTrack && t.sender?.track?.id !== audioTrack.id) {
              await t.sender.replaceTrack(audioTrack).catch(() => {});
            }
          } else if (kind === 'video' && this.canPublish()) {
            t.direction = 'sendrecv';
            if (videoTrack && t.sender?.track?.id !== videoTrack.id) {
              await t.sender.replaceTrack(videoTrack).catch(() => {});
            }
          }
        }
        if (videoTrack && this.canPublish()) {
          void this.applySenderVideoBitrate(pc);
        }
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.sendWs({ type: 'signal:answer', targetPeerId: remotePeerId, sdp: pc.localDescription });
    } catch {}
  }

  private closePeerConnection(remotePeerId: string): void {
    const timer = this.peerRestartTimers.get(remotePeerId);
    if (timer) {
      clearTimeout(timer);
      this.peerRestartTimers.delete(remotePeerId);
    }
    this.peerRestartAttempts.delete(remotePeerId);
    const pc = this.peerConnections.get(remotePeerId);
    if (pc) {
      try { pc.close(); } catch {}
      this.peerConnections.delete(remotePeerId);
    }
    this.remoteStreams.update((map) => {
      if (!(remotePeerId in map)) return map;
      const copy = { ...map };
      delete copy[remotePeerId];
      return copy;
    });
  }

  private async attachOutboundTrack(track: MediaStreamTrack, stream: MediaStream): Promise<void> {
    if (this.activeMediaTransport() === 'livekit') {
      await this.publishTrackToLiveKit(track);
      return;
    }
    for (const [peerId, pc] of this.peerConnections.entries()) {
      const transceivers = pc.getTransceivers().filter(
        (t) => t.sender?.track?.kind === track.kind || t.receiver?.track?.kind === track.kind
      );
      const transceiver = transceivers.find((t) => t.mid !== null) || transceivers[0];
      if (transceiver?.sender) {
        try {
          const needsRenegotiation =
            transceiver.mid === null ||
            (transceiver.currentDirection !== 'sendrecv' && transceiver.currentDirection !== 'sendonly');
          if (transceiver.direction === 'recvonly' || transceiver.direction === 'inactive') {
            transceiver.direction = 'sendrecv';
          }
          await transceiver.sender.replaceTrack(track);
          if (track.kind === 'video') {
            await this.applySenderVideoBitrate(pc);
          }
          if (needsRenegotiation) {
            await this.initiateOfferToPeer(peerId);
          }
          continue;
        } catch {}
      }
      const sender = pc.getSenders().find((s) => s.track?.kind === track.kind);
      if (sender) {
        try {
          await sender.replaceTrack(track);
          continue;
        } catch {}
      }
      try {
        pc.addTrack(track, stream);
        if (track.kind === 'video') {
          await this.applySenderVideoBitrate(pc);
        }
        await this.initiateOfferToPeer(peerId);
      } catch {}
    }
  }

  async toggleAudio(): Promise<void> {
    if (this.isStealthObserver()) return;
    const local = this.localStream();
    const next = !this.audioEnabled();
    if (!next) {
      if (local) {
        local.getAudioTracks().forEach((t) => { t.enabled = false; });
      }
      this.audioEnabled.set(false);
      this.mutedAllNotice.set('');
      this.emitMediaState();
      return;
    }

    const selfId = this.selfPeerId();
    const selfPeer = selfId ? this.roster().find((p) => p.peerId === selfId) : null;
    if (selfPeer?.isMutedByHost) {
      this.mutedAllNotice.set('Your microphone was muted by the Host.');
      this.audioEnabled.set(false);
      return;
    }
    if (!this.canPublishAudio()) {
      this.mediaNotice.set('Participant microphone is disabled in this room by the Host.');
      this.audioEnabled.set(false);
      return;
    }

    const existingTrack = local?.getAudioTracks().find((t) => t.readyState === 'live');
    if (existingTrack) {
      existingTrack.enabled = true;
      if (local) {
        await this.attachOutboundTrack(existingTrack, local);
      }
      this.audioEnabled.set(true);
      this.mutedAllNotice.set('');
      this.emitMediaState();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.mediaNotice.set('Microphone cannot be opened in this preview frame. Open Shared App URL in Chrome/Safari.');
      return;
    }

    try {
      const micStream = await this.acquireMicrophoneStream();
      const micTrack = micStream.getAudioTracks()[0];
      if (micTrack) {
        const merged = new MediaStream([...(local ? local.getVideoTracks() : []), micTrack]);
        this.localStream.set(merged);
        await this.attachOutboundTrack(micTrack, merged);
        this.mediaNotice.set('');
        this.audioEnabled.set(true);
        this.mutedAllNotice.set('');
        this.emitMediaState();
      }
    } catch (err) {
      this.audioEnabled.set(false);
      this.mediaNotice.set(this.formatMediaError(err));
    }
  }

  async toggleVideo(): Promise<void> {
    if (this.isStealthObserver() || !this.canPublish()) return;
    const local = this.localStream();
    const next = !this.videoEnabled();

    if (!next) {
      if (local) {
        local.getVideoTracks().forEach((t) => { t.enabled = false; });
      }
      this.videoEnabled.set(false);
      this.emitMediaState();
      return;
    }

    const existingTrack = local?.getVideoTracks().find((t) => t.readyState === 'live');
    if (existingTrack) {
      existingTrack.enabled = true;
      this.videoEnabled.set(true);
      this.emitMediaState();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.mediaNotice.set('Camera cannot be opened in this preview frame. Open Shared App URL in Chrome/Safari.');
      return;
    }

    try {
      const camStream = await this.acquireCameraStreamWithQuality(this.cameraFacing(), false);
      const camTrack = camStream.getVideoTracks()[0];
      if (camTrack) {
        const merged = new MediaStream([...(local ? local.getAudioTracks() : []), camTrack]);
        this.localStream.set(merged);
        if (!this.screenSharing()) {
          await this.attachOutboundTrack(camTrack, merged);
        }
        this.mediaNotice.set('');
        this.videoEnabled.set(true);
        this.emitMediaState();
      }
    } catch (err) {
      this.videoEnabled.set(false);
      this.mediaNotice.set(this.formatMediaError(err));
    }
  }

  async switchCamera(): Promise<void> {
    if (this.isStealthObserver() || !this.canPublish()) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    const nextFacing = this.cameraFacing() === 'user' ? 'environment' : 'user';
    const prev = this.localStream();
    if (prev) {
      prev.getVideoTracks().forEach((t) => t.stop());
    }
    try {
      const camStream = await this.acquireCameraStreamWithQuality(nextFacing, false);
      const camTrack = camStream.getVideoTracks()[0];
      if (camTrack) {
        this.cameraFacing.set(nextFacing);
        const merged = new MediaStream([...(prev ? prev.getAudioTracks() : []), camTrack]);
        this.localStream.set(merged);
        if (!this.screenSharing()) {
          await this.attachOutboundTrack(camTrack, merged);
        }
        this.mediaNotice.set('');
        this.videoEnabled.set(true);
        this.emitMediaState();
      }
    } catch (err) {
      this.mediaNotice.set(this.formatMediaError(err));
    }
  }

  async toggleScreenShare(): Promise<void> {
    if (this.isStealthObserver() || !this.canPublish()) return;
    if (this.screenSharing()) {
      const screen = this.screenStream();
      if (screen) {
        screen.getTracks().forEach((t) => t.stop());
      }
      this.screenStream.set(null);
      this.screenSharing.set(false);
      if (this.activeMediaTransport() === 'livekit') {
        await this.unpublishLiveKitSource(Track.Source.ScreenShare);
      } else {
        await this.replaceOutboundVideoTrack(this.localStream()?.getVideoTracks()[0] || null);
      }
      this.emitMediaState();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      this.mediaNotice.set('Screen Share is supported on desktop browsers (use Whiteboard on mobile).');
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = display.getVideoTracks()[0];
      if (screenTrack) {
        screenTrack.onended = () => {
          if (this.screenSharing()) void this.toggleScreenShare();
        };
      }
      this.screenStream.set(display);
      this.screenSharing.set(true);
      if (this.activeMediaTransport() === 'livekit' && screenTrack) {
        await this.publishTrackToLiveKit(screenTrack, Track.Source.ScreenShare);
      } else {
        await this.replaceOutboundVideoTrack(screenTrack || null);
      }
      this.emitMediaState();
    } catch {}
  }

  private async replaceOutboundVideoTrack(newTrack: MediaStreamTrack | null): Promise<void> {
    if (this.activeMediaTransport() === 'livekit') {
      if (newTrack) {
        await this.publishTrackToLiveKit(newTrack, Track.Source.Camera);
      }
      return;
    }
    for (const [peerId, pc] of this.peerConnections.entries()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        try {
          await sender.replaceTrack(newTrack);
          await this.applySenderVideoBitrate(pc);
        } catch {}
      } else if (newTrack && this.localStream()) {
        try {
          pc.addTrack(newTrack, this.localStream()!);
          await this.initiateOfferToPeer(peerId);
        } catch {}
      }
    }
  }

  toggleHandRaise(): void {
    if (this.isStealthObserver()) return;
    const next = !this.handRaised();
    this.handRaised.set(next);
    this.sendWs({ type: 'hand:raise', raised: next });
  }

  sendChatMessage(message: string): void {
    if (this.isStealthObserver()) return;
    const trimmed = String(message || '').trim();
    if (!trimmed) return;
    this.sendWs({
      type: 'chat:send',
      id: `CHT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      message: trimmed
    });
  }

  pushWhiteboardStroke(stroke: LiveWhiteboardStroke): void {
    if (this.isStealthObserver()) return;
    this.whiteboardStrokes.update((list) => [...list, stroke]);
    this.sendWs({ type: 'wb:stroke', stroke });
  }

  undoWhiteboardStroke(): void {
    if (this.isStealthObserver()) return;
    const current = this.whiteboardStrokes();
    if (current.length === 0) return;
    const last = current[current.length - 1];
    this.whiteboardStrokes.set(current.slice(0, -1));
    this.sendWs({ type: 'wb:undo', removedId: last.id });
  }

  clearWhiteboard(): void {
    if (this.isStealthObserver()) return;
    this.whiteboardStrokes.set([]);
    this.sendWs({ type: 'wb:clear' });
  }

  launchPoll(question: string, options: string[]): void {
    if (this.isStealthObserver()) return;
    this.sendWs({ type: 'poll:launch', question, options });
  }

  votePoll(optionId: string): void {
    if (this.isStealthObserver()) return;
    this.sendWs({ type: 'poll:vote', optionId });
  }

  closePoll(): void {
    if (this.isStealthObserver()) return;
    this.activePoll.set(null);
    this.sendWs({ type: 'poll:close' });
  }

  syncRoomFlags(flags: { isLocked?: boolean; allowChat?: boolean }): void {
    if (this.isStealthObserver()) return;
    const current = this.activeRoom();
    if (current) {
      this.activeRoom.set({
        ...current,
        isLocked: typeof flags.isLocked === 'boolean' ? flags.isLocked : current.isLocked,
        allowChat: typeof flags.allowChat === 'boolean' ? flags.allowChat : current.allowChat
      });
    }
    this.sendWs({ type: 'room:policy_sync', ...flags });
  }

  issueHostWsControl(action: 'mute_all' | 'mute_peer' | 'unmute_all' | 'unmute_peer' | 'kick_peer' | 'end_room', targetPeerId = ''): void {
    this.sendWs({ type: 'host:control', action, targetPeerId });
  }

  private emitMediaState(): void {
    this.sendWs({
      type: 'media:state',
      audioEnabled: this.audioEnabled(),
      videoEnabled: this.videoEnabled(),
      screenSharing: this.screenSharing()
    });
  }

  private sendWs(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {}
    }
  }

  private teardownMediaAndPeers(): void {
    for (const timer of this.peerRestartTimers.values()) {
      clearTimeout(timer);
    }
    this.peerRestartTimers.clear();
    this.peerRestartAttempts.clear();

    for (const pc of this.peerConnections.values()) {
      try { pc.close(); } catch {}
    }
    this.peerConnections.clear();

    if (this.livekitRoom) {
      try { void this.livekitRoom.disconnect(); } catch {}
      this.livekitRoom = null;
    }

    this.remoteStreams.set({});

    const local = this.localStream();
    if (local) {
      local.getTracks().forEach((t) => t.stop());
      this.localStream.set(null);
    }
    const screen = this.screenStream();
    if (screen) {
      screen.getTracks().forEach((t) => t.stop());
      this.screenStream.set(null);
    }
  }

  leaveRoom(): void {
    this.intentionalLeave = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try { this.ws.close(1000, 'User left room'); } catch {}
      this.ws = null;
    }
    this.teardownMediaAndPeers();
    this.activeRoom.set(null);
    this.connectionState.set('idle');
    this.connectionError.set('');
    this.mediaNotice.set('');
    this.selfPeerId.set('');
    this.roster.set([]);
    this.chatMessages.set([]);
    this.whiteboardStrokes.set([]);
    this.activePoll.set(null);
    this.audioEnabled.set(false);
    this.videoEnabled.set(false);
    this.canPublish.set(false);
    this.canPublishAudio.set(false);
    this.screenSharing.set(false);
    this.handRaised.set(false);
    this.activeMediaTransport.set('webrtc_ws');
    this.currentLivekitUrl = '';
    this.currentLivekitToken = '';
  }
}
