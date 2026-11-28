import { Injectable, signal } from '@angular/core';
import {
  LiveChatMessage,
  LiveEffectiveAccess,
  LiveJoinTokenResponse,
  LivePeerInfo,
  LivePolicyRecord,
  LiveRecordingRecord,
  LiveRequestContext,
  LiveRoomRecord,
  LiveWhiteboardStroke
} from '../models/school-live-class.models';

export type LiveConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';

@Injectable({ providedIn: 'root' })
export class SchoolLiveRoomService {
  readonly activeRoom = signal<LiveRoomRecord | null>(null);
  readonly connectionState = signal<LiveConnectionState>('idle');
  readonly connectionError = signal<string>('');
  readonly selfPeerId = signal<string>('');
  readonly isStealthObserver = signal<boolean>(false);
  readonly canPublish = signal<boolean>(false);

  readonly roster = signal<LivePeerInfo[]>([]);
  readonly chatMessages = signal<LiveChatMessage[]>([]);
  readonly whiteboardStrokes = signal<LiveWhiteboardStroke[]>([]);
  readonly localStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly remoteStreams = signal<Record<string, MediaStream>>({});

  readonly audioEnabled = signal<boolean>(false);
  readonly videoEnabled = signal<boolean>(false);
  readonly screenSharing = signal<boolean>(false);
  readonly handRaised = signal<boolean>(false);
  readonly mutedAllNotice = signal<string>('');

  private ws: WebSocket | null = null;
  private peerConnections = new Map<string, RTCPeerConnection>();
  private currentCtx: LiveRequestContext | null = null;
  private currentJoinToken = '';
  private currentIceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalLeave = false;

  private buildHeaders(ctx: LiveRequestContext, json = true): Record<string, string> {
    const h: Record<string, string> = {
      'x-tenant-id': ctx.tenantId || 'tenant-root-platform',
      'x-user-role': ctx.role || 'owner'
    };
    if (json) h['Content-Type'] = 'application/json';
    if (ctx.userId) h['x-user-id'] = ctx.userId;
    if (ctx.userName) h['x-user-name'] = ctx.userName;
    if (ctx.branchId && ctx.branchId !== 'ALL') h['x-branch-id'] = ctx.branchId;
    if (ctx.wingId && ctx.wingId !== 'ALL') h['x-wing-id'] = ctx.wingId;
    if (ctx.wingLocked) h['x-wing-scope-locked'] = 'true';
    if (ctx.studentGrade) h['x-student-grade'] = ctx.studentGrade;
    return h;
  }

  async fetchPolicy(ctx: LiveRequestContext): Promise<{ ok: boolean; policy?: LivePolicyRecord; effectiveAccess?: LiveEffectiveAccess }> {
    const res = await fetch('/api/school/live-classes/policy', {
      headers: this.buildHeaders(ctx, false)
    });
    return res.json();
  }

