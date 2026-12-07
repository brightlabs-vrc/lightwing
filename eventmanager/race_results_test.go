package eventmanager

import (
	"context"
	"testing"
	"time"

	"encore.dev/beta/errs"
)

// Ports of the race/results/datasets DB-backed legacy tests:
//
//	ts-legacy/eventmanager/granular_results.test.ts
//	ts-legacy/eventmanager/auto_deferral.test.ts
//	ts-legacy/eventmanager/datasets.test.ts
//
// (ts-legacy/eventmanager/raceevents.test.ts and results.test.ts are static
// RBAC-matrix assertions already covered by auth/permissions_test.go.)

// --- granular_results.test.ts ---

func Test_GranularResultsGating(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("gradmin", "Granular Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	p1 := f.createUser("grpart1", "Participant One", nil, "USER")
	p2 := f.createUser("grpart2", "Participant Two", nil, "USER")

	eventID := f.createEventDirect(admin, "Granular Event", "UNOFFICIAL", nil, true)

	race, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1",
		DistanceMeters: 1000, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("CreateRaceEventCore: %v", err)
	}

	for _, uid := range []string{p1, p2} {
		if _, err := AddEventMemberCore(ctx, adminActor, &AddEventMemberRequest{
			EventID: eventID, UserID: uid,
		}); err != nil {
			t.Fatalf("AddEventMemberCore(%s): %v", uid, err)
		}
	}
	if _, err := AddRaceEventMemberCore(ctx, adminActor, &RaceMemberRequest{
		EventID: eventID, RaceID: race.ID, UserID: p1,
	}); err != nil {
		t.Fatalf("AddRaceEventMemberCore: %v", err)
	}

	// Race member result assignment succeeds; points resolve via the table.
	r1, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race.ID, UserID: p1,
		Position: intptr(2), Points: intptr(10),
	})
	if err != nil {
		t.Fatalf("AssignRaceResultCore(p1): %v", err)
	}
	if r1.UserID != p1 {
		t.Errorf("userId = %q, want %q", r1.UserID, p1)
	}
	if r1.Points != 10 {
		t.Errorf("points = %d, want 10 (OP table, position 2)", r1.Points)
	}

	// Event-only member without race registration is rejected.
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race.ID, UserID: p2,
		Points: intptr(5),
	}); err == nil {
		t.Error("assign to non-race member should fail, got nil")
	}

	// Bulk replace including the unregistered user fails.
	if _, err := ReplaceRaceResultsCore(ctx, adminActor, &BulkResultsRequest{
		EventID: eventID, RaceID: race.ID,
		Results: []*RaceResultInput{{UserID: p1, Points: intptr(12)}, {UserID: p2, Points: intptr(8)}},
	}); err == nil {
		t.Error("replace including non-race member should fail, got nil")
	}

	// Merge including the unregistered user fails.
	if _, err := MergeRaceResultsCore(ctx, adminActor, &BulkResultsRequest{
		EventID: eventID, RaceID: race.ID,
		Results: []*RaceResultInput{{UserID: p2, Points: intptr(8)}},
	}); err == nil {
		t.Error("merge including non-race member should fail, got nil")
	}
}

func Test_GranularEventMembersSurfacedAndSelectableForRace(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("gradmin2", "Granular Admin 2", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	p1 := f.createUser("grpart3", "Participant Three", nil, "USER")

	eventID := f.createEventDirect(admin, "Granular Event 2", "UNOFFICIAL", nil, true)

	// Add p1 as event member
	addedEvent, err := AddEventMemberCore(ctx, adminActor, &AddEventMemberRequest{
		EventID: eventID, UserID: p1,
	})
	if err != nil {
		t.Fatalf("AddEventMemberCore: %v", err)
	}

	// Verify p1 is in EventDetail.Members immediately
	found := false
	for _, m := range addedEvent.Members {
		if m.UserID == p1 {
			found = true
			break
		}
	}
	if !found {
		t.Errorf("expected %q to be in EventDetail.Members after AddEventMemberCore on granular event", p1)
	}

	// Create a race
	race, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1",
		DistanceMeters: 1000, TrackType: "Dirt", Location: "Tokyo",
	})
	if err != nil {
		t.Fatalf("CreateRaceEventCore: %v", err)
	}

	// Add p1 to race
	addedRace, err := AddRaceEventMemberCore(ctx, adminActor, &RaceMemberRequest{
		EventID: eventID, RaceID: race.ID, UserID: p1,
	})
	if err != nil {
		t.Fatalf("AddRaceEventMemberCore: %v", err)
	}

	foundInRace := false
	for _, rm := range addedRace.Members {
		if rm.UserID == p1 {
			foundInRace = true
			break
		}
	}
	if !foundInRace {
		t.Errorf("expected %q to be in RaceEventDetail.Members after AddRaceEventMemberCore", p1)
	}
}

