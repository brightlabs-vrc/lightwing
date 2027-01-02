package eventmanager

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"encore.app/auth"
	"encore.app/eventmanager/sqlc"
	"encore.app/scorecalc"
	"encore.app/scorecalc/glicko2"
	"encore.app/shared"
	encoreauth "encore.dev/beta/auth"
	"encore.dev/beta/errs"
	"encore.dev/storage/cache"
)

type userRaceRecordsCacheKey struct {
	Key string
}

var userRaceRecordsCache = cache.NewStructKeyspace[userRaceRecordsCacheKey, ListUserRaceRecordsResponse](shared.Cache, cache.KeyspaceConfig{
	KeyPattern:    "user_records/:Key",
	DefaultExpiry: cache.ExpireIn(5 * time.Minute),
})

// Per-race results. Event admins assign points to participants on a specific
// race event; the event-level aggregate is recomputed by scorecalc.
//
// Mirrors ts-legacy/eventmanager/results.ts.

// RaceResultView is the API view of one participant's result on a race.
type RaceResultView struct {
	ID           string  `json:"id"`
	RaceEventID  string  `json:"raceEventId"`
	UserID       string  `json:"userId"`
	Position     *int    `json:"position"`
	Points       int     `json:"points"`
	GateNumber   *int    `json:"gateNumber"`
	FinishTime   *string `json:"finishTime"`
	Margin       *string `json:"margin"`
	PassingOrder *string `json:"passingOrder"`
	Final3F      *string `json:"final3F"`
	ResultStatus *string `json:"resultStatus"`
	CreatedAt    string  `json:"createdAt"`
	UpdatedAt    string  `json:"updatedAt"`
}

