package main

import (
	"bytes"
	"context"
	"crypto"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

const mediaURIPrefixGo = "scs-media://"

type MediaStorageConfigGo struct {
	Provider            string
	Bucket              string
	KeyPrefix           string
	Region              string
	Endpoint            string
	ForcePathStyle      bool
	AccessKeyID         string
	SecretAccessKey     string
	SignedURLTTLSec     int
	GCSEndpoint         string
	GCSClientEmail      string
	GCSPrivateKey       string
	GCSAccessToken      string
	LocalRecordingsDir  string
	LocalProofsDir      string
	LocalGenericDir     string
	OffloadPaymentProof bool
}

func firstEnvGo(keys ...string) string {
	for _, k := range keys {
		if v := strings.TrimSpace(os.Getenv(k)); v != "" {
			return v
		}
	}
	return ""
}

func resolveMediaProviderGo(raw string) string {
	clean := strings.ToLower(strings.TrimSpace(raw))
	switch clean {
	case "", "local", "local_vault", "cloud_server_vault":
		return "local"
	case "gcs", "s3":
		return clean
	default:
		return "local"
	}
}

func clampMediaTTLGo(raw string, fallback int) int {
	n, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || n <= 0 {
		return fallback
	}
	if n < 60 {
		return 60
	}
	if n > 86400 {
		return 86400
	}
	return n
}

func sanitizeMediaSegmentGo(raw, fallback string, maxLen int) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return fallback
	}
	var b strings.Builder
	for _, r := range trimmed {
		isAlphaNum := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
		if isAlphaNum || r == '.' || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	out := strings.Trim(b.String(), ".")
	if maxLen > 0 && len(out) > maxLen {
		out = out[:maxLen]
	}
	if out == "" {
		return fallback
	}
	return out
}

func NormalizeMediaObjectKeyGo(rawKey string) (string, bool) {
	trimmed := strings.TrimSpace(rawKey)
	if trimmed == "" || strings.ContainsRune(trimmed, '\x00') || strings.ContainsRune(trimmed, '\\') {
		return "", false
	}
	if strings.HasPrefix(trimmed, mediaURIPrefixGo) {
		trimmed = strings.TrimPrefix(trimmed, mediaURIPrefixGo)
	}
	rawParts := strings.Split(trimmed, "/")
	cleanParts := make([]string, 0, len(rawParts))
	for _, p := range rawParts {
		if p == "" {
			continue
		}
		if p == "." || p == ".." {
			return "", false
		}
		for _, r := range p {
			ok := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '_' || r == '-'
			if !ok {
				return "", false
			}
		}
		cleanParts = append(cleanParts, p)
	}
	if len(cleanParts) == 0 {
		return "", false
	}
	return strings.Join(cleanParts, "/"), true
}

func IsMediaStorageURIGo(raw string) bool {
	return strings.HasPrefix(strings.TrimSpace(raw), mediaURIPrefixGo)
}

func ParseMediaStorageURIGo(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if !strings.HasPrefix(trimmed, mediaURIPrefixGo) {
		return "", false
	}
	return NormalizeMediaObjectKeyGo(strings.TrimPrefix(trimmed, mediaURIPrefixGo))
}

func FormatMediaStorageURIGo(key string) string {
	norm, ok := NormalizeMediaObjectKeyGo(key)
	if !ok {
		return ""
	}
	return mediaURIPrefixGo + norm
}

func BuildSchoolRecordingKeyGo(tenantID, filename string) string {
	return fmt.Sprintf("recordings/%s/%s",
		sanitizeMediaSegmentGo(tenantID, "tenant", 64),
		sanitizeMediaSegmentGo(filename, "recording.webm", 120),
	)
}

func BuildPaymentProofKeyGo(tenantID, txnID, ext string) string {
	return fmt.Sprintf("payment-proofs/%s/%s.%s",
		sanitizeMediaSegmentGo(tenantID, "tenant", 64),
		sanitizeMediaSegmentGo(txnID, fmt.Sprintf("proof_%d", time.Now().Unix()), 80),
		strings.ToLower(sanitizeMediaSegmentGo(ext, "png", 10)),
	)
}