func Test_NonGranularFallsBackToEventMembership(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("ngadmin", "Non-Granular Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	p1 := f.createUser("ngpart1", "Participant One", nil, "USER")
	p2 := f.createUser("ngpart2", "Participant Two", nil, "USER")

	eventID := f.createEventDirect(admin, "Non-Granular Event", "UNOFFICIAL", nil, false)

	race, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1",
		DistanceMeters: 1000, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("CreateRaceEventCore: %v", err)
	}
	if _, err := AddEventMemberCore(ctx, adminActor, &AddEventMemberRequest{
		EventID: eventID, UserID: p1,
	}); err != nil {
		t.Fatalf("AddEventMemberCore: %v", err)
	}

	r1, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race.ID, UserID: p1,
		Position: intptr(2), Points: intptr(10),
	})
	if err != nil {
		t.Fatalf("AssignRaceResultCore(p1): %v", err)
	}
	if r1.UserID != p1 {
		t.Errorf("userId = %q, want %q", r1.UserID, p1)
	}

	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race.ID, UserID: p2,
		Points: intptr(5),
	}); err == nil {
		t.Error("assign to non-member should fail, got nil")
	}
}

// --- auto_deferral.test.ts ---

func Test_AutoDeferralOnOPWin(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("adadmin", "Defer Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("adungraded", "Ungraded Competitor", nil, "USER")
	u2 := f.createUser("adgraded", "Graded Competitor", strptr("G1"), "USER")

	eventID := f.createEventDirect(admin, "Auto Defer Test Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)
	f.addEventMemberDirect(eventID, u2)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP",
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 GIII",
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	// Ungraded user wins the OP race.
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign win: %v", err)
	}

	r2, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2: %v", err)
	}
	u1r2 := findResult(r2.Results, u1)
	if u1r2 == nil {
		t.Fatalf("expected auto-created DEFERRED row for u1 in race2")
	}
	if u1r2.ResultStatus == nil || *u1r2.ResultStatus != "DEFERRED" {
		t.Errorf("race2 status = %v, want DEFERRED", u1r2.ResultStatus)
	}
	if u1r2.Points != 0 {
		t.Errorf("race2 points = %d, want 0", u1r2.Points)
	}

	// Graded user winning the same race does not disturb u1's deferral.
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u2,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign u2 win: %v", err)
	}

	// Removing u1's win reverts the deferral to null.
	if _, err := DeleteRaceResultCore(ctx, adminActor, &DeleteRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
	}); err != nil {
		t.Fatalf("delete win: %v", err)
	}
	r2after, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2 after: %v", err)
	}
	u1after := findResult(r2after.Results, u1)
	if u1after == nil {
		t.Fatalf("expected u1 row to persist in race2 after revert")
	}
	if u1after.ResultStatus != nil {
		t.Errorf("race2 status after revert = %q, want null", *u1after.ResultStatus)
	}
}

func Test_StandardScoringNoDeferralIfAllRacesAreOP(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("allopadmin", "All OP Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("allopuser", "Ungraded Competitor", nil, "USER")

	eventID := f.createEventDirect(admin, "All OP Standard Scoring Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP", Sequence: intptr(1),
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 OP", Sequence: intptr(2),
		DistanceMeters: 1400, TrackType: "Dirt", Location: "Hanshin", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	// Ungraded competitor wins Race 1 (OP)
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign win race1: %v", err)
	}

	// In an all-OP event under standard scoring, Race 2 must NOT be auto-deferred!
	r2, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2: %v", err)
	}
	u1r2 := findResult(r2.Results, u1)
	if u1r2 != nil && u1r2.ResultStatus != nil && *u1r2.ResultStatus == "DEFERRED" {
		t.Fatalf("race2 should NOT be auto-deferred when all races in the event are OP under standard scoring")
	}

	// Now add a non-OP race (GIII)
	race3, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 3 GIII", Sequence: intptr(3),
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race3: %v", err)
	}

	// Re-applying or recording a result should now cause auto-deferral because the event is not all-OP
	if err := ApplyAutoDeferralsForEvent(ctx, eventID, nil); err != nil {
		t.Fatalf("ApplyAutoDeferralsForEvent: %v", err)
	}

	r2After, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2 after adding GIII: %v", err)
	}
	u1r2After := findResult(r2After.Results, u1)
	if u1r2After == nil || u1r2After.ResultStatus == nil || *u1r2After.ResultStatus != "DEFERRED" {
		t.Errorf("race2 status = %v, want DEFERRED once non-OP race is part of event", u1r2After)
	}

	r3After, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race3.ID})
	if err != nil {
		t.Fatalf("list race3: %v", err)
	}
	u1r3After := findResult(r3After.Results, u1)
	if u1r3After == nil || u1r3After.ResultStatus == nil || *u1r3After.ResultStatus != "DEFERRED" {
		t.Errorf("race3 status = %v, want DEFERRED once non-OP race is part of event", u1r3After)
	}
}

