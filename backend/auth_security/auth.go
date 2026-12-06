package auth_security

import (
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Security Parameters: Argon2id v=19, Memory 256MB, 4 passes, 2 threads
const (
	Argon2TimeCost   = 4
	Argon2MemoryCost = 262144 // 256 MB (Ultra-Hardened Bank Grade)
	Argon2Threads    = 2
	Argon2KeyLen     = 32
	Argon2SaltLen    = 16
)

type AuthUser struct {
	ID           string `json:"id"`
	TenantID     string `json:"tenantId"`
	Email        string `json:"email"`
	PasswordHash string `json:"passwordHash"`
	Role         string `json:"role"`
	Status       string `json:"status"`
}

func decodePHCRawBase64(s string) ([]byte, error) {
	if b, err := base64.RawStdEncoding.DecodeString(s); err == nil {
		return b, nil
	}
	return base64.StdEncoding.DecodeString(s)
}

// VerifyArgon2Hash verifies a password against a PHC Argon2id formatted hash in constant time.
func VerifyArgon2Hash(password, encodedHash string) (bool, error) {
	if !strings.HasPrefix(encodedHash, "$argon2id$") {
		return false, errors.New("unsupported hash format")
	}
	parts := strings.Split(encodedHash, "$")
	if len(parts) != 6 {
		return false, errors.New("malformed argon2id hash")
	}

	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil || version != argon2.Version {
		return false, errors.New("unsupported argon2 version")
	}

	var memory uint32
	var timeCost uint32
	var threads uint8
	for _, kv := range strings.Split(parts[3], ",") {
		pair := strings.SplitN(kv, "=", 2)
		if len(pair) != 2 {
			continue
		}
		v, err := strconv.ParseUint(pair[1], 10, 32)
		if err != nil {
			return false, errors.New("invalid argon2id parameters")
		}
		switch pair[0] {
		case "m":
			memory = uint32(v)
		case "t":
			timeCost = uint32(v)
		case "p":
			threads = uint8(v)
		}
	}
	if memory == 0 || timeCost == 0 || threads == 0 {
		return false, errors.New("missing argon2id cost parameters")
	}

	salt, err := decodePHCRawBase64(parts[4])
	if err != nil || len(salt) == 0 {
		return false, errors.New("invalid argon2id salt")
	}
	expectedHash, err := decodePHCRawBase64(parts[5])
	if err != nil || len(expectedHash) == 0 {
		return false, errors.New("invalid argon2id digest")
	}

	computedHash := argon2.IDKey([]byte(password), salt, timeCost, memory, threads, uint32(len(expectedHash)))
	match := subtle.ConstantTimeCompare(computedHash, expectedHash) == 1
	return match, nil
}

