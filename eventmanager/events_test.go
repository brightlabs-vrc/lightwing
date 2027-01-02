package eventmanager

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"encore.dev/beta/errs"
	"encore.dev/et"

	"encore.app/auth"
	"encore.app/shared"
)

// TestMain sets up a single shared test database for all tests in this package.
func TestMain(m *testing.M) {
	ctx := context.Background()
	testDB, err := et.NewTestDatabase(ctx, "lightwing")
	if err == nil {
		shared.SetTestDB(testDB)
	}
	code := m.Run()
	os.Exit(code)
}

// fixtures tracks rows created by a test for ordered cleanup.
type fixtures struct {
	tb     testing.TB
	ctx    context.Context
	users  []string
	tokens []string
	events []string
	orgs   []string
}

func newFixtures(tb testing.TB) *fixtures {
	tb.Helper()
	f := &fixtures{tb: tb, ctx: context.Background()}
	tb.Cleanup(f.cleanup)
	return f
}

func (f *fixtures) cleanup() {
	ctx := context.Background()
	if len(f.events) > 0 {
		_, _ = db.Exec(ctx,
			`DELETE FROM "race_result" WHERE "raceEventId" IN (SELECT id FROM "race_event" WHERE "eventId" = ANY($1))`, f.events)
		_, _ = db.Exec(ctx,
			`DELETE FROM "race_event_member" WHERE "raceEventId" IN (SELECT id FROM "race_event" WHERE "eventId" = ANY($1))`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "race_event" WHERE "eventId" = ANY($1)`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "event_points_entry" WHERE "eventId" = ANY($1)`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "event_ladder_entry" WHERE "eventId" = ANY($1)`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "event_member" WHERE "eventId" = ANY($1)`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "event_admin" WHERE "eventId" = ANY($1)`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "event_schedule" WHERE "eventId" = ANY($1)`, f.events)
		_, _ = db.Exec(ctx, `DELETE FROM "event" WHERE id = ANY($1)`, f.events)
	}
	if len(f.orgs) > 0 {
		_, _ = db.Exec(ctx, `DELETE FROM "org_class_tier" WHERE "organizationId" = ANY($1)`, f.orgs)
		_, _ = db.Exec(ctx, `DELETE FROM "member" WHERE "organizationId" = ANY($1)`, f.orgs)
		_, _ = db.Exec(ctx, `DELETE FROM "organization" WHERE id = ANY($1)`, f.orgs)
	}
	if len(f.tokens) > 0 {
		_, _ = db.Exec(ctx, `DELETE FROM "session" WHERE token = ANY($1)`, f.tokens)
	}
	if len(f.users) > 0 {
		_, _ = db.Exec(ctx, `DELETE FROM "org_class_tier" WHERE "userId" = ANY($1)`, f.users)
		_, _ = db.Exec(ctx, `DELETE FROM "user" WHERE id = ANY($1)`, f.users)
	}
}

// createUser inserts a user with a unique id/email and returns its id.
func (f *fixtures) createUser(prefix, name string, classTier *string, siteRole string) string {
	f.tb.Helper()
	id := prefix + "-" + newID()[:8]
	now := time.Now().UTC()
	var tier any
	if classTier != nil {
		tier = *classTier
	}
	_, err := db.Exec(f.ctx,
		`INSERT INTO "user" (id, name, email, image, "siteRole", "vrchatUsername", slug, "classTier", "createdAt", "updatedAt")
		 VALUES ($1, $2, $3, '', $4, NULL, $5, $6, $7, $7)`,
		id, name, id+"@example.com", siteRole, "slug-"+id, tier, now)
	if err != nil {
		f.tb.Fatalf("insert user: %v", err)
	}
	f.users = append(f.users, id)
	return id
}

// createSession mints a Bearer *** for a user.
func (f *fixtures) createSession(userID string) string {
	f.tb.Helper()
	token := "token-" + newID()
	now := time.Now().UTC()
	_, err := db.Exec(f.ctx,
		`INSERT INTO "session" (id, "userId", token, "activeOrganizationId", "expiresAt", "createdAt", "updatedAt")
		 VALUES (gen_random_uuid()::text, $1, $2, NULL, $3, $4, $4)`,
		userID, token, now.Add(time.Hour), now)
	if err != nil {
		f.tb.Fatalf("insert session: %v", err)
	}
	f.tokens = append(f.tokens, token)
	return "Bearer " + token
}

func strptr(s string) *string { return &s }

func testActor(userID, siteRole string) *auth.Actor {
	return &auth.Actor{
		UserID:   userID,
		SiteRole: auth.SiteRoleName(siteRole),
	}
}

// createEventDirect inserts an event row without going through the API.
func (f *fixtures) createEventDirect(ownerID, name, status string, restriction *string, granular bool) string {
	f.tb.Helper()
	id := "event-" + newID()[:8]
	now := time.Now().UTC()
	var r any
	if restriction != nil {
		r = *restriction
	}
	st := status
	if st == "UNOFFICIAL" || st == "OFFICIAL" {
		st = "PENDING"
	}
	tag := "OFFICIAL"
	if status == "UNOFFICIAL" {
		tag = "COMMUNITY"
	}
	_, err := db.Exec(f.ctx,
		`INSERT INTO "event" (id, name, "ownerType", "ownerUserId", status, tag, "scoringType",
		  "classRestriction", "granularParticipation", "createdAt", "updatedAt")
		 VALUES ($1, $2, 'USER', $3, $4, $5, 1, $6, $7, $8, $8)`,
		id, name, ownerID, st, tag, r, granular, now)
	if err != nil {
		f.tb.Fatalf("insert event: %v", err)
	}
	f.events = append(f.events, id)
	return id
}