func Test_StandardScoringOverrideAutoDeferral(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("overrideadmin", "Override Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("overrideuser", "Ungraded Competitor", nil, "USER")

	eventID := f.createEventDirect(admin, "Standard Scoring Override Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP", Sequence: intptr(1),
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 GIII", Sequence: intptr(2),
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	// Disable auto-deferral via custom tables override while in STANDARD mode
	overrideConfig := `{"autoDeferEnabled":false,` +
		`"OP":{"1":12,"2":10,"3":8,"4":7,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GIII":{"1":15,"2":12,"3":10,"4":8,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GII":{"1":19,"2":15,"3":12,"4":9,"5":8,"6":6,"7":5,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GI":{"1":25,"2":18,"3":15,"4":12,"5":10,"6":8,"7":6,"8":4,"9":2,"10":1,"autoDefer":false}}`

	_, err = UpdateEventCore(ctx, adminActor, &UpdateEventRequest{
		ID:                  eventID,
		CustomScoringTables: []byte(overrideConfig),
	})
	if err != nil {
		t.Fatalf("UpdateEventCore: %v", err)
	}

	// Ungraded competitor wins Race 1 (OP)
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign win race1: %v", err)
	}

	// Race 2 should NOT be deferred because autoDeferEnabled is false
	r2, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2: %v", err)
	}
	u1r2 := findResult(r2.Results, u1)
	if u1r2 != nil && u1r2.ResultStatus != nil && *u1r2.ResultStatus == "DEFERRED" {
		t.Fatalf("race2 should NOT be auto-deferred when auto-deferral is overridden in standard scoring")
	}
}

func Test_AutoDeferralCustomTables(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("cdadmin", "Custom Defer Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("cdungraded", "Ungraded Custom", nil, "USER")

	eventID := f.createEventDirect(admin, "Custom Auto Defer Event", "UNOFFICIAL", nil, false)
	customTables := `{"autoDeferEnabled":true,` +
		`"OP":{"1":12,"2":10,"3":8,"4":7,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GIII":{"1":15,"2":12,"3":10,"4":8,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":true},` +
		`"GII":{"1":19,"2":15,"3":12,"4":9,"5":8,"6":6,"7":5,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GI":{"1":25,"2":18,"3":15,"4":12,"5":10,"6":8,"7":6,"8":4,"9":2,"10":1,"autoDefer":false}}`
	if _, err := db.Exec(ctx,
		`UPDATE "event" SET "scoringRulesMode"='CUSTOM', "customScoringTables"=$1 WHERE id=$2`,
		[]byte(customTables), eventID); err != nil {
		t.Fatalf("set custom tables: %v", err)
	}
	f.addEventMemberDirect(eventID, u1)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 GIII",
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 OP",
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	// OP win on Race 2 must NOT defer (custom OP autoDefer=false).
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u1,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign OP win: %v", err)
	}
	r1, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race1.ID})
	if err != nil {
		t.Fatalf("list race1: %v", err)
	}
	if findResult(r1.Results, u1) != nil {
		t.Error("OP win should not create a race1 row under custom tables")
	}

	// GIII win on Race 1 MUST defer race2 (custom GIII autoDefer=true, seq 1 < seq 2).
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign GIII win: %v", err)
	}
	r2, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2: %v", err)
	}
	u1r2 := findResult(r2.Results, u1)
	if u1r2 == nil || u1r2.ResultStatus == nil || *u1r2.ResultStatus != "DEFERRED" {
		t.Errorf("race2 status = %v, want DEFERRED", u1r2)
	}
}

