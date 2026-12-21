package auth

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"encore.dev"
	encoreauth "encore.dev/beta/auth"
	"encore.dev/beta/errs"
	"encore.dev/rlog"
	"encore.dev/storage/objects"

	"encore.app/auth/sqlc"
	"encore.app/shared"
)

const (
	imageUploadSettingKey        = "image_upload_config"
	imageUploadSecretsSettingKey = "image_upload_secrets"
	defaultMaxUploadBytes        = 2 * 1024 * 1024 // 2 MB
	maxAllowedUploadBytes        = 10 * 1024 * 1024
)

var publicUploadsBucket = objects.NewBucket("public-uploads", objects.BucketConfig{
	Versioned: false,
	Public:    true,
})

// ImageUploadProviderName identifies the active image upload backend.
type ImageUploadProviderName string

const (
	UploadProviderDisabled      ImageUploadProviderName = "disabled"
	UploadProviderEncoreObjects ImageUploadProviderName = "encore_objects"
	UploadProviderS3Compatible  ImageUploadProviderName = "s3_compatible"
	UploadProviderPomf          ImageUploadProviderName = "pomf"
	UploadProviderImgur         ImageUploadProviderName = "imgur"
)

// ImageUploadConfig holds the non-secret runtime settings stored in site_setting.
// ProviderChain defines the ordered fallback list; Provider mirrors the primary
// entry (or "disabled" when the chain is empty) for backwards compatibility.
type ImageUploadConfig struct {
	Provider          ImageUploadProviderName   `json:"provider"`
	ProviderChain     []ImageUploadProviderName `json:"providerChain"`
	MaxBytes          int                       `json:"maxBytes"`
	AllowedMimeTypes  []string                  `json:"allowedMimeTypes"`
	S3PublicBaseURL   string                    `json:"s3PublicBaseUrl"`
	S3Endpoint        string                    `json:"s3Endpoint"`
	S3Bucket          string                    `json:"s3Bucket"`
	S3Region          string                    `json:"s3Region"`
	PomfUploadURL     string                    `json:"pomfUploadUrl"`
	PomfPublicBaseURL string                    `json:"pomfPublicBaseUrl"`
	PomfFieldName     string                    `json:"pomfFieldName"`
}

func defaultImageUploadConfig() ImageUploadConfig {
	return ImageUploadConfig{
		Provider:         UploadProviderDisabled,
		ProviderChain:    []ImageUploadProviderName{},
		MaxBytes:         defaultMaxUploadBytes,
		AllowedMimeTypes: []string{"image/webp", "image/png", "image/jpeg"},
		S3Region:         "auto",
		PomfFieldName:    "files[]",
	}
}

// effectiveProviderChain returns the normalized ordered fallback chain, falling
// back to the legacy single Provider field when ProviderChain is empty.
func effectiveProviderChain(cfg ImageUploadConfig) []ImageUploadProviderName {
	if len(cfg.ProviderChain) > 0 {
		out := make([]ImageUploadProviderName, 0, len(cfg.ProviderChain))
		seen := make(map[ImageUploadProviderName]bool, len(cfg.ProviderChain))
		for _, p := range cfg.ProviderChain {
			if p == "" || p == UploadProviderDisabled || seen[p] {
				continue
			}
			seen[p] = true
			out = append(out, p)
		}
		return out
	}
	if cfg.Provider != "" && cfg.Provider != UploadProviderDisabled {
		return []ImageUploadProviderName{cfg.Provider}
	}
	return []ImageUploadProviderName{}
}

