package teammanager

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"encore.dev/beta/errs"
	"encore.dev/et"

	"encore.app/auth"
	"encore.app/shared"
	"encore.app/teammanager/sqlc"
)

// TestMain sets up a single shared test database for all tests in this package.
func TestMain(m *testing.M) {
	ctx := context.Background()
	testDB, err := et.NewTestDatabase(ctx, "lightwing")
	if err == nil {
		shared.SetTestDB(testDB)
		resetStdPool()
	}
	code := m.Run()
	os.Exit(code)
}

var teamTestSeq atomic.Int64

func nextTeamID(prefix string) string {
	return fmt.Sprintf("%s-%d", prefix, teamTestSeq.Add(1))
}

func fptr(f float64) *float64 { return &f }
func i32ptr(i int32) *int32   { return &i }
func sptr(s string) *string   { return &s }

func testActor(userID, siteRole string) *auth.Actor {
	return &auth.Actor{
		UserID:   userID,
		SiteRole: auth.SiteRoleName(siteRole),
	}
}

func insertTestUser(t *testing.T, ctx context.Context, id, name, siteRole string) {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	_, err := db.Exec(ctx,
		`INSERT INTO "user" (id, name, email, image, "siteRole", biography, "vrchatUsername", slug, "createdAt", "updatedAt")
		 VALUES ($1, $2, $3, '', $4, '', '', $5, $6, $6)
		 ON CONFLICT (id) DO NOTHING`,
		id, name, id+"@example.com", siteRole, id, now,
	)
	if err != nil {
		t.Fatalf("failed to insert user: %v", err)
	}
}

func insertTestSession(t *testing.T, ctx context.Context, userID string) string {
	t.Helper()
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}
	token := hex.EncodeToString(b[:])
	now := time.Now().UTC().Format(time.RFC3339Nano)
	exp := time.Now().UTC().Add(time.Hour).Format(time.RFC3339Nano)
	_, err := db.Exec(ctx,
		`INSERT INTO "session" (id, "userId", token, "expiresAt", "createdAt", "updatedAt")
		 VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $4)`,
		userID, token, exp, now,
	)
	if err != nil {
		t.Fatalf("failed to insert session: %v", err)
	}
	return token
}

type memberSpec struct {
	userID string
	role   string
	name   string
}

// createOrgWithMembers mirrors the TS helper: it creates an organization with
// the given members (creating each user), ordered by creation sequence.
func createOrgWithMembers(t *testing.T, ctx context.Context, id, name, slug string, members []memberSpec) string {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if _, err := db.Exec(ctx,
		`INSERT INTO "organization" (id, name, slug, "updatedAt") VALUES ($1, $2, $3, $4)`,
		id, name, slug, now,
	); err != nil {
		t.Fatalf("failed to insert organization: %v", err)
	}
	base := time.Now().UTC()
	for i, m := range members {
		insertTestUser(t, ctx, m.userID, m.name, "USER")
		createdAt := base.Add(time.Duration(i) * time.Microsecond).Format(time.RFC3339Nano)
		if _, err := db.Exec(ctx,
			`INSERT INTO "member" (id, "organizationId", "userId", role, "createdAt")
			 VALUES (gen_random_uuid()::text, $1, $2, $3, $4)`,
			id, m.userID, m.role, createdAt,
		); err != nil {
			t.Fatalf("failed to insert member: %v", err)
		}
	}
	return id
}

func createTeamWithRoster(t *testing.T, ctx context.Context, id, name, slug string, members []memberSpec) string {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if _, err := db.Exec(ctx,
		`INSERT INTO "team" (id, name, slug, status, "createdAt", "updatedAt") VALUES ($1, $2, $3, 'APPROVED', $4, $4)`,
		id, name, slug, now,
	); err != nil {
		t.Fatalf("failed to insert team: %v", err)
	}
	base := time.Now().UTC()
	for i, m := range members {
		insertTestUser(t, ctx, m.userID, m.name, "USER")
		createdAt := base.Add(time.Duration(i) * time.Microsecond).Format(time.RFC3339Nano)
		if _, err := db.Exec(ctx,
			`INSERT INTO "teamMember" (id, "teamId", "userId", role, "createdAt")
			 VALUES (gen_random_uuid()::text, $1, $2, $3, $4)`,
			id, m.userID, m.role, createdAt,
		); err != nil {
			t.Fatalf("failed to insert team member: %v", err)
		}
	}
	return id
}

// Tests getTeam for competition teams stored in `team` table.
func TestGetTeam(t *testing.T) {
	ctx := context.Background()
	id := nextTeamID("team-get-team")
	teamID := createTeamWithRoster(t, ctx, id, "Sky Team", nextTeamID("sky-team"), []memberSpec{
		{userID: nextTeamID("user-aster"), role: "administrator", name: "Aster"},
		{userID: nextTeamID("user-blake"), role: "administrator", name: "Blake"},
		{userID: nextTeamID("user-casey"), role: "member", name: "Casey"},
	})

	team, err := getTeam(ctx, teamID)
	if err != nil {
		t.Fatalf("getTeam failed: %v", err)
	}
	if team.ID != teamID || team.Name != "Sky Team" || team.Logo != nil {
		t.Errorf("identity = %+v, want Sky Team with nil logo", team)
	}
	if len(team.Members) != 3 {
		t.Fatalf("members = %+v, want 3 entries", team.Members)
	}
	wantRoles := []string{"administrator", "administrator", "member"}
	for i, m := range team.Members {
		if m.Role != wantRoles[i] {
			t.Errorf("members[%d].role = %q, want %q", i, m.Role, wantRoles[i])
		}
	}
	if team.Members[0].Name != "Aster" || team.Members[2].Name != "Casey" {
		t.Errorf("member names = %+v, want Aster/Blake/Casey in creation order", team.Members)
	}

	t.Run("throws not found when team is missing", func(t *testing.T) {
		_, err := getTeam(ctx, "missing-team-999")
		if err == nil {
			t.Fatal("expected not found error")
		}
		if errs.Code(err) != errs.NotFound {
			t.Errorf("code = %v, want not_found", errs.Code(err))
		}
	})
}

// Tests getAdminOrganization for organizations stored in `organization` table.
func TestGetAdminOrganization(t *testing.T) {
	ctx := context.Background()
	id := nextTeamID("org-get-admin")
	orgID := createOrgWithMembers(t, ctx, id, "Apex Association", nextTeamID("apex-assoc"), []memberSpec{
		{userID: nextTeamID("user-org-admin1"), role: "administrator", name: "Org Admin One"},
		{userID: nextTeamID("user-org-admin2"), role: "administrator", name: "Org Admin Two"},
	})

	orgDetail, err := getAdminOrganization(ctx, orgID)
	if err != nil {
		t.Fatalf("getAdminOrganization failed: %v", err)
	}
	if orgDetail.ID != orgID || orgDetail.Name != "Apex Association" {
		t.Errorf("orgDetail = %+v, want Apex Association", orgDetail)
	}
	if orgDetail.AdministratorSlotsRemaining != 1 {
		t.Errorf("slots = %d, want 1", orgDetail.AdministratorSlotsRemaining)
	}
	if len(orgDetail.Members) != 2 {
		t.Fatalf("members = %+v, want 2 entries", orgDetail.Members)
	}
}

