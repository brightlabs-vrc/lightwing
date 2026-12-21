package auth

import (
	"context"
	"net/url"
	"strings"

	"encore.dev/beta/errs"
)

// allowedAvatarHosts lists the static HTTPS image hosts permitted for custom
// user avatars. Configured upload provider hosts (e.g. Pomf or S3 public base
// URL) are allowed dynamically via extraAllowedAvatarHosts.
var allowedAvatarHosts = map[string]bool{
	"cdn.discordapp.com":          true,
	"avatars.githubusercontent.com": true,
	"github.com":                    true, // only /<username>.png
	"i.imgur.com":                   true,
	"www.gravatar.com":              true,
	"secure.gravatar.com":           true,
}

func validateCustomAvatarURL(raw string, extraHosts ...string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return "", &errs.Error{
			Code:    errs.InvalidArgument,
			Message: "avatar URL must be a valid https:// URL",
		}
	}
	host := strings.ToLower(u.Hostname())
	allowed := allowedAvatarHosts[host]
	if !allowed {
		for _, extra := range extraHosts {
			if extra != "" && strings.EqualFold(host, extra) {
				allowed = true
				break
			}
		}
	}
	if !allowed {
		return "", &errs.Error{
			Code:    errs.InvalidArgument,
			Message: "avatar host is not allowed (use Discord, GitHub, Imgur, Gravatar, or the configured upload host)",
		}
	}
	if host == "github.com" && !strings.HasSuffix(strings.ToLower(u.Path), ".png") {
		return "", &errs.Error{
			Code:    errs.InvalidArgument,
			Message: "GitHub avatar URLs must point to avatars.githubusercontent.com or https://github.com/<username>.png",
		}
	}
	return u.String(), nil
}

// isSelfHostedAvatarURL allows our own /api/avatars/:id and /api/uploads/:key
// paths when returned from the backend upload endpoint.
func isSelfHostedAvatarURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	return strings.HasPrefix(trimmed, "/api/uploads/") || strings.HasPrefix(trimmed, "/api/avatars/")
}

func extraAllowedAvatarHosts(ctx context.Context) []string {
	cfg := loadImageUploadConfig(ctx)
	var hosts []string
	for _, candidate := range []string{cfg.S3PublicBaseURL, cfg.PomfPublicBaseURL, cfg.PomfUploadURL} {
		if candidate == "" {
			continue
		}
		if u, err := url.Parse(candidate); err == nil && u.Hostname() != "" {
			hosts = append(hosts, strings.ToLower(u.Hostname()))
		}
	}
	return hosts
}

// normalizeDiscordAvatarWebP rewrites a Discord CDN avatar URL to request a
// compact WebP directly from Discord's edge, avoiding CGO/libwebp re-encoding.
func normalizeDiscordAvatarWebP(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || !strings.EqualFold(u.Hostname(), "cdn.discordapp.com") {
		return raw
	}
	if !strings.HasPrefix(u.Path, "/avatars/") {
		return raw
	}
	ext := strings.ToLower(u.Path)
	switch {
	case strings.HasSuffix(ext, ".png"):
		u.Path = strings.TrimSuffix(u.Path, u.Path[len(u.Path)-4:]) + ".webp"
	case strings.HasSuffix(ext, ".jpg"):
		u.Path = strings.TrimSuffix(u.Path, u.Path[len(u.Path)-4:]) + ".webp"
	case strings.HasSuffix(ext, ".jpeg"):
		u.Path = strings.TrimSuffix(u.Path, u.Path[len(u.Path)-5:]) + ".webp"
	}
	q := u.Query()
	q.Set("size", "128")
	u.RawQuery = q.Encode()
	return u.String()
}
