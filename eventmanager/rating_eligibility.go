package eventmanager

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"encore.app/eventmanager/sqlc"
	"encore.app/scorecalc/glicko2"
	"encore.dev/beta/errs"
)

// getUserRatingState returns the user's latest career rated-race count and rating.
// If the user has no rating snapshot yet, returns (0, 0, nil).
func getUserRatingState(ctx context.Context, qq *sqlc.Queries, userID string) (rating int, ratedRaces int, err error) {
	snap, err := qq.GetUserLatestRatingSnapshot(ctx, userID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, 0, nil
	}
	if err != nil {
		return 0, 0, err
	}
	return int(snap.Rating), int(snap.RatedRaces), nil
}

// checkMinRatingEligibility enforces an event's optional minimum Glicko-2 rating.
// Unrated competitors (< CalibrationMinRaces rated races) are blocked whenever
// minRating is set, even if their hidden internal calibration rating is higher.
func checkMinRatingEligibility(ctx context.Context, qq *sqlc.Queries, minRating sql.NullInt32, userID string) error {
	if !minRating.Valid {
		return nil
	}
	required := int(minRating.Int32)
	rating, ratedRaces, err := getUserRatingState(ctx, qq, userID)
	if err != nil {
		return err
	}
	if glicko2.IsUnrated(ratedRaces) {
		return &errs.Error{
			Code: errs.FailedPrecondition,
			Message: fmt.Sprintf(
				"This event requires a minimum rating of %d. You are currently Unrated (%d/%d rated races completed).",
				required, ratedRaces, glicko2.CalibrationMinRaces,
			),
			Details: detailsMap{
				"code":          CodeUnratedNotEligible,
				"minRating":     required,
				"ratedRaces":    ratedRaces,
				"requiredRaces": glicko2.CalibrationMinRaces,
			},
		}
	}
	if rating < required {
		return &errs.Error{
			Code: errs.FailedPrecondition,
			Message: fmt.Sprintf(
				"This event requires a minimum rating of %d (your current rating is %d).",
				required, rating,
			),
			Details: detailsMap{
				"code":          CodeMinRatingNotMet,
				"minRating":     required,
				"currentRating": rating,
			},
		}
	}
	return nil
}