func Test_ApplicationsAndPrimarySecondaryLinking(t *testing.T) {
	ctx := context.Background()

	// Setup users and roles
	applicantUser := nextTeamID("applicant")
	insertTestUser(t, ctx, applicantUser, "Applicant User", "USER")

	siteAdmin := nextTeamID("app-site-admin")
	insertTestUser(t, ctx, siteAdmin, "App Site Admin", "SITE_ADMIN")

	eventAdmin := nextTeamID("app-event-admin")
	insertTestUser(t, ctx, eventAdmin, "App Event Admin", "EVENT_ADMIN")

	t.Run("Submit and review Organization application", func(t *testing.T) {
		orgApp, err := submitOrganizationApplication(ctx, testActor(applicantUser, "USER"), &SubmitOrgApplicationRequest{
			Name:          "Apex Esports",
			DiscordInvite: "https://discord.gg/apex",
			VrchatGroupID: "grp_apex_123",
		})
		if err != nil {
			t.Fatalf("submitOrganizationApplication failed: %v", err)
		}
		if orgApp.Status != "PENDING" || orgApp.DiscordInvite != "https://discord.gg/apex" {
			t.Errorf("orgApp = %+v, want PENDING with discord invite", orgApp)
		}

		// EVENT_ADMIN cannot see org applications
		listEvt, err := listAdminApplications(ctx, testActor(eventAdmin, "EVENT_ADMIN"))
		if err != nil {
			t.Fatalf("listAdminApplications failed for EVENT_ADMIN: %v", err)
		}
		if len(listEvt.Organizations) != 0 {
			t.Errorf("EVENT_ADMIN should not see org applications: %+v", listEvt.Organizations)
		}

		// SITE_ADMIN sees org applications
		listSite, err := listAdminApplications(ctx, testActor(siteAdmin, "SITE_ADMIN"))
		if err != nil {
			t.Fatalf("listAdminApplications failed for SITE_ADMIN: %v", err)
		}
		found := false
		for _, o := range listSite.Organizations {
			if o.ID == orgApp.ID {
				found = true
			}
		}
		if !found {
			t.Errorf("org app %s not found in site admin list", orgApp.ID)
		}

		// Approve organization application
		err = reviewApplication(ctx, testActor(siteAdmin, "SITE_ADMIN"), &ReviewApplicationRequest{
			ID:     orgApp.ID,
			Type:   "ORGANIZATION",
			Action: "APPROVE",
		})
		if err != nil {
			t.Fatalf("reviewApplication APPROVE failed: %v", err)
		}
	})

	t.Run("Submit team application and primary/secondary org linking", func(t *testing.T) {
		// Create 2 approved organizations
		org1ID := createOrgWithMembers(t, ctx, nextTeamID("org-prim"), "Primary Org", nextTeamID("prim-slug"), []memberSpec{
			{userID: applicantUser, role: "administrator", name: "Applicant"},
		})
		org2ID := createOrgWithMembers(t, ctx, nextTeamID("org-sec"), "Secondary Org", nextTeamID("sec-slug"), []memberSpec{
			{userID: applicantUser, role: "administrator", name: "Applicant"},
		})
		_, _ = db.Exec(ctx, `UPDATE "organization" SET status = 'APPROVED' WHERE id IN ($1, $2)`, org1ID, org2ID)

		teamApp, err := submitTeamApplication(ctx, testActor(applicantUser, "USER"), &SubmitTeamApplicationRequest{
			Name:                  "Apex Racing Red",
			PrimaryOrganizationID: org1ID,
		})
		if err != nil {
			t.Fatalf("submitTeamApplication failed: %v", err)
		}
		if teamApp.Status != "PENDING" || teamApp.PrimaryOrganization.ID != org1ID {
			t.Errorf("teamApp = %+v, want PENDING linked to org1", teamApp)
		}

		// Approve team application via EVENT_ADMIN
		err = reviewApplication(ctx, testActor(eventAdmin, "EVENT_ADMIN"), &ReviewApplicationRequest{
			ID:     teamApp.ID,
			Type:   "TEAM",
			Action: "APPROVE",
		})
		if err != nil {
			t.Fatalf("reviewApplication for team failed: %v", err)
		}

		// Non-staff (even if admin on both orgs) cannot directly link secondary org
		_, err = linkSecondaryOrganization(ctx, testActor(applicantUser, "USER"), &LinkSecondaryOrgRequest{
			TeamID:         teamApp.ID,
			OrganizationID: org2ID,
		})
		if err == nil || errs.Code(err) != errs.PermissionDenied {
			t.Fatalf("expected PermissionDenied for non-staff linkSecondaryOrganization, got %v", err)
		}

		// Staff (EVENT_ADMIN) can directly link secondary org
		linkedTeam, err := linkSecondaryOrganization(ctx, testActor(eventAdmin, "EVENT_ADMIN"), &LinkSecondaryOrgRequest{
			TeamID:         teamApp.ID,
			OrganizationID: org2ID,
		})
		if err != nil {
			t.Fatalf("linkSecondaryOrganization for EVENT_ADMIN failed: %v", err)
		}
		if len(linkedTeam.Organizations) != 2 {
			t.Errorf("linkedTeam.Organizations = %+v, want 2 orgs", linkedTeam.Organizations)
		}

		// Cannot unlink primary org
		_, err = unlinkSecondaryOrganization(ctx, testActor(applicantUser, "USER"), &UnlinkSecondaryOrgRequest{
			TeamID:         teamApp.ID,
			OrganizationID: org1ID,
		})
		if err == nil {
			t.Fatal("expected error when unlinking primary org")
		}

		// Team/primary-org admin can still unlink secondary org
		unlinkedTeam, err := unlinkSecondaryOrganization(ctx, testActor(applicantUser, "USER"), &UnlinkSecondaryOrgRequest{
			TeamID:         teamApp.ID,
			OrganizationID: org2ID,
		})
		if err != nil {
			t.Fatalf("unlinkSecondaryOrganization failed: %v", err)
		}
		if len(unlinkedTeam.Organizations) != 1 {
			t.Errorf("unlinkedTeam.Organizations = %+v, want 1 org", unlinkedTeam.Organizations)
		}

		// Staff (SITE_ADMIN) can also directly link secondary org
		linkedBySiteAdmin, err := linkSecondaryOrganization(ctx, testActor(siteAdmin, "SITE_ADMIN"), &LinkSecondaryOrgRequest{
			TeamID:         teamApp.ID,
			OrganizationID: org2ID,
		})
		if err != nil {
			t.Fatalf("linkSecondaryOrganization for SITE_ADMIN failed: %v", err)
		}
		if len(linkedBySiteAdmin.Organizations) != 2 {
			t.Errorf("linkedBySiteAdmin.Organizations = %+v, want 2 orgs", linkedBySiteAdmin.Organizations)
		}
	})

	t.Run("Append-only existing team org applications preserve primary org and team status", func(t *testing.T) {
		orgAAdmin := nextTeamID("org-a-admin")
		orgBAdmin := nextTeamID("org-b-admin")
		orgCAdmin := nextTeamID("org-c-admin")
		teamAdmin := nextTeamID("team-admin-append")
		insertTestUser(t, ctx, orgAAdmin, "Org A Admin", "USER")
		insertTestUser(t, ctx, orgBAdmin, "Org B Admin", "USER")
		insertTestUser(t, ctx, orgCAdmin, "Org C Admin", "USER")
		insertTestUser(t, ctx, teamAdmin, "Team Admin", "USER")

		orgAID := createOrgWithMembers(t, ctx, nextTeamID("org-a"), "Org Alpha", nextTeamID("org-alpha"), []memberSpec{
			{userID: orgAAdmin, role: "administrator", name: "Org A Admin"},
		})
		orgBID := createOrgWithMembers(t, ctx, nextTeamID("org-b"), "Org Beta", nextTeamID("org-beta"), []memberSpec{
			{userID: orgBAdmin, role: "administrator", name: "Org B Admin"},
		})
		orgCID := createOrgWithMembers(t, ctx, nextTeamID("org-c"), "Org Gamma", nextTeamID("org-gamma"), []memberSpec{
			{userID: orgCAdmin, role: "administrator", name: "Org C Admin"},
		})
		_, _ = db.Exec(ctx, `UPDATE "organization" SET status = 'APPROVED' WHERE id IN ($1, $2, $3)`, orgAID, orgBID, orgCID)

		// Create and approve team under Primary Org A
		createdApp, err := submitTeamApplication(ctx, testActor(teamAdmin, "USER"), &SubmitTeamApplicationRequest{
			Name:                  "Append Only Racers",
			PrimaryOrganizationID: orgAID,
		})
		if err != nil {
			t.Fatalf("submitTeamApplication new team failed: %v", err)
		}
		if err := reviewApplication(ctx, testActor(orgAAdmin, "USER"), &ReviewApplicationRequest{
			ID:     createdApp.ID,
			Type:   "TEAM",
			Action: "APPROVE",
		}); err != nil {
			t.Fatalf("approve new team failed: %v", err)
		}

		// Existing approved team applies to Org B
		affApp, err := submitTeamApplication(ctx, testActor(teamAdmin, "USER"), &SubmitTeamApplicationRequest{
			TeamID:                sptr(createdApp.ID),
			PrimaryOrganizationID: orgBID,
		})
		if err != nil {
			t.Fatalf("append-only submitTeamApplication failed: %v", err)
		}
		if affApp.ApplicationType != "ORG_AFFILIATION" {
			t.Errorf("ApplicationType = %q, want ORG_AFFILIATION", affApp.ApplicationType)
		}
		if affApp.PrimaryOrganization.ID != orgAID {
			t.Errorf("PrimaryOrganization.ID = %q, want unchanged %q", affApp.PrimaryOrganization.ID, orgAID)
		}
		if affApp.TargetOrganization == nil || affApp.TargetOrganization.ID != orgBID {
			t.Errorf("TargetOrganization = %+v, want %q", affApp.TargetOrganization, orgBID)
		}

		// Verify team remains APPROVED, primary org is unchanged, and Org B is pending (not yet approved)
		loadedTeam, err := loadTeam(ctx, createdApp.ID)
		if err != nil {
			t.Fatalf("loadTeam failed: %v", err)
		}
		if loadedTeam.Status != "APPROVED" {
			t.Errorf("team.Status = %q, want APPROVED", loadedTeam.Status)
		}
		if loadedTeam.PrimaryOrganizationID != orgAID {
			t.Errorf("team.PrimaryOrganizationID = %q, want %q", loadedTeam.PrimaryOrganizationID, orgAID)
		}
		if len(loadedTeam.Organizations) != 1 || loadedTeam.Organizations[0].ID != orgAID {
			t.Errorf("team.Organizations = %+v, want only primary org A", loadedTeam.Organizations)
		}
		if len(loadedTeam.PendingOrganizations) != 1 || loadedTeam.PendingOrganizations[0].ID != orgBID {
			t.Errorf("team.PendingOrganizations = %+v, want pending org B", loadedTeam.PendingOrganizations)
		}

		// Re-applying to Org A (already linked) or Org B (pending) fails with AlreadyExists
		if _, err := submitTeamApplication(ctx, testActor(teamAdmin, "USER"), &SubmitTeamApplicationRequest{
			TeamID:                sptr(createdApp.ID),
			PrimaryOrganizationID: orgAID,
		}); err == nil || errs.Code(err) != errs.AlreadyExists {
			t.Errorf("expected AlreadyExists for primary org A, got %v", err)
		}
		if _, err := submitTeamApplication(ctx, testActor(teamAdmin, "USER"), &SubmitTeamApplicationRequest{
			TeamID:                sptr(createdApp.ID),
			PrimaryOrganizationID: orgBID,
		}); err == nil || errs.Code(err) != errs.AlreadyExists {
			t.Errorf("expected AlreadyExists for pending org B, got %v", err)
		}

		// Org B admin sees the application; Org A admin does not
		orgBList, err := listAdminApplications(ctx, testActor(orgBAdmin, "USER"))
		if err != nil {
			t.Fatalf("listAdminApplications for orgBAdmin failed: %v", err)
		}
		foundForOrgB := false
		for _, item := range orgBList.Teams {
			if item.ID == createdApp.ID && item.ApplicationType == "ORG_AFFILIATION" && item.TargetOrganization != nil && item.TargetOrganization.ID == orgBID {
				foundForOrgB = true
			}
		}
		if !foundForOrgB {
			t.Errorf("orgBAdmin did not see ORG_AFFILIATION application for team %s", createdApp.ID)
		}

		orgAList, err := listAdminApplications(ctx, testActor(orgAAdmin, "USER"))
		if err != nil {
			t.Fatalf("listAdminApplications for orgAAdmin failed: %v", err)
		}
		for _, item := range orgAList.Teams {
			if item.ID == createdApp.ID && item.TargetOrganization != nil && item.TargetOrganization.ID == orgBID {
				t.Errorf("orgAAdmin should not see ORG_AFFILIATION application targeting org B")
			}
		}

		// Org A admin cannot approve Org B's affiliation application
		if err := reviewApplication(ctx, testActor(orgAAdmin, "USER"), &ReviewApplicationRequest{
			ID:             createdApp.ID,
			Type:           "TEAM_ORG",
			Action:         "APPROVE",
			OrganizationID: sptr(orgBID),
		}); err == nil || errs.Code(err) != errs.PermissionDenied {
			t.Errorf("expected PermissionDenied for orgAAdmin reviewing org B affiliation, got %v", err)
		}

		// Org B admin approves the affiliation -> Org B appended as secondary, Org A remains primary
		if err := reviewApplication(ctx, testActor(orgBAdmin, "USER"), &ReviewApplicationRequest{
			ID:             createdApp.ID,
			Type:           "TEAM_ORG",
			Action:         "APPROVE",
			OrganizationID: sptr(orgBID),
		}); err != nil {
			t.Fatalf("orgBAdmin approve affiliation failed: %v", err)
		}

		afterApprove, err := loadTeam(ctx, createdApp.ID)
		if err != nil {
			t.Fatalf("loadTeam after approve failed: %v", err)
		}
		if afterApprove.Status != "APPROVED" || afterApprove.PrimaryOrganizationID != orgAID {
			t.Errorf("after approve: status=%q primaryOrg=%q, want APPROVED and %q", afterApprove.Status, afterApprove.PrimaryOrganizationID, orgAID)
		}
		if len(afterApprove.Organizations) != 2 {
			t.Errorf("after approve: len(Organizations)=%d, want 2", len(afterApprove.Organizations))
		}
		if len(afterApprove.PendingOrganizations) != 0 {
			t.Errorf("after approve: len(PendingOrganizations)=%d, want 0", len(afterApprove.PendingOrganizations))
		}

		// Apply to Org C and have Org C reject -> team remains APPROVED and can re-apply
		if _, err := submitTeamApplication(ctx, testActor(teamAdmin, "USER"), &SubmitTeamApplicationRequest{
			TeamID:                sptr(createdApp.ID),
			PrimaryOrganizationID: orgCID,
		}); err != nil {
			t.Fatalf("apply to org C failed: %v", err)
		}
		if err := reviewApplication(ctx, testActor(orgCAdmin, "USER"), &ReviewApplicationRequest{
			ID:             createdApp.ID,
			Type:           "TEAM_ORG",
			Action:         "REJECT",
			OrganizationID: sptr(orgCID),
		}); err != nil {
			t.Fatalf("orgCAdmin reject affiliation failed: %v", err)
		}
		afterReject, err := loadTeam(ctx, createdApp.ID)
		if err != nil {
			t.Fatalf("loadTeam after reject failed: %v", err)
		}
		if afterReject.Status != "APPROVED" || afterReject.PrimaryOrganizationID != orgAID || len(afterReject.Organizations) != 2 {
			t.Errorf("after reject: status=%q primaryOrg=%q orgCount=%d, want APPROVED, %q, 2", afterReject.Status, afterReject.PrimaryOrganizationID, len(afterReject.Organizations), orgAID)
		}
		// Can re-apply to Org C after rejection
		if _, err := submitTeamApplication(ctx, testActor(teamAdmin, "USER"), &SubmitTeamApplicationRequest{
			TeamID:                sptr(createdApp.ID),
			PrimaryOrganizationID: orgCID,
		}); err != nil {
			t.Fatalf("re-apply to org C after rejection failed: %v", err)
		}
	})

	t.Run("Non-admin user can submit team application to approved org", func(t *testing.T) {
		nonAdminUser := nextTeamID("non-admin-user")
		insertTestUser(t, ctx, nonAdminUser, "Non Admin User", "USER")

		orgID := createOrgWithMembers(t, ctx, nextTeamID("org-other"), "Other Org", nextTeamID("other-org-slug"), []memberSpec{
			{userID: siteAdmin, role: "administrator", name: "Org Admin"},
		})
		_, _ = db.Exec(ctx, `UPDATE "organization" SET status = 'APPROVED' WHERE id = $1`, orgID)

		app, err := submitTeamApplication(ctx, testActor(nonAdminUser, "USER"), &SubmitTeamApplicationRequest{
			Name:                  "Community Speedsters",
			PrimaryOrganizationID: orgID,
		})
		if err != nil {
			t.Fatalf("submitTeamApplication for non-admin user failed: %v", err)
		}
		if app.Status != "PENDING" || app.PrimaryOrganization.ID != orgID {
			t.Errorf("app = %+v, want PENDING linked to %s", app, orgID)
		}
	})

	t.Run("ConvertTeamToOrg and existing team application flow", func(t *testing.T) {
		siteAdminUser := nextTeamID("site-admin-cvt")
		insertTestUser(t, ctx, siteAdminUser, "Convert Site Admin", "SITE_ADMIN")

		// Create an approved organization
		targetOrgID := createOrgWithMembers(t, ctx, nextTeamID("org-target"), "Target Organization", nextTeamID("target-org-slug"), []memberSpec{
			{userID: siteAdminUser, role: "administrator", name: "Site Admin"},
		})
		_, _ = db.Exec(ctx, `UPDATE "organization" SET status = 'APPROVED' WHERE id = $1`, targetOrgID)

		// Create a team via createTeam
		teamName := "Velocity Racing"
		newTeam, err := createTeam(ctx, testActor(siteAdminUser, "SITE_ADMIN"), teamName, nil, nil, nil)
		if err != nil {
			t.Fatalf("createTeam failed: %v", err)
		}

		// Add an admin user to the new team
		teamAdminUser := nextTeamID("user-team-admin")
		insertTestUser(t, ctx, teamAdminUser, "Team Admin User", "USER")
		_, err = addTeamMember(ctx, testActor(siteAdminUser, "SITE_ADMIN"), newTeam.ID, teamAdminUser, "administrator")
		if err != nil {
			t.Fatalf("addTeamMember failed: %v", err)
		}

		// Convert team to organization
		convertedTeam, err := convertTeamToOrg(ctx, testActor(siteAdminUser, "SITE_ADMIN"), newTeam.ID)
		if err != nil {
			t.Fatalf("convertTeamToOrg failed: %v", err)
		}
		if convertedTeam == nil || convertedTeam.ID == "" {
			t.Errorf("convertTeamToOrg returned invalid organization: %+v", convertedTeam)
		}

		// Verify team record in `team` table is deleted
		if _, err := q().GetTeamByID(ctx, newTeam.ID); !errors.Is(err, sql.ErrNoRows) {
			t.Errorf("expected team record to be deleted, got err = %v", err)
		}

		// Verify organization record exists with migrated roster
		orgRow, err := q().GetOrgByID(ctx, convertedTeam.ID)
		if err != nil {
			t.Fatalf("GetOrgByID failed: %v", err)
		}
		if orgRow.Name != teamName {
			t.Errorf("orgRow.Name = %s, want %s", orgRow.Name, teamName)
		}

		// Check roster in member table
		members, err := q().ListMemberRows(ctx, convertedTeam.ID)
		if err != nil {
			t.Fatalf("ListMemberRows failed: %v", err)
		}
		if len(members) == 0 {
			t.Errorf("expected migrated roster members in organization, got 0")
		}

		// Existing team applies to join target organization (using a newly created team)
		secondTeam, err := createTeam(ctx, testActor(siteAdminUser, "SITE_ADMIN"), "Second Velocity Team", nil, nil, nil)
		if err != nil {
			t.Fatalf("createTeam secondTeam failed: %v", err)
		}
		_, err = addTeamMember(ctx, testActor(siteAdminUser, "SITE_ADMIN"), secondTeam.ID, teamAdminUser, "administrator")
		if err != nil {
			t.Fatalf("addTeamMember for secondTeam failed: %v", err)
		}

		appView, err := submitTeamApplication(ctx, testActor(teamAdminUser, "USER"), &SubmitTeamApplicationRequest{
			TeamID:                sptr(secondTeam.ID),
			PrimaryOrganizationID: targetOrgID,
		})
		if err != nil {
			t.Fatalf("submitTeamApplication for existing team failed: %v", err)
		}
		if appView.Status != "PENDING" || appView.PrimaryOrganization.ID != targetOrgID {
			t.Errorf("appView = %+v, want PENDING with primary org = %s", appView, targetOrgID)
		}
	})

	t.Run("ConvertTeamToOrg fallback and slug lookups", func(t *testing.T) {
		siteAdminUser := nextTeamID("site-admin-cvt2")
		insertTestUser(t, ctx, siteAdminUser, "Convert Site Admin 2", "SITE_ADMIN")

		// 1. Create a team and convert by team slug
		newTeam, err := createTeam(ctx, testActor(siteAdminUser, "SITE_ADMIN"), "Slug Team Test", nil, nil, nil)
		if err != nil {
			t.Fatalf("createTeam failed: %v", err)
		}
		convertedBySlug, err := convertTeamToOrg(ctx, testActor(siteAdminUser, "SITE_ADMIN"), newTeam.Slug)
		if err != nil {
			t.Fatalf("convertTeamToOrg by slug failed: %v", err)
		}
		if convertedBySlug.ID != newTeam.ID {
			t.Errorf("convertedBySlug.ID = %s, want %s", convertedBySlug.ID, newTeam.ID)
		}

		// 2. Convert a legacy organization (record in `organization` table) by ID
		legacyOrgSlug := nextTeamID("legacy-org-slug")
		legacyOrgID := createOrgWithMembers(t, ctx, nextTeamID("org-legacy"), "Legacy Org", legacyOrgSlug, []memberSpec{
			{userID: siteAdminUser, role: "administrator", name: "Site Admin"},
		})
		convertedLegacyID, err := convertTeamToOrg(ctx, testActor(siteAdminUser, "SITE_ADMIN"), legacyOrgID)
		if err != nil {
			t.Fatalf("convertTeamToOrg for legacy org ID failed: %v", err)
		}
		if convertedLegacyID.ID != legacyOrgID {
			t.Errorf("convertedLegacyID.ID = %s, want %s", convertedLegacyID.ID, legacyOrgID)
		}

		// 3. Convert a legacy organization by slug
		convertedLegacySlug, err := convertTeamToOrg(ctx, testActor(siteAdminUser, "SITE_ADMIN"), legacyOrgSlug)
		if err != nil {
			t.Fatalf("convertTeamToOrg for legacy org slug failed: %v", err)
		}
		if convertedLegacySlug.ID != legacyOrgID {
			t.Errorf("convertedLegacySlug.ID = %s, want %s", convertedLegacySlug.ID, legacyOrgID)
		}

		// 4. Missing team returns 404 Not Found
		_, err = convertTeamToOrg(ctx, testActor(siteAdminUser, "SITE_ADMIN"), "missing-team-or-org-12345")
		if err == nil {
			t.Fatal("expected error for missing team/org")
		}
		if errs.Code(err) != errs.NotFound {
			t.Errorf("code = %v, want not_found", errs.Code(err))
		}
	})
}