func Test_AutoDeferralRespectsSequenceOrdering(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("seqadmin", "Seq Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("sequngraded", "Ungraded Competitor", nil, "USER")

	eventID := f.createEventDirect(admin, "Sequence Auto Defer Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP", Sequence: intptr(1),
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 OP", Sequence: intptr(2),
		DistanceMeters: 1400, TrackType: "Turf", Location: "Hanshin", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}
	race3, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 3 GIII", Sequence: intptr(3),
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race3: %v", err)
	}

	// User finished 2nd in Race 1
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
		Position: intptr(2),
	}); err != nil {
		t.Fatalf("assign race1 pos 2: %v", err)
	}

	// User wins Race 2 (OP grade win)
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u1,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign race2 win: %v", err)
	}

	// Race 1 (sequence 1) result must remain intact (Position 2, points 10) and NOT be converted to DEFERRED!
	r1, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race1.ID})
	if err != nil {
		t.Fatalf("list race1: %v", err)
	}
	u1r1 := findResult(r1.Results, u1)
	if u1r1 == nil {
		t.Fatalf("expected result in race1")
	}
	if u1r1.ResultStatus != nil && *u1r1.ResultStatus == "DEFERRED" {
		t.Errorf("race1 (earlier sequence) status = DEFERRED, expected prior result intact")
	}
	if u1r1.Position == nil || *u1r1.Position != 2 {
		t.Errorf("race1 position = %v, want 2", u1r1.Position)
	}
	if u1r1.Points != 10 {
		t.Errorf("race1 points = %d, want 10", u1r1.Points)
	}

	// Race 3 (sequence 3, strictly after Race 2 win) MUST be auto-deferred!
	r3, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race3.ID})
	if err != nil {
		t.Fatalf("list race3: %v", err)
	}
	u1r3 := findResult(r3.Results, u1)
	if u1r3 == nil || u1r3.ResultStatus == nil || *u1r3.ResultStatus != "DEFERRED" {
		t.Errorf("race3 status = %v, want DEFERRED", u1r3)
	}
}

func Test_ManualDeferredStatus(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("mdadmin", "Manual Defer Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("mdcomp", "Manual Defer Competitor", nil, "USER")

	eventID := f.createEventDirect(admin, "Manual Defer Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)

	race, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race GIII",
		DistanceMeters: 1600, TrackType: "Turf", Location: "Kyoto", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race: %v", err)
	}
	res, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race.ID, UserID: u1,
		Position: intptr(5), ResultStatus: strptr("DEFERRED"),
	})
	if err != nil {
		t.Fatalf("assign DEFERRED: %v", err)
	}
	if res.ResultStatus == nil || *res.ResultStatus != "DEFERRED" {
		t.Errorf("status = %v, want DEFERRED", res.ResultStatus)
	}
	if res.Points != 0 {
		t.Errorf("points = %d, want 0", res.Points)
	}
	fetched, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race.ID})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	u1res := findResult(fetched.Results, u1)
	if u1res == nil || u1res.ResultStatus == nil || *u1res.ResultStatus != "DEFERRED" || u1res.Points != 0 {
		t.Errorf("persisted row = %+v, want DEFERRED/0", u1res)
	}
}

func Test_ManualDeferredPreservedWhenAutoDeferDisabled(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("mdoffadmin", "Manual Defer Off Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("mdoffcomp1", "Manual Defer Off Comp 1", nil, "USER")
	u2 := f.createUser("mdoffcomp2", "Manual Defer Off Comp 2", nil, "USER")

	eventID := f.createEventDirect(admin, "Manual Defer Off Event", "UNOFFICIAL", nil, false)
	if _, err := db.Exec(ctx,
		`UPDATE "event" SET "scoringRulesMode" = 'CUSTOM', "customScoringTables" = '{"autoDeferEnabled":false}'::jsonb WHERE id = $1`,
		eventID); err != nil {
		t.Fatalf("set customScoringTables: %v", err)
	}
	f.addEventMemberDirect(eventID, u1)
	f.addEventMemberDirect(eventID, u2)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP",
		DistanceMeters: 1600, TrackType: "Turf", Location: "Tokyo", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 GIII",
		DistanceMeters: 1600, TrackType: "Turf", Location: "Kyoto", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	// Manually assign DEFERRED to u1 in Race 1
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1,
		Position: intptr(2), ResultStatus: strptr("DEFERRED"),
	}); err != nil {
		t.Fatalf("assign DEFERRED on race1: %v", err)
	}

	// Assign a normal result on Race 2; ApplyAutoDeferralsForEvent must NOT clear Race 1's manual DEFERRED
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u2,
		Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign result on race2: %v", err)
	}

	fetched, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race1.ID})
	if err != nil {
		t.Fatalf("list race1: %v", err)
	}
	u1res := findResult(fetched.Results, u1)
	if u1res == nil || u1res.ResultStatus == nil || *u1res.ResultStatus != "DEFERRED" || u1res.Points != 0 {
		t.Errorf("race1 row after race2 update = %+v, want DEFERRED/0", u1res)
	}
}

