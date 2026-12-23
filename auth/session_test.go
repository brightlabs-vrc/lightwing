package auth

import (
	"context"
	"testing"

	"golang.org/x/oauth2"
)

// Test_getSessionData mirrors the portable behavior of
// ts-legacy/auth/session.test.ts ("Better-Auth vrchatUsername in session").
//
// The TS tests exercise better-auth's signed-cookie machinery, which the Go
// service intentionally does not replicate; the frontend authenticates with
// `Authorization: Bearer <token>`. What must stay identical is the session
// user object: it carries vrchatUsername when set and a falsy value when not.
func Test_getSessionData(t *testing.T) {
	ctx := context.Background()

	t.Run("returns vrchatUsername in session user when set", func(t *testing.T) {
		userID := createUsersTestUser(t, ctx, "VRC User", string(SiteRoleUser), "", "TestVRChatUser123")
		token := createUsersTestSession(t, ctx, userID)
		actor, err := resolveActor(ctx, token)
		if err != nil {
			t.Fatalf("resolveActor failed: %v", err)
		}

		resp, err := getSessionData(ctx, actor)
		if err != nil {
			t.Fatalf("getSessionData failed: %v", err)
		}
		if resp.User.VrchatUsername == nil || *resp.User.VrchatUsername != "TestVRChatUser123" {
			t.Errorf("vrchatUsername = %v, want %q", resp.User.VrchatUsername, "TestVRChatUser123")
		}
		// Display name prefers the VRChat username, mirroring TS toProfile.
		if resp.User.Name != "TestVRChatUser123" {
			t.Errorf("name = %q, want %q", resp.User.Name, "TestVRChatUser123")
		}
		if resp.Session.Token != token {
			t.Errorf("session token mismatch")
		}
	})

	t.Run("returns falsy vrchatUsername in session when not set", func(t *testing.T) {
		userID := createUsersTestUser(t, ctx, "No VRC User", string(SiteRoleUser), "", "")
		token := createUsersTestSession(t, ctx, userID)
		actor, err := resolveActor(ctx, token)
		if err != nil {
			t.Fatalf("resolveActor failed: %v", err)
		}

		resp, err := getSessionData(ctx, actor)
		if err != nil {
			t.Fatalf("getSessionData failed: %v", err)
		}
		if resp.User.VrchatUsername != nil {
			t.Errorf("vrchatUsername = %q, want nil", *resp.User.VrchatUsername)
		}
	})
}

func Test_upsertUserAndSession_MultiDevice(t *testing.T) {
	ctx := context.Background()
	svc := &Service{secrets: loadSecrets()}
	discordUser := &discordAuthUser{
		ID:       "multi-device-" + generateID(),
		Username: "MultiDeviceRacer",
	}
	oauthToken := &oauth2.Token{AccessToken: "discord-access-token"}

	firstToken, err := upsertUserAndSession(ctx, svc, oauthToken, discordUser)
	if err != nil {
		t.Fatalf("first login failed: %v", err)
	}

	secondToken, err := upsertUserAndSession(ctx, svc, oauthToken, discordUser)
	if err != nil {
		t.Fatalf("second login failed: %v", err)
	}
	if firstToken == secondToken {
		t.Fatalf("expected distinct session tokens across logins")
	}

	// Both sessions must remain valid concurrently.
	firstActor, err := resolveActor(ctx, firstToken)
	if err != nil {
		t.Fatalf("first device session was unexpectedly revoked: %v", err)
	}
	secondActor, err := resolveActor(ctx, secondToken)
	if err != nil {
		t.Fatalf("second device session failed to resolve: %v", err)
	}
	if firstActor.UserID != secondActor.UserID {
		t.Fatalf("expected same user ID across devices, got %q vs %q", firstActor.UserID, secondActor.UserID)
	}

	// Signing out the first device must leave the second device signed in.
	if err := signOutSession(ctx, firstActor); err != nil {
		t.Fatalf("signOutSession failed: %v", err)
	}
	if _, err := resolveActor(ctx, firstToken); err == nil {
		t.Fatalf("expected signed-out session token to fail")
	}
	if _, err := resolveActor(ctx, secondToken); err != nil {
		t.Fatalf("expected other device session to remain valid after sign-out: %v", err)
	}
}
