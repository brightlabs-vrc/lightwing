package eventmanager

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	encoreauth "encore.dev/beta/auth"
	"encore.dev/beta/errs"
	"encore.app/auth"
	"encore.app/eventmanager/sqlc"
)

// Race events: single races contained within an event. The parent event acts
// as the container/scoreboard; each race carries its own distance, track
// type and location. Every mutation is gated by event permission on the
// parent, so organization-owned and user-owned events (and site admins)
// behave uniformly.
//
// Mirrors ts-legacy/eventmanager/raceevents.ts. Routes are flat top-level
// paths with ids in the body (per repo convention — the Encore Go parser
// rejects struct params combined with :path params).

// RaceEventDetail is the full race view returned by race endpoints, mirroring
// ts-legacy/eventmanager/raceevents.ts RaceEventDetail. Members reuse the
// shared RaceEventMemberView from events.go.
type RaceEventDetail struct {
	ID                string                `json:"id"`
	EventID           string                `json:"eventId"`
	Name              string                `json:"name"`
	Sequence          int                   `json:"sequence"`
	DistanceMeters    int                   `json:"distanceMeters"`
	TrackType         string                `json:"trackType"`
	Location          string                `json:"location"`
	ScoringType       *int                  `json:"scoringType"`
	Grade             *string               `json:"grade"`
	ClassRestriction  *string               `json:"classRestriction"`
	StartsAt          *string               `json:"startsAt"`
	EndsAt            *string               `json:"endsAt"`
	ParticipantLimit  *int                  `json:"participantLimit"`
	MaxMembersPerTeam *int                  `json:"maxMembersPerTeam"`
	CreatedAt         string                `json:"createdAt"`
	UpdatedAt         string                `json:"updatedAt"`
	Members           []RaceEventMemberView `json:"members"`
}

type raceEventRow struct {
	ID                string
	EventID           string
	Name              string
	Sequence          int
	DistanceMeters    int
	TrackType         string
	Location          string
	ScoringType       sql.NullInt64
	Grade             sql.NullString
	ClassRestriction  sql.NullString
	StartsAt          *time.Time
	EndsAt            *time.Time
	ParticipantLimit  sql.NullInt64
	MaxMembersPerTeam sql.NullInt64
	CreatedAt         time.Time
	UpdatedAt         time.Time
}

// loadRaceMembers returns the registered participants of a race with display
// names (vrchatUsername preferred) and class tiers.
func loadRaceMembers(ctx context.Context, raceID string) ([]RaceEventMemberView, error) {
	rows, err := q().ListRaceEventMembers(ctx, raceID)
	if err != nil {
		return nil, err
	}
	members := []RaceEventMemberView{}
	for _, r := range rows {
		members = append(members, RaceEventMemberView{
			UserID: r.UserId, Name: r.VrchatUsername,
			ClassTier:  nullString(nullStringFromAny(r.ClassTier)),
			TeamID:     nullString(r.TeamId),
			TeamName:   nullString(r.TeamName),
			TeamSlug:   nullString(r.TeamSlug),
			RosterRole: nullString(r.RosterRole),
		})
	}
	return members, nil
}

func loadRaceMembersForEvent(ctx context.Context, eventID string) (map[string][]RaceEventMemberView, error) {
	rows, err := q().ListRaceMembersByEvent(ctx, eventID)
	if err != nil {
		return nil, fmt.Errorf("failed to load race members for event: %w", err)
	}

	membersByRace := make(map[string][]RaceEventMemberView)
	for _, r := range rows {
		m := RaceEventMemberView{
			UserID: r.UserId, Name: r.VrchatUsername,
			ClassTier:  classTierPtr(nullStringFromAny(r.ClassTier)),
			TeamID:     nullString(r.TeamId),
			TeamName:   nullString(r.TeamName),
			TeamSlug:   nullString(r.TeamSlug),
			RosterRole: nullString(r.RosterRole),
		}
		membersByRace[r.RaceEventId] = append(membersByRace[r.RaceEventId], m)
	}
	return membersByRace, nil
}

func toRaceEventDetail(r *raceEventRow, members []RaceEventMemberView) *RaceEventDetail {
	if members == nil {
		members = []RaceEventMemberView{}
	}
	return &RaceEventDetail{
		ID:                r.ID,
		EventID:           r.EventID,
		Name:              r.Name,
		Sequence:          r.Sequence,
		DistanceMeters:    r.DistanceMeters,
		TrackType:         r.TrackType,
		Location:          r.Location,
		ScoringType:       nullInt(r.ScoringType),
		Grade:             nullString(r.Grade),
		ClassRestriction:  classTierPtr(r.ClassRestriction),
		StartsAt:          nullTime(r.StartsAt),
		EndsAt:            nullTime(r.EndsAt),
		ParticipantLimit:  nullInt(r.ParticipantLimit),
		MaxMembersPerTeam: nullInt(r.MaxMembersPerTeam),
		CreatedAt:         isoTime(r.CreatedAt),
		UpdatedAt:         isoTime(r.UpdatedAt),
		Members:           members,
	}
}