func loadMediaStorageConfigGo() MediaStorageConfigGo {
	provider := resolveMediaProviderGo(os.Getenv("MEDIA_STORAGE_PROVIDER"))
	bucket := firstEnvGo("MEDIA_STORAGE_BUCKET", "GCS_BUCKET", "S3_BUCKET")
	prefix, _ := NormalizeMediaObjectKeyGo(os.Getenv("MEDIA_STORAGE_PREFIX"))
	region := firstEnvGo("MEDIA_STORAGE_REGION", "AWS_REGION")
	if region == "" {
		region = "us-east-1"
	}
	endpoint := strings.TrimSpace(os.Getenv("MEDIA_STORAGE_ENDPOINT"))
	forcePath := strings.EqualFold(strings.TrimSpace(os.Getenv("MEDIA_STORAGE_FORCE_PATH_STYLE")), "true")
	accessKeyID := firstEnvGo("MEDIA_STORAGE_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID")
	secretAccessKey := firstEnvGo("MEDIA_STORAGE_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY")
	ttl := clampMediaTTLGo(os.Getenv("MEDIA_STORAGE_SIGNED_URL_TTL_SEC"), 900)

	gcsEndpoint := firstEnvGo("GCS_ENDPOINT")
	if gcsEndpoint == "" {
		gcsEndpoint = "https://storage.googleapis.com"
	}
	gcsEmail := firstEnvGo("GCS_CLIENT_EMAIL", "MEDIA_STORAGE_GCS_CLIENT_EMAIL")
	gcsKey := firstEnvGo("GCS_PRIVATE_KEY", "MEDIA_STORAGE_GCS_PRIVATE_KEY")
	if (gcsEmail == "" || gcsKey == "") && strings.TrimSpace(os.Getenv("GCS_SERVICE_ACCOUNT_JSON")) != "" {
		var parsed struct {
			ClientEmail string `json:"client_email"`
			PrivateKey  string `json:"private_key"`
		}
		if json.Unmarshal([]byte(os.Getenv("GCS_SERVICE_ACCOUNT_JSON")), &parsed) == nil {
			if gcsEmail == "" {
				gcsEmail = strings.TrimSpace(parsed.ClientEmail)
			}
			if gcsKey == "" {
				gcsKey = strings.TrimSpace(parsed.PrivateKey)
			}
		}
	}
	gcsKey = strings.ReplaceAll(gcsKey, `\n`, "\n")
	gcsToken := firstEnvGo("GCS_ACCESS_TOKEN")

	localBase := strings.TrimSpace(os.Getenv("MEDIA_STORAGE_LOCAL_DIR"))
	recDir := filepath.Join("backend", "school_business", "recordings_vault")
	proofDir := filepath.Join("backend", "school_business", "proof_vault")
	genericDir := filepath.Join("backend", "school_business", "media_vault")
	if localBase != "" {
		recDir = filepath.Join(localBase, "recordings_vault")
		proofDir = filepath.Join(localBase, "proof_vault")
		genericDir = localBase
	}
	offload := provider != "local" || strings.EqualFold(strings.TrimSpace(os.Getenv("SCS_OFFLOAD_PAYMENT_PROOFS")), "true")

	return MediaStorageConfigGo{
		Provider:            provider,
		Bucket:              bucket,
		KeyPrefix:           prefix,
		Region:              region,
		Endpoint:            endpoint,
		ForcePathStyle:      forcePath,
		AccessKeyID:         accessKeyID,
		SecretAccessKey:     secretAccessKey,
		SignedURLTTLSec:     ttl,
		GCSEndpoint:         gcsEndpoint,
		GCSClientEmail:      gcsEmail,
		GCSPrivateKey:       gcsKey,
		GCSAccessToken:      gcsToken,
		LocalRecordingsDir:  recDir,
		LocalProofsDir:      proofDir,
		LocalGenericDir:     genericDir,
		OffloadPaymentProof: offload,
	}
}

func (c MediaStorageConfigGo) applyPrefix(key string) string {
	norm, ok := NormalizeMediaObjectKeyGo(key)
	if !ok {
		return ""
	}
	if c.KeyPrefix == "" || norm == c.KeyPrefix || strings.HasPrefix(norm, c.KeyPrefix+"/") {
		return norm
	}
	return c.KeyPrefix + "/" + norm
}