func Test_SwitchStandardToCustomDisablesAutoDeferralAndUndefers(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("swstdadmin", "Switch Std Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("swstdu1", "Ungraded Winner", nil, "USER")
	u2 := f.createUser("swstdu2", "Manual Deferred User", nil, "USER")

	eventID := f.createEventDirect(admin, "Switch Std to Custom Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)
	f.addEventMemberDirect(eventID, u2)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP", Sequence: intptr(1),
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 GIII", Sequence: intptr(2),
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	// Pre-populate Race 2 result for u1
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u1, Position: intptr(2),
	}); err != nil {
		t.Fatalf("assign race2 u1: %v", err)
	}

	// u1 wins Race 1 (OP) under STANDARD rules -> auto-defers u1 in Race 2
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1, Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign race1 u1 win: %v", err)
	}

	// Manually defer u2 in Race 2
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u2, Position: intptr(3), ResultStatus: strptr("DEFERRED"),
	}); err != nil {
		t.Fatalf("assign race2 u2 manual deferred: %v", err)
	}

	r2Before, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2 before: %v", err)
	}
	u1Before := findResult(r2Before.Results, u1)
	if u1Before == nil || u1Before.ResultStatus == nil || *u1Before.ResultStatus != "DEFERRED" {
		t.Fatalf("expected u1 auto-deferred in race2 before switch, got %+v", u1Before)
	}

	// Switch to CUSTOM ruleset with autoDeferEnabled: false
	customOff := `{"autoDeferEnabled":false,` +
		`"OP":{"1":12,"2":10,"3":8,"4":7,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GIII":{"1":15,"2":12,"3":10,"4":8,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GII":{"1":19,"2":15,"3":12,"4":9,"5":8,"6":6,"7":5,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GI":{"1":25,"2":18,"3":15,"4":12,"5":10,"6":8,"7":6,"8":4,"9":2,"10":1,"autoDefer":false}}`
	customMode := "CUSTOM"
	if _, err := UpdateEventCore(ctx, adminActor, &UpdateEventRequest{
		ID:                  eventID,
		ScoringRulesMode:    &customMode,
		CustomScoringTables: []byte(customOff),
	}); err != nil {
		t.Fatalf("UpdateEventCore to CUSTOM off: %v", err)
	}

	// u1's auto-deferred row in Race 2 must now be undeferred and points restored!
	r2After, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2 after: %v", err)
	}
	u1After := findResult(r2After.Results, u1)
	if u1After == nil || u1After.ResultStatus != nil {
		t.Fatalf("expected u1 undeferred in race2 after switch, got %+v", u1After)
	}
	if u1After.Points != 12 {
		t.Errorf("expected u1 restored points = 12 (GIII pos 2), got %d", u1After.Points)
	}

	// u2's manual DEFERRED row must still be preserved, and can be manually cleared with ClearStatus: true
	u2After := findResult(r2After.Results, u2)
	if u2After == nil || u2After.ResultStatus == nil || *u2After.ResultStatus != "DEFERRED" {
		t.Fatalf("expected u2 manual DEFERRED preserved, got %+v", u2After)
	}
	cleared, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u2, Position: intptr(3), ClearStatus: true,
	})
	if err != nil {
		t.Fatalf("manual ClearStatus on u2: %v", err)
	}
	if cleared.ResultStatus != nil {
		t.Fatalf("expected u2 ResultStatus nil after ClearStatus, got %v", *cleared.ResultStatus)
	}
	if cleared.Points != 10 {
		t.Errorf("expected u2 points = 10 (GIII pos 3) after ClearStatus, got %d", cleared.Points)
	}
}