// Mirrors teams.test.ts → "updateTeamStats enforces permission and updates
// only provided fields" + the missing-organization case.
func TestUpdateTeamStats(t *testing.T) {
	ctx := context.Background()

	t.Run("enforces permission and updates only provided fields", func(t *testing.T) {
		orgID := nextTeamID("org-update-team")
		updater := nextTeamID("user-updater")
		createOrgWithMembers(t, ctx, orgID, "Update Team", nextTeamID("update-team"), []memberSpec{
			{userID: updater, role: "administrator", name: "Updater"},
		})

		// Create a competition team in the team table for stats testing
		teamName := "Update Team Competition"
		siteAdminUser := nextTeamID("site-admin-stats")
		insertTestUser(t, ctx, siteAdminUser, "Stats Site Admin", "SITE_ADMIN")
		compTeam, err := createTeam(ctx, testActor(siteAdminUser, "SITE_ADMIN"), teamName, nil, nil, &orgID)
		if err != nil {
			t.Fatalf("createTeam failed: %v", err)
		}

		team, err := updateTeamStats(ctx, testActor(siteAdminUser, "SITE_ADMIN"), compTeam.ID, &TeamStatsUpdate{
			RankingAverage: fptr(5.5),
			PointsAverage:  fptr(99.1),
		})
		if err != nil {
			t.Fatalf("updateTeamStats failed: %v", err)
		}
		if team.Stats.RankingAverage == nil || *team.Stats.RankingAverage != 5.5 ||
			team.Stats.PointsAverage == nil || *team.Stats.PointsAverage != 99.1 {
			t.Errorf("stats = %+v, want 5.5/99.1", team.Stats)
		}
		if team.Stats.SeasonRank != nil || team.Stats.AveragePointsPerEvent != nil {
			t.Errorf("untouched stats should stay null: %+v", team.Stats)
		}
	})

	t.Run("rejects callers without update permission", func(t *testing.T) {
		orgID := nextTeamID("org-stats-deny")
		admin := nextTeamID("user-stats-admin")
		outsider := nextTeamID("user-outsider")
		createOrgWithMembers(t, ctx, orgID, "Stats Deny", nextTeamID("stats-deny"), []memberSpec{
			{userID: admin, role: "administrator", name: "Admin"},
		})
		insertTestUser(t, ctx, outsider, "Outsider", "USER")
		if _, err := updateTeamStats(ctx, testActor(outsider, "USER"), orgID, &TeamStatsUpdate{
			PointsAverage: fptr(1.0),
		}); err == nil {
			t.Fatal("expected permission error")
		} else if errs.Code(err) != errs.PermissionDenied {
			t.Errorf("code = %v, want permission_denied", errs.Code(err))
		}
	})

	t.Run("throws not found for missing organization", func(t *testing.T) {
		siteAdmin := nextTeamID("site-admin-missing-org")
		insertTestUser(t, ctx, siteAdmin, "Missing Org Site Admin", "SITE_ADMIN")
		_, err := updateTeamStats(ctx, testActor(siteAdmin, "SITE_ADMIN"), "missing-org", &TeamStatsUpdate{
			PointsAverage: fptr(12.3),
		})
		if err == nil {
			t.Fatal("expected not found error")
		}
		if errs.Code(err) != errs.NotFound {
			t.Errorf("code = %v, want not_found", errs.Code(err))
		}
	})
}