func (c MediaStorageConfigGo) resolveLocalPath(key, namespace string) (string, bool) {
	norm, ok := NormalizeMediaObjectKeyGo(key)
	if !ok {
		return "", false
	}
	ns := strings.ToLower(strings.TrimSpace(namespace))
	baseDir := c.LocalGenericDir
	rel := norm
	switch ns {
	case "recordings", "recordings_vault":
		baseDir = c.LocalRecordingsDir
		rel = strings.TrimPrefix(rel, "recordings/")
	case "payment-proofs", "proof_vault", "proofs":
		baseDir = c.LocalProofsDir
		rel = strings.TrimPrefix(rel, "payment-proofs/")
	default:
		if strings.HasPrefix(rel, "recordings/") {
			baseDir = c.LocalRecordingsDir
			rel = strings.TrimPrefix(rel, "recordings/")
		} else if strings.HasPrefix(rel, "payment-proofs/") {
			baseDir = c.LocalProofsDir
			rel = strings.TrimPrefix(rel, "payment-proofs/")
		}
	}
	absBase, err1 := filepath.Abs(baseDir)
	absTarget, err2 := filepath.Abs(filepath.Join(absBase, filepath.FromSlash(rel)))
	if err1 != nil || err2 != nil {
		return "", false
	}
	if absTarget != absBase && !strings.HasPrefix(absTarget, absBase+string(filepath.Separator)) {
		return "", false
	}
	return absTarget, true
}

func (c MediaStorageConfigGo) ValidateConfig() (configured bool, status string, readyForProd bool, missing []string, reason string) {
	if c.Provider == "local" {
		return true, "warning", false, nil, "Using local disk storage (dev/offline mode). Set MEDIA_STORAGE_PROVIDER=gcs or s3 with bucket credentials for multi-instance production."
	}
	if c.Bucket == "" {
		missing = append(missing, "MEDIA_STORAGE_BUCKET")
	}
	if c.Provider == "s3" {
		if c.AccessKeyID == "" {
			missing = append(missing, "MEDIA_STORAGE_ACCESS_KEY_ID")
		}
		if c.SecretAccessKey == "" {
			missing = append(missing, "MEDIA_STORAGE_SECRET_ACCESS_KEY")
		}
		if len(missing) > 0 {
			return false, "missing", false, missing, "S3 storage selected but missing required env vars: " + strings.Join(missing, ", ")
		}
		return true, "ready", true, nil, fmt.Sprintf("S3-compatible object storage ready (bucket=%s, region=%s).", c.Bucket, c.Region)
	}
	if c.Provider == "gcs" {
		hasSigner := c.GCSClientEmail != "" && c.GCSPrivateKey != ""
		if !hasSigner && c.GCSAccessToken == "" {
			missing = append(missing, "GCS_CLIENT_EMAIL", "GCS_PRIVATE_KEY")
		}
		if len(missing) > 0 {
			return false, "missing", false, missing, "GCS storage selected but missing required env vars: " + strings.Join(missing, ", ")
		}
		return true, "ready", true, nil, fmt.Sprintf("Google Cloud Storage V4 signer ready (bucket=%s).", c.Bucket)
	}
	return false, "missing", false, nil, "Unsupported MEDIA_STORAGE_PROVIDER: " + c.Provider
}

func encodeRFC3986Go(s string) string {
	esc := url.QueryEscape(s)
	esc = strings.ReplaceAll(esc, "+", "%20")
	esc = strings.ReplaceAll(esc, "%7E", "~")
	return esc
}

func encodeS3KeyPathGo(key string) string {
	parts := strings.Split(key, "/")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p != "" {
			out = append(out, encodeRFC3986Go(p))
		}
	}
	return strings.Join(out, "/")
}

func hmacSHA256BytesGo(key []byte, data string) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(data))
	return m.Sum(nil)
}

func sha256HexStringGo(data string) string {
	sum := sha256.Sum256([]byte(data))
	return hex.EncodeToString(sum[:])
}

