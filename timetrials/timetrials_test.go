package timetrials

import (
	"context"
	"fmt"
	"os"
	"sync/atomic"
	"testing"

	"encore.dev/beta/errs"
	"encore.dev/et"

	"encore.app/auth"
	"encore.app/shared"
)

func TestMain(m *testing.M) {
	ctx := context.Background()
	testDB, err := et.NewTestDatabase(ctx, "lightwing")
	if err == nil {
		shared.SetTestDB(testDB)
		resetStdPool()
	}
	os.Exit(m.Run())
}

var ttTestSeq atomic.Int64

func nextID(prefix string) string {
	return fmt.Sprintf("%s-%d", prefix, ttTestSeq.Add(1))
}

func sptr(s string) *string { return &s }
func bptr(b bool) *bool     { return &b }

func insertTestUser(t *testing.T, ctx context.Context, userID, name, slug, siteRole string) {
	t.Helper()
	_, err := db.Exec(ctx,
		`INSERT INTO "user" (id, name, email, "vrchatUsername", slug, "siteRole", "emailVerified", "createdAt", "updatedAt")
		 VALUES ($1, $2, $5, $2, $3, $4::"SiteRole", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		 ON CONFLICT (id) DO NOTHING`,
		userID, name, slug, siteRole, userID+"@test.local",
	)
	if err != nil {
		t.Fatalf("failed to insert test user %s: %v", userID, err)
	}
}

func actorFor(userID string, role auth.SiteRoleName) *auth.Actor {
	return &auth.Actor{
		UserID:   userID,
		SiteRole: role,
	}
}

func TestParseAndFormatTimeMs(t *testing.T) {
	cases := []struct {
		in      string
		wantMs  int
		wantFmt string
	}{
		{"2:22.418", 142418, "2:22.418"},
		{"02:22.41", 142410, "2:22.410"},
		{"2:22.4", 142400, "2:22.400"},
		{"58.104", 58104, "0:58.104"},
		{"1:05", 65000, "1:05.000"},
	}
	for _, tc := range cases {
		got, err := ParseTimeMs(tc.in)
		if err != nil {
			t.Fatalf("ParseTimeMs(%q) unexpected error: %v", tc.in, err)
		}
		if got != tc.wantMs {
			t.Errorf("ParseTimeMs(%q) = %d, want %d", tc.in, got, tc.wantMs)
		}
		if f := FormatTimeMs(got); f != tc.wantFmt {
			t.Errorf("FormatTimeMs(%d) = %q, want %q", got, f, tc.wantFmt)
		}
	}

	invalid := []string{"", "0:00.000", "2:65.000", "1:2:3", "abc", "1:22.1234"}
	for _, bad := range invalid {
		if _, err := ParseTimeMs(bad); err == nil {
			t.Errorf("ParseTimeMs(%q) expected error, got nil", bad)
		}
	}
}

func TestRacecourseCRUDAndRBAC(t *testing.T) {
	ctx := context.Background()
	siteAdminID := nextID("tt-sa")
	eventAdminID := nextID("tt-ea")
	userID := nextID("tt-u")

	insertTestUser(t, ctx, siteAdminID, "SiteAdmin", nextID("sa"), "SITE_ADMIN")
	insertTestUser(t, ctx, eventAdminID, "EventAdmin", nextID("ea"), "EVENT_ADMIN")
	insertTestUser(t, ctx, userID, "RunnerOne", nextID("u"), "USER")

	// Regular user cannot create racecourse
	if _, err := createRacecourse(ctx, actorFor(userID, auth.SiteRoleUser), &CreateRacecourseRequest{
		Name:           "Blocked Track",
		DistanceMeters: 1600,
		TrackType:      "Turf",
	}); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected PermissionDenied for regular user, got %v", err)
	}

	// Event admin can create racecourse
	rc, err := createRacecourse(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &CreateRacecourseRequest{
		Name:           "Tokyo Racecourse 2400m",
		Location:       "Tokyo",
		DistanceMeters: 2400,
		TrackType:      "Turf",
		Description:    "Long sweeping straight.",
	})
	if err != nil {
		t.Fatalf("createRacecourse failed: %v", err)
	}
	if rc.Slug == "" || rc.TrackType != "Turf" || !rc.IsActive {
		t.Fatalf("unexpected racecourse: %+v", rc)
	}

	// Event admin can update & archive
	updated, err := updateRacecourse(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &UpdateRacecourseRequest{
		ID:       rc.ID,
		IsActive: bptr(false),
	})
	if err != nil {
		t.Fatalf("updateRacecourse failed: %v", err)
	}
	if updated.IsActive {
		t.Fatalf("expected racecourse to be archived")
	}

	// Event admin cannot hard-delete
	if err := deleteRacecourse(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &DeleteRacecourseRequest{
		ID: rc.ID,
	}); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected PermissionDenied for event admin delete, got %v", err)
	}

	// Site admin can delete when zero approved records exist
	if err := deleteRacecourse(ctx, actorFor(siteAdminID, auth.SiteRoleSiteAdmin), &DeleteRacecourseRequest{
		ID: rc.ID,
	}); err != nil {
		t.Fatalf("site admin delete failed: %v", err)
	}
}