// toRaceEventRow maps a sqlc race row onto the local raceEventRow.
func toRaceEventRow(r sqlc.GetRaceEventRowRow) *raceEventRow {
	return &raceEventRow{
		ID: r.ID, EventID: r.EventId, Name: r.Name,
		Sequence: int(r.Sequence), DistanceMeters: int(r.DistanceMeters),
		TrackType: r.TrackType, Location: r.Location,
		ScoringType: sql.NullInt64{Int64: int64(r.ScoringType.Int16), Valid: r.ScoringType.Valid},
		Grade: r.Grade, ClassRestriction: nullStringFromAny(r.ClassRestriction),
		StartsAt: timePtrFromNull(r.StartsAt), EndsAt: timePtrFromNull(r.EndsAt),
		ParticipantLimit:  sql.NullInt64{Int64: int64(r.ParticipantLimit.Int32), Valid: r.ParticipantLimit.Valid},
		MaxMembersPerTeam: sql.NullInt64{Int64: int64(r.MaxMembersPerTeam.Int32), Valid: r.MaxMembersPerTeam.Valid},
		CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
	}
}

// toRaceEventListRow maps a sqlc list row (identical columns) onto raceEventRow.
func toRaceEventListRow(r sqlc.ListRaceEventRowsRow) *raceEventRow {
	return &raceEventRow{
		ID: r.ID, EventID: r.EventId, Name: r.Name,
		Sequence: int(r.Sequence), DistanceMeters: int(r.DistanceMeters),
		TrackType: r.TrackType, Location: r.Location,
		ScoringType: sql.NullInt64{Int64: int64(r.ScoringType.Int16), Valid: r.ScoringType.Valid},
		Grade: r.Grade, ClassRestriction: nullStringFromAny(r.ClassRestriction),
		StartsAt: timePtrFromNull(r.StartsAt), EndsAt: timePtrFromNull(r.EndsAt),
		ParticipantLimit:  sql.NullInt64{Int64: int64(r.ParticipantLimit.Int32), Valid: r.ParticipantLimit.Valid},
		MaxMembersPerTeam: sql.NullInt64{Int64: int64(r.MaxMembersPerTeam.Int32), Valid: r.MaxMembersPerTeam.Valid},
		CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
	}
}

// requireRaceEvent loads a race and asserts it belongs to the given event.
func requireRaceEvent(ctx context.Context, eventID, raceID string) (*raceEventRow, error) {
	r, err := q().GetRaceEventRow(ctx, raceID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.EventId != eventID) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "race not found"}
	}
	if err != nil {
		return nil, err
	}
	return toRaceEventRow(r), nil
}

// loadRaceDetail returns the full detail view for a race row.
func loadRaceDetail(ctx context.Context, r *raceEventRow) (*RaceEventDetail, error) {
	members, err := loadRaceMembers(ctx, r.ID)
	if err != nil {
		return nil, err
	}
	return toRaceEventDetail(r, members), nil
}

// requireEventRow loads the parent event row or returns NotFound.
func requireEventRow(ctx context.Context, eventID string) (*eventRow, error) {
	r, err := q().GetEventRow(ctx, eventID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "event not found"}
	}
	if err != nil {
		return nil, err
	}
	return toEventRow(r), nil
}

// parseTimePtr parses an optional ISO timestamp into UTC, or nil when empty.
func parseTimePtr(s *string) (*time.Time, error) {
	if s == nil || *s == "" {
		return nil, nil
	}
	t, err := time.Parse(time.RFC3339, *s)
	if err != nil {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("invalid timestamp: %s", *s)}
	}
	utc := t.UTC()
	return &utc, nil
}

// --- Create ---

// CreateRaceEventRequest mirrors CreateRaceEventParams (POST /api/events/:eventId/races).
type CreateRaceEventRequest struct {
	EventID           string  `json:"eventId"`
	Name              string  `json:"name"`
	Sequence          *int    `json:"sequence,omitempty"`
	DistanceMeters    int     `json:"distanceMeters"`
	TrackType         string  `json:"trackType"`
	Location          string  `json:"location"`
	ScoringType       *int    `json:"scoringType,omitempty"`
	Grade             *string `json:"grade,omitempty"`
	ClassRestriction  *string `json:"classRestriction,omitempty"`
	StartsAt          *string `json:"startsAt,omitempty"`
	EndsAt            *string `json:"endsAt,omitempty"`
	ParticipantLimit  OptInt  `json:"participantLimit,omitempty"`
	MaxMembersPerTeam OptInt  `json:"maxMembersPerTeam,omitempty"`
}

