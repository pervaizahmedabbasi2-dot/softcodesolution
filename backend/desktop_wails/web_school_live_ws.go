package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type liveRoomTokenClaims struct {
	RoomID            string `json:"roomId"`
	RoomCode          string `json:"roomCode"`
	TenantID          string `json:"tenantId"`
	UserID            string `json:"userId"`
	UserName          string `json:"userName"`
	Role              string `json:"role"`
	IsStealthObserver bool   `json:"isStealthObserver"`
	CanPublish        bool   `json:"canPublish"`
	IAT               int64  `json:"iat"`
	EXP               int64  `json:"exp"`
}

var (
	liveSecretMu      sync.Mutex
	ephemeralLiveKey  string
	liveWSUpgrader    = websocket.Upgrader{
		ReadBufferSize:  8192,
		WriteBufferSize: 8192,
		CheckOrigin: func(r *http.Request) bool {
			return true
		},
	}
	defaultLiveHub = newLiveSignalingHub()
)

func getLiveTokenSecret() string {
	for _, key := range []string{"SCS_LIVE_ROOM_SECRET", "SCS_SESSION_SECRET"} {
		if v := strings.TrimSpace(os.Getenv(key)); v != "" {
			return v
		}
	}
	if isStrictSecretsRequiredGo() {
		panic("strict secrets mode requires SCS_LIVE_ROOM_SECRET or SCS_SESSION_SECRET")
	}
	liveSecretMu.Lock()
	defer liveSecretMu.Unlock()
	if ephemeralLiveKey == "" {
		buf := make([]byte, 32)
		_, _ = rand.Read(buf)
		ephemeralLiveKey = hex.EncodeToString(buf)
	}
	return ephemeralLiveKey
}

func signLiveRoomToken(claims liveRoomTokenClaims) (string, error) {
	now := time.Now().UTC().Unix()
	claims.IAT = now
	claims.EXP = now + 7200

	headerJSON, err := json.Marshal(map[string]string{"alg": "HS256", "typ": "SCS-LIVE"})
	if err != nil {
		return "", err
	}
	bodyJSON, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}

	hEnc := base64.RawURLEncoding.EncodeToString(headerJSON)
	bEnc := base64.RawURLEncoding.EncodeToString(bodyJSON)
	signingInput := hEnc + "." + bEnc

	mac := hmac.New(sha256.New, []byte(getLiveTokenSecret()))
	_, _ = mac.Write([]byte(signingInput))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return signingInput + "." + sig, nil
}

func verifyLiveRoomToken(rawToken string) (liveRoomTokenClaims, string) {
	var empty liveRoomTokenClaims
	parts := strings.Split(strings.TrimSpace(rawToken), ".")
	if len(parts) != 3 {
		return empty, "MALFORMED_TOKEN"
	}
	signingInput := parts[0] + "." + parts[1]
	mac := hmac.New(sha256.New, []byte(getLiveTokenSecret()))
	_, _ = mac.Write([]byte(signingInput))
	expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))

	if subtle.ConstantTimeCompare([]byte(parts[2]), []byte(expectedSig)) != 1 {
		return empty, "INVALID_SIGNATURE"
	}
	rawBody, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return empty, "INVALID_CLAIMS"
	}
	var claims liveRoomTokenClaims
	if err := json.Unmarshal(rawBody, &claims); err != nil {
		return empty, "INVALID_CLAIMS"
	}
	if strings.TrimSpace(claims.RoomID) == "" || strings.TrimSpace(claims.UserID) == "" || (claims.EXP > 0 && claims.EXP < time.Now().UTC().Unix()) {
		return empty, "TOKEN_EXPIRED"
	}
	return claims, ""
}

type livePeerConn struct {
	PeerID            string
	Conn              *websocket.Conn
	WriteMu           sync.Mutex
	RoomID            string
	TenantID          string
	UserID            string
	UserName          string
	Role              string
	IsStealthObserver bool
	CanPublish        bool
	HandRaised        bool
	AudioEnabled      bool
	VideoEnabled      bool
	ScreenSharing     bool
	IsMutedByHost     bool
	JoinedAt          string
}

func (p *livePeerConn) sendJSON(payload interface{}) {
	if p == nil || p.Conn == nil {
		return
	}
	p.WriteMu.Lock()
	defer p.WriteMu.Unlock()
	_ = p.Conn.WriteJSON(payload)
}

