package teammanager

import (
	"context"
	"errors"
	"testing"

	"encore.dev/beta/errs"

	"encore.app/auth"
)

func insertTestOrg(t *testing.T, ctx context.Context, orgID, name, slug, orgType string) {
	t.Helper()
	_, err := db.Exec(ctx,
		`INSERT INTO "organization" (id, name, slug, "orgType", status, "createdAt", "updatedAt")
		 VALUES ($1, $2, $3, $4, 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		 ON CONFLICT (id) DO NOTHING`,
		orgID, name, slug, orgType,
	)
	if err != nil {
		t.Fatalf("failed to insert organization: %v", err)
	}
}

func insertTestOrgMember(t *testing.T, ctx context.Context, orgID, userID, role string) {
	t.Helper()
	_, err := db.Exec(ctx,
		`INSERT INTO "member" (id, "organizationId", "userId", role, "createdAt")
		 VALUES (gen_random_uuid()::text, $1, $2, $3, CURRENT_TIMESTAMP)
		 ON CONFLICT ("organizationId", "userId") DO UPDATE SET role = EXCLUDED.role`,
		orgID, userID, role,
	)
	if err != nil {
		t.Fatalf("failed to insert member: %v", err)
	}
}

func TestNewsletters_CRUDAndPermissions(t *testing.T) {
	ctx := context.Background()

	orgID := nextTeamID("nl-org")
	adminID := nextTeamID("nl-admin")
	eventAdminID := nextTeamID("nl-evadmin")
	memberID := nextTeamID("nl-member")
	outsiderID := nextTeamID("nl-outsider")
	siteAdminID := nextTeamID("nl-siteadmin")

	insertTestOrg(t, ctx, orgID, "Lightwing Racing Club", orgID, "ORGANIZATION")
	insertTestUser(t, ctx, adminID, "Org Admin", "USER")
	insertTestUser(t, ctx, eventAdminID, "Org Event Admin", "USER")
	insertTestUser(t, ctx, memberID, "Org Member", "USER")
	insertTestUser(t, ctx, outsiderID, "Outsider", "USER")
	insertTestUser(t, ctx, siteAdminID, "Site Admin", "SITE_ADMIN")

	insertTestOrgMember(t, ctx, orgID, adminID, "administrator")
	insertTestOrgMember(t, ctx, orgID, eventAdminID, "eventAdmin")
	insertTestOrgMember(t, ctx, orgID, memberID, "member")

	// 1. Regular member & outsider cannot create a newsletter
	for _, uid := range []string{memberID, outsiderID} {
		_, err := createNewsletter(ctx, testActor(uid, "USER"), &createNewsletterParams{
			OrganizationID: orgID,
			Title:          "Unauthorized Post",
			Content:        "Hello",
			Status:         NewsletterStatusPublished,
		})
		var e *errs.Error
		if !errors.As(err, &e) || e.Code != errs.PermissionDenied {
			t.Fatalf("expected PermissionDenied for %s, got %v", uid, err)
		}
	}

	// 2. Org admin creates a DRAFT newsletter
	draft, err := createNewsletter(ctx, testActor(adminID, "USER"), &createNewsletterParams{
		OrganizationID: orgID,
		Title:          "Season 4 Kickoff",
		Summary:        sptr("Everything you need to know for Season 4."),
		ThumbnailURL:   sptr("https://example.com/thumb.png"),
		Content:        "# Welcome\n\nLet's race!",
		Status:         NewsletterStatusDraft,
	})
	if err != nil {
		t.Fatalf("createNewsletter draft failed: %v", err)
	}
	if draft.Status != NewsletterStatusDraft || draft.PublishedAt != nil {
		t.Fatalf("expected DRAFT with nil PublishedAt, got status=%s pub=%v", draft.Status, draft.PublishedAt)
	}
	if draft.ThumbnailURL == nil || *draft.ThumbnailURL != "https://example.com/thumb.png" {
		t.Fatalf("expected thumbnailUrl to be preserved, got %v", draft.ThumbnailURL)
	}

	// 3. Draft is hidden from public list & public get
	pubList, err := listPublicNewsletters(ctx, orgID, "", 20, 0)
	if err != nil {
		t.Fatalf("listPublicNewsletters failed: %v", err)
	}
	if pubList.Total != 0 {
		t.Fatalf("expected 0 published newsletters, got %d", pubList.Total)
	}
	if _, err := getPublicNewsletter(ctx, draft.ID); err == nil {
		t.Fatalf("expected draft to be hidden from getPublicNewsletter")
	}

	// 4. Org eventAdmin can list org newsletters (including drafts) and publish it
	orgList, err := listOrgNewsletters(ctx, testActor(eventAdminID, "USER"), orgID, 20, 0)
	if err != nil {
		t.Fatalf("listOrgNewsletters failed: %v", err)
	}
	if orgList.Total != 1 || orgList.Newsletters[0].ID != draft.ID {
		t.Fatalf("expected 1 org newsletter, got %+v", orgList)
	}

	published, err := updateNewsletter(ctx, testActor(eventAdminID, "USER"), &updateNewsletterParams{
		ID:     draft.ID,
		Status: sptr(NewsletterStatusPublished),
	})
	if err != nil {
		t.Fatalf("updateNewsletter publish failed: %v", err)
	}
	if published.Status != NewsletterStatusPublished || published.PublishedAt == nil {
		t.Fatalf("expected PUBLISHED with non-nil PublishedAt, got status=%s pub=%v", published.Status, published.PublishedAt)
	}

	// 5. Published newsletter is now visible publicly by ID and slug
	pubList, err = listPublicNewsletters(ctx, orgID, "Season 4", 20, 0)
	if err != nil {
		t.Fatalf("listPublicNewsletters failed: %v", err)
	}
	if pubList.Total != 1 || pubList.Newsletters[0].ID != draft.ID {
		t.Fatalf("expected 1 published newsletter, got %+v", pubList)
	}

	fetchedBySlug, err := getPublicNewsletter(ctx, published.Slug)
	if err != nil {
		t.Fatalf("getPublicNewsletter by slug failed: %v", err)
	}
	if fetchedBySlug.ID != published.ID {
		t.Fatalf("expected %s, got %s", published.ID, fetchedBySlug.ID)
	}

	// 6. Regular member cannot delete, site admin can delete
	err = deleteNewsletter(ctx, testActor(memberID, "USER"), published.ID)
	var e *errs.Error
	if !errors.As(err, &e) || e.Code != errs.PermissionDenied {
		t.Fatalf("expected PermissionDenied on delete by member, got %v", err)
	}

	if err := deleteNewsletter(ctx, testActor(siteAdminID, string(auth.SiteRoleSiteAdmin)), published.ID); err != nil {
		t.Fatalf("deleteNewsletter by site admin failed: %v", err)
	}

	if _, err := getPublicNewsletter(ctx, published.ID); err == nil {
		t.Fatalf("expected deleted newsletter to return NotFound")
	}
}

