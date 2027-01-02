package eventmanager

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestMinRatingLifecycleAndEligibility(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()
	now := time.Now().UTC()
	year := now.Year()

	adminID := f.createUser("mr-admin", "Event Admin", nil, "SITE_ADMIN")
	adminActor := testActor(adminID, "SITE_ADMIN")

	unratedHighID := f.createUser("mr-unrated", "Unrated Prodigy", nil, "USER")
	ratedLowID := f.createUser("mr-low", "Rated Low", nil, "USER")
	ratedEligibleID := f.createUser("mr-high", "Rated High", nil, "USER")

	// Seed user_rating_snapshot rows:
	// - unratedHighID: 4 rated races (still Unrated despite 1850 internal rating)
	// - ratedLowID: 6 rated races, rating 1550
	// - ratedEligibleID: 5 rated races, rating 1620
	_, err := db.Exec(ctx,
		`INSERT INTO "user_rating_snapshot" ("userId", "year", "rating", "ratingDeviation", "ratingVolatility", "peakRating", "seasonRatingDelta", "ratedRaces", "isProvisional", "updatedAt")
		 VALUES
		 ($1, $4, 1850, 140, 0.06, 1850, 350, 4, true, $5),
		 ($2, $4, 1550, 95, 0.06, 1580, 50, 6, false, $5),
		 ($3, $4, 1620, 105, 0.06, 1650, 120, 5, false, $5)`,
		unratedHighID, ratedLowID, ratedEligibleID, year, now,
	)
	if err != nil {
		t.Fatalf("seed user_rating_snapshot: %v", err)
	}

	min1600 := 1600
	created, err := CreateEventCore(ctx, adminActor, &CreateEventRequest{
		Name:        "High Elo Championship",
		OwnerType:   "USER",
		ScoringType: ScoringPoints,
		MinRating:   OptInt{Set: true, Value: &min1600},
	})
	if err != nil {
		t.Fatalf("CreateEventCore with minRating: %v", err)
	}
	f.events = append(f.events, created.ID)
	if created.MinRating == nil || *created.MinRating != 1600 {
		t.Fatalf("created.MinRating = %v, want 1600", created.MinRating)
	}

	// Open event for public signup (PENDING)
	if _, err := db.Exec(ctx, `UPDATE "event" SET status = 'PENDING' WHERE id = $1`, created.ID); err != nil {
		t.Fatalf("update event status: %v", err)
	}

	// 1. Unrated user (4/5 races, internal rating 1850) must be rejected.
	if _, err := JoinEventCore(ctx, testActor(unratedHighID, "USER"), &JoinEventRequest{EventID: created.ID}); err == nil {
		t.Fatalf("expected Unrated user to be blocked from joining minRating=1600 event")
	} else if !strings.Contains(err.Error(), "Unrated") {
		t.Errorf("expected Unrated error message, got: %v", err)
	}

	// 2. Rated user below threshold (1550 < 1600) must be rejected.
	if _, err := JoinEventCore(ctx, testActor(ratedLowID, "USER"), &JoinEventRequest{EventID: created.ID}); err == nil {
		t.Fatalf("expected 1550-rated user to be blocked from joining minRating=1600 event")
	} else if !strings.Contains(err.Error(), "minimum rating of 1600") {
		t.Errorf("expected minimum rating error message, got: %v", err)
	}

	// 3. Rated user meeting threshold (1620 >= 1600, 5 rated races) must succeed.
	if _, err := JoinEventCore(ctx, testActor(ratedEligibleID, "USER"), &JoinEventRequest{EventID: created.ID}); err != nil {
		t.Fatalf("expected 1620-rated user to join successfully, got: %v", err)
	}

	// 4. Event/Site Admin manual AddEventMember override must allow Unrated user.
	if _, err := AddEventMemberCore(ctx, adminActor, &AddEventMemberRequest{EventID: created.ID, UserID: unratedHighID}); err != nil {
		t.Fatalf("expected admin AddEventMember override to succeed for unrated user, got: %v", err)
	}

	// 5. Updating minRating to null clears the restriction so ratedLowID can self-join.
	updated, err := UpdateEventCore(ctx, adminActor, &UpdateEventRequest{
		ID:        created.ID,
		MinRating: OptInt{Set: true, Value: nil},
	})
	if err != nil {
		t.Fatalf("UpdateEventCore clear minRating: %v", err)
	}
	if updated.MinRating != nil {
		t.Fatalf("expected cleared MinRating to be nil, got %d", *updated.MinRating)
	}
	if _, err := JoinEventCore(ctx, testActor(ratedLowID, "USER"), &JoinEventRequest{EventID: created.ID}); err != nil {
		t.Fatalf("expected ratedLowID to join after minRating cleared, got: %v", err)
	}
}