func Test_SwitchStandardToCustomPerGradeOffUndefers(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("swpgadmin", "Switch PerGrade Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("swpgu1", "Ungraded Winner PG", nil, "USER")

	eventID := f.createEventDirect(admin, "Switch PerGrade Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP", Sequence: intptr(1),
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 GIII", Sequence: intptr(2),
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u1, Position: intptr(2),
	}); err != nil {
		t.Fatalf("assign race2: %v", err)
	}
	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1, Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign race1 win: %v", err)
	}

	// Switch to CUSTOM with autoDeferEnabled: true, but OP.autoDefer: false
	customOPOff := `{"autoDeferEnabled":true,` +
		`"OP":{"1":12,"2":10,"3":8,"4":7,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GIII":{"1":15,"2":12,"3":10,"4":8,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GII":{"1":19,"2":15,"3":12,"4":9,"5":8,"6":6,"7":5,"8":3,"9":2,"10":1,"autoDefer":false},` +
		`"GI":{"1":25,"2":18,"3":15,"4":12,"5":10,"6":8,"7":6,"8":4,"9":2,"10":1,"autoDefer":false}}`
	customMode := "CUSTOM"
	if _, err := UpdateEventCore(ctx, adminActor, &UpdateEventRequest{
		ID:                  eventID,
		ScoringRulesMode:    &customMode,
		CustomScoringTables: []byte(customOPOff),
	}); err != nil {
		t.Fatalf("UpdateEventCore: %v", err)
	}

	r2After, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2: %v", err)
	}
	u1After := findResult(r2After.Results, u1)
	if u1After == nil || u1After.ResultStatus != nil || u1After.Points != 12 {
		t.Fatalf("expected u1 undeferred with 12 pts, got %+v", u1After)
	}
}

func Test_StandardModeToggleAutoDeferralOffAndPreservesManual(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("stdtogadmin", "Std Toggle Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("stdtogu1", "Ungraded Std Toggle", nil, "USER")

	eventID := f.createEventDirect(admin, "Standard Toggle AutoDefer Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)

	race1, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 OP", Sequence: intptr(1),
		DistanceMeters: 1200, TrackType: "Turf", Location: "Kyoto", Grade: strptr("OP"),
	})
	if err != nil {
		t.Fatalf("create race1: %v", err)
	}
	race2, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 2 GIII", Sequence: intptr(2),
		DistanceMeters: 1600, TrackType: "Dirt", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race2: %v", err)
	}

	if _, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race1.ID, UserID: u1, Position: intptr(1),
	}); err != nil {
		t.Fatalf("assign race1 win: %v", err)
	}

	r2Before, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2 before: %v", err)
	}
	if u1b := findResult(r2Before.Results, u1); u1b == nil || u1b.ResultStatus == nil || *u1b.ResultStatus != "DEFERRED" {
		t.Fatalf("expected u1 auto-deferred in race2, got %+v", u1b)
	}

	// Stay in STANDARD mode, send scoringRulesMode="STANDARD" + autoDeferEnabled=false (exactly as UI does)
	stdMode := "STANDARD"
	if _, err := UpdateEventCore(ctx, adminActor, &UpdateEventRequest{
		ID:                  eventID,
		ScoringRulesMode:    &stdMode,
		CustomScoringTables: []byte(`{"autoDeferEnabled":false}`),
	}); err != nil {
		t.Fatalf("UpdateEventCore disable autoDefer in STANDARD: %v", err)
	}

	r2After, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race2.ID})
	if err != nil {
		t.Fatalf("list race2 after: %v", err)
	}
	if u1a := findResult(r2After.Results, u1); u1a != nil && u1a.ResultStatus != nil {
		t.Fatalf("expected u1 undeferred in race2 after disabling autoDefer in STANDARD mode, got %+v", u1a)
	}

	// Assigning a result in Race 2 should now score normally with standard GIII points (pos 1 = 15)
	res2, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race2.ID, UserID: u1, Position: intptr(1), ClearStatus: true,
	})
	if err != nil {
		t.Fatalf("assign race2 pos 1: %v", err)
	}
	if res2.ResultStatus != nil || res2.Points != 15 {
		t.Fatalf("expected race2 normal result with 15 pts, got %+v", res2)
	}
}