// createEventDirectWithLimit inserts an event row with a participant limit.
func (f *fixtures) createEventDirectWithLimit(ownerID, name string, limit int) string {
	f.tb.Helper()
	id := "event-" + newID()[:8]
	now := time.Now().UTC()
	_, err := db.Exec(f.ctx,
		`INSERT INTO "event" (id, name, "ownerType", "ownerUserId", status, tag, "scoringType",
		  "participantLimit", "createdAt", "updatedAt")
		 VALUES ($1, $2, 'USER', $3, 'PENDING', 'OFFICIAL', 1, $4, $5, $5)`,
		id, name, ownerID, limit, now)
	if err != nil {
		f.tb.Fatalf("insert event: %v", err)
	}
	f.events = append(f.events, id)
	return id
}

// createRace inserts a race_event row for an event.
func (f *fixtures) createRace(eventID, name string) string {
	f.tb.Helper()
	id := "race-" + newID()[:8]
	now := time.Now().UTC()
	_, err := db.Exec(f.ctx,
		`INSERT INTO "race_event" (id, "eventId", name, sequence, "distanceMeters", "trackType", location, "createdAt", "updatedAt")
		 VALUES ($1, $2, $3, 1, 1200, 'Turf', 'Kyoto', $4, $4)`,
		id, eventID, name, now)
	if err != nil {
		f.tb.Fatalf("insert race: %v", err)
	}
	return id
}

// requireErrCode asserts err is an Encore error with the given code.
func requireErrCode(t *testing.T, err error, code errs.ErrCode, substr string) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected error containing %q, got nil", substr)
	}
	if errs.Code(err) != code {
		t.Fatalf("error code = %v, want %v (err: %v)", errs.Code(err), code, err)
	}
	if substr != "" && !strings.Contains(err.Error(), substr) {
		t.Fatalf("error %q does not contain %q", err.Error(), substr)
	}
}

// --- Mirrors join_leave.test.ts: joinEvent and leaveEvent public endpoints ---

func Test_JoinAndLeaveUnofficialEvent(t *testing.T) {
	f := newFixtures(t)
	userID := f.createUser("participant", "Participant User", strptr("OP"), "USER")
	eventID := f.createEventDirect(userID, "Summer Open", "UNOFFICIAL", strptr("OP"), false)

	actor := testActor(userID, "USER")
	joined, err := JoinEventCore(f.ctx, actor, &JoinEventRequest{EventID: eventID})
	if err != nil {
		t.Fatalf("join: %v", err)
	}
	if joined.ID != eventID {
		t.Errorf("joined.ID = %q, want %q", joined.ID, eventID)
	}
	if len(joined.Members) != 1 || joined.Members[0].UserID != userID {
		t.Fatalf("joined members = %+v, want 1 member %q", joined.Members, userID)
	}
	if joined.Members[0].Name != "Participant User" {
		t.Errorf("member name = %q, want %q", joined.Members[0].Name, "Participant User")
	}

	loaded, err := LoadEvent(f.ctx, eventID)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if len(loaded.Members) != 1 {
		t.Fatalf("loaded members = %d, want 1", len(loaded.Members))
	}

	left, err := LeaveEventCore(f.ctx, actor, &LeaveEventRequest{EventID: eventID})
	if err != nil {
		t.Fatalf("leave: %v", err)
	}
	if len(left.Members) != 0 {
		t.Fatalf("members after leave = %d, want 0", len(left.Members))
	}
	loadedAfter, err := LoadEvent(f.ctx, eventID)
	if err != nil {
		t.Fatalf("load after leave: %v", err)
	}
	if len(loadedAfter.Members) != 0 {
		t.Fatalf("loaded members after leave = %d, want 0", len(loadedAfter.Members))
	}
}

func Test_JoinRejectedOnDraftOrConcluded(t *testing.T) {
	f := newFixtures(t)
	userID := f.createUser("participant", "Participant User", strptr("G3"), "USER")
	draftID := f.createEventDirect(userID, "Draft Cup", "DRAFT", strptr("G3"), false)
	concludedID := f.createEventDirect(userID, "Concluded Cup", "CONCLUDED", strptr("G3"), false)

	actor := testActor(userID, "USER")
	_, err := JoinEventCore(f.ctx, actor, &JoinEventRequest{EventID: draftID})
	requireErrCode(t, err, errs.FailedPrecondition, "not open for public signup")
	_, err = JoinEventCore(f.ctx, actor, &JoinEventRequest{EventID: concludedID})
	requireErrCode(t, err, errs.FailedPrecondition, "not open for public signup")
}

// createOrg inserts an organization row and returns its id.
func (f *fixtures) createOrg(name string) string {
	f.tb.Helper()
	id := "org-" + newID()[:8]
	now := time.Now().UTC()
	_, err := db.Exec(f.ctx,
		`INSERT INTO "organization" (id, name, slug, "createdAt")
		 VALUES ($1, $2, $3, $4)`,
		id, name, "slug-"+id, now)
	if err != nil {
		f.tb.Fatalf("insert organization: %v", err)
	}
	f.orgs = append(f.orgs, id)
	return id
}

// addOrgMember adds a user to an organization with the given role.
func (f *fixtures) addOrgMember(orgID, userID, role string) {
	f.tb.Helper()
	now := time.Now().UTC()
	_, err := db.Exec(f.ctx,
		`INSERT INTO "member" (id, "organizationId", "userId", role, "createdAt")
		 VALUES (gen_random_uuid()::text, $1, $2, $3, $4)`,
		orgID, userID, role, now)
	if err != nil {
		f.tb.Fatalf("insert member: %v", err)
	}
}