func TestListUserRaceRecords_MasksRatingsWhileUnrated(t *testing.T) {
	f := newFixtures(t)
	ctx := context.Background()
	now := time.Now().UTC()
	year := now.Year()

	adminID := f.createUser("rec-admin", "Admin", nil, "SITE_ADMIN")
	unratedID := f.createUser("rec-unrated", "Unrated Racer", nil, "USER")
	ratedID := f.createUser("rec-rated", "Rated Racer", nil, "USER")

	evtID := f.createEventDirect(adminID, "Calibration Cup", "CONCLUDED", nil, false)
	raceID := "race-cal-" + newID()[:8]
	_, err := db.Exec(ctx,
		`INSERT INTO "race_event" (id, "eventId", name, sequence, "distanceMeters", "trackType", location, "createdAt", "updatedAt")
		 VALUES ($1, $2, 'Race 1', 1, 1600, 'Turf', 'Tokyo', $3, $3)`,
		raceID, evtID, now,
	)
	if err != nil {
		t.Fatalf("insert race_event: %v", err)
	}

	// Insert race results with populated internal ratingBefore/After/Delta/rdAfter
	_, err = db.Exec(ctx,
		`INSERT INTO "race_result" (id, "raceEventId", "userId", position, points, "ratingBefore", "ratingAfter", "ratingDelta", "rdAfter", "createdAt", "updatedAt")
		 VALUES
		 (gen_random_uuid()::text, $1, $2, 1, 100, 1500, 1620, 120, 260, $4, $4),
		 (gen_random_uuid()::text, $1, $3, 2, 80, 1500, 1540, 40, 120, $4, $4)`,
		raceID, unratedID, ratedID, now,
	)
	if err != nil {
		t.Fatalf("insert race_result: %v", err)
	}

	_, err = db.Exec(ctx,
		`INSERT INTO "user_rating_snapshot" ("userId", "year", "rating", "ratingDeviation", "ratingVolatility", "peakRating", "seasonRatingDelta", "ratedRaces", "isProvisional", "updatedAt")
		 VALUES
		 ($1, $3, 1620, 260, 0.06, 1620, 120, 3, true, $4),
		 ($2, $3, 1540, 120, 0.06, 1540, 40, 5, true, $4)`,
		unratedID, ratedID, year, now,
	)
	if err != nil {
		t.Fatalf("insert user_rating_snapshot: %v", err)
	}

	unratedRes, err := ListUserRaceRecordsCore(ctx, &ListUserRaceRecordsParams{UserID: unratedID, Year: 0, Limit: 10})
	if err != nil {
		t.Fatalf("ListUserRaceRecordsCore(unrated): %v", err)
	}
	if len(unratedRes.Records) != 1 {
		t.Fatalf("expected 1 record for unrated user, got %d", len(unratedRes.Records))
	}
	if unratedRes.Records[0].RatingAfter != nil || unratedRes.Records[0].RatingDelta != nil {
		t.Errorf("expected rating fields to be masked (nil) for unrated user, got after=%v delta=%v",
			unratedRes.Records[0].RatingAfter, unratedRes.Records[0].RatingDelta)
	}

	ratedRes, err := ListUserRaceRecordsCore(ctx, &ListUserRaceRecordsParams{UserID: ratedID, Year: 0, Limit: 10})
	if err != nil {
		t.Fatalf("ListUserRaceRecordsCore(rated): %v", err)
	}
	if len(ratedRes.Records) != 1 {
		t.Fatalf("expected 1 record for rated user, got %d", len(ratedRes.Records))
	}
	if ratedRes.Records[0].RatingAfter == nil || *ratedRes.Records[0].RatingAfter != 1540 {
		t.Errorf("expected RatingAfter=1540 for rated user, got %v", ratedRes.Records[0].RatingAfter)
	}
	if ratedRes.Records[0].RatingDelta == nil || *ratedRes.Records[0].RatingDelta != 40 {
		t.Errorf("expected RatingDelta=40 for rated user, got %v", ratedRes.Records[0].RatingDelta)
	}
}