func loadImageUploadConfig(ctx context.Context) ImageUploadConfig {
	cfg := defaultImageUploadConfig()
	if db == nil {
		return cfg
	}
	row, err := q().GetSiteSetting(ctx, imageUploadSettingKey)
	if err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			rlog.Error("failed to load image_upload_config from site_setting", "err", err)
		}
		return cfg
	}
	if len(row.Value) == 0 {
		return cfg
	}
	if err := json.Unmarshal(row.Value, &cfg); err != nil {
		rlog.Warn("invalid image_upload_config JSON; falling back to default", "err", err)
		return defaultImageUploadConfig()
	}
	cfg.ProviderChain = effectiveProviderChain(cfg)
	if len(cfg.ProviderChain) > 0 {
		cfg.Provider = cfg.ProviderChain[0]
	} else {
		cfg.Provider = UploadProviderDisabled
	}
	if cfg.MaxBytes <= 0 {
		cfg.MaxBytes = defaultMaxUploadBytes
	}
	if cfg.MaxBytes > maxAllowedUploadBytes {
		cfg.MaxBytes = maxAllowedUploadBytes
	}
	if len(cfg.AllowedMimeTypes) == 0 {
		cfg.AllowedMimeTypes = []string{"image/webp", "image/png", "image/jpeg"}
	}
	if cfg.PomfFieldName == "" {
		cfg.PomfFieldName = "files[]"
	}
	if cfg.S3Region == "" {
		cfg.S3Region = "auto"
	}
	return cfg
}

// ImageUploadProvider uploads validated image bytes and returns a public URL.
type ImageUploadProvider interface {
	Name() string
	Upload(ctx context.Context, key, contentType string, data []byte) (string, error)
}

var uploadHTTPClient = &http.Client{
	Timeout: 15 * time.Second,
}

func extForMime(contentType string) string {
	switch contentType {
	case "image/webp":
		return ".webp"
	case "image/png":
		return ".png"
	case "image/jpeg":
		return ".jpg"
	case "image/gif":
		return ".gif"
	default:
		return ".bin"
	}
}

// --- Provider: Encore Object Storage ---

type encoreObjectsProvider struct{}

func (encoreObjectsProvider) Name() string { return string(UploadProviderEncoreObjects) }

func (encoreObjectsProvider) Upload(ctx context.Context, key, contentType string, data []byte) (string, error) {
	writer := publicUploadsBucket.Upload(ctx, key, objects.WithUploadAttrs(objects.UploadAttrs{ContentType: contentType}))
	if _, err := writer.Write(data); err != nil {
		writer.Abort(err)
		return "", err
	}
	if err := writer.Close(); err != nil {
		return "", err
	}
	return "/api/uploads/" + key, nil
}

// --- Provider: Pomf API ---

type pomfProvider struct {
	uploadURL     string
	publicBaseURL string
	fieldName     string
	apiToken      string
}

func (p *pomfProvider) Name() string { return string(UploadProviderPomf) }

type pomfResponse struct {
	Success     bool   `json:"success"`
	Description string `json:"description"`
	Files       []struct {
		Name string `json:"name"`
		URL  string `json:"url"`
		Hash string `json:"hash"`
		Size int64  `json:"size"`
	} `json:"files"`
}

func (p *pomfProvider) Upload(ctx context.Context, key, contentType string, data []byte) (string, error) {
	if p.uploadURL == "" {
		return "", errors.New("pomfUploadUrl is not configured")
	}
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	field := p.fieldName
	if field == "" {
		field = "files[]"
	}
	part, err := mw.CreateFormFile(field, path.Base(key))
	if err != nil {
		return "", err
	}
	if _, err := part.Write(data); err != nil {
		return "", err
	}
	if err := mw.Close(); err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.uploadURL, &body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Accept", "application/json")
	if p.apiToken != "" {
		req.Header.Set("Authorization", "Bearer "+p.apiToken)
	}

	resp, err := uploadHTTPClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("pomf upload failed with status %d", resp.StatusCode)
	}

	var parsed pomfResponse
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return "", fmt.Errorf("invalid pomf JSON response: %w", err)
	}
	if !parsed.Success || len(parsed.Files) == 0 || strings.TrimSpace(parsed.Files[0].URL) == "" {
		msg := parsed.Description
		if msg == "" {
			msg = "pomf response did not contain a file URL"
		}
		return "", errors.New(msg)
	}

	resultURL := strings.TrimSpace(parsed.Files[0].URL)
	if !strings.HasPrefix(resultURL, "http://") && !strings.HasPrefix(resultURL, "https://") {
		if p.publicBaseURL == "" {
			return "", errors.New("pomf returned a relative URL but pomfPublicBaseUrl is not configured")
		}
		resultURL = strings.TrimSuffix(p.publicBaseURL, "/") + "/" + strings.TrimPrefix(resultURL, "/")
	}
	u, err := url.Parse(resultURL)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return "", errors.New("pomf returned a non-HTTPS or invalid URL")
	}
	return u.String(), nil
}