func Test_ModifyAndClearAllPenaltyTypes(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("penmodadmin", "Penalty Mod Admin", nil, "SITE_ADMIN")
	adminActor := testActor(admin, "SITE_ADMIN")
	u1 := f.createUser("penmodu1", "Penalty Racer 1", nil, "USER")
	u2 := f.createUser("penmodu2", "Penalty Racer 2", nil, "USER")

	eventID := f.createEventDirect(admin, "Penalty Modification Event", "UNOFFICIAL", nil, false)
	f.addEventMemberDirect(eventID, u1)
	f.addEventMemberDirect(eventID, u2)

	race, err := CreateRaceEventCore(ctx, adminActor, &CreateRaceEventRequest{
		EventID: eventID, Name: "Race 1 GIII", Sequence: intptr(1),
		DistanceMeters: 1600, TrackType: "Turf", Location: "Tokyo", Grade: strptr("GIII"),
	})
	if err != nil {
		t.Fatalf("create race: %v", err)
	}

	// Assign normal finishes: u1 = 1st (15 pts), u2 = 2nd (12 pts)
	if _, err := MergeRaceResultsCore(ctx, adminActor, &BulkResultsRequest{
		EventID: eventID, RaceID: race.ID,
		Results: []*RaceResultInput{
			{UserID: u1, Position: intptr(1)},
			{UserID: u2, Position: intptr(2)},
		},
	}); err != nil {
		t.Fatalf("initial merge: %v", err)
	}

	// Transition u1 through every penalty type via AssignRaceResultCore
	for _, status := range []string{"DSQ", "DNF", "DNS", "PEN (POS-1)", "PEN (PTS-4)"} {
		updated, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
			EventID: eventID, RaceID: race.ID, UserID: u1,
			Position: intptr(1), ResultStatus: strptr(status),
		})
		if err != nil {
			t.Fatalf("assign status %s: %v", status, err)
		}
		if updated.ResultStatus == nil || *updated.ResultStatus != status {
			t.Fatalf("after assign %s: ResultStatus = %v, want %s", status, updated.ResultStatus, status)
		}
		// When u1 is DSQ, u2 must be promoted to 1st-place points (15)
		if status == "DSQ" {
			rows, err := ListRaceResultsCore(ctx, &RaceResultsQuery{EventID: eventID, RaceID: race.ID})
			if err != nil {
				t.Fatalf("list after DSQ: %v", err)
			}
			u2row := findResult(rows.Results, u2)
			if u2row == nil || u2row.Points != 15 {
				t.Fatalf("expected u2 promoted to 15 pts on u1 DSQ, got %+v", u2row)
			}
		}
	}

	// Clear penalty via ClearStatus: true
	cleared, err := AssignRaceResultCore(ctx, adminActor, &AssignRaceResultRequest{
		EventID: eventID, RaceID: race.ID, UserID: u1,
		Position: intptr(1), ClearStatus: true,
	})
	if err != nil {
		t.Fatalf("clear status: %v", err)
	}
	if cleared.ResultStatus != nil || cleared.Points != 15 {
		t.Fatalf("expected cleared status nil and 15 pts, got %+v", cleared)
	}

	// Set DSQ via MergeRaceResultsCore then clear via empty string ResultStatus: ""
	if _, err := MergeRaceResultsCore(ctx, adminActor, &BulkResultsRequest{
		EventID: eventID, RaceID: race.ID,
		Results: []*RaceResultInput{
			{UserID: u1, Position: intptr(1), ResultStatus: strptr("DSQ")},
		},
	}); err != nil {
		t.Fatalf("merge DSQ: %v", err)
	}
	mergedClear, err := MergeRaceResultsCore(ctx, adminActor, &BulkResultsRequest{
		EventID: eventID, RaceID: race.ID,
		Results: []*RaceResultInput{
			{UserID: u1, Position: intptr(1), ResultStatus: strptr("")},
		},
	})
	if err != nil {
		t.Fatalf("merge empty status: %v", err)
	}
	u1After := findResult(mergedClear.Results, u1)
	if u1After == nil || u1After.ResultStatus != nil || u1After.Points != 15 {
		t.Fatalf("expected u1 cleared to nil status and 15 pts via empty string, got %+v", u1After)
	}
}

// --- datasets.test.ts ---

func Test_DatasetCreateListUpdate(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	owner := f.createUser("dsowner", "Dataset Owner", nil, "SITE_ADMIN")
	ownerActor := testActor(owner, "SITE_ADMIN")
	eventID := f.createEventDirect(owner, "Main Championship", "UNOFFICIAL", nil, false)

	created, err := CreateDatasetCore(ctx, ownerActor, &CreateDatasetRequest{
		EventID: eventID,
		Source:  "results_test.csv", Rows: 150, Status: strptr("PENDING"),
	})
	if err != nil {
		t.Fatalf("CreateDatasetCore: %v", err)
	}
	if created.EventID != eventID || created.Source != "results_test.csv" ||
		created.Rows != 150 || created.Status != "PENDING" {
		t.Errorf("dataset = %+v, want matching fields", created)
	}

	listed, err := ListDatasetsCore(ctx, &DatasetsQuery{EventID: eventID})
	if err != nil {
		t.Fatalf("ListDatasetsCore: %v", err)
	}
	if len(listed.Datasets) != 1 || listed.Datasets[0].ID != created.ID {
		t.Errorf("list = %+v, want the created dataset", listed.Datasets)
	}

	updated, err := UpdateDatasetStatusCore(ctx, ownerActor, &UpdateDatasetStatusRequest{
		EventID: eventID, DatasetID: created.ID, Status: "DONE",
	})
	if err != nil {
		t.Fatalf("UpdateDatasetStatusCore: %v", err)
	}
	if updated.Status != "DONE" || updated.ImportedAt == nil {
		t.Errorf("updated = %+v, want DONE with importedAt", updated)
	}
	listed2, err := ListDatasetsCore(ctx, &DatasetsQuery{EventID: eventID})
	if err != nil {
		t.Fatalf("re-list: %v", err)
	}
	if listed2.Datasets[0].Status != "DONE" {
		t.Errorf("re-list status = %q, want DONE", listed2.Datasets[0].Status)
	}
}