func SignS3PresignedURLGo(cfg MediaStorageConfigGo, method, key, downloadFilename string, now time.Time) (string, error) {
	objectKey := cfg.applyPrefix(key)
	if cfg.Bucket == "" || objectKey == "" || cfg.AccessKeyID == "" || cfg.SecretAccessKey == "" {
		return "", fmt.Errorf("S3_SIGN_MISSING_PARAMS")
	}
	normMethod := strings.ToUpper(strings.TrimSpace(method))
	if normMethod == "" {
		normMethod = http.MethodGet
	}
	region := firstNonEmpty(cfg.Region, "us-east-1")
	ttl := cfg.SignedURLTTLSec
	if ttl <= 0 {
		ttl = 900
	}
	utc := now.UTC()
	dateStamp := utc.Format("20060102")
	amzDate := utc.Format("20060102T150405Z")
	credScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, region)

	scheme := "https"
	hostHeader := ""
	basePath := ""
	if cfg.Endpoint != "" {
		ep := cfg.Endpoint
		if !strings.Contains(ep, "://") {
			ep = "https://" + ep
		}
		u, err := url.Parse(ep)
		if err != nil {
			return "", err
		}
		if u.Scheme != "" {
			scheme = u.Scheme
		}
		cleanBase := strings.TrimRight(u.Path, "/")
		if cfg.ForcePathStyle || u.Hostname() != "s3.amazonaws.com" {
			hostHeader = u.Host
			basePath = cleanBase + "/" + encodeRFC3986Go(cfg.Bucket)
		} else {
			hostHeader = cfg.Bucket + "." + u.Host
			basePath = cleanBase
		}
	} else if cfg.ForcePathStyle || strings.Contains(cfg.Bucket, ".") {
		hostHeader = fmt.Sprintf("s3.%s.amazonaws.com", region)
		basePath = "/" + encodeRFC3986Go(cfg.Bucket)
	} else {
		hostHeader = fmt.Sprintf("%s.s3.%s.amazonaws.com", cfg.Bucket, region)
	}

	canonicalURI := basePath + "/" + encodeS3KeyPathGo(objectKey)
	for strings.Contains(canonicalURI, "//") {
		canonicalURI = strings.ReplaceAll(canonicalURI, "//", "/")
	}

	params := [][2]string{
		{"X-Amz-Algorithm", "AWS4-HMAC-SHA256"},
		{"X-Amz-Credential", cfg.AccessKeyID + "/" + credScope},
		{"X-Amz-Date", amzDate},
		{"X-Amz-Expires", strconv.Itoa(ttl)},
		{"X-Amz-SignedHeaders", "host"},
	}
	if normMethod == http.MethodGet && downloadFilename != "" {
		params = append(params, [2]string{"response-content-disposition", fmt.Sprintf(`attachment; filename="%s"`, sanitizeMediaSegmentGo(downloadFilename, "download.bin", 120))})
	}
	sort.Slice(params, func(i, j int) bool { return params[i][0] < params[j][0] })
	qParts := make([]string, 0, len(params))
	for _, p := range params {
		qParts = append(qParts, encodeRFC3986Go(p[0])+"="+encodeRFC3986Go(p[1]))
	}
	canonicalQuery := strings.Join(qParts, "&")
	canonicalReq := fmt.Sprintf("%s\n%s\n%s\nhost:%s\n\nhost\nUNSIGNED-PAYLOAD", normMethod, canonicalURI, canonicalQuery, hostHeader)
	stringToSign := fmt.Sprintf("AWS4-HMAC-SHA256\n%s\n%s\n%s", amzDate, credScope, sha256HexStringGo(canonicalReq))

	kDate := hmacSHA256BytesGo([]byte("AWS4"+cfg.SecretAccessKey), dateStamp)
	kRegion := hmacSHA256BytesGo(kDate, region)
	kService := hmacSHA256BytesGo(kRegion, "s3")
	kSigning := hmacSHA256BytesGo(kService, "aws4_request")
	sig := hex.EncodeToString(hmacSHA256BytesGo(kSigning, stringToSign))

	return fmt.Sprintf("%s://%s%s?%s&X-Amz-Signature=%s", scheme, hostHeader, canonicalURI, canonicalQuery, sig), nil
}

func parseRSAPrivateKeyPEMGo(pemStr string) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode([]byte(pemStr))
	if block == nil {
		return nil, fmt.Errorf("invalid PEM private key")
	}
	if key, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		if rsaKey, ok := key.(*rsa.PrivateKey); ok {
			return rsaKey, nil
		}
		return nil, fmt.Errorf("PEM key is not RSA")
	}
	return x509.ParsePKCS1PrivateKey(block.Bytes)
}