// Mirrors teams.test.ts → the three createTeam cases.
func TestCreateTeam(t *testing.T) {
	ctx := context.Background()

	t.Run("creates team and listTeams lists it", func(t *testing.T) {
		siteAdmin := nextTeamID("site-admin-create-team")
		insertTestUser(t, ctx, siteAdmin, "Create Team Site Admin", "SITE_ADMIN")

		name := fmt.Sprintf("Alpha Racing Syndicate %d", teamTestSeq.Add(1))
		team, err := createTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), name, nil, nil, nil)
		if err != nil {
			t.Fatalf("createTeam failed: %v", err)
		}
		if team.Name != name {
			t.Errorf("name = %q, want %q", team.Name, name)
		}
		wantSlug := slugifyTeamName(name)
		if team.Slug != wantSlug {
			t.Errorf("slug = %q, want %q", team.Slug, wantSlug)
		}
		if len(team.Members) != 0 {
			t.Errorf("new team should have no members: %+v", team.Members)
		}

		resp, err := listTeams(ctx, "", 0, 0)
		if err != nil {
			t.Fatalf("listTeams failed: %v", err)
		}
		found := false
		for _, li := range resp.Teams {
			if li.ID == team.ID && li.Slug == wantSlug {
				found = true
			}
		}
		if !found {
			t.Errorf("created team %q missing from list (total=%d)", team.ID, resp.Total)
		}
	})

	t.Run("rejects non-site-admins", func(t *testing.T) {
		regular := nextTeamID("regular-user-create-team")
		insertTestUser(t, ctx, regular, "Regular User", "USER")
		if _, err := createTeam(ctx, testActor(regular, "USER"), "Forbidden Team", nil, nil, nil); err == nil {
			t.Fatal("expected permission error")
		} else if errs.Code(err) != errs.PermissionDenied {
			t.Errorf("code = %v, want permission_denied", errs.Code(err))
		}
	})

	t.Run("slug collision yields already_exists", func(t *testing.T) {
		siteAdmin := nextTeamID("site-admin-col")
		insertTestUser(t, ctx, siteAdmin, "Collision Site Admin", "SITE_ADMIN")
		name := fmt.Sprintf("Collision Team %d", teamTestSeq.Add(1))
		if _, err := createTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), name, nil, nil, nil); err != nil {
			t.Fatalf("first createTeam failed: %v", err)
		}
		if _, err := createTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), name, nil, nil, nil); err == nil {
			t.Fatal("expected already_exists error")
		} else if errs.Code(err) != errs.AlreadyExists {
			t.Errorf("code = %v, want already_exists", errs.Code(err))
		}
	})
}