// CreateRaceEventCore adds a race to an event, gated by event-create permission.
func CreateRaceEventCore(ctx context.Context, actor *auth.Actor, p *CreateRaceEventRequest) (*RaceEventDetail, error) {
	if _, err := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionCreate); err != nil {
		return nil, err
	}
	e, err := requireEventRow(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	limit := p.ParticipantLimit.Value
	if p.ParticipantLimit.Set && limit != nil && !e.GranularParticipation {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "Race participant limit can only be configured for granular events"}
	}
	var maxPerTeam sql.NullInt32
	if p.MaxMembersPerTeam.Set && p.MaxMembersPerTeam.Value != nil {
		if !e.IsTeamEvent {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "maxMembersPerTeam can only be configured for team-based events"}
		}
		if *p.MaxMembersPerTeam.Value < 1 {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "maxMembersPerTeam must be at least 1"}
		}
		maxPerTeam = sql.NullInt32{Int32: int32(*p.MaxMembersPerTeam.Value), Valid: true}
	}
	maxSeq, err := q().GetMaxRaceSequence(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	seq := int(maxSeq) + 1
	if p.Sequence != nil {
		seq = *p.Sequence
	}
	startsAt, err := parseTimePtr(p.StartsAt)
	if err != nil {
		return nil, err
	}
	endsAt, err := parseTimePtr(p.EndsAt)
	if err != nil {
		return nil, err
	}
	var scoringType sql.NullInt16
	if p.ScoringType != nil {
		scoringType = sql.NullInt16{Int16: int16(*p.ScoringType), Valid: true}
	}
	var grade sql.NullString
	if p.Grade != nil {
		grade = sql.NullString{String: *p.Grade, Valid: true}
	}
	var classRestr any
	if p.ClassRestriction != nil {
		classRestr = *p.ClassRestriction
	}
	var participantLimit sql.NullInt32
	if limit != nil {
		participantLimit = sql.NullInt32{Int32: int32(*limit), Valid: true}
	}
	id := "race-" + newID()[:8]
	now := time.Now().UTC()
	if err := q().InsertRaceEvent(ctx, sqlc.InsertRaceEventParams{
		ID: id, EventId: p.EventID, Name: p.Name, Sequence: int32(seq),
		DistanceMeters: int32(p.DistanceMeters), TrackType: p.TrackType, Location: p.Location,
		ScoringType: scoringType, Grade: grade, ClassRestriction: classRestr,
		StartsAt: nullTimeFromPtr(startsAt), EndsAt: nullTimeFromPtr(endsAt),
		ParticipantLimit: participantLimit, MaxMembersPerTeam: maxPerTeam, CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		return nil, err
	}
	r, err := requireRaceEvent(ctx, p.EventID, id)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, r)
}

//encore:api auth method=POST path=/api/race-events
func CreateRaceEvent(ctx context.Context, p *CreateRaceEventRequest) (*RaceEventDetail, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return CreateRaceEventCore(ctx, actor, p)
}

// --- Reorder ---

// ReorderRaceEventsRequest mirrors ReorderRaceEventsParams.
type ReorderRaceEventsRequest struct {
	EventID        string   `json:"eventId"`
	OrderedRaceIDs []string `json:"orderedRaceIds"`
}

// ReorderRaceEventsResponse returns the reordered race list.
type ReorderRaceEventsResponse struct {
	Races []*RaceEventDetail `json:"races"`
}

// ReorderRaceEventsCore reorders races, requiring full coverage and no duplicates.
func ReorderRaceEventsCore(ctx context.Context, actor *auth.Actor, p *ReorderRaceEventsRequest) (*ReorderRaceEventsResponse, error) {
	if _, err := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionUpdate); err != nil {
		return nil, err
	}
	seqRows, err := q().ListRaceIDSequences(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	var ids []string
	var seqs []int
	for _, sr := range seqRows {
		ids = append(ids, sr.ID)
		seqs = append(seqs, int(sr.Sequence))
	}
	existing := map[string]bool{}
	for _, id := range ids {
		existing[id] = true
	}
	seen := map[string]bool{}
	for _, id := range p.OrderedRaceIDs {
		if seen[id] {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "duplicate race IDs are not allowed in the payload"}
		}
		seen[id] = true
	}
	if len(p.OrderedRaceIDs) != len(ids) {
		return nil, &errs.Error{Code: errs.InvalidArgument,
			Message: fmt.Sprintf("payload must contain exactly all %d race IDs associated with this event", len(ids))}
	}
	for _, id := range p.OrderedRaceIDs {
		if !existing[id] {
			return nil, &errs.Error{Code: errs.InvalidArgument,
				Message: fmt.Sprintf("race ID %q does not belong to event %q", id, p.EventID)}
		}
	}
	needsUpdate := false
	for i := range ids {
		if ids[i] != p.OrderedRaceIDs[i] || seqs[i] != i+1 {
			needsUpdate = true
			break
		}
	}
	if needsUpdate {
		stx, err := std().BeginTx(ctx, nil)
		if err != nil {
			return nil, err
		}
		defer stx.Rollback()
		qq := q().WithTx(stx)
		seqs32 := make([]int32, len(p.OrderedRaceIDs))
		for i := range p.OrderedRaceIDs {
			seqs32[i] = int32(i + 1)
		}
		if err := qq.UpdateRaceSequencesBatch(ctx, sqlc.UpdateRaceSequencesBatchParams{
			Column1: p.OrderedRaceIDs,
			Column2: seqs32,
		}); err != nil {
			return nil, err
		}
		if err := stx.Commit(); err != nil {
			return nil, err
		}
	}
	return ListRaceEventsCore(ctx, &ListRaceEventsQuery{EventID: p.EventID})
}

//encore:api auth method=PUT path=/api/race-events-reorder
func ReorderRaceEvents(ctx context.Context, p *ReorderRaceEventsRequest) (*ReorderRaceEventsResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return ReorderRaceEventsCore(ctx, actor, p)
}

// --- List / get ---

// ListRaceEventsQuery lists races of an event ordered by sequence.
type ListRaceEventsQuery struct {
	EventID string `query:"eventId"`
}

// ListRaceEventsCore returns all races of an event with members.
func ListRaceEventsCore(ctx context.Context, q *ListRaceEventsQuery) (*ReorderRaceEventsResponse, error) {
	rows, err := sqlc.New(std()).ListRaceEventRows(ctx, q.EventID)
	if err != nil {
		return nil, err
	}
	var raceRows []*raceEventRow
	for _, sr := range rows {
		raceRows = append(raceRows, toRaceEventListRow(sr))
	}

	membersByRace, err := loadRaceMembersForEvent(ctx, q.EventID)
	if err != nil {
		return nil, err
	}

	resp := &ReorderRaceEventsResponse{Races: make([]*RaceEventDetail, 0, len(raceRows))}
	for _, r := range raceRows {
		mems := membersByRace[r.ID]
		resp.Races = append(resp.Races, toRaceEventDetail(r, mems))
	}
	return resp, nil
}