type raceResultRow struct {
	ID           string
	RaceEventID  string
	UserID       string
	Position     sql.NullInt64
	Points       int
	GateNumber   sql.NullInt64
	FinishTime   sql.NullString
	Margin       sql.NullString
	PassingOrder sql.NullString
	Final3F      sql.NullString
	ResultStatus sql.NullString
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

const raceResultColumns = `id, "raceEventId", "userId", position, points, "gateNumber", "finishTime", margin, "passingOrder", "final3F", "resultStatus", "createdAt", "updatedAt"`

func toRaceResultView(r *raceResultRow) *RaceResultView {
	return &RaceResultView{
		ID:           r.ID,
		RaceEventID:  r.RaceEventID,
		UserID:       r.UserID,
		Position:     nullInt(r.Position),
		Points:       r.Points,
		GateNumber:   nullInt(r.GateNumber),
		FinishTime:   nullString(r.FinishTime),
		Margin:       nullString(r.Margin),
		PassingOrder: nullString(r.PassingOrder),
		Final3F:      nullString(r.Final3F),
		ResultStatus: nullString(r.ResultStatus),
		CreatedAt:    isoTime(r.CreatedAt),
		UpdatedAt:    isoTime(r.UpdatedAt),
	}
}

// RequireRace asserts the race exists and belongs to the given event.
func RequireRace(ctx context.Context, eventID, raceID string) (*raceEventRow, error) {
	return requireRaceEvent(ctx, eventID, raceID)
}

// RequireMembershipForResult asserts the user exists and is registered based
// on the event's granularParticipation and isTeamEvent settings.
func RequireMembershipForResult(ctx context.Context, eventID, raceID, userID string) error {
	exists, err := q().UserExists(ctx, userID)
	if err != nil {
		return err
	}
	if !exists {
		return &errs.Error{Code: errs.NotFound, Message: "user not found"}
	}
	e, err := requireEventRow(ctx, eventID)
	if err != nil {
		return err
	}
	if e.GranularParticipation {
		registered, err := q().RaceMemberExists(ctx, sqlc.RaceMemberExistsParams{
			RaceEventId: raceID,
			UserId:      userID,
		})
		if err != nil {
			return err
		}
		if !registered {
			return &errs.Error{Code: errs.FailedPrecondition, Message: "user is not registered for this race"}
		}
		return nil
	}
	if e.IsTeamEvent {
		teamRole, err := q().GetEventMemberTeamRole(ctx, sqlc.GetEventMemberTeamRoleParams{
			EventId: eventID,
			UserId:  userID,
		})
		if errors.Is(err, sql.ErrNoRows) {
			return &errs.Error{Code: errs.FailedPrecondition, Message: "user is not a member of this event"}
		}
		if err != nil {
			return err
		}
		if !teamRole.RosterRole.Valid || teamRole.RosterRole.String != RosterRolePrimary {
			// Allow editing/re-saving an already-recorded result or explicit race lineup entry
			// (e.g., if a racer was substituted to BACKUP after racing an earlier heat).
			inRace, err := q().RaceMemberExists(ctx, sqlc.RaceMemberExistsParams{
				RaceEventId: raceID,
				UserId:      userID,
			})
			if err != nil {
				return err
			}
			hasResult, err := q().RaceResultExistsForUser(ctx, sqlc.RaceResultExistsForUserParams{
				RaceEventId: raceID,
				UserId:      userID,
			})
			if err != nil {
				return err
			}
			if !inRace && !hasResult {
				return &errs.Error{
					Code:    errs.FailedPrecondition,
					Message: "only PRIMARY roster members can have race results recorded; substitute them into the primary roster first",
				}
			}
		}
		return nil
	}
	member, err := q().EventMemberExists(ctx, sqlc.EventMemberExistsParams{
		EventId: eventID,
		UserId:  userID,
	})
	if err != nil {
		return err
	}
	if !member {
		return &errs.Error{Code: errs.FailedPrecondition, Message: "user is not a member of this event"}
	}
	return nil
}

// newRaceResultRow maps sqlc result columns onto the local raceResultRow.
func newRaceResultRow(id, raceEventID, userID string, position sql.NullInt32, points int32, gateNumber sql.NullInt16, finishTime, margin, passingOrder, final3F, resultStatus sql.NullString, createdAt, updatedAt time.Time) *raceResultRow {
	return &raceResultRow{
		ID: id, RaceEventID: raceEventID, UserID: userID,
		Position:   sql.NullInt64{Int64: int64(position.Int32), Valid: position.Valid},
		Points:     int(points),
		GateNumber: sql.NullInt64{Int64: int64(gateNumber.Int16), Valid: gateNumber.Valid},
		FinishTime: finishTime, Margin: margin, PassingOrder: passingOrder,
		Final3F: final3F, ResultStatus: resultStatus,
		CreatedAt: createdAt, UpdatedAt: updatedAt,
	}
}

// ListResultsCore loads the full ordered result list for a race.
func ListResultsCore(ctx context.Context, raceID string) ([]*RaceResultView, error) {
	rows, err := q().ListRaceResults(ctx, raceID)
	if err != nil {
		return nil, err
	}
	out := []*RaceResultView{}
	for _, r := range rows {
		out = append(out, toRaceResultView(newRaceResultRow(
			r.ID, r.RaceEventId, r.UserId, r.Position, r.Points, r.GateNumber,
			r.FinishTime, r.Margin, r.PassingOrder, r.Final3F, r.ResultStatus,
			r.CreatedAt, r.UpdatedAt)))
	}
	return out, nil
}

// RaceResultInput mirrors the TS RaceResultInput: nil means omitted (leave
// unchanged on update), while non-nil values (including explicit zero/empty)
// overwrite. Explicit-null clearing is exposed via Clear* flags.
type RaceResultInput struct {
	UserID        string  `json:"userId"`
	Position      *int    `json:"position,omitempty"`
	Points        *int    `json:"points,omitempty"`
	GateNumber    *int    `json:"gateNumber,omitempty"`
	FinishTime    *string `json:"finishTime,omitempty"`
	Margin        *string `json:"margin,omitempty"`
	PassingOrder  *string `json:"passingOrder,omitempty"`
	Final3F       *string `json:"final3F,omitempty"`
	ResultStatus  *string `json:"resultStatus,omitempty"`
	ClearPosition bool    `json:"clearPosition,omitempty"`
	ClearStatus   bool    `json:"clearStatus,omitempty"`
}

// eventScoringRules loads an event's scoring mode + custom tables.
func eventScoringRules(ctx context.Context, eventID string) (scoringType int, mode string, custom any, err error) {
	rules, err := q().GetEventScoringRules(ctx, eventID)
	if err != nil {
		return 0, "", nil, err
	}
	if rules.ScoringRulesMode.Valid {
		mode = rules.ScoringRulesMode.String
	}
	if rules.CustomScoringTables.Valid && len(rules.CustomScoringTables.RawMessage) > 0 {
		var v any
		if uerr := json.Unmarshal(rules.CustomScoringTables.RawMessage, &v); uerr == nil {
			custom = v
		}
	}
	return int(rules.ScoringType), mode, custom, nil
}

// resolveEntryPoints computes the points to persist for a result entry on a
// points-based event; other scoring types keep the caller's points (default 0).
func resolveEntryPoints(scoringType int, mode string, custom any, grade string, entry *RaceResultInput) int {
	points := 0
	if entry.Points != nil {
		points = *entry.Points
	}
	if scoringType == ScoringPoints {
		status := ""
		if entry.ResultStatus != nil {
			status = *entry.ResultStatus
		}
		points = ResolvePoints(mode, custom, grade, entry.Position, status)
	}
	return points
}

// upsertRaceResult inserts or updates a participant's result. Create sets all
// fields (absent numerics default, absent text is NULL); update only touches
// fields present in the entry, mirroring buildRaceResultUpsert.
func upsertRaceResult(ctx context.Context, raceID string, entry *RaceResultInput, points int) (*raceResultRow, error) {
	id := "raceresult-" + newID()[:8]
	now := time.Now().UTC()
	var position sql.NullInt32
	if entry.Position != nil {
		position = sql.NullInt32{Int32: int32(*entry.Position), Valid: true}
	}
	var gateNumber sql.NullInt16
	if entry.GateNumber != nil {
		gateNumber = sql.NullInt16{Int16: int16(*entry.GateNumber), Valid: true}
	}
	resultStatusPtr := entry.ResultStatus
	clearStatus := entry.ClearStatus
	if resultStatusPtr != nil && strings.TrimSpace(*resultStatusPtr) == "" {
		resultStatusPtr = nil
		clearStatus = true
	}
	upserted, err := q().UpsertRaceResult(ctx, sqlc.UpsertRaceResultParams{
		ID: id, RaceEventId: raceID, UserId: entry.UserID, Position: position,
		Points: int32(points), GateNumber: gateNumber,
		FinishTime:   nullStringFromPtr(entry.FinishTime),
		Margin:       nullStringFromPtr(entry.Margin),
		PassingOrder: nullStringFromPtr(entry.PassingOrder),
		Final3F:      nullStringFromPtr(entry.Final3F),
		ResultStatus: nullStringFromPtr(resultStatusPtr),
		CreatedAt:    now,
	})
	if err != nil {
		return nil, err
	}
	r := newRaceResultRow(
		upserted.ID, upserted.RaceEventId, upserted.UserId, upserted.Position,
		upserted.Points, upserted.GateNumber, upserted.FinishTime, upserted.Margin,
		upserted.PassingOrder, upserted.Final3F, upserted.ResultStatus,
		upserted.CreatedAt, upserted.UpdatedAt)
	// Explicit clears (COALESCE keeps old values, so apply NULLs separately).
	if entry.ClearPosition && clearStatus {
		if err := q().ClearRaceResultPositionAndStatus(ctx, r.ID); err != nil {
			return nil, err
		}
		r.Position = sql.NullInt64{}
		r.ResultStatus = sql.NullString{}
	} else if entry.ClearPosition {
		if err := q().ClearRaceResultPosition(ctx, r.ID); err != nil {
			return nil, err
		}
		r.Position = sql.NullInt64{}
	} else if clearStatus {
		if err := q().ClearRaceResultStatus(ctx, r.ID); err != nil {
			return nil, err
		}
		r.ResultStatus = sql.NullString{}
	}
	return r, nil
}

// submitCalcForUsers queues a scorecalc job, skipping empty user lists
// (SubmitCalc rejects them).
func submitCalcForUsers(ctx context.Context, eventID string, userIDs []string) error {
	if len(userIDs) == 0 {
		return nil
	}
	_, err := scorecalc.SubmitCalc(ctx, &scorecalc.SubmitCalcParams{EventID: eventID, UserIDs: userIDs})
	return err
}

// --- Assign ---

// AssignRaceEventRequest mirrors AssignRaceResultParams. Result fields are
// explicit (rather than an embedded struct) so they appear in the generated
// API client schema.
type AssignRaceResultRequest struct {
	EventID       string  `json:"eventId"`
	RaceID        string  `json:"raceId"`
	UserID        string  `json:"userId"`
	Position      *int    `json:"position,omitempty"`
	Points        *int    `json:"points,omitempty"`
	GateNumber    *int    `json:"gateNumber,omitempty"`
	FinishTime    *string `json:"finishTime,omitempty"`
	Margin        *string `json:"margin,omitempty"`
	PassingOrder  *string `json:"passingOrder,omitempty"`
	Final3F       *string `json:"final3F,omitempty"`
	ResultStatus  *string `json:"resultStatus,omitempty"`
	ClearPosition bool    `json:"clearPosition,omitempty"`
	ClearStatus   bool    `json:"clearStatus,omitempty"`
}

// toResultInput maps the request's result fields onto a RaceResultInput.
func (p *AssignRaceResultRequest) toResultInput() RaceResultInput {
	return RaceResultInput{
		UserID:        p.UserID,
		Position:      p.Position,
		Points:        p.Points,
		GateNumber:    p.GateNumber,
		FinishTime:    p.FinishTime,
		Margin:        p.Margin,
		PassingOrder:  p.PassingOrder,
		Final3F:       p.Final3F,
		ResultStatus:  p.ResultStatus,
		ClearPosition: p.ClearPosition,
		ClearStatus:   p.ClearStatus,
	}
}

// AssignRaceResultCore assigns (or updates) a participant's result on a race.
func AssignRaceResultCore(ctx context.Context, actor *auth.Actor, p *AssignRaceResultRequest) (*RaceResultView, error) {
	if _, err := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionUpdate); err != nil {
		return nil, err
	}
	e, err := requireEventRow(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	race, err := RequireRace(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	if err := RequireMembershipForResult(ctx, p.EventID, p.RaceID, p.UserID); err != nil {
		return nil, err
	}
	// The path-level userId is the result owner, mirroring TS where the whole
	// params object (including userId) is passed as the upsert entry.
	entry := p.toResultInput()
	mode := ""
	if e.ScoringRulesMode.Valid {
		mode = e.ScoringRulesMode.String
	}
	var custom any
	if len(e.CustomScoringTables) > 0 {
		var v any
		if uerr := json.Unmarshal(e.CustomScoringTables, &v); uerr == nil {
			custom = v
		}
	}
	grade := ""
	if race.Grade.Valid {
		grade = race.Grade.String
	}
	points := resolveEntryPoints(e.ScoringType, mode, custom, grade, &entry)
	result, err := upsertRaceResult(ctx, p.RaceID, &entry, points)
	if err != nil {
		return nil, err
	}
	syncedUsers, err := SyncRacePoints(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	if err := ApplyAutoDeferralsForEvent(ctx, p.EventID, &p.RaceID); err != nil {
		return nil, err
	}
	if err := submitCalcForUsers(ctx, p.EventID, mergeUniqueUserIDs([]string{p.UserID}, syncedUsers)); err != nil {
		return nil, err
	}
	updatedRows, err := ListResultsCore(ctx, p.RaceID)
	if err == nil {
		for _, ur := range updatedRows {
			if ur.UserID == p.UserID {
				return ur, nil
			}
		}
	}
	return toRaceResultView(result), nil
}

//encore:api auth method=PUT path=/api/race-results
func AssignRaceResult(ctx context.Context, p *AssignRaceResultRequest) (*RaceResultView, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return AssignRaceResultCore(ctx, actor, p)
}

// --- Delete ---

// DeleteRaceResultRequest mirrors DeleteRaceResultParams.
type DeleteRaceResultRequest struct {
	EventID string `json:"eventId"`
	RaceID  string `json:"raceId"`
	UserID  string `json:"userId"`
}

// DeleteRaceResultResponse reports deletion.
type DeleteRaceResultResponse struct {
	Deleted bool `json:"deleted"`
}

// DeleteRaceResultCore removes a participant's result from a race.
func DeleteRaceResultCore(ctx context.Context, actor *auth.Actor, p *DeleteRaceResultRequest) (*DeleteRaceResultResponse, error) {
	if _, err := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionUpdate); err != nil {
		return nil, err
	}
	if _, err := RequireRace(ctx, p.EventID, p.RaceID); err != nil {
		return nil, err
	}
	affected, err := q().DeleteRaceResult(ctx, sqlc.DeleteRaceResultParams{
		RaceEventId: p.RaceID,
		UserId:      p.UserID,
	})
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, &errs.Error{Code: errs.NotFound, Message: "result not found"}
	}
	syncedUsers, err := SyncRacePoints(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	if err := ApplyAutoDeferralsForEvent(ctx, p.EventID, &p.RaceID); err != nil {
		return nil, err
	}
	if err := submitCalcForUsers(ctx, p.EventID, mergeUniqueUserIDs([]string{p.UserID}, syncedUsers)); err != nil {
		return nil, err
	}
	return &DeleteRaceResultResponse{Deleted: true}, nil
}

//encore:api auth method=DELETE path=/api/race-results
func DeleteRaceResult(ctx context.Context, p *DeleteRaceResultRequest) (*DeleteRaceResultResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return DeleteRaceResultCore(ctx, actor, p)
}

// --- List ---

// RaceResultsQuery lists results of a race.
type RaceResultsQuery struct {
	EventID string `query:"eventId"`
	RaceID  string `query:"raceId"`
}

// RaceResultsResponse wraps the ordered result list.
type RaceResultsResponse struct {
	Results []*RaceResultView `json:"results"`
}

// ListRaceResultsCore lists results recorded for a single race.
func ListRaceResultsCore(ctx context.Context, q *RaceResultsQuery) (*RaceResultsResponse, error) {
	if _, err := RequireRace(ctx, q.EventID, q.RaceID); err != nil {
		return nil, err
	}
	results, err := ListResultsCore(ctx, q.RaceID)
	if err != nil {
		return nil, err
	}
	return &RaceResultsResponse{Results: results}, nil
}

//encore:api public method=GET path=/api/race-results-list
func ListRaceResults(ctx context.Context, q *RaceResultsQuery) (*RaceResultsResponse, error) {
	return ListRaceResultsCore(ctx, q)
}

// UserRaceRecordView represents a single race result entry in a user's career records.
type UserRaceRecordView struct {
	ResultID         string  `json:"resultId"`
	Position         *int    `json:"position"`
	Points           int     `json:"points"`
	FinishTime       *string `json:"finishTime"`
	ResultStatus     *string `json:"resultStatus"`
	ResultCreatedAt  string  `json:"resultCreatedAt"`
	RatingBefore     *int    `json:"ratingBefore"`
	RatingAfter      *int    `json:"ratingAfter"`
	RatingDelta      *int    `json:"ratingDelta"`
	RDAfter          *int    `json:"rdAfter"`
	RaceID           string  `json:"raceId"`
	RaceName         string  `json:"raceName"`
	RaceSequence     int     `json:"raceSequence"`
	RaceGrade        *string `json:"raceGrade"`
	EventID          string  `json:"eventId"`
	EventName        string  `json:"eventName"`
	EventTag         string  `json:"eventTag"`
	EventScheduledAt *string `json:"eventScheduledAt"`
	TeamID           *string `json:"teamId"`
	TeamName         *string `json:"teamName"`
	TeamSlug         *string `json:"teamSlug"`
}

// ListUserRaceRecordsParams carries request query params for user race records.
type ListUserRaceRecordsParams struct {
	UserID string `query:"userId"`
	Year   int    `query:"year"` // 0 means all-time
	Limit  int    `query:"limit"`
	Offset int    `query:"offset"`
}

// ListUserRaceRecordsResponse holds the paginated user race records.
type ListUserRaceRecordsResponse struct {
	Records []UserRaceRecordView `json:"records"`
	Total   int                  `json:"total"`
}

// ListUserRaceRecordsCore fetches race records for a specific user.
func ListUserRaceRecordsCore(ctx context.Context, p *ListUserRaceRecordsParams) (*ListUserRaceRecordsResponse, error) {
	if p.UserID == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "userId is required"}
	}

	year := p.Year
	if year < 0 {
		year = 0
	}

	total64, err := q().CountUserRaceRecords(ctx, sqlc.CountUserRaceRecordsParams{
		UserId:  p.UserID,
		Column2: int32(year),
	})
	if err != nil {
		return nil, err
	}
	total := int(total64)

	rows, err := q().ListUserRaceRecords(ctx, sqlc.ListUserRaceRecordsParams{
		UserId:  p.UserID,
		Column2: int32(p.Limit),
		Column3: int32(p.Offset),
		Column4: int32(year),
	})
	if err != nil {
		return nil, err
	}

	_, ratedRaces, err := getUserRatingState(ctx, q(), p.UserID)
	if err != nil {
		return nil, err
	}
	isUnrated := glicko2.IsUnrated(ratedRaces)

	records := make([]UserRaceRecordView, 0, len(rows))
	for _, r := range rows {
		var ratingBefore, ratingAfter, ratingDelta, rdAfter *int
		if !isUnrated {
			ratingBefore = nullInt(sql.NullInt64{Int64: int64(r.RatingBefore.Int32), Valid: r.RatingBefore.Valid})
			ratingAfter = nullInt(sql.NullInt64{Int64: int64(r.RatingAfter.Int32), Valid: r.RatingAfter.Valid})
			ratingDelta = nullInt(sql.NullInt64{Int64: int64(r.RatingDelta.Int32), Valid: r.RatingDelta.Valid})
			rdAfter = nullInt(sql.NullInt64{Int64: int64(r.RdAfter.Int32), Valid: r.RdAfter.Valid})
		}
		records = append(records, UserRaceRecordView{
			ResultID:         r.ResultId,
			Position:         nullInt(sql.NullInt64{Int64: int64(r.Position.Int32), Valid: r.Position.Valid}),
			Points:           int(r.Points),
			FinishTime:       nullString(r.FinishTime),
			ResultStatus:     nullString(r.ResultStatus),
			ResultCreatedAt:  isoTime(r.ResultCreatedAt),
			RatingBefore:     ratingBefore,
			RatingAfter:      ratingAfter,
			RatingDelta:      ratingDelta,
			RDAfter:          rdAfter,
			RaceID:           r.RaceId,
			RaceName:         r.RaceName,
			RaceSequence:     int(r.RaceSequence),
			RaceGrade:        nullString(r.RaceGrade),
			EventID:          r.EventId,
			EventName:        r.EventName,
			EventTag:         r.EventTag,
			EventScheduledAt: nullTime(timePtrFromNull(r.EventScheduledAt)),
			TeamID:           nullString(r.TeamId),
			TeamName:         nullString(r.TeamName),
			TeamSlug:         nullString(r.TeamSlug),
		})
	}

	return &ListUserRaceRecordsResponse{
		Records: records,
		Total:   total,
	}, nil
}