func hasMember(team *Team, userID string) bool {
	for _, m := range team.Members {
		if m.UserID == userID {
			return true
		}
	}
	return false
}

func hasMemberWithRole(team *Team, userID, role string) bool {
	for _, m := range team.Members {
		if m.UserID == userID && m.Role == role {
			return true
		}
	}
	return false
}

// Mirrors teams.test.ts → "addTeamMember, updateTeamMemberRole, and
// removeTeamMember endpoints and limitations".
func TestTeamMembers(t *testing.T) {
	ctx := context.Background()
	orgID := nextTeamID("org-members-mgmt")
	admin1 := nextTeamID("member-admin-1")
	admin2 := nextTeamID("member-admin-2")
	createOrgWithMembers(t, ctx, orgID, "Members Management Team", nextTeamID("members-mgmt"), []memberSpec{
		{userID: admin1, role: "administrator", name: "Admin One"},
		{userID: admin2, role: "administrator", name: "Admin Two"},
	})
	adminActor := testActor(admin1, "USER")

	newMember := nextTeamID("user-new-member")
	insertTestUser(t, ctx, newMember, "New Member", "USER")

	teamAfterAdd, err := addTeamMember(ctx, adminActor, orgID, newMember, "member")
	if err != nil {
		t.Fatalf("addTeamMember failed: %v", err)
	}
	if !hasMemberWithRole(teamAfterAdd, newMember, "member") {
		t.Errorf("added member missing: %+v", teamAfterAdd.Members)
	}

	if _, err := addTeamMember(ctx, adminActor, orgID, newMember, "member"); err == nil {
		t.Fatal("expected already_exists for duplicate member")
	} else if errs.Code(err) != errs.AlreadyExists {
		t.Errorf("code = %v, want already_exists", errs.Code(err))
	}

	// Administrator slots remaining is 1: adding a third admin succeeds...
	newAdmin1 := nextTeamID("user-new-admin-1")
	insertTestUser(t, ctx, newAdmin1, "New Admin One", "USER")
	if _, err := addTeamMember(ctx, adminActor, orgID, newAdmin1, "administrator"); err != nil {
		t.Fatalf("adding third admin failed: %v", err)
	}

	// ...but a fourth administrator hits the cap.
	newAdmin2 := nextTeamID("user-new-admin-2")
	insertTestUser(t, ctx, newAdmin2, "New Admin Two", "USER")
	if _, err := addTeamMember(ctx, adminActor, orgID, newAdmin2, "administrator"); err == nil {
		t.Fatal("expected failed_precondition for fourth admin")
	} else if errs.Code(err) != errs.FailedPrecondition {
		t.Errorf("code = %v, want failed_precondition", errs.Code(err))
	}

	// Role updates to a non-cap role succeed even at the cap.
	teamAfterUpdate, err := updateTeamMemberRole(ctx, adminActor, orgID, newMember, "organizationAdministrator")
	if err != nil {
		t.Fatalf("updateTeamMemberRole failed: %v", err)
	}
	if !hasMemberWithRole(teamAfterUpdate, newMember, "organizationAdministrator") {
		t.Errorf("updated member missing: %+v", teamAfterUpdate.Members)
	}

	// Promoting to administrator at the cap fails.
	if _, err := updateTeamMemberRole(ctx, adminActor, orgID, newMember, "administrator"); err == nil {
		t.Fatal("expected failed_precondition promoting at cap")
	} else if errs.Code(err) != errs.FailedPrecondition {
		t.Errorf("code = %v, want failed_precondition", errs.Code(err))
	}

	teamAfterRemove, err := removeTeamMember(ctx, adminActor, orgID, newMember)
	if err != nil {
		t.Fatalf("removeTeamMember failed: %v", err)
	}
	if hasMember(teamAfterRemove, newMember) {
		t.Errorf("removed member still present: %+v", teamAfterRemove.Members)
	}

	t.Run("remove missing member yields not found", func(t *testing.T) {
		if _, err := removeTeamMember(ctx, adminActor, orgID, newMember); err == nil {
			t.Fatal("expected not found error")
		} else if errs.Code(err) != errs.NotFound {
			t.Errorf("code = %v, want not_found", errs.Code(err))
		}
	})

	t.Run("add member to missing team is denied (permission checked first)", func(t *testing.T) {
		// Mirrors TS ordering: requirePermission runs before the
		// organization lookup, so a non-site-admin caller without a grant
		// on "missing-org" gets permission_denied, not not_found.
		if _, err := addTeamMember(ctx, adminActor, "missing-org", newAdmin2, "member"); err == nil {
			t.Fatal("expected permission error")
		} else if errs.Code(err) != errs.PermissionDenied {
			t.Errorf("code = %v, want permission_denied", errs.Code(err))
		}
	})
}