//encore:api public method=GET path=/api/race-events-list
func ListRaceEvents(ctx context.Context, q *ListRaceEventsQuery) (*ReorderRaceEventsResponse, error) {
	return ListRaceEventsCore(ctx, q)
}

// RaceEventQuery fetches a single race.
type RaceEventQuery struct {
	EventID string `query:"eventId"`
	RaceID  string `query:"raceId"`
}

//encore:api public method=GET path=/api/race-event
func GetRaceEvent(ctx context.Context, q *RaceEventQuery) (*RaceEventDetail, error) {
	return GetRaceEventCore(ctx, q)
}

// GetRaceEventCore returns a single race within an event.
func GetRaceEventCore(ctx context.Context, q *RaceEventQuery) (*RaceEventDetail, error) {
	r, err := requireRaceEvent(ctx, q.EventID, q.RaceID)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, r)
}

// --- Update ---

// UpdateRaceEventRequest mirrors UpdateRaceEventParams. Pointer fields
// distinguish omitted (nil, leave unchanged) from explicit null (clear).
type UpdateRaceEventRequest struct {
	EventID          string  `json:"eventId"`
	RaceID           string  `json:"raceId"`
	Name             *string `json:"name,omitempty"`
	Sequence         *int    `json:"sequence,omitempty"`
	DistanceMeters   *int    `json:"distanceMeters,omitempty"`
	TrackType        *string `json:"trackType,omitempty"`
	Location         *string `json:"location,omitempty"`
	ScoringType      *int    `json:"scoringType,omitempty"`
	ClearScoringType bool    `json:"clearScoringType,omitempty"`
	Grade            *string `json:"grade,omitempty"`
	ClearGrade       bool    `json:"clearGrade,omitempty"`
	ClassRestriction *string `json:"classRestriction,omitempty"`
	ClearClassRestr  bool    `json:"clearClassRestriction,omitempty"`
	StartsAt         *string `json:"startsAt,omitempty"`
	ClearStartsAt    bool    `json:"clearStartsAt,omitempty"`
	EndsAt           *string `json:"endsAt,omitempty"`
	ClearEndsAt       bool    `json:"clearEndsAt,omitempty"`
	ParticipantLimit  OptInt  `json:"participantLimit,omitempty"`
	MaxMembersPerTeam OptInt  `json:"maxMembersPerTeam,omitempty"`
}

// UpdateRaceEventCore updates editable race fields. A grade change triggers
// points recomputation for the event.
func UpdateRaceEventCore(ctx context.Context, actor *auth.Actor, p *UpdateRaceEventRequest) (*RaceEventDetail, error) {
	existing, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	e, err := requireEventRow(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	if _, err := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionUpdate); err != nil {
		return nil, err
	}
	var limit any
	if existing.ParticipantLimit.Valid {
		limit = int(existing.ParticipantLimit.Int64)
	}
	limitVal := p.ParticipantLimit.Value
	if p.ParticipantLimit.Set {
		if limitVal != nil && !e.GranularParticipation {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "Race participant limit can only be configured for granular events"}
		}
		if limitVal != nil {
			currentCount64, err := q().GetRaceEventMemberCount(ctx, p.RaceID)
			if err != nil {
				return nil, err
			}
			if err := AssertLimitCanBeReduced(int(currentCount64), *limitVal,
				CodeParticipantLimitBelowEnrollment,
				"Participant limit cannot be lower than the current enrollment"); err != nil {
				return nil, err
			}
			limit = *limitVal
		} else {
			limit = nil
		}
	}
	var maxPerTeam sql.NullInt32
	if existing.MaxMembersPerTeam.Valid {
		maxPerTeam = sql.NullInt32{Int32: int32(existing.MaxMembersPerTeam.Int64), Valid: true}
	}
	if p.MaxMembersPerTeam.Set {
		if p.MaxMembersPerTeam.Value != nil {
			if !e.IsTeamEvent {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: "maxMembersPerTeam can only be configured for team-based events"}
			}
			if *p.MaxMembersPerTeam.Value < 1 {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: "maxMembersPerTeam must be at least 1"}
			}
			maxPerTeam = sql.NullInt32{Int32: int32(*p.MaxMembersPerTeam.Value), Valid: true}
		} else {
			maxPerTeam = sql.NullInt32{}
		}
	}
	triggerRecomputation := false
	if p.Grade != nil {
		var oldGrade string
		if existing.Grade.Valid {
			oldGrade = existing.Grade.String
		}
		if *p.Grade != oldGrade {
			triggerRecomputation = true
		}
	}
	startsAt := existing.StartsAt
	if p.ClearStartsAt {
		startsAt = nil
	} else if p.StartsAt != nil {
		parsed, perr := parseTimePtr(p.StartsAt)
		if perr != nil {
			return nil, perr
		}
		startsAt = parsed
	}
	endsAt := existing.EndsAt
	if p.ClearEndsAt {
		endsAt = nil
	} else if p.EndsAt != nil {
		endsAt, err = parseTimePtr(p.EndsAt)
		if err != nil {
			return nil, err
		}
	}
	name := existing.Name
	if p.Name != nil {
		name = *p.Name
	}
	seq := existing.Sequence
	if p.Sequence != nil {
		seq = *p.Sequence
	}
	distance := existing.DistanceMeters
	if p.DistanceMeters != nil {
		distance = *p.DistanceMeters
	}
	trackType := existing.TrackType
	if p.TrackType != nil {
		trackType = *p.TrackType
	}
	location := existing.Location
	if p.Location != nil {
		location = *p.Location
	}
	var scoringType sql.NullInt16
	if existing.ScoringType.Valid {
		scoringType = sql.NullInt16{Int16: int16(existing.ScoringType.Int64), Valid: true}
	}
	if p.ClearScoringType {
		scoringType = sql.NullInt16{}
	} else if p.ScoringType != nil {
		scoringType = sql.NullInt16{Int16: int16(*p.ScoringType), Valid: true}
	}
	var grade sql.NullString
	if existing.Grade.Valid {
		grade = existing.Grade
	}
	if p.ClearGrade {
		grade = sql.NullString{}
	} else if p.Grade != nil {
		grade = sql.NullString{String: *p.Grade, Valid: true}
	}
	var classRestr any
	if existing.ClassRestriction.Valid {
		classRestr = existing.ClassRestriction.String
	}
	if p.ClearClassRestr {
		classRestr = nil
	} else if p.ClassRestriction != nil {
		classRestr = *p.ClassRestriction
	}
	now := time.Now().UTC()
	var participantLimit sql.NullInt32
	if limit != nil {
		participantLimit = sql.NullInt32{Int32: int32(limit.(int)), Valid: true}
	}
	if err := q().UpdateRaceEvent(ctx, sqlc.UpdateRaceEventParams{
		Name: name, Sequence: int32(seq), DistanceMeters: int32(distance),
		TrackType: trackType, Location: location, ScoringType: scoringType,
		Grade: grade, ClassRestriction: classRestr,
		StartsAt: nullTimeFromPtr(startsAt), EndsAt: nullTimeFromPtr(endsAt),
		ParticipantLimit: participantLimit, MaxMembersPerTeam: maxPerTeam, UpdatedAt: now, ID: p.RaceID,
	}); err != nil {
		return nil, err
	}
	if triggerRecomputation {
		if err := recomputeEventPoints(ctx, p.EventID); err != nil {
			return nil, err
		}
	}
	updated, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, updated)
}