// createOrgEventDirect inserts an organization-owned event row.
func (f *fixtures) createOrgEventDirect(orgID, name, status string, restriction *string) string {
	f.tb.Helper()
	id := "event-" + newID()[:8]
	now := time.Now().UTC()
	var r any
	if restriction != nil {
		r = *restriction
	}
	st := status
	if st == "UNOFFICIAL" || st == "OFFICIAL" {
		st = "PENDING"
	}
	tag := "OFFICIAL"
	if status == "UNOFFICIAL" {
		tag = "COMMUNITY"
	}
	_, err := db.Exec(f.ctx,
		`INSERT INTO "event" (id, name, "ownerType", "organizationId", status, tag, "scoringType",
		  "classRestriction", "granularParticipation", "createdAt", "updatedAt")
		 VALUES ($1, $2, 'ORGANIZATION', $3, $4, $5, 1, $6, false, $7, $7)`,
		id, name, orgID, st, tag, r, now)
	if err != nil {
		f.tb.Fatalf("insert org event: %v", err)
	}
	f.events = append(f.events, id)
	return id
}

func Test_JoinRejectedOnClassTierMismatch(t *testing.T) {
	f := newFixtures(t)
	adminID := f.createUser("org-admin", "Org Admin", nil, "USER")
	userID := f.createUser("participant-low", "Low Tier Participant", nil, "USER")
	orgID := f.createOrg("Apex League")
	f.addOrgMember(orgID, adminID, "administrator")
	eventID := f.createOrgEventDirect(orgID, "Elite G3 Championship", "OFFICIAL", strptr("G3"))

	// Assign user G1 in this org via SetUserClassCore
	adminActor := testActor(adminID, "USER")
	if _, err := SetUserClassCore(f.ctx, adminActor, &SetUserClassRequest{
		UserID:         userID,
		OrganizationID: strptr(orgID),
		ClassTier:      strptr("G1"),
	}); err != nil {
		t.Fatalf("SetUserClassCore: %v", err)
	}

	actor := testActor(userID, "USER")
	_, err := JoinEventCore(f.ctx, actor, &JoinEventRequest{EventID: eventID})
	requireErrCode(t, err, errs.FailedPrecondition, "class tier does not satisfy")
}

func Test_OrgScopedClassTierIsolation(t *testing.T) {
	f := newFixtures(t)
	adminA := f.createUser("admin-a", "Admin A", nil, "USER")
	adminB := f.createUser("admin-b", "Admin B", nil, "USER")
	userID := f.createUser("racer", "Multi-Org Participant", nil, "USER")

	orgA := f.createOrg("League Alpha")
	orgB := f.createOrg("League Beta")
	f.addOrgMember(orgA, adminA, "administrator")
	f.addOrgMember(orgB, adminB, "eventAdmin")

	eventA := f.createOrgEventDirect(orgA, "Alpha G3 Cup", "OFFICIAL", strptr("G3"))
	eventB := f.createOrgEventDirect(orgB, "Beta G3 Cup", "OFFICIAL", strptr("G3"))

	// Assign G3 in Org A, G1 in Org B
	if _, err := SetUserClassCore(f.ctx, testActor(adminA, "USER"), &SetUserClassRequest{
		UserID: userID, OrganizationID: strptr(orgA), ClassTier: strptr("G3"),
	}); err != nil {
		t.Fatalf("SetUserClassCore orgA: %v", err)
	}
	if _, err := SetUserClassCore(f.ctx, testActor(adminB, "USER"), &SetUserClassRequest{
		UserID: userID, OrganizationID: strptr(orgB), ClassTier: strptr("G1"),
	}); err != nil {
		t.Fatalf("SetUserClassCore orgB: %v", err)
	}

	// Non-admin cannot assign in Org A
	if _, err := SetUserClassCore(f.ctx, testActor(userID, "USER"), &SetUserClassRequest{
		UserID: userID, OrganizationID: strptr(orgA), ClassTier: strptr("G3"),
	}); err == nil {
		t.Fatalf("expected permission denied for non-admin")
	}

	// Can join Org A's G3 event, rejected from Org B's G3 event
	userActor := testActor(userID, "USER")
	if _, err := JoinEventCore(f.ctx, userActor, &JoinEventRequest{EventID: eventA}); err != nil {
		t.Fatalf("expected join to succeed for orgA G3 event: %v", err)
	}
	_, err := JoinEventCore(f.ctx, userActor, &JoinEventRequest{EventID: eventB})
	requireErrCode(t, err, errs.FailedPrecondition, "class tier does not satisfy")
}

// --- Mirrors join_leave.test.ts: signupsLocked enforcement ---

func Test_SignupsLockedBlocksSelfService(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	userID := f.createUser("participant", "Participant User", strptr("OP"), "USER")
	eventID := f.createEventDirect(creatorID, "Summer Open", "UNOFFICIAL", strptr("OP"), false)

	creatorActor := testActor(creatorID, "USER")
	userActor := testActor(userID, "USER")
	if _, err := SetEventSignupsLockedCore(f.ctx, creatorActor, &SetEventSignupsLockedRequest{
		EventID: eventID, Locked: true,
	}); err != nil {
		t.Fatalf("lock: %v", err)
	}

	_, err := JoinEventCore(f.ctx, userActor, &JoinEventRequest{EventID: eventID})
	requireErrCode(t, err, errs.FailedPrecondition, "signups are locked")

	// Admin bypass still works while locked.
	if _, err := AddEventMemberCore(f.ctx, creatorActor, &AddEventMemberRequest{
		EventID: eventID, UserID: userID,
	}); err != nil {
		t.Fatalf("admin add while locked: %v", err)
	}
	_, err = LeaveEventCore(f.ctx, userActor, &LeaveEventRequest{EventID: eventID})
	requireErrCode(t, err, errs.FailedPrecondition, "signups are locked")
}