func SignGCSV4URLGo(cfg MediaStorageConfigGo, method, key, downloadFilename string, now time.Time) (string, error) {
	objectKey := cfg.applyPrefix(key)
	if cfg.Bucket == "" || objectKey == "" || cfg.GCSClientEmail == "" || cfg.GCSPrivateKey == "" {
		return "", fmt.Errorf("GCS_SIGN_MISSING_PARAMS")
	}
	rsaKey, err := parseRSAPrivateKeyPEMGo(cfg.GCSPrivateKey)
	if err != nil {
		return "", err
	}
	normMethod := strings.ToUpper(strings.TrimSpace(method))
	if normMethod == "" {
		normMethod = http.MethodGet
	}
	ttl := cfg.SignedURLTTLSec
	if ttl <= 0 {
		ttl = 900
	}
	utc := now.UTC()
	dateStamp := utc.Format("20060102")
	amzDate := utc.Format("20060102T150405Z")
	credScope := dateStamp + "/auto/storage/goog4_request"

	u, err := url.Parse(firstNonEmpty(cfg.GCSEndpoint, "https://storage.googleapis.com"))
	if err != nil {
		return "", err
	}
	origin := u.Scheme + "://" + u.Host
	canonicalURI := "/" + encodeRFC3986Go(cfg.Bucket) + "/" + encodeS3KeyPathGo(objectKey)

	params := [][2]string{
		{"X-Goog-Algorithm", "GOOG4-RSA-SHA256"},
		{"X-Goog-Credential", cfg.GCSClientEmail + "/" + credScope},
		{"X-Goog-Date", amzDate},
		{"X-Goog-Expires", strconv.Itoa(ttl)},
		{"X-Goog-SignedHeaders", "host"},
	}
	if normMethod == http.MethodGet && downloadFilename != "" {
		params = append(params, [2]string{"response-content-disposition", fmt.Sprintf(`attachment; filename="%s"`, sanitizeMediaSegmentGo(downloadFilename, "download.bin", 120))})
	}
	sort.Slice(params, func(i, j int) bool { return params[i][0] < params[j][0] })
	qParts := make([]string, 0, len(params))
	for _, p := range params {
		qParts = append(qParts, encodeRFC3986Go(p[0])+"="+encodeRFC3986Go(p[1]))
	}
	canonicalQuery := strings.Join(qParts, "&")
	canonicalReq := fmt.Sprintf("%s\n%s\n%s\nhost:%s\n\nhost\nUNSIGNED-PAYLOAD", normMethod, canonicalURI, canonicalQuery, u.Host)
	stringToSign := fmt.Sprintf("GOOG4-RSA-SHA256\n%s\n%s\n%s", amzDate, credScope, sha256HexStringGo(canonicalReq))

	digest := sha256.Sum256([]byte(stringToSign))
	sigBytes, err := rsa.SignPKCS1v15(rand.Reader, rsaKey, crypto.SHA256, digest[:])
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s%s?%s&X-Goog-Signature=%s", origin, canonicalURI, canonicalQuery, hex.EncodeToString(sigBytes)), nil
}

func (c MediaStorageConfigGo) GetSignedURL(method, key, downloadFilename string) (string, error) {
	if c.Provider == "s3" {
		return SignS3PresignedURLGo(c, method, key, downloadFilename, time.Now())
	}
	if c.Provider == "gcs" {
		return SignGCSV4URLGo(c, method, key, downloadFilename, time.Now())
	}
	return "", nil
}

func PutMediaObjectGo(ctx context.Context, key, namespace string, data []byte, contentType string) (string, error) {
	cfg := loadMediaStorageConfigGo()
	normKey, ok := NormalizeMediaObjectKeyGo(key)
	if !ok {
		return "", fmt.Errorf("INVALID_MEDIA_OBJECT_KEY")
	}
	if len(data) == 0 {
		return "", fmt.Errorf("EMPTY_MEDIA_BUFFER")
	}
	if cfg.Provider == "local" {
		absPath, pathOK := cfg.resolveLocalPath(normKey, namespace)
		if !pathOK {
			return "", fmt.Errorf("INVALID_LOCAL_MEDIA_PATH")
		}
		if err := os.MkdirAll(filepath.Dir(absPath), 0o755); err != nil {
			return "", err
		}
		if err := os.WriteFile(absPath, data, 0o644); err != nil {
			return "", err
		}
		return "local_vault", nil
	}
	if cfg.Provider == "s3" {
		putURL, err := SignS3PresignedURLGo(cfg, http.MethodPut, normKey, "", time.Now())
		if err != nil {
			return "", err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPut, putURL, bytes.NewReader(data))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", firstNonEmpty(contentType, "application/octet-stream"))
		resp, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return "", fmt.Errorf("S3 upload failed (%d)", resp.StatusCode)
		}
		return "s3", nil
	}
	if cfg.Provider == "gcs" {
		putURL, err := SignGCSV4URLGo(cfg, http.MethodPut, normKey, "", time.Now())
		if err != nil {
			return "", err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPut, putURL, bytes.NewReader(data))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", firstNonEmpty(contentType, "application/octet-stream"))
		resp, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return "", fmt.Errorf("GCS upload failed (%d)", resp.StatusCode)
		}
		return "gcs", nil
	}
	return "", fmt.Errorf("unsupported storage provider: %s", cfg.Provider)
}