func TestSubmissionValidationApprovalGateAndPBDeduplication(t *testing.T) {
	ctx := context.Background()
	siteAdminID := nextID("tt-sa")
	eventAdminID := nextID("tt-ea")
	runner1ID := nextID("tt-r1")
	runner2ID := nextID("tt-r2")

	insertTestUser(t, ctx, siteAdminID, "SiteAdmin", nextID("sa"), "SITE_ADMIN")
	insertTestUser(t, ctx, eventAdminID, "EventAdmin", nextID("ea"), "EVENT_ADMIN")
	insertTestUser(t, ctx, runner1ID, "Kyuroshi", nextID("kyuroshi"), "USER")
	insertTestUser(t, ctx, runner2ID, "UmbraAstra", nextID("umbra"), "USER")

	rc, err := createRacecourse(ctx, actorFor(siteAdminID, auth.SiteRoleSiteAdmin), &CreateRacecourseRequest{
		Name:           "Nakayama Inner 2000m",
		Location:       "Chiba",
		DistanceMeters: 2000,
		TrackType:      "Turf",
	})
	if err != nil {
		t.Fatalf("createRacecourse failed: %v", err)
	}

	// 1. Missing evidence must be rejected
	if _, err := submitTimeTrial(ctx, actorFor(runner1ID, auth.SiteRoleUser), &SubmitTimeTrialRequest{
		RacecourseID:  rc.ID,
		TimeFormatted: sptr("1:58.500"),
	}); errs.Code(err) != errs.InvalidArgument {
		t.Fatalf("expected InvalidArgument when evidence missing, got %v", err)
	}

	// 2. Screenshot-only submission succeeds
	sub1, err := submitTimeTrial(ctx, actorFor(runner1ID, auth.SiteRoleUser), &SubmitTimeTrialRequest{
		RacecourseID:     rc.ID,
		TimeFormatted:    sptr("1:59.200"),
		EvidenceImageURL: sptr("https://example.com/proof1.webp"),
	})
	if err != nil {
		t.Fatalf("screenshot-only submit failed: %v", err)
	}
	if sub1.Status != "PENDING" || sub1.TimeMs != 119200 {
		t.Fatalf("unexpected sub1: %+v", sub1)
	}

	// 2b. Second submission within 6 hours must be rate-limited
	if _, err := submitTimeTrial(ctx, actorFor(runner1ID, auth.SiteRoleUser), &SubmitTimeTrialRequest{
		RacecourseID:     rc.ID,
		TimeFormatted:    sptr("1:58.100"),
		EvidenceURL:      sptr("https://youtu.be/dQw4w9WgXcQ"),
		EvidenceImageURL: sptr("https://example.com/proof2.webp"),
	}); errs.Code(err) != errs.ResourceExhausted {
		t.Fatalf("expected ResourceExhausted within 6h cooldown, got %v", err)
	}

	// Simulate 7 hours passing since sub1 so runner1 can submit a faster PB
	if _, err := db.Exec(ctx,
		`UPDATE "time_trial_submission" SET "createdAt" = CURRENT_TIMESTAMP - INTERVAL '7 hours' WHERE id = $1`,
		sub1.ID,
	); err != nil {
		t.Fatalf("failed to backdate sub1: %v", err)
	}

	// 3. Video + screenshot submission succeeds after 6h cooldown
	sub2, err := submitTimeTrial(ctx, actorFor(runner1ID, auth.SiteRoleUser), &SubmitTimeTrialRequest{
		RacecourseID:     rc.ID,
		TimeFormatted:    sptr("1:58.100"),
		EvidenceURL:      sptr("https://youtu.be/dQw4w9WgXcQ"),
		EvidenceImageURL: sptr("https://example.com/proof2.webp"),
	})
	if err != nil {
		t.Fatalf("video+screenshot submit failed: %v", err)
	}

	// 4. Pending submissions must NOT appear on public leaderboard
	board, err := getCourseLeaderboard(ctx, &GetCourseLeaderboardRequest{CourseSlug: rc.Slug})
	if err != nil {
		t.Fatalf("getCourseLeaderboard failed: %v", err)
	}
	if len(board.Entries) != 0 || board.Total != 0 {
		t.Fatalf("expected 0 entries before approval, got %d", len(board.Entries))
	}

	// 5. Event admin cannot self-approve
	eaSub, err := submitTimeTrial(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &SubmitTimeTrialRequest{
		RacecourseID: rc.ID,
		TimeFormatted: sptr("1:57.900"),
		EvidenceURL:  sptr("https://youtu.be/selfrun"),
	})
	if err != nil {
		t.Fatalf("event admin submit failed: %v", err)
	}
	if _, err := reviewTimeTrial(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &ReviewTimeTrialRequest{
		SubmissionID: eaSub.ID,
		Action:       "APPROVE",
	}); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected PermissionDenied for event admin self-approval, got %v", err)
	}
	// Event admin can withdraw their own pending run
	if err := withdrawSubmission(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &WithdrawSubmissionRequest{
		ID: eaSub.ID,
	}); err != nil {
		t.Fatalf("withdrawSubmission failed: %v", err)
	}

	// 6. Reject without note must fail
	if _, err := reviewTimeTrial(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &ReviewTimeTrialRequest{
		SubmissionID: sub1.ID,
		Action:       "REJECT",
		ReviewNote:   "",
	}); errs.Code(err) != errs.InvalidArgument {
		t.Fatalf("expected InvalidArgument when rejecting without note, got %v", err)
	}

	// 7. Approve both of runner1's runs + runner2's run
	subR2, err := submitTimeTrial(ctx, actorFor(runner2ID, auth.SiteRoleUser), &SubmitTimeTrialRequest{
		RacecourseID:  rc.ID,
		TimeFormatted: sptr("1:58.600"),
		EvidenceURL:   sptr("https://streamable.com/abc123"),
	})
	if err != nil {
		t.Fatalf("runner2 submit failed: %v", err)
	}

	for _, id := range []string{sub1.ID, sub2.ID, subR2.ID} {
		if _, err := reviewTimeTrial(ctx, actorFor(eventAdminID, auth.SiteRoleEventAdmin), &ReviewTimeTrialRequest{
			SubmissionID: id,
			Action:       "APPROVE",
		}); err != nil {
			t.Fatalf("approve %s failed: %v", id, err)
		}
	}

	// 8. Public leaderboard deduplicates runner1 to their PB (1:58.100) and computes gap for runner2 (+500ms)
	board, err = getCourseLeaderboard(ctx, &GetCourseLeaderboardRequest{CourseSlug: rc.Slug})
	if err != nil {
		t.Fatalf("getCourseLeaderboard failed: %v", err)
	}
	if len(board.Entries) != 2 || board.Total != 2 {
		t.Fatalf("expected 2 deduplicated runners, got len=%d total=%d", len(board.Entries), board.Total)
	}
	if board.Entries[0].UserID != runner1ID || board.Entries[0].TimeMs != 118100 || board.Entries[0].GapMs != 0 {
		t.Fatalf("unexpected #1 entry: %+v", board.Entries[0])
	}
	if board.Entries[1].UserID != runner2ID || board.Entries[1].TimeMs != 118600 || board.Entries[1].GapMs != 500 {
		t.Fatalf("unexpected #2 entry: %+v", board.Entries[1])
	}

	// 9. Revoking runner1's 1:58.100 promotes runner2 (1:58.600) to #1 and restores runner1's 1:59.200 at #2
	if _, err := reviewTimeTrial(ctx, actorFor(siteAdminID, auth.SiteRoleSiteAdmin), &ReviewTimeTrialRequest{
		SubmissionID: sub2.ID,
		Action:       "REVOKE",
		ReviewNote:   "Disputed cut on turn 3",
	}); err != nil {
		t.Fatalf("revoke failed: %v", err)
	}

	board, err = getCourseLeaderboard(ctx, &GetCourseLeaderboardRequest{CourseSlug: rc.Slug})
	if err != nil {
		t.Fatalf("getCourseLeaderboard after revoke failed: %v", err)
	}
	if len(board.Entries) != 2 {
		t.Fatalf("expected 2 entries after revoke, got %d", len(board.Entries))
	}
	if board.Entries[0].UserID != runner2ID || board.Entries[0].TimeMs != 118600 {
		t.Fatalf("expected runner2 at #1 after revoke, got %+v", board.Entries[0])
	}
	if board.Entries[1].UserID != runner1ID || board.Entries[1].TimeMs != 119200 || board.Entries[1].GapMs != 600 {
		t.Fatalf("expected runner1 fallback PB at #2 after revoke, got %+v", board.Entries[1])
	}

	// 10. Deleting a racecourse with approved records is blocked
	if err := deleteRacecourse(ctx, actorFor(siteAdminID, auth.SiteRoleSiteAdmin), &DeleteRacecourseRequest{
		ID: rc.ID,
	}); errs.Code(err) != errs.FailedPrecondition {
		t.Fatalf("expected FailedPrecondition when deleting racecourse with approved records, got %v", err)
	}
}