//encore:api auth method=PATCH path=/api/race-events
func UpdateRaceEvent(ctx context.Context, p *UpdateRaceEventRequest) (*RaceEventDetail, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return UpdateRaceEventCore(ctx, actor, p)
}

// --- Delete ---

// DeleteRaceEventRequest mirrors DeleteRaceEventParams.
type DeleteRaceEventRequest struct {
	EventID string `json:"eventId"`
	RaceID  string `json:"raceId"`
}

// DeleteRaceEventResponse reports deletion.
type DeleteRaceEventResponse struct {
	Deleted bool `json:"deleted"`
}

// DeleteRaceEventCore deletes a race and its results (cascade).
func DeleteRaceEventCore(ctx context.Context, actor *auth.Actor, p *DeleteRaceEventRequest) (*DeleteRaceEventResponse, error) {
	if _, err := requireRaceEvent(ctx, p.EventID, p.RaceID); err != nil {
		return nil, err
	}
	if _, err := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionDelete); err != nil {
		return nil, err
	}
	if err := q().DeleteRaceEvent(ctx, p.RaceID); err != nil {
		return nil, err
	}
	return &DeleteRaceEventResponse{Deleted: true}, nil
}

//encore:api auth method=DELETE path=/api/race-events
func DeleteRaceEvent(ctx context.Context, p *DeleteRaceEventRequest) (*DeleteRaceEventResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return DeleteRaceEventCore(ctx, actor, p)
}

// --- Race members ---

// RaceMemberRequest carries event/race/user ids for member mutations.
type RaceMemberRequest struct {
	EventID string `json:"eventId"`
	RaceID  string `json:"raceId"`
	UserID  string `json:"userId"`
}