func ReadMediaObjectBytesGo(ctx context.Context, key, namespace string) ([]byte, string, error) {
	cfg := loadMediaStorageConfigGo()
	normKey, ok := NormalizeMediaObjectKeyGo(key)
	if !ok {
		return nil, "", fmt.Errorf("INVALID_MEDIA_OBJECT_KEY")
	}
	if cfg.Provider == "local" {
		absPath, pathOK := cfg.resolveLocalPath(normKey, namespace)
		if !pathOK {
			return nil, "", fmt.Errorf("INVALID_LOCAL_MEDIA_PATH")
		}
		data, err := os.ReadFile(absPath)
		if err != nil {
			return nil, "", err
		}
		return data, "", nil
	}
	signedURL, err := cfg.GetSignedURL(http.MethodGet, normKey, "")
	if err != nil || signedURL == "" {
		return nil, "", fmt.Errorf("MEDIA_SIGNED_URL_UNAVAILABLE")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, signedURL, nil)
	if err != nil {
		return nil, "", err
	}
	resp, err := (&http.Client{Timeout: 20 * time.Second}).Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, "", fmt.Errorf("media read failed (%d)", resp.StatusCode)
	}
	data, err := io.ReadAll(resp.Body)
	return data, resp.Header.Get("Content-Type"), err
}

func DeleteMediaObjectGo(ctx context.Context, key, namespace string) int64 {
	cfg := loadMediaStorageConfigGo()
	normKey, ok := NormalizeMediaObjectKeyGo(key)
	if !ok {
		return 0
	}
	if cfg.Provider == "local" {
		absPath, pathOK := cfg.resolveLocalPath(normKey, namespace)
		if !pathOK {
			return 0
		}
		st, err := os.Stat(absPath)
		if err != nil {
			return 0
		}
		if os.Remove(absPath) == nil {
			return st.Size()
		}
		return 0
	}
	delURL, err := cfg.GetSignedURL(http.MethodDelete, normKey, "")
	if err != nil || delURL == "" {
		return 0
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, delURL, nil)
	if err != nil {
		return 0
	}
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err == nil && resp != nil {
		_ = resp.Body.Close()
	}
	return 0
}