func insertTestTeam(t *testing.T, ctx context.Context, teamID, name, slug, status, primaryOrgID string) {
	t.Helper()
	_, err := db.Exec(ctx,
		`INSERT INTO "team" (id, name, slug, status, "createdAt", "updatedAt")
		 VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		 ON CONFLICT (id) DO NOTHING`,
		teamID, name, slug, status,
	)
	if err != nil {
		t.Fatalf("failed to insert team: %v", err)
	}
	if primaryOrgID != "" {
		_, err = db.Exec(ctx,
			`INSERT INTO "teamOrganization" ("teamId", "organizationId", "isPrimary", "createdAt")
			 VALUES ($1, $2, true, CURRENT_TIMESTAMP)
			 ON CONFLICT DO NOTHING`,
			teamID, primaryOrgID,
		)
		if err != nil {
			t.Fatalf("failed to link team to primary org: %v", err)
		}
	}
}

func insertTestTeamMember(t *testing.T, ctx context.Context, teamID, userID, role string) {
	t.Helper()
	_, err := db.Exec(ctx,
		`INSERT INTO "teamMember" (id, "teamId", "userId", role, "createdAt")
		 VALUES (gen_random_uuid()::text, $1, $2, $3, CURRENT_TIMESTAMP)
		 ON CONFLICT ("teamId", "userId") DO UPDATE SET role = EXCLUDED.role`,
		teamID, userID, role,
	)
	if err != nil {
		t.Fatalf("failed to insert teamMember: %v", err)
	}
}