func Test_DatasetCreateRejectsMissingEvent(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	user := f.createUser("dsuser", "Regular User", nil, "USER")
	userActor := testActor(user, "USER")

	_, err := CreateDatasetCore(ctx, userActor, &CreateDatasetRequest{
		EventID: "non-existent-event",
		Source:  "test.csv", Rows: 10,
	})
	if errs.Code(err) != errs.NotFound {
		t.Errorf("code = %v, want not_found (err: %v)", errs.Code(err), err)
	}
}

// addEventMemberDirect inserts an event membership row without the API.
func (f *fixtures) addEventMemberDirect(eventID, userID string) {
	f.tb.Helper()
	if _, err := db.Exec(f.ctx,
		`INSERT INTO "event_member" (id, "eventId", "userId") VALUES ($1,$2,$3)`,
		"eventmember-"+newID()[:8], eventID, userID); err != nil {
		f.tb.Fatalf("insert event member: %v", err)
	}
}

func findResult(results []*RaceResultView, userID string) *RaceResultView {
	for _, r := range results {
		if r.UserID == userID {
			return r
		}
	}
	return nil
}

func Test_BenchmarkApplyAutoDeferralsForEvent(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()

	admin := f.createUser("bmadmin", "Benchmark Admin", nil, "SITE_ADMIN")

	numUsers := 50
	numRaces := 10

	users := make([]string, numUsers)
	for i := 0; i < numUsers; i++ {
		users[i] = f.createUser("bmuser", "Benchmark User", nil, "USER")
	}

	eventID := f.createEventDirect(admin, "Benchmark Event", "UNOFFICIAL", nil, false)
	for _, u := range users {
		f.addEventMemberDirect(eventID, u)
	}

	raceIDs := make([]string, numRaces)
	now := time.Now().UTC()
	for i := 0; i < numRaces; i++ {
		rid := "race-" + newID()[:8]
		if _, err := db.Exec(ctx,
			`INSERT INTO "race_event" (id, "eventId", name, sequence, "distanceMeters", "trackType", location, grade, "createdAt", "updatedAt")
			 VALUES ($1, $2, $3, $4, 1200, 'Turf', 'Kyoto', 'OP', $5, $5)`,
			rid, eventID, "Race OP", i+1, now); err != nil {
			t.Fatalf("insert race %d: %v", i, err)
		}
		raceIDs[i] = rid
	}

	// Make each user win race 1 (sequence 1)
	for _, u := range users {
		resID := "raceresult-" + newID()[:8]
		if _, err := db.Exec(ctx,
			`INSERT INTO "race_result" (id, "raceEventId", "userId", position, points, "createdAt", "updatedAt")
			 VALUES ($1, $2, $3, 1, 12, $4, $4)`,
			resID, raceIDs[0], u, now); err != nil {
			t.Fatalf("assign win: %v", err)
		}
	}

	iterations := 20
	var totalDuration time.Duration

	for i := 0; i < iterations; i++ {
		_, _ = db.Exec(ctx, `DELETE FROM "race_result" WHERE "resultStatus" = 'DEFERRED' AND "raceEventId" IN (SELECT id FROM "race_event" WHERE "eventId" = $1)`, eventID)

		start := time.Now()
		if err := ApplyAutoDeferralsForEvent(ctx, eventID, nil); err != nil {
			t.Fatalf("ApplyAutoDeferralsForEvent: %v", err)
		}
		totalDuration += time.Since(start)
	}

	avgMs := float64(totalDuration.Milliseconds()) / float64(iterations)
	t.Logf("BENCHMARK_RESULT: %d iterations, total time: %v, average per call: %.2f ms", iterations, totalDuration, avgMs)
}