func EvaluateDeploymentReadinessGo(ctx context.Context, db *sql.DB) map[string]interface{} {
	nodeEnv := strings.ToLower(strings.TrimSpace(os.Getenv("NODE_ENV")))
	if nodeEnv == "" {
		nodeEnv = "development"
	}
	isProd := nodeEnv == "production"

	masterKey := strings.TrimSpace(os.Getenv("SCS_VAULT_MASTER_KEY"))
	blindKey := strings.TrimSpace(os.Getenv("SCS_BLIND_INDEX_KEY"))
	sessionSecret := strings.TrimSpace(os.Getenv("SCS_SESSION_SECRET"))
	strictEnabled := strings.EqualFold(strings.TrimSpace(os.Getenv("SCS_REQUIRE_STRICT_SECRETS")), "true")
	weakSecrets := []string{}
	if len(masterKey) < 32 {
		weakSecrets = append(weakSecrets, "SCS_VAULT_MASTER_KEY")
	}
	if len(blindKey) < 32 {
		weakSecrets = append(weakSecrets, "SCS_BLIND_INDEX_KEY")
	}
	if len(sessionSecret) < 32 {
		weakSecrets = append(weakSecrets, "SCS_SESSION_SECRET")
	}
	secretsStatus := "ready"
	secretsSummary := "Strict mode active with 32+ char AES-GCM, blind-index, and session secrets."
	if len(weakSecrets) > 0 || !strictEnabled {
		if isProd && len(weakSecrets) > 0 {
			secretsStatus = "missing"
		} else {
			secretsStatus = "warning"
		}
		secretsSummary = "Using development/fallback secrets; set SCS_REQUIRE_STRICT_SECRETS=true and 32+ char keys for production."
	}

	_, cloudErr := os.Stat(filepath.Join("backend", "auth", "database", "cloud_schema.sql"))
	_, schoolErr := os.Stat(filepath.Join("backend", "school_business", "school_postgres_schema.sql"))
	_, platformErr := os.Stat(filepath.Join("backend", "softcodesolution_platform", "platform_schema.sql"))
	schemasPresent := cloudErr == nil && schoolErr == nil && platformErr == nil

	dbURLSet := strings.TrimSpace(os.Getenv("DATABASE_URL")) != ""
	pgConfigured := dbURLSet || (strings.TrimSpace(os.Getenv("PGHOST")) != "" && strings.TrimSpace(os.Getenv("PGDATABASE")) != "" && strings.TrimSpace(os.Getenv("PGUSER")) != "")
	pgSSLMode := strings.TrimSpace(os.Getenv("PGSSLMODE"))
	dbTableCount := 0
	if db != nil {
		if isPostgresDriverConfigured() {
			_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public'`).Scan(&dbTableCount)
		} else {
			_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`).Scan(&dbTableCount)
		}
	}
	dbStatus := "ready"
	dbSummary := "PostgreSQL connection configured with RLS schemas ready."
	if !schemasPresent {
		dbStatus = "missing"
		dbSummary = "Required PostgreSQL schema SQL files (cloud_schema.sql / school_postgres_schema.sql) are missing."
	} else if !pgConfigured {
		dbStatus = "warning"
		dbSummary = fmt.Sprintf("SQLite offline engine active (%d tables). Set DATABASE_URL on hosting day for Cloud SQL PostgreSQL.", dbTableCount)
	} else if isProd && pgSSLMode == "" {
		dbStatus = "warning"
		dbSummary = "PostgreSQL configured, but PGSSLMODE is unset (set PGSSLMODE=require in production)."
	}

	storageCfg := loadMediaStorageConfigGo()
	storageConfigured, storageStatus, storageProdReady, _, storageReason := storageCfg.ValidateConfig()

	stripeReady := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY")) != "" && strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET")) != ""
	paypalReady := strings.TrimSpace(os.Getenv("PAYPAL_CLIENT_ID")) != "" && strings.TrimSpace(os.Getenv("PAYPAL_CLIENT_SECRET")) != ""
	jazzCashReady := strings.TrimSpace(os.Getenv("JAZZCASH_MERCHANT_ID")) != "" && strings.TrimSpace(os.Getenv("JAZZCASH_PASSWORD")) != "" && strings.TrimSpace(os.Getenv("JAZZCASH_INTEGRITY_SALT")) != ""
	easyPaisaReady := strings.TrimSpace(os.Getenv("EASYPAISA_STORE_ID")) != "" && strings.TrimSpace(os.Getenv("EASYPAISA_HASH_KEY")) != ""
	gateways := []string{}
	if stripeReady {
		gateways = append(gateways, "stripe")
	}
	if paypalReady {
		gateways = append(gateways, "paypal")
	}
	if jazzCashReady {
		gateways = append(gateways, "jazzcash")
	}
	if easyPaisaReady {
		gateways = append(gateways, "easypaisa")
	}
	paymentStatus := "ready"
	paymentSummary := "Configured payment gateways: " + strings.Join(gateways, ", ")
	if len(gateways) == 0 {
		if isProd {
			paymentStatus = "missing"
		} else {
			paymentStatus = "warning"
		}
		paymentSummary = "No live payment gateway credentials set (manual slip & offline receipt modes work)."
	}

	waReady := strings.TrimSpace(os.Getenv("WHATSAPP_CLOUD_ACCESS_TOKEN")) != "" && firstEnvGo("WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_CLOUD_PHONE_NUMBER_ID") != ""
	twilioReady := strings.TrimSpace(os.Getenv("TWILIO_ACCOUNT_SID")) != "" && strings.TrimSpace(os.Getenv("TWILIO_AUTH_TOKEN")) != "" && strings.TrimSpace(os.Getenv("TWILIO_FROM_NUMBER")) != ""
	customSMSReady := strings.TrimSpace(os.Getenv("SMS_GATEWAY_URL")) != "" && strings.TrimSpace(os.Getenv("SMS_API_KEY")) != ""
	smtpReady := strings.TrimSpace(os.Getenv("SMTP_HOST")) != "" && strings.TrimSpace(os.Getenv("SMTP_USER")) != "" && strings.TrimSpace(os.Getenv("SMTP_PASS")) != ""
	messagingChannels := []string{}
	if waReady {
		messagingChannels = append(messagingChannels, "whatsapp_cloud")
	}
	if twilioReady {
		messagingChannels = append(messagingChannels, "twilio_sms")
	} else if customSMSReady {
		messagingChannels = append(messagingChannels, "custom_sms")
	}
	if smtpReady {
		messagingChannels = append(messagingChannels, "smtp")
	}
	messagingStatus := "ready"
	messagingSummary := "Messaging channels configured: " + strings.Join(messagingChannels, ", ")
	if len(messagingChannels) == 0 {
		messagingStatus = "warning"
		messagingSummary = "No live WhatsApp Cloud, Twilio/SMS, or SMTP credentials configured."
	}

	livekitReady := strings.TrimSpace(os.Getenv("LIVEKIT_URL")) != "" && strings.TrimSpace(os.Getenv("LIVEKIT_API_KEY")) != "" && strings.TrimSpace(os.Getenv("LIVEKIT_API_SECRET")) != ""
	turnReady := firstEnvGo("LIVE_TURN_URL", "LIVE_TURN_URLS") != "" && strings.TrimSpace(os.Getenv("LIVE_TURN_USER")) != "" && strings.TrimSpace(os.Getenv("LIVE_TURN_PASS")) != ""
	liveMediaStatus := "ready"
	liveMediaSummary := "LiveKit SFU and TURN relay credentials configured."
	if !livekitReady || !turnReady {
		liveMediaStatus = "warning"
		liveMediaSummary = "Browser WebRTC P2P active; configure LIVEKIT_* and LIVE_TURN_* for multi-student NAT traversal."
	}

	publicURL := strings.TrimSpace(os.Getenv("SCS_PUBLIC_APP_URL"))
	corsOrigins := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS"))
	forceHTTPS := strings.EqualFold(strings.TrimSpace(os.Getenv("SCS_FORCE_HTTPS")), "true")
	hostingStatus := "ready"
	hostingSummary := "Public origin, CORS allowlist, and HTTPS enforcement configured."
	if publicURL == "" || corsOrigins == "" || !forceHTTPS {
		hostingStatus = "warning"
		hostingSummary = "Hosting origin hardening pending (SCS_PUBLIC_APP_URL, CORS_ALLOWED_ORIGINS, SCS_FORCE_HTTPS)."
	}

	checks := []map[string]interface{}{
		{"id": "environment_secrets", "title": "Strict Encryption & Session Secrets", "category": "security", "status": secretsStatus, "summary": secretsSummary},
		{"id": "database_postgres", "title": "PostgreSQL / Cloud SQL & SQLite Engine", "category": "database", "status": dbStatus, "summary": dbSummary},
		{"id": "media_storage", "title": "Cloud Media Storage Adapter (Recordings & Fee Proofs)", "category": "storage", "status": storageStatus, "summary": storageReason, "details": map[string]interface{}{"provider": storageCfg.Provider, "configured": storageConfigured, "readyForProduction": storageProdReady, "offloadPaymentProofs": storageCfg.OffloadPaymentProof}},
		{"id": "payment_gateways", "title": "Live Payment Gateways (Stripe, PayPal, JazzCash, EasyPaisa)", "category": "payments", "status": paymentStatus, "summary": paymentSummary},
		{"id": "messaging_providers", "title": "Messaging Providers (WhatsApp Cloud, SMS, SMTP)", "category": "messaging", "status": messagingStatus, "summary": messagingSummary},
		{"id": "live_classes_media", "title": "LiveKit SFU & STUN/TURN WebRTC Relay", "category": "live_media", "status": liveMediaStatus, "summary": liveMediaSummary},
		{"id": "hosting_origins", "title": "Domain, HTTPS, CORS & Edge Rate-Limit Store", "category": "hosting", "status": hostingStatus, "summary": hostingSummary},
	}

	greenCount, amberCount, redCount := 0, 0, 0
	for _, c := range checks {
		switch c["status"] {
		case "ready":
			greenCount++
		case "missing":
			redCount++
		default:
			amberCount++
		}
	}
	overall := "ready"
	if redCount > 0 {
		overall = "missing"
	} else if amberCount > 0 {
		overall = "warning"
	}

	return map[string]interface{}{
		"ok":                 true,
		"checkedAt":          time.Now().UTC().Format(time.RFC3339),
		"overallStatus":      overall,
		"readyForProduction": redCount == 0 && pgConfigured && storageProdReady && strictEnabled && len(weakSecrets) == 0,
		"counts": map[string]int{
			"green": greenCount,
			"amber": amberCount,
			"red":   redCount,
			"total": len(checks),
		},
		"checks": checks,
	}
}