func (p *livePeerConn) toPublic() map[string]interface{} {
	return map[string]interface{}{
		"peerId":        p.PeerID,
		"userId":        p.UserID,
		"userName":      p.UserName,
		"role":          p.Role,
		"canPublish":    p.CanPublish,
		"handRaised":    p.HandRaised,
		"audioEnabled":  p.AudioEnabled,
		"videoEnabled":  p.VideoEnabled,
		"screenSharing": p.ScreenSharing,
		"isMutedByHost": p.IsMutedByHost,
		"joinedAt":      p.JoinedAt,
	}
}

type liveSignalingHub struct {
	mu         sync.RWMutex
	rooms      map[string]map[string]*livePeerConn
	roomStroke map[string][]map[string]interface{}
}

func newLiveSignalingHub() *liveSignalingHub {
	return &liveSignalingHub{
		rooms:      make(map[string]map[string]*livePeerConn),
		roomStroke: make(map[string][]map[string]interface{}),
	}
}

func (h *liveSignalingHub) visibleRosterLocked(roomID string) []map[string]interface{} {
	rMap := h.rooms[roomID]
	list := make([]map[string]interface{}, 0, len(rMap))
	for _, p := range rMap {
		if !p.IsStealthObserver {
			list = append(list, p.toPublic())
		}
	}
	return list
}

func (h *liveSignalingHub) broadcastRoom(roomID string, payload interface{}, excludePeerID string, includeStealth bool) {
	h.mu.RLock()
	rMap := h.rooms[roomID]
	targets := make([]*livePeerConn, 0, len(rMap))
	for _, p := range rMap {
		if excludePeerID != "" && p.PeerID == excludePeerID {
			continue
		}
		if !includeStealth && p.IsStealthObserver {
			continue
		}
		targets = append(targets, p)
	}
	h.mu.RUnlock()

	for _, t := range targets {
		t.sendJSON(payload)
	}
}

func (h *liveSignalingHub) authenticate(conn *websocket.Conn, rawToken string) *livePeerConn {
	claims, errCode := verifyLiveRoomToken(rawToken)
	if errCode != "" {
		_ = conn.WriteJSON(map[string]interface{}{
			"type":    "error",
			"error":   errCode,
			"message": "Invalid or expired room join token.",
		})
		_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4001, errCode), time.Now().Add(time.Second))
		_ = conn.Close()
		return nil
	}

	userName := strings.TrimSpace(claims.UserName)
	if userName == "" {
		userName = claims.Role
	}
	if len(userName) > 120 {
		userName = userName[:120]
	}
	tenantID := strings.TrimSpace(claims.TenantID)
	if tenantID == "" {
		tenantID = "tenant-root-platform"
	}
	role := strings.ToLower(strings.TrimSpace(claims.Role))
	if role == "" {
		role = "student"
	}
	canPublish := !claims.IsStealthObserver && claims.CanPublish

	peer := &livePeerConn{
		PeerID:            claims.UserID + "-" + randomHexToken(3),
		Conn:              conn,
		RoomID:            claims.RoomID,
		TenantID:          tenantID,
		UserID:            claims.UserID,
		UserName:          userName,
		Role:              role,
		IsStealthObserver: claims.IsStealthObserver,
		CanPublish:        canPublish,
		VideoEnabled:      canPublish,
		JoinedAt:          time.Now().UTC().Format(time.RFC3339),
	}

	h.mu.Lock()
	if h.rooms[claims.RoomID] == nil {
		h.rooms[claims.RoomID] = make(map[string]*livePeerConn)
	}
	h.rooms[claims.RoomID][peer.PeerID] = peer
	roster := h.visibleRosterLocked(claims.RoomID)
	strokes := make([]map[string]interface{}, len(h.roomStroke[claims.RoomID]))
	copy(strokes, h.roomStroke[claims.RoomID])
	h.mu.Unlock()

	chatHistory := loadLiveChatHistory(claims.RoomID, tenantID)
	peer.sendJSON(map[string]interface{}{
		"type":              "room:state",
		"selfPeerId":        peer.PeerID,
		"roomId":            peer.RoomID,
		"isStealthObserver": peer.IsStealthObserver,
		"canPublish":        peer.CanPublish,
		"roster":            roster,
		"chatHistory":       chatHistory,
		"whiteboardStrokes": strokes,
	})

	if !peer.IsStealthObserver {
		h.broadcastRoom(peer.RoomID, map[string]interface{}{
			"type": "peer:joined",
			"peer": peer.toPublic(),
		}, peer.PeerID, true)
	}

	return peer
}

func handleLiveRoomWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := liveWSUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	conn.SetReadLimit(512 * 1024)

	var activePeer *livePeerConn
	if qToken := strings.TrimSpace(r.URL.Query().Get("token")); qToken != "" {
		activePeer = defaultLiveHub.authenticate(conn, qToken)
		if activePeer == nil {
			return
		}
	}

	defer func() {
		if activePeer != nil {
			defaultLiveHub.handleDisconnect(activePeer)
		}
		_ = conn.Close()
	}()

	for {
		_, rawBytes, err := conn.ReadMessage()
		if err != nil {
			return
		}
		var msg map[string]interface{}
		if json.Unmarshal(rawBytes, &msg) != nil || msg == nil {
			continue
		}
		msgType, _ := msg["type"].(string)
		msgType = strings.TrimSpace(msgType)

		if activePeer == nil {
			if msgType == "join" {
				if tok, ok := msg["token"].(string); ok && tok != "" {
					activePeer = defaultLiveHub.authenticate(conn, tok)
					if activePeer == nil {
						return
					}
					continue
				}
			}
			_ = conn.WriteJSON(map[string]interface{}{
				"type":    "error",
				"error":   "AUTH_REQUIRED",
				"message": "Authenticate with join token first.",
			})
			continue
		}

		roomID := activePeer.RoomID
		switch msgType {
		case "ping":
			activePeer.sendJSON(map[string]interface{}{"type": "pong", "ts": time.Now().UTC().UnixMilli()})

		case "signal:offer", "signal:answer", "signal:ice":
			targetID, _ := msg["targetPeerId"].(string)
			targetID = strings.TrimSpace(targetID)
			defaultLiveHub.mu.RLock()
			target := defaultLiveHub.rooms[roomID][targetID]
			defaultLiveHub.mu.RUnlock()
			if target == nil {
				continue
			}
			fromName := activePeer.UserName
			fromRole := activePeer.Role
			if activePeer.IsStealthObserver {
				fromName = ""
				fromRole = ""
			}
			target.sendJSON(map[string]interface{}{
				"type":         msgType,
				"fromPeerId":   activePeer.PeerID,
				"fromUserName": fromName,
				"fromRole":     fromRole,
				"sdp":          msg["sdp"],
				"candidate":    msg["candidate"],
			})

		case "media:state":
			if activePeer.IsStealthObserver {
				continue
			}
			if v, ok := msg["audioEnabled"].(bool); ok {
				activePeer.AudioEnabled = v && !activePeer.IsMutedByHost
			}
			if v, ok := msg["videoEnabled"].(bool); ok {
				activePeer.VideoEnabled = v && activePeer.CanPublish
			}
			if v, ok := msg["screenSharing"].(bool); ok {
				activePeer.ScreenSharing = v && activePeer.CanPublish
			}
			defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{
				"type": "peer:updated",
				"peer": activePeer.toPublic(),
			}, "", true)

		case "hand:raise":
			if activePeer.IsStealthObserver {
				continue
			}
			raised, _ := msg["raised"].(bool)
			activePeer.HandRaised = raised
			defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{
				"type": "peer:updated",
				"peer": activePeer.toPublic(),
			}, "", true)

		case "chat:send":
			if activePeer.IsStealthObserver {
				activePeer.sendJSON(map[string]interface{}{
					"type":    "error",
					"error":   "STEALTH_READONLY",
					"message": "Silent Observers cannot send chat messages.",
				})
				continue
			}
			text, _ := msg["message"].(string)
			text = strings.TrimSpace(text)
			if text == "" {
				continue
			}
			if len(text) > 600 {
				text = text[:600]
			}
			chatID, _ := msg["id"].(string)
			chatID = strings.TrimSpace(chatID)
			if chatID == "" {
				chatID = "CHT-" + randomHexToken(4)
			}
			if len(chatID) > 80 {
				chatID = chatID[:80]
			}
			createdAt := time.Now().UTC().Format(time.RFC3339)
			saveLiveChatLog(chatID, roomID, activePeer.TenantID, activePeer.UserID, activePeer.UserName, activePeer.Role, text, createdAt)
			defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{
				"type": "chat:message",
				"chat": map[string]interface{}{
					"id":         chatID,
					"senderId":   activePeer.UserID,
					"senderName": activePeer.UserName,
					"senderRole": activePeer.Role,
					"message":    text,
					"isPinned":   false,
					"createdAt":  createdAt,
				},
			}, "", true)

		case "wb:stroke":
			if !isLiveModeratorRole(activePeer.Role) || activePeer.IsStealthObserver {
				continue
			}
			stroke, ok := msg["stroke"].(map[string]interface{})
			if !ok || stroke == nil {
				continue
			}
			defaultLiveHub.mu.Lock()
			list := append(defaultLiveHub.roomStroke[roomID], stroke)
			if len(list) > 500 {
				list = list[len(list)-500:]
			}
			defaultLiveHub.roomStroke[roomID] = list
			defaultLiveHub.mu.Unlock()
			defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{
				"type":   "wb:stroke",
				"stroke": stroke,
			}, activePeer.PeerID, true)

		case "wb:clear":
			if !isLiveModeratorRole(activePeer.Role) || activePeer.IsStealthObserver {
				continue
			}
			defaultLiveHub.mu.Lock()
			defaultLiveHub.roomStroke[roomID] = nil
			defaultLiveHub.mu.Unlock()
			defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{
				"type": "wb:clear",
			}, activePeer.PeerID, true)

		case "host:control":
			if !isLiveModeratorRole(activePeer.Role) {
				continue
			}
			action, _ := msg["action"].(string)
			action = strings.TrimSpace(action)
			targetPeerID, _ := msg["targetPeerId"].(string)
			targetPeerID = strings.TrimSpace(targetPeerID)

			switch action {
			case "mute_all":
				defaultLiveHub.mu.Lock()
				for _, p := range defaultLiveHub.rooms[roomID] {
					if p.Role == "student" {
						p.AudioEnabled = false
						p.IsMutedByHost = true
					}
				}
				roster := defaultLiveHub.visibleRosterLocked(roomID)
				defaultLiveHub.mu.Unlock()
				defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{"type": "room:muted_all", "by": activePeer.UserName}, "", true)
				defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{"type": "room:roster", "roster": roster}, "", true)

			case "mute_peer":
				defaultLiveHub.mu.Lock()
				target := defaultLiveHub.rooms[roomID][targetPeerID]
				if target != nil {
					target.AudioEnabled = false
					target.IsMutedByHost = true
				}
				defaultLiveHub.mu.Unlock()
				if target != nil {
					target.sendJSON(map[string]interface{}{"type": "peer:force_muted", "by": activePeer.UserName})
					defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{"type": "peer:updated", "peer": target.toPublic()}, "", true)
				}

			case "kick_peer":
				defaultLiveHub.mu.RLock()
				target := defaultLiveHub.rooms[roomID][targetPeerID]
				defaultLiveHub.mu.RUnlock()
				if target != nil {
					target.sendJSON(map[string]interface{}{"type": "room:kicked", "reason": "Removed by Host/Owner"})
					_ = target.Conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4003, "Kicked by moderator"), time.Now().Add(time.Second))
					_ = target.Conn.Close()
				}

			case "end_room":
				defaultLiveHub.broadcastRoom(roomID, map[string]interface{}{"type": "room:ended", "by": activePeer.UserName}, "", true)
				defaultLiveHub.mu.Lock()
				rMap := defaultLiveHub.rooms[roomID]
				delete(defaultLiveHub.rooms, roomID)
				delete(defaultLiveHub.roomStroke, roomID)
				defaultLiveHub.mu.Unlock()
				for _, p := range rMap {
					_ = p.Conn.Close()
				}
			}
		}
	}
}

func (h *liveSignalingHub) handleDisconnect(peer *livePeerConn) {
	h.mu.Lock()
	rMap := h.rooms[peer.RoomID]
	if rMap != nil {
		delete(rMap, peer.PeerID)
		if len(rMap) == 0 {
			delete(h.rooms, peer.RoomID)
		}
	}
	h.mu.Unlock()

	if !peer.IsStealthObserver {
		h.broadcastRoom(peer.RoomID, map[string]interface{}{
			"type":   "peer:left",
			"peerId": peer.PeerID,
		}, "", true)
	}
	markLiveParticipantLeft(peer.RoomID, peer.TenantID, peer.UserID)
}

func isLiveModeratorRole(role string) bool {
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "owner", "super_admin", "client_admin", "admin", "principal", "teacher":
		return true
	default:
		return false
	}
}