// AddRaceEventMemberCore registers a participant for a race. The user must be
// an event member first; class restriction and capacity limits are enforced.
func AddRaceEventMemberCore(ctx context.Context, actor *auth.Actor, p *RaceMemberRequest) (*RaceEventDetail, error) {
	exists, err := q().UserExists(ctx, p.UserID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, &errs.Error{Code: errs.NotFound, Message: "user not found"}
	}
	stx, err := std().BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer stx.Rollback()
	qq := q().WithTx(stx)
	erow, err := qq.GetEventRow(ctx, p.EventID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "event not found"}
	}
	if err != nil {
		return nil, err
	}
	userTier, err := getOrgUserTier(ctx, qq, erow.OrganizationId, p.UserID)
	if err != nil {
		return nil, err
	}
	e := toEventRow(erow)
	if e.Status == "CONCLUDED" {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "race lineups are frozen once an event has concluded"}
	}
	rrow, err := qq.GetRaceEventRow(ctx, p.RaceID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && rrow.EventId != p.EventID) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "race not found"}
	}
	if err != nil {
		return nil, err
	}
	r := toRaceEventRow(rrow)
	memberExists, err := qq.EventMemberExists(ctx, sqlc.EventMemberExistsParams{
		EventId: p.EventID, UserId: p.UserID,
	})
	if err != nil {
		return nil, err
	}
	var memberTeamID sql.NullString
	if e.IsTeamEvent {
		if !memberExists {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "competitor must be registered on a team's PRIMARY roster for this team-based event"}
		}
		teamRole, err := qq.GetEventMemberTeamRole(ctx, sqlc.GetEventMemberTeamRoleParams{
			EventId: p.EventID, UserId: p.UserID,
		})
		if err != nil {
			return nil, err
		}
		if !teamRole.TeamId.Valid || !teamRole.RosterRole.Valid || teamRole.RosterRole.String != RosterRolePrimary {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only PRIMARY roster members can be added to race lineups; sub in this BACKUP member to PRIMARY first"}
		}
		memberTeamID = teamRole.TeamId
	}

	// Event Admins can always manage race lineups; on team events, Team Admins of the
	// racer's registered team can also manage unstarted race lineups while signups are open.
	if _, permErr := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionUpdate); permErr != nil {
		if !e.IsTeamEvent || !memberTeamID.Valid || actor == nil {
			return nil, permErr
		}
		isTeamAdmin, err := qq.IsUserTeamAdmin(ctx, sqlc.IsUserTeamAdminParams{
			TeamId: memberTeamID.String, UserId: actor.UserID,
		})
		if err != nil {
			return nil, err
		}
		if !isTeamAdmin {
			return nil, permErr
		}
		if e.SignupsLocked {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "signups are locked for this event"}
		}
		if e.Status != "PENDING" && e.Status != "ONGOING" {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "event is not open for team lineup changes"}
		}
		if r.StartsAt != nil {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "cannot modify race lineup after the race has started"}
		}
	}

	if !e.IsTeamEvent && !memberExists && !e.GranularParticipation {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "user is not a member of this event"}
	}
	if !isEligibleTier(userTier, raceRestriction(r, e)) {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "participant class tier does not satisfy the race class restriction"}
	}
	raceMemberExists, err := qq.RaceMemberExists(ctx, sqlc.RaceMemberExistsParams{
		RaceEventId: p.RaceID, UserId: p.UserID,
	})
	if err != nil {
		return nil, err
	}
	if !raceMemberExists {
		if r.ParticipantLimit.Valid {
			currentCount, err := qq.GetRaceEventMemberCount(ctx, p.RaceID)
			if err != nil {
				return nil, err
			}
			if currentCount >= r.ParticipantLimit.Int64 {
				return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "Race participant capacity has been reached",
					Details: detailsMap{"code": CodeRaceParticipantLimitReached, "limit": int(r.ParticipantLimit.Int64), "currentCount": int(currentCount)}}
			}
		}
		if e.IsTeamEvent && r.MaxMembersPerTeam.Valid && memberTeamID.Valid {
			teamCount, err := qq.CountRaceMembersForTeam(ctx, sqlc.CountRaceMembersForTeamParams{
				RaceEventId: p.RaceID,
				TeamId:      memberTeamID,
			})
			if err != nil {
				return nil, err
			}
			if teamCount >= r.MaxMembersPerTeam.Int64 {
				return nil, &errs.Error{
					Code:    errs.FailedPrecondition,
					Message: fmt.Sprintf("team has reached the maximum of %d racer(s) allowed in this race", r.MaxMembersPerTeam.Int64),
				}
			}
		}
		if e.MaxConcurrentRaceParticipations.Valid {
			joinedCount, err := qq.GetActiveRaceCountForUser(ctx, sqlc.GetActiveRaceCountForUserParams{
				UserId: p.UserID, EventId: p.EventID,
			})
			if err != nil {
				return nil, err
			}
			if joinedCount >= e.MaxConcurrentRaceParticipations.Int64 {
				return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "User maximum race enrollment count reached",
					Details: detailsMap{"code": CodeGranularUserRaceLimitReached, "limit": int(e.MaxConcurrentRaceParticipations.Int64), "currentCount": int(joinedCount)}}
			}
		}
		if !memberExists && e.GranularParticipation {
			if err := qq.InsertEventMemberSimple(ctx, sqlc.InsertEventMemberSimpleParams{
				ID: "eventmember-" + newID()[:8], EventId: p.EventID, UserId: p.UserID,
			}); err != nil {
				return nil, err
			}
		}
		if err := qq.InsertRaceEventMember(ctx, sqlc.InsertRaceEventMemberParams{
			ID: "racemember-" + newID()[:8], RaceEventId: p.RaceID, UserId: p.UserID,
		}); err != nil {
			return nil, err
		}
	}
	if err := EnsureEventStandingsRow(ctx, p.EventID, p.UserID, e.ScoringType); err != nil {
		return nil, err
	}
	if err := stx.Commit(); err != nil {
		return nil, err
	}
	rr, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, rr)
}

//encore:api auth method=POST path=/api/race-event-members
func AddRaceEventMember(ctx context.Context, p *RaceMemberRequest) (*RaceEventDetail, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return AddRaceEventMemberCore(ctx, actor, p)
}

// removeRaceMemberUser removes a user from a race and handles granular participation cleanup.
func removeRaceMemberUser(ctx context.Context, e *eventRow, eventID, raceID, userID string) error {
	memberExists, err := q().EventMemberExists(ctx, sqlc.EventMemberExistsParams{
		EventId: eventID, UserId: userID,
	})
	if err != nil {
		return err
	}
	if !memberExists {
		return &errs.Error{Code: errs.FailedPrecondition, Message: "user is not a member of this event"}
	}
	if err := q().DeleteRaceEventMember(ctx, sqlc.DeleteRaceEventMemberParams{
		RaceEventId: raceID, UserId: userID,
	}); err != nil {
		return err
	}
	if e.GranularParticipation && !e.IsTeamEvent {
		activeCount64, err := q().GetActiveRaceCountForUser(ctx, sqlc.GetActiveRaceCountForUserParams{
			UserId: userID, EventId: eventID,
		})
		if err != nil {
			return err
		}
		if activeCount64 == 0 {
			if err := RemoveMemberFromEvent(ctx, eventID, userID); err != nil {
				return err
			}
		}
	}
	return nil
}