// GetUserRaceRecords returns paginated race records for a given user.
//
//encore:api public method=GET path=/api/users/:userId/race-records
func GetUserRaceRecords(ctx context.Context, userId string, p *ListUserRaceRecordsParams) (*ListUserRaceRecordsResponse, error) {
	p.UserID = userId
	cacheKey := fmt.Sprintf("%s:%d:%d:%d", userId, p.Year, p.Limit, p.Offset)
	if userRaceRecordsCache != nil {
		if cached, err := userRaceRecordsCache.Get(ctx, userRaceRecordsCacheKey{Key: cacheKey}); err == nil {
			return &cached, nil
		}
	}
	res, err := ListUserRaceRecordsCore(ctx, p)
	if err != nil {
		return nil, err
	}
	if userRaceRecordsCache != nil {
		_ = userRaceRecordsCache.Set(ctx, userRaceRecordsCacheKey{Key: cacheKey}, *res)
	}
	return res, nil
}

// --- Auto-deferral ---

// Auto-deferral: a user placing 1st in an auto-defer grade race (e.g. OP)
// without a grade yet (classTier null/PRE_OP/OP) who is signed up for
// multiple races gets DEFERRED in their other races. When they no longer
// place 1st anywhere auto-defer, their DEFERRED rows revert (except the
// race currently being modified).
//
// Mirrors applyAutoDeferralsForEvent in ts-legacy/eventmanager/results.ts.
func ApplyAutoDeferralsForEvent(ctx context.Context, eventID string, modifiedRaceID *string) error {
	scoringType, mode, custom, err := eventScoringRules(ctx, eventID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}
	if scoringType != ScoringPoints {
		return nil
	}
	type resultInfo struct {
		id           string
		raceID       string
		grade        sql.NullString
		userID       string
		position     sql.NullInt64
		points       int
		resultStatus sql.NullString
		classTier    sql.NullString
	}
	rows, err := q().ListAutoDeferralInputs(ctx, eventID)
	if err != nil {
		return err
	}
	var results []resultInfo
	for _, r := range rows {
		results = append(results, resultInfo{
			id: r.ID, raceID: r.RaceEventId, grade: r.Grade, userID: r.UserId,
			position: sql.NullInt64{Int64: int64(r.Position.Int32), Valid: r.Position.Valid},
			points:   int(r.Points), resultStatus: r.ResultStatus,
			classTier: nullStringFromAny(r.ClassTier),
		})
	}
	isUngraded := func(tier sql.NullString) bool {
		return !tier.Valid || tier.String == "PRE_OP" || tier.String == "OP"
	}
	gradeStr := func(g sql.NullString) string {
		if g.Valid {
			return g.String
		}
		return ""
	}
	isTerminal := func(status sql.NullString) bool {
		return status.Valid && (status.String == "DSQ" || status.String == "DNF" || status.String == "DNS")
	}
	raceGrades := map[string]string{}
	raceSeqs := map[string]int{}
	grows, err := q().ListEligibleRaces(ctx, eventID)
	if err != nil {
		return err
	}
	allOP := len(grows) > 0
	for _, gr := range grows {
		g := ""
		if gr.Grade.Valid {
			g = gr.Grade.String
			raceGrades[gr.ID] = g
		}
		if g != string(RaceGradeOP) {
			allOP = false
		}
		raceSeqs[gr.ID] = int(gr.Sequence)
	}

	// If auto-deferral is disabled at the event level (or all races are OP under standard scoring),
	// skip auto-deferral processing so manual DEFERRED statuses are preserved.
	if !IsAutoDeferEnabled(mode, custom) || (mode != "CUSTOM" && allOP) {
		return nil
	}

	// Qualification: 1st place in an auto-defer grade, ungraded, no terminal status.
	// Find earliest (lowest race sequence) win for each user.
	earliestWinSeq := map[string]int{}
	for _, res := range results {
		if !res.position.Valid || res.position.Int64 != 1 || isTerminal(res.resultStatus) {
			continue
		}
		if !IsAutoDeferGrade(mode, custom, gradeStr(res.grade)) {
			continue
		}
		if isUngraded(res.classTier) {
			seq := raceSeqs[res.raceID]
			if minSeq, ok := earliestWinSeq[res.userID]; !ok || seq < minSeq {
				earliestWinSeq[res.userID] = seq
			}
		}
	}
	// All registered users per race: event members (non-granular; PRIMARY only for team events) + result
	// holders + explicit race members.
	evRow, err := requireEventRow(ctx, eventID)
	if err != nil {
		return err
	}
	raceUsers := map[string]map[string]bool{}
	addUser := func(raceID, userID string) {
		if raceUsers[raceID] == nil {
			raceUsers[raceID] = map[string]bool{}
		}
		raceUsers[raceID][userID] = true
	}
	if !evRow.GranularParticipation {
		var memberIDs []string
		if evRow.IsTeamEvent {
			memberIDs, err = q().ListPrimaryEventMemberIDs(ctx, eventID)
		} else {
			memberIDs, err = q().ListEventMemberIDs(ctx, eventID)
		}
		if err != nil {
			return err
		}
		raceIDs, err := raceIDsForEvent(ctx, eventID)
		if err != nil {
			return err
		}
		for _, rid := range raceIDs {
			for _, uid := range memberIDs {
				addUser(rid, uid)
			}
		}
	}
	for _, res := range results {
		addUser(res.raceID, res.userID)
	}
	rmrows, err := q().ListRaceMemberPairs(ctx, eventID)
	if err != nil {
		return err
	}
	for _, rm := range rmrows {
		addUser(rm.RaceEventId, rm.UserId)
	}
	lookup := map[string]map[string]*resultInfo{}
	for i := range results {
		ri := &results[i]
		if lookup[ri.raceID] == nil {
			lookup[ri.raceID] = map[string]*resultInfo{}
		}
		lookup[ri.raceID][ri.userID] = ri
	}
	var batchIDs []string
	var batchRaceIDs []string
	var batchUserIDs []string
	now := time.Now().UTC()

	for raceID, users := range raceUsers {
		seq := raceSeqs[raceID]
		for userID := range users {
			existing := lookup[raceID][userID]
			winSeq, hasWin := earliestWinSeq[userID]
			shouldDefer := hasWin && seq > winSeq

			if shouldDefer {
				if existing == nil {
					batchIDs = append(batchIDs, "raceresult-"+newID()[:8])
					batchRaceIDs = append(batchRaceIDs, raceID)
					batchUserIDs = append(batchUserIDs, userID)
				} else if !existing.resultStatus.Valid || existing.resultStatus.String == "DEFERRED" {
					if !existing.resultStatus.Valid || existing.points != 0 {
						if err := q().MarkResultDeferred(ctx, existing.id); err != nil {
							return err
						}
					}
				}
			} else {
				if modifiedRaceID != nil && raceID == *modifiedRaceID {
					continue
				}
				if existing != nil && existing.resultStatus.Valid && existing.resultStatus.String == "DEFERRED" {
					var pos *int
					if existing.position.Valid {
						n := int(existing.position.Int64)
						pos = &n
					}
					restored := ResolvePoints(mode, custom, raceGrades[raceID], pos, "")
					if err := q().RestoreDeferredResult(ctx, sqlc.RestoreDeferredResultParams{
						Points: int32(restored), ID: existing.id,
					}); err != nil {
						return err
					}
				}
			}
		}
	}

	if len(batchIDs) > 0 {
		if err := q().InsertDeferredResultsBatch(ctx, sqlc.InsertDeferredResultsBatchParams{
			Column1:   batchIDs,
			Column2:   batchRaceIDs,
			Column3:   batchUserIDs,
			CreatedAt: now,
		}); err != nil {
			return err
		}
	}
	return nil
}