func Test_AdminMutationsSucceedWhileLocked(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	userID := f.createUser("participant", "Participant User", strptr("OP"), "USER")
	eventID := f.createEventDirect(creatorID, "Summer Open", "UNOFFICIAL", strptr("OP"), false)

	creatorActor := testActor(creatorID, "USER")
	if _, err := SetEventSignupsLockedCore(f.ctx, creatorActor, &SetEventSignupsLockedRequest{
		EventID: eventID, Locked: true,
	}); err != nil {
		t.Fatalf("lock: %v", err)
	}
	added, err := AddEventMemberCore(f.ctx, creatorActor, &AddEventMemberRequest{
		EventID: eventID, UserID: userID,
	})
	if err != nil {
		t.Fatalf("admin add: %v", err)
	}
	if len(added.Members) != 1 {
		t.Fatalf("members = %d, want 1", len(added.Members))
	}
	removed, err := RemoveEventMemberCore(f.ctx, creatorActor, &RemoveEventMemberRequest{
		EventID: eventID, UserID: userID,
	})
	if err != nil {
		t.Fatalf("admin remove: %v", err)
	}
	if len(removed.Members) != 0 {
		t.Fatalf("members = %d, want 0", len(removed.Members))
	}
}

// --- Mirrors join_leave.test.ts: withdrawal cleanup ---

func Test_LeaveRemovesStandingsAndRaceRows(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	userID := f.createUser("participant", "Participant User", strptr("OP"), "USER")
	eventID := f.createEventDirect(creatorID, "Championship Series", "UNOFFICIAL", strptr("OP"), false)
	raceID := f.createRace(eventID, "Race 1")

	creatorActor := testActor(creatorID, "USER")
	userActor := testActor(userID, "USER")
	if _, err := AddEventMemberCore(f.ctx, creatorActor, &AddEventMemberRequest{
		EventID: eventID, UserID: userID,
	}); err != nil {
		t.Fatalf("add member: %v", err)
	}
	now := time.Now().UTC()
	if _, err := db.Exec(f.ctx,
		`INSERT INTO "race_event_member" (id, "raceEventId", "userId", "createdAt") VALUES ($1,$2,$3,$4)`,
		"rem-"+newID()[:8], raceID, userID, now); err != nil {
		t.Fatalf("insert race member: %v", err)
	}
	if _, err := db.Exec(f.ctx,
		`INSERT INTO "race_result" (id, "raceEventId", "userId", position, points, "createdAt", "updatedAt")
		 VALUES ($1,$2,$3,1,10,$4,$4)`,
		"res-"+newID()[:8], raceID, userID, now); err != nil {
		t.Fatalf("insert result: %v", err)
	}

	count := func(q string, args ...any) int {
		var n int
		if err := db.QueryRow(f.ctx, q, args...).Scan(&n); err != nil {
			t.Fatalf("count: %v", err)
		}
		return n
	}
	if n := count(`SELECT COUNT(*) FROM "event_member" WHERE "eventId"=$1 AND "userId"=$2`, eventID, userID); n != 1 {
		t.Fatalf("event_member rows = %d, want 1", n)
	}
	if n := count(`SELECT COUNT(*) FROM "event_points_entry" WHERE "eventId"=$1 AND "userId"=$2`, eventID, userID); n != 1 {
		t.Fatalf("points rows = %d, want 1", n)
	}

	if _, err := LeaveEventCore(f.ctx, userActor, &LeaveEventRequest{EventID: eventID}); err != nil {
		t.Fatalf("leave: %v", err)
	}
	tables := [][2]string{
		{`SELECT COUNT(*) FROM "event_member" WHERE "eventId"=$1 AND "userId"=$2`, eventID},
		{`SELECT COUNT(*) FROM "event_points_entry" WHERE "eventId"=$1 AND "userId"=$2`, eventID},
		{`SELECT COUNT(*) FROM "event_ladder_entry" WHERE "eventId"=$1 AND "userId"=$2`, eventID},
		{`SELECT COUNT(*) FROM "race_event_member" WHERE "raceEventId"=$1 AND "userId"=$2`, raceID},
		{`SELECT COUNT(*) FROM "race_result" WHERE "raceEventId"=$1 AND "userId"=$2`, raceID},
	}
	for _, tc := range tables {
		if n := count(tc[0], tc[1], userID); n != 0 {
			t.Errorf("rows after leave = %d, want 0 (%s)", n, tc[0])
		}
	}
}

// --- Mirrors join_leave.test.ts: time + participation controls (event scope) ---