func TestNewsletters_TeamPublishingAndAuthorshipPreservation(t *testing.T) {
	ctx := context.Background()

	parentOrgID := nextTeamID("nl-parent-org")
	approvedTeamID := nextTeamID("nl-team-ok")
	pendingTeamID := nextTeamID("nl-team-pend")

	parentOrgAdminID := nextTeamID("nl-porg-admin")
	teamAdminID := nextTeamID("nl-team-admin")
	teamMemberID := nextTeamID("nl-team-member")
	outsiderID := nextTeamID("nl-team-outsider")
	siteAdminID := nextTeamID("nl-team-siteadmin")
	eventAdminID := nextTeamID("nl-team-eventadmin")

	insertTestOrg(t, ctx, parentOrgID, "Parent Racing Org", parentOrgID, "ORGANIZATION")
	insertTestTeam(t, ctx, approvedTeamID, "Velocity Racing Team", approvedTeamID, "APPROVED", parentOrgID)
	insertTestTeam(t, ctx, pendingTeamID, "Pending Rookies", pendingTeamID, "PENDING", parentOrgID)

	insertTestUser(t, ctx, parentOrgAdminID, "Parent Org Admin", "USER")
	insertTestUser(t, ctx, teamAdminID, "Team Captain", "USER")
	insertTestUser(t, ctx, teamMemberID, "Team Driver", "USER")
	insertTestUser(t, ctx, outsiderID, "Random Outsider", "USER")
	insertTestUser(t, ctx, siteAdminID, "Site Admin", "SITE_ADMIN")
	insertTestUser(t, ctx, eventAdminID, "Event Admin", "EVENT_ADMIN")

	insertTestOrgMember(t, ctx, parentOrgID, parentOrgAdminID, "administrator")
	insertTestTeamMember(t, ctx, approvedTeamID, teamAdminID, "administrator")
	insertTestTeamMember(t, ctx, approvedTeamID, teamMemberID, "member")
	insertTestTeamMember(t, ctx, pendingTeamID, teamAdminID, "administrator")

	// 1. Pending team cannot create newsletters
	_, err := createNewsletter(ctx, testActor(teamAdminID, "USER"), &createNewsletterParams{
		OrganizationID: pendingTeamID,
		Title:          "Should Fail",
		Content:        "Not yet approved",
		Status:         NewsletterStatusPublished,
	})
	var e *errs.Error
	if !errors.As(err, &e) || e.Code != errs.FailedPrecondition {
		t.Fatalf("expected FailedPrecondition for pending team, got %v", err)
	}

	// 2. Regular team member & outsider cannot create team newsletters
	for _, uid := range []string{teamMemberID, outsiderID} {
		_, err := createNewsletter(ctx, testActor(uid, "USER"), &createNewsletterParams{
			OrganizationID: approvedTeamID,
			Title:          "Unauthorized",
			Content:        "Nope",
			Status:         NewsletterStatusDraft,
		})
		if !errors.As(err, &e) || e.Code != errs.PermissionDenied {
			t.Fatalf("expected PermissionDenied for %s, got %v", uid, err)
		}
	}

	// 3. Approved team admin creates a DRAFT newsletter
	draft, err := createNewsletter(ctx, testActor(teamAdminID, "USER"), &createNewsletterParams{
		OrganizationID: approvedTeamID,
		Title:          "Velocity Recruitment Open",
		Summary:        sptr("Join our Season 5 roster."),
		Content:        "Apply via Discord!",
		Status:         NewsletterStatusDraft,
	})
	if err != nil {
		t.Fatalf("team admin createNewsletter failed: %v", err)
	}
	if draft.OwnerType != NewsletterOwnerTypeTeam {
		t.Fatalf("expected ownerType=TEAM, got %s", draft.OwnerType)
	}
	if draft.TeamID == nil || *draft.TeamID != approvedTeamID {
		t.Fatalf("expected teamId=%s, got %v", approvedTeamID, draft.TeamID)
	}
	if draft.AuthorID != teamAdminID {
		t.Fatalf("expected authorId=%s, got %s", teamAdminID, draft.AuthorID)
	}
	if draft.EditedAt != nil || draft.EditedByUserID != nil {
		t.Fatalf("expected newly created newsletter to have nil editedAt/editedByUserId, got %v / %v", draft.EditedAt, draft.EditedByUserID)
	}

	// 4. Pure publish toggle by team admin should NOT mark the newsletter as edited
	published, err := updateNewsletter(ctx, testActor(teamAdminID, "USER"), &updateNewsletterParams{
		ID:     draft.ID,
		Status: sptr(NewsletterStatusPublished),
	})
	if err != nil {
		t.Fatalf("publish toggle failed: %v", err)
	}
	if published.Status != NewsletterStatusPublished || published.PublishedAt == nil {
		t.Fatalf("expected PUBLISHED with publishedAt, got %s / %v", published.Status, published.PublishedAt)
	}
	if published.EditedAt != nil || published.EditedByUserID != nil {
		t.Fatalf("expected pure status toggle to keep editedAt/editedByUserId nil, got %v / %v", published.EditedAt, published.EditedByUserID)
	}

	// 5. Public listing & team-filtered listing return the published team newsletter
	pubByTeam, err := listPublicNewsletters(ctx, approvedTeamID, "", 20, 0)
	if err != nil {
		t.Fatalf("listPublicNewsletters by team failed: %v", err)
	}
	if pubByTeam.Total != 1 || pubByTeam.Newsletters[0].ID != draft.ID || pubByTeam.Newsletters[0].OwnerType != NewsletterOwnerTypeTeam {
		t.Fatalf("expected 1 TEAM newsletter, got %+v", pubByTeam)
	}

	// 6. Primary org admin edits the team's newsletter:
	//    - original AuthorID MUST be preserved (teamAdminID)
	//    - EditedAt & EditedByUserID MUST reflect parentOrgAdminID
	edited, err := updateNewsletter(ctx, testActor(parentOrgAdminID, "USER"), &updateNewsletterParams{
		ID:      draft.ID,
		Content: sptr("Apply via Discord! (Updated schedule)"),
	})
	if err != nil {
		t.Fatalf("parent org admin edit failed: %v", err)
	}
	if edited.AuthorID != teamAdminID {
		t.Fatalf("expected original authorId=%s to be preserved, got %s", teamAdminID, edited.AuthorID)
	}
	if edited.EditedAt == nil {
		t.Fatalf("expected editedAt to be set after content change")
	}
	if edited.EditedByUserID == nil || *edited.EditedByUserID != parentOrgAdminID {
		t.Fatalf("expected editedByUserId=%s, got %v", parentOrgAdminID, edited.EditedByUserID)
	}
	if edited.EditedByName == nil || *edited.EditedByName != "Parent Org Admin" {
		t.Fatalf("expected editedByName='Parent Org Admin', got %v", edited.EditedByName)
	}

	// 7. Admin listing & filtering (SITE_ADMIN and EVENT_ADMIN allowed; regular USER denied)
	if _, err := listAdminNewsletters(ctx, testActor(teamAdminID, "USER"), "", "", "", "", 20, 0); !errors.As(err, &e) || e.Code != errs.PermissionDenied {
		t.Fatalf("expected PermissionDenied for non-admin listAdminNewsletters, got %v", err)
	}

	adminList, err := listAdminNewsletters(ctx, testActor(eventAdminID, string(auth.SiteRoleEventAdmin)), "Velocity", NewsletterStatusPublished, NewsletterOwnerTypeTeam, approvedTeamID, 20, 0)
	if err != nil {
		t.Fatalf("listAdminNewsletters failed: %v", err)
	}
	if adminList.Total != 1 || adminList.Newsletters[0].ID != draft.ID {
		t.Fatalf("expected 1 filtered admin newsletter, got %+v", adminList)
	}

	// Site admin unpublishes via pure status toggle — original author & previous editor stay intact
	unpublished, err := updateNewsletter(ctx, testActor(siteAdminID, string(auth.SiteRoleSiteAdmin)), &updateNewsletterParams{
		ID:     draft.ID,
		Status: sptr(NewsletterStatusDraft),
	})
	if err != nil {
		t.Fatalf("site admin unpublish failed: %v", err)
	}
	if unpublished.AuthorID != teamAdminID {
		t.Fatalf("expected authorId preserved on unpublish, got %s", unpublished.AuthorID)
	}
	if unpublished.EditedByUserID == nil || *unpublished.EditedByUserID != parentOrgAdminID {
		t.Fatalf("expected previous editedByUserId preserved on pure status toggle, got %v", unpublished.EditedByUserID)
	}

	// Admin can still fetch the draft via getAdminNewsletter
	fetchedDraft, err := getAdminNewsletter(ctx, testActor(siteAdminID, string(auth.SiteRoleSiteAdmin)), draft.ID)
	if err != nil || fetchedDraft.ID != draft.ID {
		t.Fatalf("getAdminNewsletter draft failed: %v", err)
	}

	// 8. Converting the team to an organization preserves its newsletters
	convertedOrg, err := convertTeamToOrg(ctx, testActor(siteAdminID, string(auth.SiteRoleSiteAdmin)), approvedTeamID)
	if err != nil {
		t.Fatalf("convertTeamToOrg failed: %v", err)
	}
	afterConvert, err := getAdminNewsletter(ctx, testActor(siteAdminID, string(auth.SiteRoleSiteAdmin)), draft.ID)
	if err != nil {
		t.Fatalf("expected team newsletter to survive convertTeamToOrg, got err: %v", err)
	}
	if afterConvert.OwnerType != NewsletterOwnerTypeOrganization || afterConvert.OrganizationID != convertedOrg.ID {
		t.Fatalf("expected migrated newsletter ownerType=ORGANIZATION orgId=%s, got %s / %s", convertedOrg.ID, afterConvert.OwnerType, afterConvert.OrganizationID)
	}
}