// --- Provider: Imgur API ---

type imgurProvider struct {
	clientID string
}

func (p *imgurProvider) Name() string { return string(UploadProviderImgur) }

func (p *imgurProvider) Upload(ctx context.Context, key, contentType string, data []byte) (string, error) {
	if p.clientID == "" {
		return "", errors.New("IMGUR_CLIENT_ID secret is not configured")
	}
	form := url.Values{}
	form.Set("image", base64.StdEncoding.EncodeToString(data))
	form.Set("type", "base64")
	form.Set("name", path.Base(key))

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.imgur.com/3/image", strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Client-ID "+p.clientID)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := uploadHTTPClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	var parsed struct {
		Success bool `json:"success"`
		Status  int  `json:"status"`
		Data    struct {
			Link  string `json:"link"`
			Error string `json:"error"`
		} `json:"data"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return "", fmt.Errorf("invalid imgur response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || !parsed.Success || parsed.Data.Link == "" {
		msg := parsed.Data.Error
		if msg == "" {
			msg = fmt.Sprintf("imgur upload failed with status %d", resp.StatusCode)
		}
		return "", errors.New(msg)
	}
	return parsed.Data.Link, nil
}

// --- Provider: S3-Compatible (SigV4 PUT, zero extra SDK deps) ---

type s3CompatibleProvider struct {
	endpoint      string
	bucket        string
	region        string
	publicBaseURL string
	accessKeyID   string
	secretKey     string
}

func (p *s3CompatibleProvider) Name() string { return string(UploadProviderS3Compatible) }

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(data))
	return mac.Sum(nil)
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func (p *s3CompatibleProvider) Upload(ctx context.Context, key, contentType string, data []byte) (string, error) {
	if p.endpoint == "" || p.bucket == "" || p.publicBaseURL == "" {
		return "", errors.New("s3Endpoint, s3Bucket, and s3PublicBaseUrl must be configured")
	}
	if p.accessKeyID == "" || p.secretKey == "" {
		return "", errors.New("UPLOAD_S3_ACCESS_KEY_ID and UPLOAD_S3_SECRET_ACCESS_KEY secrets are required")
	}
	region := p.region
	if region == "" {
		region = "auto"
	}

	targetURL := strings.TrimSuffix(p.endpoint, "/") + "/" + strings.Trim(p.bucket, "/") + "/" + strings.TrimPrefix(key, "/")
	u, err := url.Parse(targetURL)
	if err != nil {
		return "", err
	}

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	payloadHash := sha256Hex(data)

	canonicalHeaders := fmt.Sprintf("content-type:%s\nhost:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n",
		contentType, u.Host, payloadHash, amzDate)
	signedHeaders := "content-type;host;x-amz-content-sha256;x-amz-date"
	canonicalRequest := strings.Join([]string{
		http.MethodPut,
		u.EscapedPath(),
		u.RawQuery,
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")

	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, region)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+p.secretKey), dateStamp)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, "s3")
	kSigning := hmacSHA256(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(kSigning, stringToSign))
	authHeader := fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		p.accessKeyID, credentialScope, signedHeaders, signature)

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, targetURL, bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("Authorization", authHeader)

	resp, err := uploadHTTPClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("s3 upload failed with status %d", resp.StatusCode)
	}
	return strings.TrimSuffix(p.publicBaseURL, "/") + "/" + strings.TrimPrefix(key, "/"), nil
}

type imageUploadRuntimeSecrets struct {
	S3AccessKeyID     string `json:"s3AccessKeyId,omitempty"`
	S3SecretAccessKey string `json:"s3SecretAccessKey,omitempty"`
	PomfAPIToken      string `json:"pomfApiToken,omitempty"`
	ImgurClientID     string `json:"imgurClientId,omitempty"`
}

func maskSecretPreview(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if len(trimmed) <= 4 {
		return "••••"
	}
	return "••••" + trimmed[len(trimmed)-4:]
}

func (s *Service) loadRuntimeUploadSecrets(ctx context.Context) imageUploadRuntimeSecrets {
	var out imageUploadRuntimeSecrets
	if db != nil {
		row, err := q().GetSiteSetting(ctx, imageUploadSecretsSettingKey)
		if err != nil {
			if !errors.Is(err, sql.ErrNoRows) {
				rlog.Error("failed to load image_upload_secrets from site_setting", "err", err)
			}
		} else if len(row.Value) > 0 {
			if err := json.Unmarshal(row.Value, &out); err != nil {
				rlog.Warn("invalid image_upload_secrets JSON; ignoring stored values", "err", err)
			}
		}
	}
	if s != nil && s.secrets != nil {
		if out.S3AccessKeyID == "" {
			out.S3AccessKeyID = s.secrets.UploadS3AccessKeyID
		}
		if out.S3SecretAccessKey == "" {
			out.S3SecretAccessKey = s.secrets.UploadS3SecretAccessKey
		}
		if out.PomfAPIToken == "" {
			out.PomfAPIToken = s.secrets.PomfAPIToken
		}
		if out.ImgurClientID == "" {
			out.ImgurClientID = s.secrets.ImgurClientID
		}
	}
	return out
}

func (s *Service) resolveUploadProviderByName(ctx context.Context, name ImageUploadProviderName, cfg ImageUploadConfig) (ImageUploadProvider, error) {
	sec := s.loadRuntimeUploadSecrets(ctx)
	switch name {
	case UploadProviderDisabled, "":
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "image uploads are currently disabled"}
	case UploadProviderEncoreObjects:
		return encoreObjectsProvider{}, nil
	case UploadProviderPomf:
		return &pomfProvider{
			uploadURL:     strings.TrimSpace(cfg.PomfUploadURL),
			publicBaseURL: strings.TrimSpace(cfg.PomfPublicBaseURL),
			fieldName:     strings.TrimSpace(cfg.PomfFieldName),
			apiToken:      sec.PomfAPIToken,
		}, nil
	case UploadProviderImgur:
		return &imgurProvider{clientID: sec.ImgurClientID}, nil
	case UploadProviderS3Compatible:
		return &s3CompatibleProvider{
			endpoint:      strings.TrimSpace(cfg.S3Endpoint),
			bucket:        strings.TrimSpace(cfg.S3Bucket),
			region:        strings.TrimSpace(cfg.S3Region),
			publicBaseURL: strings.TrimSpace(cfg.S3PublicBaseURL),
			accessKeyID:   sec.S3AccessKeyID,
			secretKey:     sec.S3SecretAccessKey,
		}, nil
	default:
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("unknown upload provider: %s", name)}
	}
}

func uploadWithFallback(ctx context.Context, providers []ImageUploadProvider, key, contentType string, data []byte) (string, string, error) {
	if len(providers) == 0 {
		return "", "", &errs.Error{Code: errs.FailedPrecondition, Message: "image uploads are currently disabled"}
	}
	var failures []string
	for _, provider := range providers {
		uploadedURL, err := provider.Upload(ctx, key, contentType, data)
		if err == nil {
			return uploadedURL, provider.Name(), nil
		}
		rlog.Warn("image upload provider failed; trying fallback if available", "provider", provider.Name(), "err", err)
		failures = append(failures, fmt.Sprintf("%s: %v", provider.Name(), err))
	}
	return "", "", &errs.Error{
		Code:    errs.Internal,
		Message: "all upload providers failed (" + strings.Join(failures, "; ") + ")",
	}
}

// --- API Types & Endpoints ---

// AdminImageUploadSettingsResponse returns non-secret provider config plus
// boolean flags showing which Encore secrets are present.
type AdminImageUploadSettingsResponse struct {
	Config                   ImageUploadConfig `json:"config"`
	HasImgurClientID         bool              `json:"hasImgurClientId"`
	HasS3Credentials         bool              `json:"hasS3Credentials"`
	HasPomfToken             bool              `json:"hasPomfToken"`
	S3AccessKeyIDPreview     string            `json:"s3AccessKeyIdPreview,omitempty"`
	S3SecretAccessKeyPreview string            `json:"s3SecretAccessKeyPreview,omitempty"`
	PomfAPITokenPreview      string            `json:"pomfApiTokenPreview,omitempty"`
	ImgurClientIDPreview     string            `json:"imgurClientIdPreview,omitempty"`
}

// PublicUploadConfigResponse tells frontend forms whether direct image uploads
// are enabled and the max allowed file size.
type PublicUploadConfigResponse struct {
	Enabled          bool     `json:"enabled"`
	Provider         string   `json:"provider"`
	Providers        []string `json:"providers"`
	MaxBytes         int      `json:"maxBytes"`
	AllowedMimeTypes []string `json:"allowedMimeTypes"`
}

func validateHTTPSConfigURL(label, raw string) error {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("%s must be a valid https:// URL", label)}
	}
	return nil
}

func validateImageUploadConfig(cfg *ImageUploadConfig) error {
	// Normalize legacy single-provider payloads and validate each entry in the chain.
	seen := make(map[ImageUploadProviderName]bool)
	hasPomf := false
	hasS3 := false
	var normalized []ImageUploadProviderName

	if len(cfg.ProviderChain) > 0 {
		for _, p := range cfg.ProviderChain {
			switch p {
			case UploadProviderEncoreObjects, UploadProviderS3Compatible, UploadProviderPomf, UploadProviderImgur:
			default:
				return &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("invalid upload provider in chain: %s", p)}
			}
			if seen[p] {
				return &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("duplicate upload provider in chain: %s", p)}
			}
			seen[p] = true
			normalized = append(normalized, p)
			if p == UploadProviderPomf {
				hasPomf = true
			}
			if p == UploadProviderS3Compatible {
				hasS3 = true
			}
		}
	} else {
		switch cfg.Provider {
		case UploadProviderDisabled, "":
			normalized = []ImageUploadProviderName{}
		case UploadProviderEncoreObjects, UploadProviderS3Compatible, UploadProviderPomf, UploadProviderImgur:
			normalized = []ImageUploadProviderName{cfg.Provider}
			hasPomf = cfg.Provider == UploadProviderPomf
			hasS3 = cfg.Provider == UploadProviderS3Compatible
		default:
			return &errs.Error{Code: errs.InvalidArgument, Message: "invalid upload provider"}
		}
	}

	cfg.ProviderChain = normalized
	if len(normalized) > 0 {
		cfg.Provider = normalized[0]
	} else {
		cfg.Provider = UploadProviderDisabled
	}

	if cfg.MaxBytes <= 0 {
		cfg.MaxBytes = defaultMaxUploadBytes
	}
	if cfg.MaxBytes > maxAllowedUploadBytes {
		return &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("maxBytes cannot exceed %d", maxAllowedUploadBytes)}
	}
	if len(cfg.AllowedMimeTypes) == 0 {
		cfg.AllowedMimeTypes = []string{"image/webp", "image/png", "image/jpeg"}
	}
	if cfg.PomfFieldName == "" {
		cfg.PomfFieldName = "files[]"
	}
	if cfg.S3Region == "" {
		cfg.S3Region = "auto"
	}
	if err := validateHTTPSConfigURL("s3Endpoint", cfg.S3Endpoint); err != nil {
		return err
	}
	if err := validateHTTPSConfigURL("s3PublicBaseUrl", cfg.S3PublicBaseURL); err != nil {
		return err
	}
	if err := validateHTTPSConfigURL("pomfUploadUrl", cfg.PomfUploadURL); err != nil {
		return err
	}
	if err := validateHTTPSConfigURL("pomfPublicBaseUrl", cfg.PomfPublicBaseURL); err != nil {
		return err
	}
	if hasPomf && strings.TrimSpace(cfg.PomfUploadURL) == "" {
		return &errs.Error{Code: errs.InvalidArgument, Message: "pomfUploadUrl is required when pomf is in providerChain"}
	}
	if hasS3 {
		if strings.TrimSpace(cfg.S3Endpoint) == "" || strings.TrimSpace(cfg.S3Bucket) == "" || strings.TrimSpace(cfg.S3PublicBaseURL) == "" {
			return &errs.Error{Code: errs.InvalidArgument, Message: "s3Endpoint, s3Bucket, and s3PublicBaseUrl are required when s3_compatible is in providerChain"}
		}
	}
	return nil
}

// GetPublicUploadConfig returns whether direct image uploads are enabled.
//
//encore:api public method=GET path=/api/config/upload
func (s *Service) GetPublicUploadConfig(ctx context.Context) (*PublicUploadConfigResponse, error) {
	cfg := loadImageUploadConfig(ctx)
	chain := effectiveProviderChain(cfg)
	names := make([]string, 0, len(chain))
	for _, p := range chain {
		names = append(names, string(p))
	}
	primary := string(UploadProviderDisabled)
	if len(names) > 0 {
		primary = names[0]
	}
	return &PublicUploadConfigResponse{
		Enabled:          len(names) > 0,
		Provider:         primary,
		Providers:        names,
		MaxBytes:         cfg.MaxBytes,
		AllowedMimeTypes: cfg.AllowedMimeTypes,
	}, nil
}

// UpdateImageUploadSettingsRequest carries flat non-secret upload config fields
// (avoiding embedded structs for reliable Encore API decoding) plus optional
// write-only credential updates. Blank credential fields leave previously saved
// keys intact unless the corresponding clear flag is true.
type UpdateImageUploadSettingsRequest struct {
	Provider           ImageUploadProviderName   `json:"provider"`
	ProviderChain      []ImageUploadProviderName `json:"providerChain"`
	MaxBytes           int                       `json:"maxBytes"`
	AllowedMimeTypes   []string                  `json:"allowedMimeTypes"`
	S3PublicBaseURL    string                    `json:"s3PublicBaseUrl"`
	S3Endpoint         string                    `json:"s3Endpoint"`
	S3Bucket           string                    `json:"s3Bucket"`
	S3Region           string                    `json:"s3Region"`
	PomfUploadURL      string                    `json:"pomfUploadUrl"`
	PomfPublicBaseURL  string                    `json:"pomfPublicBaseUrl"`
	PomfFieldName      string                    `json:"pomfFieldName"`
	S3AccessKeyID      string                    `json:"s3AccessKeyId,omitempty" encore:"sensitive"`
	S3SecretAccessKey  string                    `json:"s3SecretAccessKey,omitempty" encore:"sensitive"`
	ClearS3Credentials bool                      `json:"clearS3Credentials,omitempty"`
	PomfAPIToken       string                    `json:"pomfApiToken,omitempty" encore:"sensitive"`
	ClearPomfToken     bool                      `json:"clearPomfToken,omitempty"`
	ImgurClientID      string                    `json:"imgurClientId,omitempty" encore:"sensitive"`
	ClearImgurClientID bool                      `json:"clearImgurClientId,omitempty"`
}

// GetImageUploadSettings returns the active upload provider settings for SITE_ADMIN.
//
//encore:api auth method=GET path=/api/admin/settings/image-upload
func (s *Service) GetImageUploadSettings(ctx context.Context) (*AdminImageUploadSettingsResponse, error) {
	actor := encoreauth.Data().(*Actor)
	if !isSiteAdmin(actor.SiteRole) {
		return nil, &errs.Error{Code: errs.PermissionDenied, Message: "site admin required"}
	}
	sec := s.loadRuntimeUploadSecrets(ctx)
	return &AdminImageUploadSettingsResponse{
		Config:                   loadImageUploadConfig(ctx),
		HasImgurClientID:         sec.ImgurClientID != "",
		HasS3Credentials:         sec.S3AccessKeyID != "" && sec.S3SecretAccessKey != "",
		HasPomfToken:             sec.PomfAPIToken != "",
		S3AccessKeyIDPreview:     maskSecretPreview(sec.S3AccessKeyID),
		S3SecretAccessKeyPreview: maskSecretPreview(sec.S3SecretAccessKey),
		PomfAPITokenPreview:      maskSecretPreview(sec.PomfAPIToken),
		ImgurClientIDPreview:     maskSecretPreview(sec.ImgurClientID),
	}, nil
}

// UpdateImageUploadSettings updates the active image upload provider config (SITE_ADMIN only).
//
//encore:api auth method=PUT path=/api/admin/settings/image-upload
func (s *Service) UpdateImageUploadSettings(ctx context.Context, p *UpdateImageUploadSettingsRequest) (*AdminImageUploadSettingsResponse, error) {
	actor := encoreauth.Data().(*Actor)
	if !isSiteAdmin(actor.SiteRole) {
		return nil, &errs.Error{Code: errs.PermissionDenied, Message: "site admin required"}
	}
	cfg := ImageUploadConfig{
		Provider:          p.Provider,
		ProviderChain:     p.ProviderChain,
		MaxBytes:          p.MaxBytes,
		AllowedMimeTypes:  p.AllowedMimeTypes,
		S3PublicBaseURL:   p.S3PublicBaseURL,
		S3Endpoint:        p.S3Endpoint,
		S3Bucket:          p.S3Bucket,
		S3Region:          p.S3Region,
		PomfUploadURL:     p.PomfUploadURL,
		PomfPublicBaseURL: p.PomfPublicBaseURL,
		PomfFieldName:     p.PomfFieldName,
	}
	if err := validateImageUploadConfig(&cfg); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	raw, err := json.Marshal(&cfg)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal upload config: %w", err)
	}
	if err := q().UpsertSiteSetting(ctx, sqlc.UpsertSiteSettingParams{
		Key:       imageUploadSettingKey,
		Value:     raw,
		UpdatedBy: sql.NullString{String: actor.UserID, Valid: true},
		UpdatedAt: now,
	}); err != nil {
		return nil, fmt.Errorf("failed to save upload settings: %w", err)
	}

	s3KeyID := strings.TrimSpace(p.S3AccessKeyID)
	s3Secret := strings.TrimSpace(p.S3SecretAccessKey)
	pomfToken := strings.TrimSpace(p.PomfAPIToken)
	imgurID := strings.TrimSpace(p.ImgurClientID)

	secretsDirty := p.ClearS3Credentials || s3KeyID != "" || s3Secret != "" ||
		p.ClearPomfToken || pomfToken != "" ||
		p.ClearImgurClientID || imgurID != ""

	if secretsDirty {
		var stored imageUploadRuntimeSecrets
		if row, err := q().GetSiteSetting(ctx, imageUploadSecretsSettingKey); err == nil && len(row.Value) > 0 {
			_ = json.Unmarshal(row.Value, &stored)
		}
		if p.ClearS3Credentials {
			stored.S3AccessKeyID = ""
			stored.S3SecretAccessKey = ""
		} else {
			if s3KeyID != "" {
				stored.S3AccessKeyID = s3KeyID
			}
			if s3Secret != "" {
				stored.S3SecretAccessKey = s3Secret
			}
		}
		if p.ClearPomfToken {
			stored.PomfAPIToken = ""
		} else if pomfToken != "" {
			stored.PomfAPIToken = pomfToken
		}
		if p.ClearImgurClientID {
			stored.ImgurClientID = ""
		} else if imgurID != "" {
			stored.ImgurClientID = imgurID
		}
		secRaw, err := json.Marshal(&stored)
		if err != nil {
			return nil, fmt.Errorf("failed to marshal upload credentials: %w", err)
		}
		if err := q().UpsertSiteSetting(ctx, sqlc.UpsertSiteSettingParams{
			Key:       imageUploadSecretsSettingKey,
			Value:     secRaw,
			UpdatedBy: sql.NullString{String: actor.UserID, Valid: true},
			UpdatedAt: now,
		}); err != nil {
			return nil, fmt.Errorf("failed to save upload credentials: %w", err)
		}
	}

	resp, err := s.GetImageUploadSettings(ctx)
	if err != nil {
		return nil, err
	}
	rlog.Info("updated image upload settings",
		"userId", actor.UserID,
		"providerChain", resp.Config.ProviderChain,
		"secretsDirty", secretsDirty,
		"hasS3Credentials", resp.HasS3Credentials,
		"hasPomfToken", resp.HasPomfToken,
		"hasImgurClientId", resp.HasImgurClientID,
	)
	return resp, nil
}

// UploadImageRequest accepts a base64-encoded image (typically lossless WebP
// encoded on the client via @jsquash/webp WASM) and forwards it to the active
// image upload provider.
type UploadImageRequest struct {
	Purpose     string `json:"purpose"`     // "avatar" | "logo" | "banner"
	ContentType string `json:"contentType"` // optional hint; verified via magic bytes
	DataBase64  string `json:"dataBase64"`
}

// UploadImageResponse returns the resulting URL and detected MIME type.
type UploadImageResponse struct {
	URL         string `json:"url"`
	ContentType string `json:"contentType"`
	Provider    string `json:"provider"`
}

// UploadImage validates and stores an uploaded image using the configured provider.
//
//encore:api auth method=POST path=/api/uploads/image
func (s *Service) UploadImage(ctx context.Context, p *UploadImageRequest) (*UploadImageResponse, error) {
	actor := encoreauth.Data().(*Actor)
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "not authenticated"}
	}
	cfg := loadImageUploadConfig(ctx)
	chain := effectiveProviderChain(cfg)
	if len(chain) == 0 {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "image uploads are currently disabled"}
	}
	providers := make([]ImageUploadProvider, 0, len(chain))
	for _, name := range chain {
		provider, err := s.resolveUploadProviderByName(ctx, name, cfg)
		if err != nil {
			rlog.Warn("skipping invalid upload provider in chain", "provider", name, "err", err)
			continue
		}
		providers = append(providers, provider)
	}
	if len(providers) == 0 {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "no valid upload providers are configured"}
	}

	purpose := strings.ToLower(strings.TrimSpace(p.Purpose))
	switch purpose {
	case "avatar", "logo", "banner":
	default:
		purpose = "avatar"
	}

	b64 := strings.TrimSpace(p.DataBase64)
	if idx := strings.Index(b64, ","); idx != -1 && strings.HasPrefix(b64[:idx], "data:") {
		b64 = b64[idx+1:]
	}
	data, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "invalid base64 image payload"}
	}
	if len(data) == 0 {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "empty image payload"}
	}
	if len(data) > cfg.MaxBytes {
		return nil, &errs.Error{
			Code:    errs.InvalidArgument,
			Message: fmt.Sprintf("image exceeds maximum size of %d bytes", cfg.MaxBytes),
		}
	}

	detectedMime, ok := sniffImageContentType(data)
	if !ok {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "unsupported image format (use WebP, PNG, or JPEG)"}
	}
	allowed := false
	for _, m := range cfg.AllowedMimeTypes {
		if strings.EqualFold(m, detectedMime) {
			allowed = true
			break
		}
	}
	if !allowed {
		return nil, &errs.Error{
			Code:    errs.InvalidArgument,
			Message: fmt.Sprintf("image format %s is not enabled", detectedMime),
		}
	}

	key := fmt.Sprintf("%s-%s-%s%s", purpose, actor.UserID, shared.NewID(), extForMime(detectedMime))
	uploadedURL, usedProvider, err := uploadWithFallback(ctx, providers, key, detectedMime, data)
	if err != nil {
		rlog.Error("all image upload providers failed", "err", err)
		return nil, err
	}
	return &UploadImageResponse{
		URL:         uploadedURL,
		ContentType: detectedMime,
		Provider:    usedProvider,
	}, nil
}

// GetUploadedImage serves files uploaded via the encore_objects provider.
//
//encore:api public raw method=GET path=/api/uploads/:key
func (s *Service) GetUploadedImage(w http.ResponseWriter, req *http.Request) {
	ctx := req.Context()
	key := strings.TrimSpace(encore.CurrentRequest().PathParams.Get("key"))
	if key == "" || strings.Contains(key, "/") || strings.Contains(key, "..") {
		http.Error(w, "invalid key", http.StatusBadRequest)
		return
	}
	attrs, err := publicUploadsBucket.Attrs(ctx, key)
	if err != nil {
		http.NotFound(w, req)
		return
	}
	reader := publicUploadsBucket.Download(ctx, key)
	defer reader.Close()
	if err := reader.Err(); err != nil {
		http.NotFound(w, req)
		return
	}
	ct := attrs.ContentType
	if ct == "" {
		ct = "image/webp"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	if attrs.ETag != "" {
		w.Header().Set("ETag", attrs.ETag)
	}
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, reader)
}