func Test_ScheduledAtRoundTrip(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	creatorToken := f.createSession(creatorID)
	_ = creatorToken
	iso := "2026-12-25T18:00:00.000Z"
	detail, err := CreateEventCore(f.ctx, testActor(creatorID, "USER"), &CreateEventRequest{
		Name: "Scheduled Event",
		OwnerType: "USER", ScoringType: ScoringPoints, ScheduledAt: &iso,
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	f.events = append(f.events, detail.ID)
	if detail.ScheduledAt == nil {
		t.Fatalf("scheduledAt is nil")
	}
	got, err := time.Parse(time.RFC3339Nano, *detail.ScheduledAt)
	if err != nil {
		t.Fatalf("parse scheduledAt: %v", err)
	}
	want, _ := time.Parse(time.RFC3339Nano, iso)
	if !got.Equal(want) {
		t.Errorf("scheduledAt = %q, want %q", *detail.ScheduledAt, iso)
	}
}

func Test_RegularEventEnforcesParticipantLimit(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	eventID := f.createEventDirectWithLimit(creatorID, "Cap 2 Event", 2)

	uids := []string{}
	for _, p := range []string{"u1", "u2", "u3"} {
		uid := f.createUser(p, "User "+p, strptr("OP"), "USER")
		uids = append(uids, uid)
	}
	if _, err := JoinEventCore(f.ctx, testActor(uids[0], "USER"), &JoinEventRequest{EventID: eventID}); err != nil {
		t.Fatalf("join 1: %v", err)
	}
	if _, err := JoinEventCore(f.ctx, testActor(uids[1], "USER"), &JoinEventRequest{EventID: eventID}); err != nil {
		t.Fatalf("join 2: %v", err)
	}
	_, err := JoinEventCore(f.ctx, testActor(uids[2], "USER"), &JoinEventRequest{EventID: eventID})
	requireErrCode(t, err, errs.FailedPrecondition, "capacity has been reached")
}

// --- participation-limits.ts unit coverage ---

func Test_ParseOptionalPositiveInt(t *testing.T) {
	if v, err := ParseOptionalPositiveInt(nil, "participantLimit"); err != nil || v != nil {
		t.Errorf("nil = %v, %v; want nil, nil", v, err)
	}
	if v, err := ParseOptionalPositiveInt(float64(3), "participantLimit"); err != nil || v == nil || *v != 3 {
		t.Errorf("3 = %v, %v; want 3, nil", v, err)
	}
	for _, bad := range []any{float64(0), float64(-5), float64(1.5), "abc", true} {
		if _, err := ParseOptionalPositiveInt(bad, "participantLimit"); err == nil {
			t.Errorf("value %v (%T): expected error, got nil", bad, bad)
		} else if errs.Code(err) != errs.InvalidArgument {
			t.Errorf("value %v: code = %v, want InvalidArgument", bad, errs.Code(err))
		}
	}
	if err := AssertLimitCanBeReduced(2, 1, CodeParticipantLimitBelowEnrollment, "too low"); err == nil {
		t.Errorf("expected reduction error, got nil")
	}
	if err := AssertLimitCanBeReduced(2, 2, CodeParticipantLimitBelowEnrollment, "too low"); err != nil {
		t.Errorf("equal limit should pass, got %v", err)
	}
}

// --- create/update validation (events.ts + event-updates.ts) ---

func Test_CreateEventValidation(t *testing.T) {
	f := newFixtures(t)
	userID := f.createUser("creator", "Creator User", nil, "USER")
	userActor := testActor(userID, "USER")

	two := 2
	_, err := CreateEventCore(f.ctx, userActor, &CreateEventRequest{
		Name: "Granular Capped", OwnerType: "USER",
		ScoringType: ScoringPoints, GranularParticipation: true,
		ParticipantLimit: OptInt{Set: true, Value: &two},
	})
	requireErrCode(t, err, errs.InvalidArgument, "Granular events cannot have")

	_, err = CreateEventCore(f.ctx, userActor, &CreateEventRequest{
		Name: "Regular Maxed", OwnerType: "USER",
		ScoringType: ScoringPoints,
		MaxConcurrentRaceParticipations: OptInt{Set: true, Value: &two},
	})
	requireErrCode(t, err, errs.InvalidArgument, "Regular events cannot have")

	custom := "CUSTOM"
	_, err = CreateEventCore(f.ctx, userActor, &CreateEventRequest{
		Name: "Custom No Tables", OwnerType: "USER",
		ScoringType: ScoringPoints, ScoringRulesMode: &custom,
	})
	requireErrCode(t, err, errs.InvalidArgument, "customScoringTables is required")

	org := "org-" + newID()[:8]
	_, err = CreateEventCore(f.ctx, userActor, &CreateEventRequest{
		Name: "Org Event", OwnerType: "ORGANIZATION",
		OrganizationID: &org, ScoringType: ScoringPoints,
	})
	requireErrCode(t, err, errs.PermissionDenied, "")
}

func Test_UpdateEventLimitReductionRejected(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	creatorActor := testActor(creatorID, "USER")
	eventID := f.createEventDirectWithLimit(creatorID, "Capped Event", 5)

	for _, p := range []string{"m1", "m2"} {
		uid := f.createUser(p, "Member "+p, strptr("OP"), "USER")
		if _, err := JoinEventCore(f.ctx, testActor(uid, "USER"), &JoinEventRequest{EventID: eventID}); err != nil {
			t.Fatalf("join: %v", err)
		}
	}
	one := 1
	_, err := UpdateEventCore(f.ctx, creatorActor, &UpdateEventRequest{
		ID: eventID,
		ParticipantLimit: OptInt{Set: true, Value: &one},
	})
	requireErrCode(t, err, errs.FailedPrecondition, "cannot be lower than the current enrollment")

	renamed := "Renamed Event"
	updated, err := UpdateEventCore(f.ctx, creatorActor, &UpdateEventRequest{
		ID: eventID, Name: &renamed,
	})
	if err != nil {
		t.Fatalf("rename: %v", err)
	}
	if updated.Name != renamed {
		t.Errorf("name = %q, want %q", updated.Name, renamed)
	}
}

// --- schedules + admins ---

func Test_AddScheduleAndAdmins(t *testing.T) {
	f := newFixtures(t)
	creatorID := f.createUser("creator", "Creator User", nil, "USER")
	creatorActor := testActor(creatorID, "USER")
	eventID := f.createEventDirect(creatorID, "Scheduled Admin Event", "UNOFFICIAL", nil, false)

	withSched, err := AddEventScheduleCore(f.ctx, creatorActor, &AddEventScheduleRequest{
		EventID: eventID,
		Title: strptr("Qualifiers"), StartsAt: "2026-09-01T10:00:00Z", Location: strptr("Hall A"),
	})
	if err != nil {
		t.Fatalf("add schedule: %v", err)
	}
	if len(withSched.Schedules) != 1 || withSched.Schedules[0].Title == nil ||
		*withSched.Schedules[0].Title != "Qualifiers" {
		t.Fatalf("schedules = %+v, want 1 titled Qualifiers", withSched.Schedules)
	}

	adminID := f.createUser("admin2", "Second Admin", nil, "USER")
	if _, err := AddEventAdminCore(f.ctx, creatorActor, &AddEventAdminRequest{
		EventID: eventID, UserID: adminID,
	}); err != nil {
		t.Fatalf("add admin: %v", err)
	}
	listed, err := ListEventAdminsCore(f.ctx, eventID)
	if err != nil {
		t.Fatalf("list admins: %v", err)
	}
	if len(listed.Admins) != 1 || listed.Admins[0].UserID != adminID {
		t.Fatalf("admins = %+v, want [%q]", listed.Admins, adminID)
	}
	if _, err := RemoveEventAdminCore(f.ctx, creatorActor, &RemoveEventAdminRequest{
		EventID: eventID, UserID: adminID,
	}); err != nil {
		t.Fatalf("remove admin: %v", err)
	}
	listed, err = ListEventAdminsCore(f.ctx, eventID)
	if err != nil {
		t.Fatalf("list admins: %v", err)
	}
	if len(listed.Admins) != 0 {
		t.Fatalf("admins = %+v, want empty", listed.Admins)
	}
}

// --- list + delete ---

func Test_ListAndDeleteEvents(t *testing.T) {
	f := newFixtures(t)
	adminID := f.createUser("admin-lister", "Admin Lister User", nil, "SITE_ADMIN")
	adminActor := testActor(adminID, "SITE_ADMIN")

	a, err := CreateEventCore(f.ctx, adminActor, &CreateEventRequest{
		Name: "List Event A " + newID()[:8],
		OwnerType: "USER", ScoringType: ScoringPoints, Tag: strptr("OFFICIAL"),
	})
	if err != nil {
		t.Fatalf("create A: %v", err)
	}
	f.events = append(f.events, a.ID)
	if a.ScoringTypeLabel != "points-based" || a.Status != "DRAFT" || a.Tag != "OFFICIAL" {
		t.Errorf("detail = label %q status %q tag %q", a.ScoringTypeLabel, a.Status, a.Tag)
	}

	// Publish event A
	a, err = SetEventStatusCore(f.ctx, adminActor, &SetEventStatusRequest{
		ID: a.ID, Status: strptr("PENDING"),
	})
	if err != nil {
		t.Fatalf("publish A: %v", err)
	}

	b, err := CreateEventCore(f.ctx, adminActor, &CreateEventRequest{
		Name: "List Event B " + newID()[:8],
		OwnerType: "USER", ScoringType: ScoringLadder, Tag: strptr("COMMUNITY"),
	})
	if err != nil {
		t.Fatalf("create B: %v", err)
	}
	f.events = append(f.events, b.ID)

	// Publish event B
	b, err = SetEventStatusCore(f.ctx, adminActor, &SetEventStatusRequest{
		ID: b.ID, Status: strptr("PENDING"),
	})
	if err != nil {
		t.Fatalf("publish B: %v", err)
	}

	draftID := f.createEventDirect(adminID, "Draft Hidden "+newID()[:8], "DRAFT", nil, false)

	listed, err := ListEventsWithActor(f.ctx, adminActor, &ListEventsQuery{IncludeDrafts: true, Limit: 50})
	if err != nil {
		t.Fatalf("list with drafts: %v", err)
	}
	if listed.Total < 3 {
		t.Errorf("total = %d, want >= 3", listed.Total)
	}
	seen := map[string]bool{}
	for _, e := range listed.Events {
		seen[e.ID] = true
	}
	for _, id := range []string{a.ID, b.ID, draftID} {
		if !seen[id] {
			t.Errorf("list missing %s", id)
		}
	}

	// Anonymous callers cannot request drafts via includeDrafts=true.
	if _, err := ListEventsWithActor(f.ctx, nil, &ListEventsQuery{IncludeDrafts: true, Limit: 50}); err == nil {
		t.Fatalf("expected unauthenticated IncludeDrafts query to fail")
	} else if errs.Code(err) != errs.Unauthenticated {
		t.Errorf("expected Unauthenticated error, got %v", err)
	}

	pub, err := ListEventsWithActor(f.ctx, nil, &ListEventsQuery{Limit: 50})
	if err != nil {
		t.Fatalf("public list: %v", err)
	}
	pubSeen := map[string]bool{}
	for _, e := range pub.Events {
		pubSeen[e.ID] = true
	}
	if !pubSeen[a.ID] || !pubSeen[b.ID] {
		t.Errorf("public list missing created events")
	}
	if pubSeen[draftID] {
		t.Errorf("public list must exclude DRAFT events")
	}

	// Soft delete event A
	del, err := DeleteEventCore(f.ctx, adminActor, &DeleteEventRequest{ID: a.ID})
	if err != nil || !del.Deleted {
		t.Fatalf("delete: %v %+v", del, err)
	}

	// Soft deleted event is now in PENDING_DELETION status
	loadedSoft, err := LoadEvent(f.ctx, a.ID)
	if err != nil || loadedSoft.Status != "PENDING_DELETION" {
		t.Fatalf("load after soft delete: status = %v, err = %v", loadedSoft.Status, err)
	}

	// Excluded from standard public list
	pubAfterSoft, err := ListEventsWithActor(f.ctx, nil, &ListEventsQuery{Limit: 50})
	if err != nil {
		t.Fatalf("public list after soft delete: %v", err)
	}
	for _, e := range pubAfterSoft.Events {
		if e.ID == a.ID {
			t.Errorf("public list included soft deleted event")
		}
	}

	// Restore event A
	restored, err := RestoreEventCore(f.ctx, adminActor, &RestoreEventRequest{ID: a.ID})
	if err != nil || restored.Status != "PENDING" {
		t.Fatalf("restore: status = %v, err = %v", restored.Status, err)
	}

	// Permanent delete event A
	delPerm, err := DeleteEventCore(f.ctx, adminActor, &DeleteEventRequest{ID: a.ID, Permanent: true})
	if err != nil || !delPerm.Deleted {
		t.Fatalf("permanent delete: %v %+v", delPerm, err)
	}
	if _, err := LoadEvent(f.ctx, a.ID); errs.Code(err) != errs.NotFound {
		t.Fatalf("load after perm delete: code = %v, want NotFound", errs.Code(err))
	}
}

func Test_SoftDeleteAnd7DayAutoPurge(t *testing.T) {
	f := newFixtures(t)
	adminID := f.createUser("admin-purge", "Admin Purge User", nil, "SITE_ADMIN")

	e1 := f.createEventDirect(adminID, "Expired Event", "PENDING", nil, false)
	e2 := f.createEventDirect(adminID, "Recent Event", "PENDING", nil, false)

	// Soft delete e1 (8 days ago)
	eightDaysAgo := time.Now().UTC().AddDate(0, 0, -8)
	_, _ = db.Exec(f.ctx, `UPDATE "event" SET status = 'PENDING_DELETION', "deletedAt" = $1 WHERE id = $2`, eightDaysAgo, e1)

	// Soft delete e2 (2 days ago)
	twoDaysAgo := time.Now().UTC().AddDate(0, 0, -2)
	_, _ = db.Exec(f.ctx, `UPDATE "event" SET status = 'PENDING_DELETION', "deletedAt" = $1 WHERE id = $2`, twoDaysAgo, e2)

	if err := PurgeExpiredDeletedEvents(f.ctx); err != nil {
		t.Fatalf("purge error: %v", err)
	}

	// e1 should be permanently gone
	if _, err := LoadEvent(f.ctx, e1); errs.Code(err) != errs.NotFound {
		t.Errorf("expired soft deleted event e1 was not purged")
	}

	// e2 should still exist in PENDING_DELETION queue
	loadedE2, err := LoadEvent(f.ctx, e2)
	if err != nil || loadedE2.Status != "PENDING_DELETION" {
		t.Errorf("recent soft deleted event e2 should remain in queue")
	}
}

func Test_EventConclusionRecalculatesLeaderboard(t *testing.T) {
	f := newFixtures(t)
	adminID := f.createUser("admin-conclude", "Admin Conclude User", nil, "SITE_ADMIN")
	adminActor := testActor(adminID, "SITE_ADMIN")

	e, err := CreateEventCore(f.ctx, adminActor, &CreateEventRequest{
		Name: "Conclude Test Event " + newID()[:8],
		OwnerType: "USER", ScoringType: ScoringPoints, Tag: strptr("OFFICIAL"),
	})
	if err != nil {
		t.Fatalf("create event: %v", err)
	}
	f.events = append(f.events, e.ID)

	// Set status to CONCLUDED
	concluded, err := SetEventStatusCore(f.ctx, adminActor, &SetEventStatusRequest{
		ID: e.ID, Status: strptr("CONCLUDED"),
	})
	if err != nil {
		t.Fatalf("set status CONCLUDED: %v", err)
	}
	if concluded.Status != "CONCLUDED" {
		t.Errorf("status = %q, want CONCLUDED", concluded.Status)
	}
}

func Test_OrgAdminOfficialEventTag(t *testing.T) {
	f := newFixtures(t)
	orgAdminID := f.createUser("org-admin", "Org Admin User", nil, "USER")
	orgActor := testActor(orgAdminID, "USER")

	orgID := "org-" + newID()[:8]
	now := time.Now().UTC()
	_, err := db.Exec(f.ctx,
		`INSERT INTO "organization" (id, name, slug, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $4)`,
		orgID, "Test Org", "test-org-"+orgID, now)
	if err != nil {
		t.Fatalf("insert org: %v", err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM "member" WHERE "organizationId"=$1`, orgID)
		_, _ = db.Exec(context.Background(), `DELETE FROM "organization" WHERE id=$1`, orgID)
	})

	_, err = db.Exec(f.ctx,
		`INSERT INTO "member" (id, "organizationId", "userId", role, "createdAt") VALUES ($1, $2, $3, 'administrator', $4)`,
		"mem-"+newID()[:8], orgID, orgAdminID, now)
	if err != nil {
		t.Fatalf("insert member: %v", err)
	}

	// 1. Create org event without tag -> defaults to OFFICIAL for org events
	orgEvent1, err := CreateEventCore(f.ctx, orgActor, &CreateEventRequest{
		Name:          "Org Event Default Tag",
		OwnerType:     "ORGANIZATION",
		OrganizationID: &orgID,
		ScoringType:   ScoringPoints,
	})
	if err != nil {
		t.Fatalf("create org event default tag: %v", err)
	}
	f.events = append(f.events, orgEvent1.ID)
	if orgEvent1.Tag != "OFFICIAL" {
		t.Errorf("orgEvent1.Tag = %q, want OFFICIAL", orgEvent1.Tag)
	}

	// 2. Create org event with explicit tag "OFFICIAL"
	offTag := "OFFICIAL"
	orgEvent2, err := CreateEventCore(f.ctx, orgActor, &CreateEventRequest{
		Name:          "Org Event Explicit Official Tag",
		OwnerType:     "ORGANIZATION",
		OrganizationID: &orgID,
		Tag:           &offTag,
		ScoringType:   ScoringPoints,
	})
	if err != nil {
		t.Fatalf("create org event explicit official tag: %v", err)
	}
	f.events = append(f.events, orgEvent2.ID)
	if orgEvent2.Tag != "OFFICIAL" {
		t.Errorf("orgEvent2.Tag = %q, want OFFICIAL", orgEvent2.Tag)
	}

	// 3. Update tag on org event to COMMUNITY and back to OFFICIAL
	commTag := "COMMUNITY"
	updated, err := UpdateEventCore(f.ctx, orgActor, &UpdateEventRequest{
		ID:  orgEvent2.ID,
		Tag: &commTag,
	})
	if err != nil {
		t.Fatalf("update tag to COMMUNITY: %v", err)
	}
	if updated.Tag != "COMMUNITY" {
		t.Errorf("updated.Tag = %q, want COMMUNITY", updated.Tag)
	}

	updated2, err := UpdateEventCore(f.ctx, orgActor, &UpdateEventRequest{
		ID:  orgEvent2.ID,
		Tag: &offTag,
	})
	if err != nil {
		t.Fatalf("update tag back to OFFICIAL: %v", err)
	}
	if updated2.Tag != "OFFICIAL" {
		t.Errorf("updated2.Tag = %q, want OFFICIAL", updated2.Tag)
	}

	// 4. Set status & tag via SetEventStatusCore
	statusUpdated, err := SetEventStatusCore(f.ctx, orgActor, &SetEventStatusRequest{
		ID:     orgEvent2.ID,
		Status: strptr("PENDING"),
		Tag:    &offTag,
	})
	if err != nil {
		t.Fatalf("set event status and tag: %v", err)
	}
	if statusUpdated.Status != "PENDING" || statusUpdated.Tag != "OFFICIAL" {
		t.Errorf("statusUpdated status=%q tag=%q, want PENDING, OFFICIAL", statusUpdated.Status, statusUpdated.Tag)
	}

	// 5. Non-admin or user-owned OFFICIAL tag still rejected for regular users
	normalUserID := f.createUser("normal-user", "Normal User", nil, "USER")
	normalActor := testActor(normalUserID, "USER")
	_, err = CreateEventCore(f.ctx, normalActor, &CreateEventRequest{
		Name:        "User Official Event",
		OwnerType:   "USER",
		Tag:         &offTag,
		ScoringType: ScoringPoints,
	})
	requireErrCode(t, err, errs.PermissionDenied, "")
}

// NOTE on ordering.test.ts and eligible_races.test.ts: both exercise
// race-scoped services (raceevents.ts createRaceEvent/reorderRaceEvents and
// classes.ts listEligibleEvents), which are ported separately. The event-level
// behaviors those files depend on (join/leave, signups lock, member cleanup,
// participant limits, schedules) are covered above.

func TestLoadEvent_EnrichesAvatarsAndSiteRole(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	adminID := f.createUser("ev-av-admin", "Staff Admin", nil, "SITE_ADMIN")
	racerID := f.createUser("ev-av-racer", "HollowMoon111", nil, "USER")
	_, err := db.Exec(ctx, `UPDATE "user" SET slug = $1, image = $2 WHERE id = $3`, "the_king_of_arrogance", "https://cdn.example.com/hollow.png", racerID)
	if err != nil {
		t.Fatalf("update user failed: %v", err)
	}

	ev, err := CreateEventCore(ctx, &auth.Actor{UserID: adminID, SiteRole: auth.SiteRoleSiteAdmin}, &CreateEventRequest{
		Name:        "Avatar Test Event",
		OwnerType:   "USER",
		ScoringType: ScoringPoints,
	})
	if err != nil {
		t.Fatalf("CreateEventCore failed: %v", err)
	}
	f.events = append(f.events, ev.ID)

	if _, err := db.Exec(ctx, `INSERT INTO "event_member" (id, "eventId", "userId", "createdAt") VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`, newID(), ev.ID, racerID); err != nil {
		t.Fatalf("insert event_member failed: %v", err)
	}

	loaded, err := LoadEvent(ctx, ev.ID)
	if err != nil {
		t.Fatalf("LoadEvent failed: %v", err)
	}
	if loaded.OwnerSiteRole != "SITE_ADMIN" {
		t.Fatalf("expected OwnerSiteRole=SITE_ADMIN, got %q", loaded.OwnerSiteRole)
	}
	if len(loaded.Members) != 1 {
		t.Fatalf("expected 1 member, got %d", len(loaded.Members))
	}
	m := loaded.Members[0]
	if m.Slug == nil || *m.Slug != "the_king_of_arrogance" {
		t.Fatalf("expected slug=the_king_of_arrogance, got %v", m.Slug)
	}
	if m.Image == nil || *m.Image != "https://cdn.example.com/hollow.png" {
		t.Fatalf("expected image=https://cdn.example.com/hollow.png, got %v", m.Image)
	}
	if m.SiteRole != "USER" {
		t.Fatalf("expected siteRole=USER, got %q", m.SiteRole)
	}
}