// RevertAutoDeferralsOnDisable restores DEFERRED race results that were caused
// by auto-deferral under the previous ruleset when auto-deferral is disabled on
// an event, while preserving any manually assigned DEFERRED rows.
func RevertAutoDeferralsOnDisable(ctx context.Context, eventID string, prevMode string, prevCustom any) error {
	scoringType, mode, custom, err := eventScoringRules(ctx, eventID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}
	if scoringType != ScoringPoints {
		return nil
	}

	grows, err := q().ListEligibleRaces(ctx, eventID)
	if err != nil {
		return err
	}
	raceGrades := map[string]string{}
	raceSeqs := map[string]int{}
	allOP := len(grows) > 0
	for _, gr := range grows {
		g := ""
		if gr.Grade.Valid {
			g = gr.Grade.String
			raceGrades[gr.ID] = g
		}
		if g != string(RaceGradeOP) {
			allOP = false
		}
		raceSeqs[gr.ID] = int(gr.Sequence)
	}
	// If auto-deferral was not active under the previous rules, nothing to revert.
	if !IsAutoDeferEnabled(prevMode, prevCustom) || (prevMode != "CUSTOM" && allOP) {
		return nil
	}

	rows, err := q().ListAutoDeferralInputs(ctx, eventID)
	if err != nil {
		return err
	}
	isUngraded := func(tier sql.NullString) bool {
		return !tier.Valid || tier.String == "PRE_OP" || tier.String == "OP"
	}
	gradeStr := func(g sql.NullString) string {
		if g.Valid {
			return g.String
		}
		return ""
	}
	isTerminal := func(status sql.NullString) bool {
		return status.Valid && (status.String == "DSQ" || status.String == "DNF" || status.String == "DNS")
	}

	earliestWinSeq := map[string]int{}
	for _, r := range rows {
		if !r.Position.Valid || r.Position.Int32 != 1 || isTerminal(r.ResultStatus) {
			continue
		}
		if !IsAutoDeferGrade(prevMode, prevCustom, gradeStr(r.Grade)) {
			continue
		}
		if isUngraded(nullStringFromAny(r.ClassTier)) {
			seq := raceSeqs[r.RaceEventId]
			if minSeq, ok := earliestWinSeq[r.UserId]; !ok || seq < minSeq {
				earliestWinSeq[r.UserId] = seq
			}
		}
	}

	for _, r := range rows {
		if !r.ResultStatus.Valid || r.ResultStatus.String != "DEFERRED" {
			continue
		}
		winSeq, hasWin := earliestWinSeq[r.UserId]
		if !hasWin || raceSeqs[r.RaceEventId] <= winSeq {
			continue
		}
		var pos *int
		if r.Position.Valid {
			n := int(r.Position.Int32)
			pos = &n
		}
		restored := ResolvePoints(mode, custom, raceGrades[r.RaceEventId], pos, "")
		if err := q().RestoreDeferredResult(ctx, sqlc.RestoreDeferredResultParams{
			Points: int32(restored), ID: r.ID,
		}); err != nil {
			return err
		}
	}
	return nil
}

