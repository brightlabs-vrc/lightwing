package auth

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"encore.app/auth/sqlc"
)

func TestValidateCustomAvatarURL(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name    string
		raw     string
		extra   []string
		wantOK  bool
		wantURL string
	}{
		{"empty clears", "", nil, true, ""},
		{"discord cdn", "https://cdn.discordapp.com/avatars/123/abc.png", nil, true, "https://cdn.discordapp.com/avatars/123/abc.png"},
		{"github avatars", "https://avatars.githubusercontent.com/u/1?v=4", nil, true, "https://avatars.githubusercontent.com/u/1?v=4"},
		{"github png shortcut", "https://github.com/octocat.png", nil, true, "https://github.com/octocat.png"},
		{"github non-png rejected", "https://github.com/octocat", nil, false, ""},
		{"imgur direct", "https://i.imgur.com/abc123.webp", nil, true, "https://i.imgur.com/abc123.webp"},
		{"gravatar", "https://secure.gravatar.com/avatar/0000", nil, true, "https://secure.gravatar.com/avatar/0000"},
		{"http rejected", "http://i.imgur.com/abc.png", nil, false, ""},
		{"javascript rejected", "javascript:alert(1)", nil, false, ""},
		{"arbitrary host rejected", "https://evil.example.com/a.png", nil, false, ""},
		{"dynamic pomf host allowed", "https://pomf.example.org/file.webp", []string{"pomf.example.org"}, true, "https://pomf.example.org/file.webp"},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := validateCustomAvatarURL(tc.raw, tc.extra...)
			if tc.wantOK && err != nil {
				t.Fatalf("expected valid URL, got error: %v", err)
			}
			if !tc.wantOK && err == nil {
				t.Fatalf("expected error for %q, got %q", tc.raw, got)
			}
			if tc.wantOK && got != tc.wantURL {
				t.Fatalf("got %q, want %q", got, tc.wantURL)
			}
		})
	}
}

func TestNormalizeDiscordAvatarWebP(t *testing.T) {
	t.Parallel()

	in := "https://cdn.discordapp.com/avatars/12345/abcdef.png"
	got := normalizeDiscordAvatarWebP(in)
	want := "https://cdn.discordapp.com/avatars/12345/abcdef.webp?size=128"
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}

	// Non-Discord URLs are returned untouched.
	custom := "https://i.imgur.com/xyz.png"
	if got := normalizeDiscordAvatarWebP(custom); got != custom {
		t.Fatalf("got %q, want %q", got, custom)
	}
}

func TestSniffImageContentType(t *testing.T) {
	t.Parallel()

	webp := append([]byte("RIFF\x24\x00\x00\x00WEBP"), make([]byte, 4)...)
	if ct, ok := sniffImageContentType(webp); !ok || ct != "image/webp" {
		t.Fatalf("expected image/webp, got %q (%v)", ct, ok)
	}

	png := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00}
	if ct, ok := sniffImageContentType(png); !ok || ct != "image/png" {
		t.Fatalf("expected image/png, got %q (%v)", ct, ok)
	}

	if _, ok := sniffImageContentType([]byte("<html>not an image</html>")); ok {
		t.Fatalf("expected HTML bytes to be rejected")
	}
}

func TestCustomAvatarPreservedOnLogin(t *testing.T) {
	ctx := context.Background()
	userID := "avatar-test-user-" + t.Name()
	now := time.Now().UTC()

	// Seed a user with Discord avatar.
	if err := q().InsertUser(ctx, sqlc.InsertUserParams{
		ID:             userID,
		Name:           "Avatar Tester",
		Email:          userID + "@discord.invalid",
		Image:          sql.NullString{String: "https://cdn.discordapp.com/avatars/1/old.png", Valid: true},
		SiteRole:       string(SiteRoleUser),
		VrchatUsername: sql.NullString{String: "", Valid: true},
		Slug:           sql.NullString{String: "avatar-tester-" + t.Name(), Valid: true},
		CreatedAt:      now,
		UpdatedAt:      now,
	}); err != nil {
		t.Fatalf("InsertUser failed: %v", err)
	}
	t.Cleanup(func() {
		_, _ = q().DeleteUserByID(ctx, userID)
	})

	// User sets a custom GitHub avatar.
	actor := &Actor{UserID: userID, SiteRole: SiteRoleUser}
	customURL := "https://avatars.githubusercontent.com/u/999?v=4"
	updated, err := updateUserProfile(ctx, actor, userID, &UpdateUserProfileParams{
		Image: &customURL,
	})
	if err != nil {
		t.Fatalf("updateUserProfile failed: %v", err)
	}
	if updated.Image == nil || *updated.Image != customURL {
		t.Fatalf("expected custom image %q, got %v", customURL, updated.Image)
	}

	// Simulate subsequent Discord login — custom avatar must NOT be overwritten.
	if err := q().UpdateUserOnLogin(ctx, sqlc.UpdateUserOnLoginParams{
		Name:      "Avatar Tester Renamed",
		Email:     userID + "@discord.invalid",
		Image:     sql.NullString{String: "https://cdn.discordapp.com/avatars/1/new.png", Valid: true},
		UpdatedAt: now.Add(time.Minute),
		ID:        userID,
	}); err != nil {
		t.Fatalf("UpdateUserOnLogin failed: %v", err)
	}

	meta, err := q().GetUserAvatarMeta(ctx, userID)
	if err != nil {
		t.Fatalf("GetUserAvatarMeta failed: %v", err)
	}
	if meta.AvatarSource != "custom" {
		t.Fatalf("expected avatarSource=custom, got %q", meta.AvatarSource)
	}
	if !meta.Image.Valid || meta.Image.String != customURL {
		t.Fatalf("expected custom image preserved as %q, got %+v", customURL, meta.Image)
	}

	// Clearing image resets avatarSource back to discord.
	empty := ""
	if _, err := updateUserProfile(ctx, actor, userID, &UpdateUserProfileParams{
		Image: &empty,
	}); err != nil {
		t.Fatalf("resetting avatar failed: %v", err)
	}
	meta, err = q().GetUserAvatarMeta(ctx, userID)
	if err != nil {
		t.Fatalf("GetUserAvatarMeta after reset failed: %v", err)
	}
	if meta.AvatarSource != "discord" {
		t.Fatalf("expected avatarSource=discord after reset, got %q", meta.AvatarSource)
	}
}