// RemoveRaceEventMemberCore removes a participant from a race. On granular
// individual events, losing the last race membership also removes event membership.
func RemoveRaceEventMemberCore(ctx context.Context, actor *auth.Actor, p *RaceMemberRequest) (*RaceEventDetail, error) {
	e, err := requireEventRow(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	if e.Status == "CONCLUDED" {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "race lineups are frozen once an event has concluded"}
	}
	r, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	if _, permErr := auth.RequireEventPermission(ctx, actor, p.EventID, auth.ActionUpdate); permErr != nil {
		if !e.IsTeamEvent || actor == nil {
			return nil, permErr
		}
		teamRole, err := q().GetEventMemberTeamRole(ctx, sqlc.GetEventMemberTeamRoleParams{
			EventId: p.EventID, UserId: p.UserID,
		})
		if err != nil || !teamRole.TeamId.Valid {
			return nil, permErr
		}
		isTeamAdmin, err := q().IsUserTeamAdmin(ctx, sqlc.IsUserTeamAdminParams{
			TeamId: teamRole.TeamId.String, UserId: actor.UserID,
		})
		if err != nil {
			return nil, err
		}
		if !isTeamAdmin {
			return nil, permErr
		}
		if e.SignupsLocked {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "signups are locked for this event"}
		}
		if e.Status != "PENDING" && e.Status != "ONGOING" {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "event is not open for team lineup changes"}
		}
		if r.StartsAt != nil {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "cannot modify race lineup after the race has started"}
		}
	}
	if err := removeRaceMemberUser(ctx, e, p.EventID, p.RaceID, p.UserID); err != nil {
		return nil, err
	}
	rr, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, rr)
}

//encore:api auth method=DELETE path=/api/race-event-members
func RemoveRaceEventMember(ctx context.Context, p *RaceMemberRequest) (*RaceEventDetail, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return RemoveRaceEventMemberCore(ctx, actor, p)
}

// RaceMembersQuery lists participants of a race.
type RaceMembersQuery struct {
	EventID string `query:"eventId"`
	RaceID  string `query:"raceId"`
}

// RaceMembersResponse wraps the member list.
type RaceMembersResponse struct {
	Members []RaceEventMemberView `json:"members"`
}

//encore:api public method=GET path=/api/race-event-members-list
func ListRaceEventMembers(ctx context.Context, q *RaceMembersQuery) (*RaceMembersResponse, error) {
	return ListRaceEventMembersCore(ctx, q)
}

// ListRaceEventMembersCore returns registered participants for a race.
func ListRaceEventMembersCore(ctx context.Context, q *RaceMembersQuery) (*RaceMembersResponse, error) {
	if _, err := requireRaceEvent(ctx, q.EventID, q.RaceID); err != nil {
		return nil, err
	}
	members, err := loadRaceMembers(ctx, q.RaceID)
	if err != nil {
		return nil, err
	}
	return &RaceMembersResponse{Members: members}, nil
}

// --- Join / leave (self-service) ---

// RaceJoinRequest carries event/race ids.
type RaceJoinRequest struct {
	EventID string `json:"eventId"`
	RaceID  string `json:"raceId"`
}