// SyncRacePoints re-calculates effective points for all participants in a race
// accounting for position demotion penalties and promotions. Returns user IDs
// whose persisted points changed.
func SyncRacePoints(ctx context.Context, eventID, raceID string) ([]string, error) {
	scoringType, mode, custom, err := eventScoringRules(ctx, eventID)
	if err != nil || scoringType != ScoringPoints {
		return nil, nil
	}
	race, err := RequireRace(ctx, eventID, raceID)
	if err != nil {
		return nil, err
	}
	grade := ""
	if race.Grade.Valid {
		grade = race.Grade.String
	}
	rows, err := q().ListRaceResults(ctx, raceID)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	items := make([]*RaceResultItem, len(rows))
	for i, r := range rows {
		var pos *int
		if r.Position.Valid {
			p := int(r.Position.Int32)
			pos = &p
		}
		status := ""
		if r.ResultStatus.Valid {
			status = r.ResultStatus.String
		}
		items[i] = &RaceResultItem{
			UserID:       r.UserId,
			Position:     pos,
			ResultStatus: status,
		}
	}
	pointsMap := ResolveRacePoints(mode, custom, grade, items)
	var updatedUsers []string
	for _, r := range rows {
		calculated := pointsMap[r.UserId]
		if int(r.Points) != calculated {
			if err := q().UpdateRaceResultPoints(ctx, sqlc.UpdateRaceResultPointsParams{
				Points: int32(calculated), ID: r.ID,
			}); err != nil {
				return nil, err
			}
			updatedUsers = append(updatedUsers, r.UserId)
		}
	}
	return updatedUsers, nil
}

func mergeUniqueUserIDs(a, b []string) []string {
	seen := make(map[string]bool, len(a)+len(b))
	out := make([]string, 0, len(a)+len(b))
	for _, id := range a {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	for _, id := range b {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// raceIDsForEvent returns all race ids of an event.
func raceIDsForEvent(ctx context.Context, eventID string) ([]string, error) {
	return q().ListRaceIDs(ctx, eventID)
}