// Covers updateTeam: metadata edits, slug validation/collision, and guards.
func TestUpdateTeam(t *testing.T) {
	ctx := context.Background()
	siteAdmin := nextTeamID("site-admin-update-meta")
	insertTestUser(t, ctx, siteAdmin, "Site Admin Update", "SITE_ADMIN")

	teamID := createTeamWithRoster(t, ctx, nextTeamID("team-update-meta"), "Meta Team", nextTeamID("meta-team"), []memberSpec{
		{userID: siteAdmin, role: "administrator", name: "Site Admin"},
	})

	t.Run("site admin can rename and reslug", func(t *testing.T) {
		newSlug := nextTeamID("renamed-team")
		team, err := updateTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), teamID, &UpdateTeamParams{
			Name: sptr("Renamed Team"),
			Slug: sptr(newSlug),
		})
		if err != nil {
			t.Fatalf("updateTeam failed: %v", err)
		}
		if team.Name != "Renamed Team" || team.Slug != newSlug {
			t.Errorf("team = %+v, want renamed", team)
		}
		bySlug, err := getTeamBySlug(ctx, newSlug)
		if err != nil {
			t.Fatalf("getTeamBySlug failed: %v", err)
		}
		if bySlug.ID != teamID {
			t.Errorf("bySlug.ID = %q, want %q", bySlug.ID, teamID)
		}
	})

	t.Run("rejects invalid slug", func(t *testing.T) {
		if _, err := updateTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), teamID, &UpdateTeamParams{
			Slug: sptr("BAD SLUG!!"),
		}); err == nil {
			t.Fatal("expected invalid_argument error")
		} else if errs.Code(err) != errs.InvalidArgument {
			t.Errorf("code = %v, want invalid_argument", errs.Code(err))
		}
	})

	t.Run("rejects slug collision", func(t *testing.T) {
		otherID := nextTeamID("team-other")
		otherSlug := nextTeamID("other-team")
		createTeamWithRoster(t, ctx, otherID, "Other Team", otherSlug, nil)
		if _, err := updateTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), teamID, &UpdateTeamParams{
			Slug: sptr(otherSlug),
		}); err == nil {
			t.Fatal("expected already_exists error")
		} else if errs.Code(err) != errs.AlreadyExists {
			t.Errorf("code = %v, want already_exists", errs.Code(err))
		}
	})

	t.Run("rejects outsiders and missing teams", func(t *testing.T) {
		outsider := nextTeamID("user-outsider-meta")
		insertTestUser(t, ctx, outsider, "Outsider", "USER")
		if _, err := updateTeam(ctx, testActor(outsider, "USER"), teamID, &UpdateTeamParams{
			Name: sptr("Hijacked"),
		}); err == nil {
			t.Fatal("expected permission error")
		} else if errs.Code(err) != errs.PermissionDenied {
			t.Errorf("code = %v, want permission_denied", errs.Code(err))
		}
		if _, err := updateTeam(ctx, testActor(siteAdmin, "SITE_ADMIN"), "missing-team-999", &UpdateTeamParams{
			Name: sptr("Ghost"),
		}); err == nil {
			t.Fatal("expected not found error")
		} else if errs.Code(err) != errs.NotFound {
			t.Errorf("code = %v, want not_found", errs.Code(err))
		}
	})
}

// Covers getTeamBySlug and listTeamMembers (search + pagination).
func TestTeamLookups(t *testing.T) {
	ctx := context.Background()
	teamID := nextTeamID("team-lookups")
	slug := nextTeamID("lookup-team")
	alice := nextTeamID("user-alice")
	bob := nextTeamID("user-bob")
	createTeamWithRoster(t, ctx, teamID, "Lookup Team", slug, []memberSpec{
		{userID: alice, role: "administrator", name: "Alice"},
		{userID: bob, role: "member", name: "Bobby"},
	})

	t.Run("getTeamBySlug round-trips", func(t *testing.T) {
		team, err := getTeamBySlug(ctx, slug)
		if err != nil {
			t.Fatalf("getTeamBySlug failed: %v", err)
		}
		if team.ID != teamID || len(team.Members) != 2 {
			t.Errorf("team = %+v, want 2 members", team)
		}
		if _, err := getTeamBySlug(ctx, "no-such-slug"); err == nil {
			t.Fatal("expected not found error")
		} else if errs.Code(err) != errs.NotFound {
			t.Errorf("code = %v, want not_found", errs.Code(err))
		}
	})

	t.Run("listTeamMembers searches and paginates", func(t *testing.T) {
		resp, err := listTeamMembers(ctx, teamID, "", 0, 0)
		if err != nil {
			t.Fatalf("listTeamMembers failed: %v", err)
		}
		if resp.Total != 2 || len(resp.Members) != 2 {
			t.Fatalf("resp = %+v, want total 2", resp)
		}
		search, err := listTeamMembers(ctx, teamID, "bob", 0, 0)
		if err != nil {
			t.Fatalf("search failed: %v", err)
		}
		if search.Total != 1 || search.Members[0].Name != "Bobby" {
			t.Errorf("search = %+v, want Bobby only", search)
		}
		page, err := listTeamMembers(ctx, teamID, "", 1, 1)
		if err != nil {
			t.Fatalf("pagination failed: %v", err)
		}
		if len(page.Members) != 1 || page.Total != 2 {
			t.Errorf("page = %+v, want 1 of 2", page)
		}
	})
}

