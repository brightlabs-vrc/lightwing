package auth

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"encore.dev"
	"encore.dev/rlog"
	"encore.dev/storage/objects"

	"encore.app/auth/sqlc"
)

var avatarBucket = objects.NewBucket("user-avatars", objects.BucketConfig{
	Versioned: false,
})

const (
	avatarCacheTTL    = 30 * 24 * time.Hour
	maxAvatarSourceSz = 2 * 1024 * 1024 // 2 MB download cap
)

var avatarHTTPClient = &http.Client{
	Timeout: 5 * time.Second,
}

func avatarObjectKey(userID string) string {
	return userID + ".webp"
}

// sniffImageContentType detects WebP/PNG/JPEG/GIF from leading magic bytes.
func sniffImageContentType(data []byte) (string, bool) {
	if len(data) >= 12 && bytes.Equal(data[0:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
		return "image/webp", true
	}
	if len(data) >= 8 && bytes.Equal(data[0:8], []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}) {
		return "image/png", true
	}
	if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
		return "image/jpeg", true
	}
	if len(data) >= 6 && (bytes.Equal(data[0:6], []byte("GIF87a")) || bytes.Equal(data[0:6], []byte("GIF89a"))) {
		return "image/gif", true
	}
	return "", false
}

func downloadAvatarBytes(ctx context.Context, sourceURL string) ([]byte, string, error) {
	fetchURL := normalizeDiscordAvatarWebP(sourceURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fetchURL, nil)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("User-Agent", "Lightwing-Avatar-Cache/1.0")

	resp, err := avatarHTTPClient.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("upstream returned status %d", resp.StatusCode)
	}

	data, err := io.ReadAll(io.LimitReader(resp.Body, maxAvatarSourceSz+1))
	if err != nil {
		return nil, "", err
	}
	if len(data) > maxAvatarSourceSz {
		return nil, "", fmt.Errorf("avatar exceeds %d byte limit", maxAvatarSourceSz)
	}

	ct, ok := sniffImageContentType(data)
	if !ok {
		return nil, "", errors.New("upstream response is not a supported image format")
	}
	return data, ct, nil
}

func serveCachedAvatar(ctx context.Context, w http.ResponseWriter, key, cacheControl string) (bool, error) {
	attrs, err := avatarBucket.Attrs(ctx, key)
	if err != nil {
		return false, err
	}
	reader := avatarBucket.Download(ctx, key)
	defer reader.Close()
	if err := reader.Err(); err != nil {
		return false, err
	}
	ct := attrs.ContentType
	if ct == "" {
		ct = "image/webp"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", cacheControl)
	if attrs.ETag != "" {
		w.Header().Set("ETag", attrs.ETag)
	}
	w.WriteHeader(http.StatusOK)
	_, err = io.Copy(w, reader)
	return true, err
}

func storeCachedAvatar(ctx context.Context, key, contentType string, data []byte) error {
	writer := avatarBucket.Upload(ctx, key, objects.WithUploadAttrs(objects.UploadAttrs{ContentType: contentType}))
	if _, err := writer.Write(data); err != nil {
		writer.Abort(err)
		return err
	}
	return writer.Close()
}

// GetAvatar serves a user's avatar from the 30-day Encore Object Storage cache.
// For Discord-sourced avatars it fetches Discord's native resized WebP
// (?size=128) with zero CGO re-encoding, and serves stale cached bytes if the
// upstream URL later returns 404.
//
//encore:api public raw method=GET path=/api/avatars/:userId
func (s *Service) GetAvatar(w http.ResponseWriter, req *http.Request) {
	ctx := req.Context()
	userID := strings.TrimSpace(encore.CurrentRequest().PathParams.Get("userId"))
	if userID == "" {
		http.Error(w, "missing userId", http.StatusBadRequest)
		return
	}

	meta, err := q().GetUserAvatarMeta(ctx, userID)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, req)
		return
	}
	if err != nil {
		rlog.Error("failed to load avatar metadata", "userId", userID, "err", err)
		http.Error(w, "failed to load avatar", http.StatusInternalServerError)
		return
	}

	key := avatarObjectKey(userID)
	fresh := meta.AvatarCachedAt.Valid && time.Since(meta.AvatarCachedAt.Time) < avatarCacheTTL
	if fresh {
		if ok, err := serveCachedAvatar(ctx, w, key, "public, max-age=86400, stale-while-revalidate=604800"); ok && err == nil {
			return
		}
	}

	sourceURL := ""
	if meta.AvatarSourceUrl.Valid && strings.TrimSpace(meta.AvatarSourceUrl.String) != "" {
		sourceURL = strings.TrimSpace(meta.AvatarSourceUrl.String)
	} else if meta.Image.Valid && strings.TrimSpace(meta.Image.String) != "" {
		sourceURL = strings.TrimSpace(meta.Image.String)
	}

	if sourceURL == "" || !strings.HasPrefix(strings.ToLower(sourceURL), "https://") {
		if ok, err := serveCachedAvatar(ctx, w, key, "public, max-age=3600"); ok && err == nil {
			return
		}
		http.NotFound(w, req)
		return
	}

	data, ct, err := downloadAvatarBytes(ctx, sourceURL)
	if err != nil {
		rlog.Warn("avatar upstream fetch failed; checking stale cache", "userId", userID, "err", err)
		if ok, serr := serveCachedAvatar(ctx, w, key, "public, max-age=3600"); ok && serr == nil {
			return
		}
		http.NotFound(w, req)
		return
	}

	if err := storeCachedAvatar(ctx, key, ct, data); err != nil {
		rlog.Error("failed to store cached avatar", "userId", userID, "err", err)
	} else {
		_ = q().UpdateUserAvatarCachedAt(ctx, sqlc.UpdateUserAvatarCachedAtParams{
			AvatarCachedAt: sql.NullTime{Time: time.Now().UTC(), Valid: true},
			ID:             userID,
		})
	}

	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