  async updatePolicy(ctx: LiveRequestContext, patch: Partial<LivePolicyRecord>): Promise<{ ok: boolean; policy?: LivePolicyRecord; message?: string }> {
    const res = await fetch('/api/school/live-classes/policy', {
      method: 'PUT',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify(patch)
    });
    return res.json();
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
    const res = await fetch('/api/school/live-classes/access-control', {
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
    summary?: { liveNow: number; scheduled: number; ended: number; totalParticipantsOnline: number };
  }> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.date) params.set('date', filters.date);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`/api/school/live-classes/rooms${qs}`, {
      headers: this.buildHeaders(ctx, false)
    });
    return res.json();
  }

  async createRoom(ctx: LiveRequestContext, payload: Record<string, unknown>): Promise<{ ok: boolean; room?: LiveRoomRecord; error?: string; message?: string }> {
    const res = await fetch('/api/school/live-classes/rooms', {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async syncTimetable(ctx: LiveRequestContext, timetables: unknown[], scheduledDate?: string): Promise<{ ok: boolean; createdCount?: number; rooms?: LiveRoomRecord[]; message?: string }> {
    const res = await fetch('/api/school/live-classes/rooms/sync-timetable', {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ timetables, scheduledDate })
    });
    return res.json();
  }

  async startRoom(ctx: LiveRequestContext, roomId: string): Promise<{ ok: boolean; room?: LiveRoomRecord; error?: string; message?: string }> {
    const res = await fetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/start`, {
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
    const res = await fetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/join-token`, {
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
    const res = await fetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/substitute`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ substituteTeacherId, substituteTeacherName })
    });
    return res.json();
  }

  async sendRoomControl(ctx: LiveRequestContext, roomId: string, action: 'lock' | 'unlock' | 'mute_all' | 'toggle_chat' | 'end_room'): Promise<{ ok: boolean; room?: LiveRoomRecord; message?: string }> {
    const res = await fetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/controls`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ action })
    });
    return res.json();
  }

  async commitAttendance(ctx: LiveRequestContext, roomId: string): Promise<{ ok: boolean; committedCount?: number; date?: string; message?: string }> {
    const res = await fetch(`/api/school/live-classes/rooms/${encodeURIComponent(roomId)}/attendance-commit`, {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({})
    });
    return res.json();
  }

  async fetchRecordings(ctx: LiveRequestContext): Promise<{ ok: boolean; recordings?: LiveRecordingRecord[] }> {
    const res = await fetch('/api/school/live-classes/recordings', {
      headers: this.buildHeaders(ctx, false)
    });
    return res.json();
  }

  async createRecording(ctx: LiveRequestContext, payload: Record<string, unknown>): Promise<{ ok: boolean; recording?: LiveRecordingRecord; message?: string }> {
    const res = await fetch('/api/school/live-classes/recordings', {
      method: 'POST',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async updateRecordingStatus(ctx: LiveRequestContext, recordingId: string, approvalStatus: 'approved' | 'pending' | 'archived'): Promise<{ ok: boolean; id?: string; approvalStatus?: string }> {
    const res = await fetch(`/api/school/live-classes/recordings/${encodeURIComponent(recordingId)}`, {
      method: 'PATCH',
      headers: this.buildHeaders(ctx),
      body: JSON.stringify({ approvalStatus })
    });
    return res.json();
  }

  async joinRoom(
    ctx: LiveRequestContext,
    roomId: string,
    observeMode: 'visible' | 'silent' = 'visible'
  ): Promise<{ ok: boolean; message?: string }> {
    this.leaveRoom();
    this.intentionalLeave = false;
    this.currentCtx = ctx;
    this.connectionState.set('connecting');
    this.connectionError.set('');
    this.mutedAllNotice.set('');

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
      this.canPublish.set(Boolean(joinRes.canPublish));
      this.currentIceServers = joinRes.mediaConfig?.iceServers?.length
        ? joinRes.mediaConfig.iceServers
        : [{ urls: 'stun:stun.l.google.com:19302' }];

      if (!joinRes.isStealthObserver && joinRes.canPublish && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          this.localStream.set(stream);
          this.audioEnabled.set(true);
          this.videoEnabled.set(true);
        } catch {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
            this.localStream.set(audioOnly);
            this.audioEnabled.set(true);
            this.videoEnabled.set(false);
          } catch {
            this.audioEnabled.set(false);
            this.videoEnabled.set(false);
          }
        }
      }

      this.openSignalingSocket(joinRes.mediaConfig?.wsPath || '/ws/live-room');
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to live session.';
      this.connectionState.set('error');
      this.connectionError.set(msg);
      return { ok: false, message: msg };
    }
  }

  private openSignalingSocket(wsPath = '/ws/live-room'): void {
    if (typeof window === 'undefined' || !this.currentJoinToken) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}${wsPath}?token=${encodeURIComponent(this.currentJoinToken)}`;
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

  private handleSignalingMessage(msg: any): void {
    const type = String(msg?.type || '');
    if (type === 'room:state') {
      this.selfPeerId.set(String(msg.selfPeerId || ''));
      this.roster.set(Array.isArray(msg.roster) ? msg.roster : []);
      this.chatMessages.set(Array.isArray(msg.chatHistory) ? msg.chatHistory : []);
      this.whiteboardStrokes.set(Array.isArray(msg.whiteboardStrokes) ? msg.whiteboardStrokes : []);
      const peers: LivePeerInfo[] = Array.isArray(msg.roster) ? msg.roster : [];
      for (const p of peers) {
        if (p.peerId !== msg.selfPeerId) {
          void this.initiateOfferToPeer(p.peerId);
        }
      }
      return;
    }

    if (type === 'peer:joined' && msg.peer) {
      const peer: LivePeerInfo = msg.peer;
      this.roster.update((list) => (list.some((x) => x.peerId === peer.peerId) ? list : [...list, peer]));
      if (this.isStealthObserver() && peer.peerId !== this.selfPeerId()) {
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

    if (type === 'wb:clear') {
      this.whiteboardStrokes.set([]);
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

    if (type === 'room:ended' || type === 'room:kicked') {
      this.connectionState.set('ended');
      this.connectionError.set(type === 'room:kicked' ? (msg.reason || 'Removed from session.') : `Session ended by ${msg.by || 'Host'}.`);
      this.teardownMediaAndPeers();
      return;
    }

    if (type === 'signal:offer' && msg.fromPeerId && msg.sdp) {
      void this.handleRemoteOffer(String(msg.fromPeerId), msg.sdp);
      return;
    }

    if (type === 'signal:answer' && msg.fromPeerId && msg.sdp) {
      const pc = this.peerConnections.get(String(msg.fromPeerId));
      if (pc) {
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

  private getOrCreatePeerConnection(remotePeerId: string): RTCPeerConnection | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const existing = this.peerConnections.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.currentIceServers });
    this.peerConnections.set(remotePeerId, pc);

    const activeMedia = this.screenStream() || this.localStream();
    if (activeMedia && !this.isStealthObserver()) {
      for (const track of activeMedia.getTracks()) {
        pc.addTrack(track, activeMedia);
      }
    } else if (this.isStealthObserver()) {
      try {
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {}
    }

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        this.sendWs({ type: 'signal:ice', targetPeerId: remotePeerId, candidate: evt.candidate });
      }
    };

    pc.ontrack = (evt) => {
      const stream = evt.streams?.[0] || new MediaStream([evt.track]);
      this.remoteStreams.update((map) => ({ ...map, [remotePeerId]: stream }));
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeerConnection(remotePeerId);
      }
    };

    return pc;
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
    const pc = this.getOrCreatePeerConnection(remotePeerId);
    if (!pc) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.sendWs({ type: 'signal:answer', targetPeerId: remotePeerId, sdp: pc.localDescription });
    } catch {}
  }

  private closePeerConnection(remotePeerId: string): void {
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

  toggleAudio(): void {
    if (this.isStealthObserver()) return;
    const local = this.localStream();
    const next = !this.audioEnabled();
    if (local) {
      local.getAudioTracks().forEach((t) => { t.enabled = next; });
    }
    this.audioEnabled.set(next);
    this.mutedAllNotice.set('');
    this.emitMediaState();
  }

  toggleVideo(): void {
    if (this.isStealthObserver() || !this.canPublish()) return;
    const local = this.localStream();
    const next = !this.videoEnabled();
    if (local) {
      local.getVideoTracks().forEach((t) => { t.enabled = next; });
    }
    this.videoEnabled.set(next);
    this.emitMediaState();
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
      await this.replaceOutboundVideoTrack(this.localStream()?.getVideoTracks()[0] || null);
      this.emitMediaState();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) return;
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
      await this.replaceOutboundVideoTrack(screenTrack || null);
      this.emitMediaState();
    } catch {}
  }

  private async replaceOutboundVideoTrack(newTrack: MediaStreamTrack | null): Promise<void> {
    for (const pc of this.peerConnections.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        try { await sender.replaceTrack(newTrack); } catch {}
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

  clearWhiteboard(): void {
    if (this.isStealthObserver()) return;
    this.whiteboardStrokes.set([]);
    this.sendWs({ type: 'wb:clear' });
  }

  issueHostWsControl(action: 'mute_all' | 'mute_peer' | 'kick_peer' | 'end_room', targetPeerId = ''): void {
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
    for (const pc of this.peerConnections.values()) {
      try { pc.close(); } catch {}
    }
    this.peerConnections.clear();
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
    this.selfPeerId.set('');
    this.roster.set([]);
    this.chatMessages.set([]);
    this.whiteboardStrokes.set([]);
    this.audioEnabled.set(false);
    this.videoEnabled.set(false);
    this.screenSharing.set(false);
    this.handRaised.set(false);
  }
}