func TestTeamAdminDescriptionAndRosterEditing(t *testing.T) {
	ctx := context.Background()

	orgAdmin := nextTeamID("org-only-admin")
	teamAdmin := nextTeamID("team-only-admin")
	regularMember := nextTeamID("team-regular-member")
	newRecruit := nextTeamID("team-new-recruit")
	insertTestUser(t, ctx, newRecruit, "New Recruit", "USER")

	orgID := createOrgWithMembers(t, ctx, nextTeamID("parent-org"), "Parent Governing Org", nextTeamID("parent-org-slug"), []memberSpec{
		{userID: orgAdmin, role: "administrator", name: "Org Admin"},
	})

	teamID := createTeamWithRoster(t, ctx, nextTeamID("comp-team"), "Twilight Festival", nextTeamID("twifest-slug"), []memberSpec{
		{userID: teamAdmin, role: "administrator", name: "Team Admin"},
		{userID: regularMember, role: "member", name: "Regular Member"},
	})
	_, err := db.Exec(ctx, `INSERT INTO "teamOrganization" ("teamId", "organizationId", "isPrimary", "createdAt") VALUES ($1, $2, true, CURRENT_TIMESTAMP)`, teamID, orgID)
	if err != nil {
		t.Fatalf("failed to link primary org: %v", err)
	}

	// Team admin (who is NOT an admin of parent org and NOT site admin) can update description
	updated, err := updateTeam(ctx, testActor(teamAdmin, "USER"), teamID, &UpdateTeamParams{
		Description: sptr("# Welcome to Twilight Festival\nCompetitive racing team."),
	})
	if err != nil {
		t.Fatalf("team admin should be able to update team description, got err: %v", err)
	}
	if updated.Description == nil || *updated.Description != "# Welcome to Twilight Festival\nCompetitive racing team." {
		t.Errorf("updated.Description = %v, want markdown description", updated.Description)
	}

	// Team admin can also clear description
	cleared, err := updateTeam(ctx, testActor(teamAdmin, "USER"), teamID, &UpdateTeamParams{
		ClearDescription: true,
	})
	if err != nil {
		t.Fatalf("team admin should be able to clear team description, got err: %v", err)
	}
	if cleared.Description != nil {
		t.Errorf("expected nil description after ClearDescription, got %v", *cleared.Description)
	}

	// Regular team member cannot update team description
	if _, err := updateTeam(ctx, testActor(regularMember, "USER"), teamID, &UpdateTeamParams{
		Description: sptr("Unauthorized edit"),
	}); err == nil {
		t.Fatal("expected permission error for regular team member")
	} else if errs.Code(err) != errs.PermissionDenied {
		t.Errorf("code = %v, want permission_denied", errs.Code(err))
	}

	// Team admin can add, update role, and remove a member on their team
	withRecruit, err := addTeamMember(ctx, testActor(teamAdmin, "USER"), teamID, newRecruit, "member")
	if err != nil {
		t.Fatalf("team admin should be able to add team member, got err: %v", err)
	}
	if !hasMemberWithRole(withRecruit, newRecruit, "member") {
		t.Errorf("expected newRecruit in team members: %+v", withRecruit.Members)
	}

	afterRemove, err := removeTeamMember(ctx, testActor(teamAdmin, "USER"), teamID, newRecruit)
	if err != nil {
		t.Fatalf("team admin should be able to remove team member, got err: %v", err)
	}
	if hasMember(afterRemove, newRecruit) {
		t.Errorf("expected newRecruit to be removed: %+v", afterRemove.Members)
	}
}

func TestAggregateRowsToTeamStats(t *testing.T) {
	rows := []sqlc.GetTeamMembersLeaderboardStatsRow{
		{UserId: "u1", TotalPoints: 60, AvgPosition: 1.5, EventsParticipated: 2},
		{UserId: "u2", TotalPoints: 30, AvgPosition: 2.5, EventsParticipated: 3},
		{UserId: "u3", TotalPoints: 0, AvgPosition: 0, EventsParticipated: 0}, // inactive member on roster
	}

	stats := aggregateRowsToTeamStats(rows)
	if stats.PointsAverage == nil || *stats.PointsAverage != 45.0 {
		t.Errorf("PointsAverage = %v, want 45.0", stats.PointsAverage)
	}
	if stats.RankingAverage == nil || *stats.RankingAverage != 2.0 {
		t.Errorf("RankingAverage = %v, want 2.0", stats.RankingAverage)
	}
	// u1: 60/2 = 30.0, u2: 30/3 = 10.0 -> average across participating members = 20.0
	if stats.AveragePointsPerEvent == nil || *stats.AveragePointsPerEvent != 20.0 {
		t.Errorf("AveragePointsPerEvent = %v, want 20.0", stats.AveragePointsPerEvent)
	}
}

func TestDeleteAdminOrganizationAndTeam(t *testing.T) {
	ctx := context.Background()
	adminID := nextTeamID("del-site-admin")
	regularID := nextTeamID("del-regular")
	insertTestUser(t, ctx, adminID, "Site Admin", "SITE_ADMIN")
	insertTestUser(t, ctx, regularID, "Regular User", "USER")

	orgID := nextTeamID("del-org")
	createOrgWithMembers(t, ctx, orgID, "Delete Me Org", orgID, []memberSpec{
		{userID: nextTeamID("del-org-m"), role: "administrator", name: "Org Admin"},
	})

	// Non-site-admin cannot delete org
	if _, err := deleteAdminOrganization(ctx, testActor(regularID, "EVENT_ADMIN"), orgID); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for non-site-admin, got %v", err)
	}

	// Site admin can delete org
	res, err := deleteAdminOrganization(ctx, testActor(adminID, "SITE_ADMIN"), orgID)
	if err != nil {
		t.Fatalf("deleteAdminOrganization failed: %v", err)
	}
	if !res.Deleted {
		t.Fatalf("expected deleted = true")
	}
	if _, err := getAdminOrganization(ctx, orgID); errs.Code(err) != errs.NotFound {
		t.Errorf("expected not_found after org delete, got %v", err)
	}

	teamID := nextTeamID("del-team")
	createTeamWithRoster(t, ctx, teamID, "Delete Me Team", teamID, []memberSpec{
		{userID: nextTeamID("del-team-m"), role: "member", name: "Team Member"},
	})

	// Non-site-admin cannot delete team
	if _, err := deleteAdminTeam(ctx, testActor(regularID, "USER"), teamID); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for non-site-admin team delete, got %v", err)
	}

	// Site admin can delete team
	teamRes, err := deleteAdminTeam(ctx, testActor(adminID, "SITE_ADMIN"), teamID)
	if err != nil {
		t.Fatalf("deleteAdminTeam failed: %v", err)
	}
	if !teamRes.Deleted {
		t.Fatalf("expected deleted = true for team")
	}
	if _, err := getTeam(ctx, teamID); errs.Code(err) != errs.NotFound {
		t.Errorf("expected not_found after team delete, got %v", err)
	}
}