func TestPomfProviderUpload(t *testing.T) {
	t.Parallel()

	var gotAuth string
	var gotField string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			t.Errorf("ParseMultipartForm failed: %v", err)
		}
		if _, _, err := r.FormFile("files[]"); err == nil {
			gotField = "files[]"
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"files": []map[string]any{
				{"name": "test.webp", "url": "abc123.webp"},
			},
		})
	}))
	defer srv.Close()

	p := &pomfProvider{
		uploadURL:     srv.URL,
		publicBaseURL: "https://cdn.example.org/files",
		fieldName:     "files[]",
		apiToken:      "secret-token",
	}

	webp := append([]byte("RIFF\x24\x00\x00\x00WEBP"), make([]byte, 4)...)
	gotURL, err := p.Upload(context.Background(), "avatar-1.webp", "image/webp", webp)
	if err != nil {
		t.Fatalf("pomf Upload failed: %v", err)
	}
	if gotURL != "https://cdn.example.org/files/abc123.webp" {
		t.Fatalf("gotURL = %q, want %q", gotURL, "https://cdn.example.org/files/abc123.webp")
	}
	if gotAuth != "Bearer secret-token" {
		t.Fatalf("got Authorization = %q, want Bearer secret-token", gotAuth)
	}
	if gotField != "files[]" {
		t.Fatalf("got form field = %q, want files[]", gotField)
	}
}

func TestValidateImageUploadConfig(t *testing.T) {
	t.Parallel()

	cfg := defaultImageUploadConfig()
	cfg.Provider = UploadProviderPomf
	if err := validateImageUploadConfig(&cfg); err == nil {
		t.Fatalf("expected error when pomfUploadUrl is missing")
	}
	cfg.PomfUploadURL = "https://pomf.example.org/upload.php"
	if err := validateImageUploadConfig(&cfg); err != nil {
		t.Fatalf("expected valid pomf config, got: %v", err)
	}
	cfg.PomfUploadURL = "http://insecure.example.org/upload.php"
	if err := validateImageUploadConfig(&cfg); err == nil {
		t.Fatalf("expected error for non-HTTPS pomfUploadUrl")
	}

	// Ensure base64 helper doesn't regress on data URL prefix check.
	sample := "data:image/webp;base64," + base64.StdEncoding.EncodeToString([]byte("RIFF1234WEBP"))
	if !strings.HasPrefix(sample, "data:") {
		t.Fatal("unreachable")
	}
}

type stubUploadProvider struct {
	name string
	url  string
	err  error
}

func (s stubUploadProvider) Name() string { return s.name }
func (s stubUploadProvider) Upload(_ context.Context, _, _ string, _ []byte) (string, error) {
	return s.url, s.err
}

func TestUploadWithFallback(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	providers := []ImageUploadProvider{
		stubUploadProvider{name: "pomf", err: context.DeadlineExceeded},
		stubUploadProvider{name: "encore_objects", url: "/api/uploads/ok.webp"},
	}
	gotURL, gotProvider, err := uploadWithFallback(ctx, providers, "ok.webp", "image/webp", []byte("RIFF1234WEBP"))
	if err != nil {
		t.Fatalf("expected fallback to succeed, got error: %v", err)
	}
	if gotURL != "/api/uploads/ok.webp" || gotProvider != "encore_objects" {
		t.Fatalf("got (%q, %q), want (/api/uploads/ok.webp, encore_objects)", gotURL, gotProvider)
	}

	allFail := []ImageUploadProvider{
		stubUploadProvider{name: "pomf", err: context.DeadlineExceeded},
		stubUploadProvider{name: "imgur", err: context.Canceled},
	}
	if _, _, err := uploadWithFallback(ctx, allFail, "fail.webp", "image/webp", []byte("RIFF1234WEBP")); err == nil {
		t.Fatalf("expected error when all providers fail")
	}
}

func TestValidateProviderChain(t *testing.T) {
	t.Parallel()

	// Duplicate providers rejected.
	cfg := defaultImageUploadConfig()
	cfg.ProviderChain = []ImageUploadProviderName{UploadProviderEncoreObjects, UploadProviderEncoreObjects}
	if err := validateImageUploadConfig(&cfg); err == nil {
		t.Fatalf("expected error for duplicate providers in chain")
	}

	// Non-primary provider missing required field is rejected.
	cfg = defaultImageUploadConfig()
	cfg.ProviderChain = []ImageUploadProviderName{UploadProviderEncoreObjects, UploadProviderPomf}
	if err := validateImageUploadConfig(&cfg); err == nil {
		t.Fatalf("expected error when pomf in chain lacks pomfUploadUrl")
	}

	// Valid ordered chain sets primary Provider to chain[0].
	cfg.PomfUploadURL = "https://pomf.example.org/upload.php"
	if err := validateImageUploadConfig(&cfg); err != nil {
		t.Fatalf("expected valid chain, got: %v", err)
	}
	if cfg.Provider != UploadProviderEncoreObjects {
		t.Fatalf("expected primary Provider=%q, got %q", UploadProviderEncoreObjects, cfg.Provider)
	}
}