// JoinRaceEventCore lets the caller join a race. On granular events the
// caller is auto-joined to the parent event.
func JoinRaceEventCore(ctx context.Context, actor *auth.Actor, p *RaceJoinRequest) (*RaceEventDetail, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	userID := actor.UserID
	exists, err := q().UserExists(ctx, userID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, &errs.Error{Code: errs.NotFound, Message: "user not found"}
	}
	stx, err := std().BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer stx.Rollback()
	qq := q().WithTx(stx)
	erow, err := qq.GetEventRow(ctx, p.EventID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "event not found"}
	}
	if err != nil {
		return nil, err
	}
	userTier, err := getOrgUserTier(ctx, qq, erow.OrganizationId, userID)
	if err != nil {
		return nil, err
	}
	e := toEventRow(erow)
	if e.Status == "CONCLUDED" {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "race lineups are frozen once an event has concluded"}
	}
	if e.SignupsLocked {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "signups are locked for this event"}
	}
	rrow, err := qq.GetRaceEventRow(ctx, p.RaceID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && rrow.EventId != p.EventID) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "race not found"}
	}
	if err != nil {
		return nil, err
	}
	r := toRaceEventRow(rrow)
	memberExists, err := qq.EventMemberExists(ctx, sqlc.EventMemberExistsParams{
		EventId: p.EventID, UserId: userID,
	})
	if err != nil {
		return nil, err
	}
	var memberTeamID sql.NullString
	if e.IsTeamEvent {
		if !memberExists {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "you must be registered on a team's PRIMARY roster to join races in this team-based event"}
		}
		teamRole, err := qq.GetEventMemberTeamRole(ctx, sqlc.GetEventMemberTeamRoleParams{
			EventId: p.EventID, UserId: userID,
		})
		if err != nil {
			return nil, err
		}
		if !teamRole.TeamId.Valid || !teamRole.RosterRole.Valid || teamRole.RosterRole.String != RosterRolePrimary {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only PRIMARY roster members can join race lineups; ask an admin to sub you into the primary roster"}
		}
		memberTeamID = teamRole.TeamId
	} else if !memberExists && !e.GranularParticipation {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "user is not a member of this event"}
	}
	if !isEligibleTier(userTier, raceRestriction(r, e)) {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "participant class tier does not satisfy the race class restriction"}
	}
	if err := checkMinRatingEligibility(ctx, qq, e.MinRating, userID); err != nil {
		return nil, err
	}
	raceMemberExists, err := qq.RaceMemberExists(ctx, sqlc.RaceMemberExistsParams{
		RaceEventId: p.RaceID, UserId: userID,
	})
	if err != nil {
		return nil, err
	}
	if !raceMemberExists {
		if r.ParticipantLimit.Valid {
			currentCount, err := qq.GetRaceEventMemberCount(ctx, p.RaceID)
			if err != nil {
				return nil, err
			}
			if currentCount >= r.ParticipantLimit.Int64 {
				return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "Race participant capacity has been reached",
					Details: detailsMap{"code": CodeRaceParticipantLimitReached, "limit": int(r.ParticipantLimit.Int64), "currentCount": int(currentCount)}}
			}
		}
		if e.IsTeamEvent && r.MaxMembersPerTeam.Valid && memberTeamID.Valid {
			teamCount, err := qq.CountRaceMembersForTeam(ctx, sqlc.CountRaceMembersForTeamParams{
				RaceEventId: p.RaceID,
				TeamId:      memberTeamID,
			})
			if err != nil {
				return nil, err
			}
			if teamCount >= r.MaxMembersPerTeam.Int64 {
				return nil, &errs.Error{
					Code:    errs.FailedPrecondition,
					Message: fmt.Sprintf("team has reached the maximum of %d racer(s) allowed in this race", r.MaxMembersPerTeam.Int64),
				}
			}
		}
		if e.MaxConcurrentRaceParticipations.Valid {
			joinedCount, err := qq.GetActiveRaceCountForUser(ctx, sqlc.GetActiveRaceCountForUserParams{
				UserId: userID, EventId: p.EventID,
			})
			if err != nil {
				return nil, err
			}
			if joinedCount >= e.MaxConcurrentRaceParticipations.Int64 {
				return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "User maximum race enrollment count reached",
					Details: detailsMap{"code": CodeGranularUserRaceLimitReached, "limit": int(e.MaxConcurrentRaceParticipations.Int64), "currentCount": int(joinedCount)}}
			}
		}
		if !memberExists && e.GranularParticipation {
			if err := qq.InsertEventMemberSimple(ctx, sqlc.InsertEventMemberSimpleParams{
				ID: "eventmember-" + newID()[:8], EventId: p.EventID, UserId: userID,
			}); err != nil {
				return nil, err
			}
		}
		if err := qq.InsertRaceEventMember(ctx, sqlc.InsertRaceEventMemberParams{
			ID: "racemember-" + newID()[:8], RaceEventId: p.RaceID, UserId: userID,
		}); err != nil {
			return nil, err
		}
	}
	if err := EnsureEventStandingsRow(ctx, p.EventID, userID, e.ScoringType); err != nil {
		return nil, err
	}
	if err := stx.Commit(); err != nil {
		return nil, err
	}
	rr, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, rr)
}

//encore:api auth method=POST path=/api/race-event-join
func JoinRaceEvent(ctx context.Context, p *RaceJoinRequest) (*RaceEventDetail, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return JoinRaceEventCore(ctx, actor, p)
}

// LeaveRaceEventCore lets the caller leave a race. Self-service leave is
// blocked while signups are locked.
func LeaveRaceEventCore(ctx context.Context, actor *auth.Actor, p *RaceJoinRequest) (*RaceEventDetail, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	e, err := requireEventRow(ctx, p.EventID)
	if err != nil {
		return nil, err
	}
	if e.Status == "CONCLUDED" {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "race lineups are frozen once an event has concluded"}
	}
	if e.SignupsLocked {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "signups are locked for this event"}
	}
	if _, err := requireRaceEvent(ctx, p.EventID, p.RaceID); err != nil {
		return nil, err
	}
	if err := removeRaceMemberUser(ctx, e, p.EventID, p.RaceID, actor.UserID); err != nil {
		return nil, err
	}
	rr, err := requireRaceEvent(ctx, p.EventID, p.RaceID)
	if err != nil {
		return nil, err
	}
	return loadRaceDetail(ctx, rr)
}

//encore:api auth method=DELETE path=/api/race-event-join
func LeaveRaceEvent(ctx context.Context, p *RaceJoinRequest) (*RaceEventDetail, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return LeaveRaceEventCore(ctx, actor, p)
}

// raceRestriction returns the effective class restriction for a race,
// falling back to the parent event's restriction.
//
// Mirrors the `race.classRestriction ?? event.classRestriction` fallback in
// ts-legacy/eventmanager/raceevents.ts.
func raceRestriction(r *raceEventRow, e *eventRow) *ClassTier {
	if r.ClassRestriction.Valid {
		t := ClassTier(r.ClassRestriction.String)
		return &t
	}
	if e.ClassRestriction.Valid {
		t := ClassTier(e.ClassRestriction.String)
		return &t
	}
	return nil
}

// isEligibleTier adapts a nullable DB tier to IsEligible.
func isEligibleTier(userTier sql.NullString, restriction *ClassTier) bool {
	var tier *ClassTier
	if userTier.Valid {
		t := ClassTier(userTier.String)
		tier = &t
	}
	return IsEligible(tier, restriction)
}