func TestOrgAdminWithoutSiteAdminPermissions(t *testing.T) {
	ctx := context.Background()

	orgAdminID := nextTeamID("oa-user")
	aliasAdminID := nextTeamID("oa-alias")
	otherOrgAdminID := nextTeamID("oa-other")
	applicantID := nextTeamID("oa-applicant")
	recruit1ID := nextTeamID("oa-recruit1")
	recruit2ID := nextTeamID("oa-recruit2")
	regularID := nextTeamID("oa-regular")

	insertTestUser(t, ctx, orgAdminID, "Org Admin", "USER")
	insertTestUser(t, ctx, aliasAdminID, "Alias Org Admin", "USER")
	insertTestUser(t, ctx, otherOrgAdminID, "Other Org Admin", "USER")
	insertTestUser(t, ctx, applicantID, "Team Applicant", "USER")
	insertTestUser(t, ctx, recruit1ID, "Recruit One", "USER")
	insertTestUser(t, ctx, recruit2ID, "Recruit Two", "USER")
	insertTestUser(t, ctx, regularID, "Regular User", "USER")

	orgID := nextTeamID("oa-org")
	orgSlug := orgID + "-slug"
	createOrgWithMembers(t, ctx, orgID, "Primary Org", orgSlug, []memberSpec{
		{userID: orgAdminID, role: "administrator", name: "Org Admin"},
		{userID: aliasAdminID, role: "organizationAdministrator", name: "Alias Org Admin"},
	})

	otherOrgID := nextTeamID("oa-other-org")
	createOrgWithMembers(t, ctx, otherOrgID, "Other Org", otherOrgID+"-slug", []memberSpec{
		{userID: otherOrgAdminID, role: "administrator", name: "Other Org Admin"},
	})

	orgAdminActor := testActor(orgAdminID, "USER")
	aliasAdminActor := testActor(aliasAdminID, "USER")
	otherOrgAdminActor := testActor(otherOrgAdminID, "USER")
	regularActor := testActor(regularID, "USER")

	// 1. Org Admin (USER siteRole) can add, update, and remove members on their own org (by ID AND by slug)
	if _, err := addTeamMember(ctx, orgAdminActor, orgSlug, recruit1ID, "member"); err != nil {
		t.Fatalf("org admin addTeamMember by org slug failed: %v", err)
	}
	if _, err := updateTeamMemberRole(ctx, aliasAdminActor, orgSlug, recruit1ID, "eventAdmin"); err != nil {
		t.Fatalf("alias org admin updateTeamMemberRole by org slug failed: %v", err)
	}
	if _, err := removeTeamMember(ctx, orgAdminActor, orgID, recruit1ID); err != nil {
		t.Fatalf("org admin removeTeamMember by org ID failed: %v", err)
	}

	// Regular user cannot add members to org
	if _, err := addTeamMember(ctx, regularActor, orgID, recruit1ID, "member"); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for regular user adding to org, got %v", err)
	}

	// 2. Org Admin can update org metadata by slug without SITE_ADMIN
	newOrgName := "Primary Org Updated"
	if updatedOrg, err := updateAdminOrganization(ctx, aliasAdminActor, orgSlug, &UpdateTeamParams{Name: &newOrgName}, nil, nil); err != nil {
		t.Fatalf("updateAdminOrganization by slug for alias org admin failed: %v", err)
	} else if updatedOrg.Name != newOrgName {
		t.Errorf("updated org name = %q, want %q", updatedOrg.Name, newOrgName)
	}

	// 3. Org Admin can create a team directly under their own org (and not under another org)
	createdTeam, err := createTeam(ctx, orgAdminActor, "Org Direct Team "+orgID, nil, nil, &orgID)
	if err != nil {
		t.Fatalf("org admin createTeam under own org failed: %v", err)
	}
	if _, err := createTeam(ctx, orgAdminActor, "Forbidden Team "+orgID, nil, nil, &otherOrgID); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied creating team under another org, got %v", err)
	}

	// 4. Org Admin can add, update, and remove members on a team under their primary org (by ID and slug)
	if _, err := addTeamMember(ctx, orgAdminActor, createdTeam.Slug, recruit2ID, "member"); err != nil {
		t.Fatalf("org admin addTeamMember on team by slug failed: %v", err)
	}
	if _, err := updateTeamMemberRole(ctx, aliasAdminActor, createdTeam.ID, recruit2ID, "administrator"); err != nil {
		t.Fatalf("alias org admin updateTeamMemberRole on team failed: %v", err)
	}
	if _, err := removeTeamMember(ctx, orgAdminActor, createdTeam.Slug, recruit2ID); err != nil {
		t.Fatalf("org admin removeTeamMember on team by slug failed: %v", err)
	}

	// Other org's admin cannot manage this team's roster
	if _, err := addTeamMember(ctx, otherOrgAdminActor, createdTeam.ID, recruit2ID, "member"); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for unrelated org admin on team, got %v", err)
	}

	// 5. Team application submission, listing, and approval by Org Admin (USER siteRole)
	appView, err := submitTeamApplication(ctx, testActor(applicantID, "USER"), &SubmitTeamApplicationRequest{
		Name:                  "Applicant Squad " + orgID,
		PrimaryOrganizationID: orgID,
	})
	if err != nil {
		t.Fatalf("submitTeamApplication failed: %v", err)
	}

	// Both canonical and alias Org Admins see the pending team application
	for _, tc := range []struct {
		name  string
		actor *auth.Actor
	}{
		{"administrator", orgAdminActor},
		{"organizationAdministrator", aliasAdminActor},
	} {
		apps, err := listAdminApplications(ctx, tc.actor)
		if err != nil {
			t.Fatalf("listAdminApplications (%s) failed: %v", tc.name, err)
		}
		found := false
		for _, a := range apps.Teams {
			if a.ID == appView.ID {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("listAdminApplications (%s) did not return team application %s", tc.name, appView.ID)
		}
	}

	// Other org's admin cannot approve this team application
	if err := reviewApplication(ctx, otherOrgAdminActor, &ReviewApplicationRequest{
		ID:     appView.ID,
		Type:   "TEAM",
		Action: "APPROVE",
	}); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for unrelated org admin reviewing team app, got %v", err)
	}

	// Org Admin cannot approve ORGANIZATION applications (remains SITE_ADMIN only)
	if err := reviewApplication(ctx, orgAdminActor, &ReviewApplicationRequest{
		ID:     orgID,
		Type:   "ORGANIZATION",
		Action: "APPROVE",
	}); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for org admin reviewing org app, got %v", err)
	}

	// Alias Org Admin can approve the team application (even by slug)
	if err := reviewApplication(ctx, aliasAdminActor, &ReviewApplicationRequest{
		ID:     appView.Slug,
		Type:   "TEAM",
		Action: "APPROVE",
	}); err != nil {
		t.Fatalf("alias org admin reviewApplication APPROVE failed: %v", err)
	}

	approvedTeam, err := getTeam(ctx, appView.ID)
	if err != nil {
		t.Fatalf("getTeam after approval failed: %v", err)
	}
	if approvedTeam.Status != "APPROVED" {
		t.Errorf("approved team status = %q, want APPROVED", approvedTeam.Status)
	}

	// 6. Primary Org Admin can delete a team under their own org; unrelated org admin cannot
	if _, err := deleteAdminTeam(ctx, otherOrgAdminActor, createdTeam.ID); errs.Code(err) != errs.PermissionDenied {
		t.Fatalf("expected permission_denied for unrelated org admin deleting team, got %v", err)
	}
	if delRes, err := deleteAdminTeam(ctx, orgAdminActor, createdTeam.ID); err != nil {
		t.Fatalf("primary org admin deleteAdminTeam failed: %v", err)
	} else if !delRes.Deleted {
		t.Errorf("expected deleted = true")
	}
}



