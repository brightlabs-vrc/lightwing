package timetrials

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	encoreauth "encore.dev/beta/auth"
	"encore.dev/beta/errs"

	"encore.app/auth"
	"encore.app/shared"
	"encore.app/timetrials/sqlc"
)

// RacecourseView is the public/admin representation of a racecourse with its
// current verified world record summary.
type RacecourseView struct {
	ID                  string  `json:"id"`
	Slug                string  `json:"slug"`
	Name                string  `json:"name"`
	Location            string  `json:"location"`
	DistanceMeters      int     `json:"distanceMeters"`
	TrackType           string  `json:"trackType"`
	VrchatWorldURL      *string `json:"vrchatWorldUrl,omitempty"`
	ThumbnailURL        *string `json:"thumbnailUrl,omitempty"`
	Description         string  `json:"description"`
	IsActive            bool    `json:"isActive"`
	CreatedBy           string  `json:"createdBy"`
	CreatedAt           string  `json:"createdAt"`
	UpdatedAt           string  `json:"updatedAt"`
	WrTimeMs            *int    `json:"wrTimeMs,omitempty"`
	WrTimeFormatted     *string `json:"wrTimeFormatted,omitempty"`
	WrUserID            *string `json:"wrUserId,omitempty"`
	WrUserName          *string `json:"wrUserName,omitempty"`
	WrUserSlug          *string `json:"wrUserSlug,omitempty"`
	WrUserImage         *string `json:"wrUserImage,omitempty"`
	VerifiedRunnerCount int     `json:"verifiedRunnerCount"`
	VerifiedRunCount    int     `json:"verifiedRunCount"`
}

type ListRacecoursesRequest struct {
	IncludeInactive bool   `query:"includeInactive"`
	TrackType       string `query:"trackType"`
}

type ListRacecoursesResponse struct {
	Racecourses []RacecourseView `json:"racecourses"`
}

type GetRacecourseDetailRequest struct {
	Slug string `query:"slug"`
	ID   string `query:"id"`
}

type CreateRacecourseRequest struct {
	Name           string  `json:"name"`
	Slug           *string `json:"slug,omitempty"`
	Location       string  `json:"location"`
	DistanceMeters int     `json:"distanceMeters"`
	TrackType      string  `json:"trackType"`
	VrchatWorldURL *string `json:"vrchatWorldUrl,omitempty"`
	ThumbnailURL   *string `json:"thumbnailUrl,omitempty"`
	Description    string  `json:"description"`
}

type UpdateRacecourseRequest struct {
	ID             string  `json:"id"`
	Name           *string `json:"name,omitempty"`
	Slug           *string `json:"slug,omitempty"`
	Location       *string `json:"location,omitempty"`
	DistanceMeters *int    `json:"distanceMeters,omitempty"`
	TrackType      *string `json:"trackType,omitempty"`
	VrchatWorldURL *string `json:"vrchatWorldUrl,omitempty"`
	ThumbnailURL   *string `json:"thumbnailUrl,omitempty"`
	Description    *string `json:"description,omitempty"`
	IsActive       *bool   `json:"isActive,omitempty"`
}

type DeleteRacecourseRequest struct {
	ID string `json:"id"`
}

func displayName(name string, vrc sql.NullString) string {
	if vrc.Valid && strings.TrimSpace(vrc.String) != "" {
		return strings.TrimSpace(vrc.String)
	}
	return strings.TrimSpace(name)
}

func nullStrPtr(n sql.NullString) *string {
	if !n.Valid || strings.TrimSpace(n.String) == "" {
		return nil
	}
	v := strings.TrimSpace(n.String)
	return &v
}

func strToNull(s *string) sql.NullString {
	if s == nil || strings.TrimSpace(*s) == "" {
		return sql.NullString{Valid: false}
	}
	return sql.NullString{String: strings.TrimSpace(*s), Valid: true}
}

func normalizeTrackType(raw string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "turf":
		return "Turf", nil
	case "dirt":
		return "Dirt", nil
	default:
		return "", &errs.Error{Code: errs.InvalidArgument, Message: "trackType must be 'Turf' or 'Dirt'"}
	}
}

func requireStaff(actor *auth.Actor) error {
	if actor == nil {
		return &errs.Error{Code: errs.Unauthenticated, Message: "authentication required"}
	}
	if !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
		return &errs.Error{Code: errs.PermissionDenied, Message: "event admin or site admin access required"}
	}
	return nil
}

func racecourseViewFromWR(
	id, slug, name, location string,
	distanceMeters int32,
	trackType string,
	vrchatWorldURL, thumbnailURL sql.NullString,
	description string,
	isActive bool,
	createdBy string,
	createdAt, updatedAt time.Time,
	wrTimeMs int32,
	wrUserID string,
	wrUserName, wrUserVrc, wrUserSlug, wrUserImage sql.NullString,
	verifiedRunnerCount, verifiedRunCount int32,
) RacecourseView {
	v := RacecourseView{
		ID:                  id,
		Slug:                slug,
		Name:                name,
		Location:            location,
		DistanceMeters:      int(distanceMeters),
		TrackType:           trackType,
		VrchatWorldURL:      nullStrPtr(vrchatWorldURL),
		ThumbnailURL:        nullStrPtr(thumbnailURL),
		Description:         description,
		IsActive:            isActive,
		CreatedBy:           createdBy,
		CreatedAt:           createdAt.UTC().Format(time.RFC3339),
		UpdatedAt:           updatedAt.UTC().Format(time.RFC3339),
		VerifiedRunnerCount: int(verifiedRunnerCount),
		VerifiedRunCount:    int(verifiedRunCount),
	}
	if wrTimeMs > 0 && wrUserID != "" {
		ms := int(wrTimeMs)
		formatted := FormatTimeMs(ms)
		uid := wrUserID
		uname := displayName(wrUserName.String, wrUserVrc)
		v.WrTimeMs = &ms
		v.WrTimeFormatted = &formatted
		v.WrUserID = &uid
		v.WrUserName = &uname
		v.WrUserSlug = nullStrPtr(wrUserSlug)
		v.WrUserImage = shared.ResolveAvatarURLPtr(wrUserID, nullStrPtr(wrUserImage))
	}
	return v
}

func racecourseViewFromModel(rc sqlc.Racecourse) RacecourseView {
	return RacecourseView{
		ID:             rc.ID,
		Slug:           rc.Slug,
		Name:           rc.Name,
		Location:       rc.Location,
		DistanceMeters: int(rc.DistanceMeters),
		TrackType:      rc.TrackType,
		VrchatWorldURL: nullStrPtr(rc.VrchatWorldUrl),
		ThumbnailURL:   nullStrPtr(rc.ThumbnailUrl),
		Description:    rc.Description,
		IsActive:       rc.IsActive,
		CreatedBy:      rc.CreatedBy,
		CreatedAt:      rc.CreatedAt.UTC().Format(time.RFC3339),
		UpdatedAt:      rc.UpdatedAt.UTC().Format(time.RFC3339),
	}
}

func ensureUniqueRacecourseSlug(ctx context.Context, base string, excludeID string) (string, error) {
	slug := NormalizeSlug(base)
	if slug == "" {
		slug = "course-" + shared.NewID()[:8]
	}
	existing, err := q().GetRacecourseBySlug(ctx, slug)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && existing.ID == excludeID) {
		return slug, nil
	}
	if err != nil {
		return "", err
	}
	return slug + "-" + shared.NewID()[:6], nil
}

// ListRacecourses returns racecourses with current verified WR metadata.
//
//encore:api public method=GET path=/api/timetrials/racecourses
func (s *Service) ListRacecourses(ctx context.Context, p *ListRacecoursesRequest) (*ListRacecoursesResponse, error) {
	return listRacecourses(ctx, p)
}

func listRacecourses(ctx context.Context, p *ListRacecoursesRequest) (*ListRacecoursesResponse, error) {
	includeInactive := false
	trackType := ""
	if p != nil {
		includeInactive = p.IncludeInactive
		trackType = strings.TrimSpace(p.TrackType)
	}
	rows, err := q().ListRacecoursesWithWR(ctx, sqlc.ListRacecoursesWithWRParams{
		IncludeInactive: includeInactive,
		TrackType:       trackType,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to list racecourses")
	}
	out := make([]RacecourseView, 0, len(rows))
	for _, r := range rows {
		out = append(out, racecourseViewFromWR(
			r.ID, r.Slug, r.Name, r.Location, r.DistanceMeters, r.TrackType,
			r.VrchatWorldUrl, r.ThumbnailUrl, r.Description, r.IsActive,
			r.CreatedBy, r.CreatedAt, r.UpdatedAt,
			r.WrTimeMs, r.WrUserID, r.WrUserName, r.WrUserVrc, r.WrUserSlug, r.WrUserImage,
			r.VerifiedRunnerCount, r.VerifiedRunCount,
		))
	}
	return &ListRacecoursesResponse{Racecourses: out}, nil
}

// GetRacecourseDetail returns a single racecourse by slug or ID with WR metadata.
//
//encore:api public method=GET path=/api/timetrials/racecourses/detail
func (s *Service) GetRacecourseDetail(ctx context.Context, p *GetRacecourseDetailRequest) (*RacecourseView, error) {
	return getRacecourseDetail(ctx, p)
}

func getRacecourseDetail(ctx context.Context, p *GetRacecourseDetailRequest) (*RacecourseView, error) {
	key := ""
	if p != nil {
		if strings.TrimSpace(p.Slug) != "" {
			key = strings.TrimSpace(p.Slug)
		} else if strings.TrimSpace(p.ID) != "" {
			key = strings.TrimSpace(p.ID)
		}
	}
	if key == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "slug or id is required"}
	}
	r, err := q().GetRacecourseWithWRBySlugOrID(ctx, key)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "racecourse not found"}
	}
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load racecourse")
	}
	v := racecourseViewFromWR(
		r.ID, r.Slug, r.Name, r.Location, r.DistanceMeters, r.TrackType,
		r.VrchatWorldUrl, r.ThumbnailUrl, r.Description, r.IsActive,
		r.CreatedBy, r.CreatedAt, r.UpdatedAt,
		r.WrTimeMs, r.WrUserID, r.WrUserName, r.WrUserVrc, r.WrUserSlug, r.WrUserImage,
		r.VerifiedRunnerCount, r.VerifiedRunCount,
	)
	return &v, nil
}

// CreateRacecourse creates a new racecourse (EVENT_ADMIN or SITE_ADMIN).
//
//encore:api auth method=POST path=/api/timetrials/racecourses
func (s *Service) CreateRacecourse(ctx context.Context, p *CreateRacecourseRequest) (*RacecourseView, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return createRacecourse(ctx, actor, p)
}

func createRacecourse(ctx context.Context, actor *auth.Actor, p *CreateRacecourseRequest) (*RacecourseView, error) {
	if err := requireStaff(actor); err != nil {
		return nil, err
	}
	if p == nil {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "request body is required"}
	}
	name := strings.TrimSpace(p.Name)
	if name == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "name is required"}
	}
	if p.DistanceMeters <= 0 {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "distanceMeters must be positive"}
	}
	trackType, err := normalizeTrackType(p.TrackType)
	if err != nil {
		return nil, err
	}
	if p.VrchatWorldURL != nil && strings.TrimSpace(*p.VrchatWorldURL) != "" {
		if _, err := ValidateHTTPURL(*p.VrchatWorldURL); err != nil {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "vrchatWorldUrl " + err.Error()}
		}
	}
	if p.ThumbnailURL != nil && strings.TrimSpace(*p.ThumbnailURL) != "" {
		if _, err := ValidateHTTPURL(*p.ThumbnailURL); err != nil {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "thumbnailUrl " + err.Error()}
		}
	}

	rawSlug := name
	if p.Slug != nil && strings.TrimSpace(*p.Slug) != "" {
		rawSlug = *p.Slug
	}
	slug, err := ensureUniqueRacecourseSlug(ctx, rawSlug, "")
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to generate slug")
	}

	rc, err := q().CreateRacecourse(ctx, sqlc.CreateRacecourseParams{
		ID:             shared.NewID(),
		Slug:           slug,
		Name:           name,
		Location:       strings.TrimSpace(p.Location),
		DistanceMeters: int32(p.DistanceMeters),
		TrackType:      trackType,
		VrchatWorldUrl: strToNull(p.VrchatWorldURL),
		ThumbnailUrl:   strToNull(p.ThumbnailURL),
		Description:    strings.TrimSpace(p.Description),
		IsActive:       true,
		CreatedBy:      actor.UserID,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to create racecourse")
	}
	v := racecourseViewFromModel(rc)
	return &v, nil
}

// UpdateRacecourse updates an existing racecourse or archives/unarchives it.
//
//encore:api auth method=POST path=/api/timetrials/racecourses/update
func (s *Service) UpdateRacecourse(ctx context.Context, p *UpdateRacecourseRequest) (*RacecourseView, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return updateRacecourse(ctx, actor, p)
}

func updateRacecourse(ctx context.Context, actor *auth.Actor, p *UpdateRacecourseRequest) (*RacecourseView, error) {
	if err := requireStaff(actor); err != nil {
		return nil, err
	}
	if p == nil || strings.TrimSpace(p.ID) == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "id is required"}
	}
	existing, err := q().GetRacecourseByID(ctx, strings.TrimSpace(p.ID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "racecourse not found"}
	}
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load racecourse")
	}

	name := existing.Name
	if p.Name != nil {
		trimmed := strings.TrimSpace(*p.Name)
		if trimmed == "" {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "name cannot be empty"}
		}
		name = trimmed
	}

	slug := existing.Slug
	if p.Slug != nil && strings.TrimSpace(*p.Slug) != "" {
		nextSlug, sErr := ensureUniqueRacecourseSlug(ctx, *p.Slug, existing.ID)
		if sErr != nil {
			return nil, errs.WrapCode(sErr, errs.Internal, "failed to validate slug")
		}
		slug = nextSlug
	}

	location := existing.Location
	if p.Location != nil {
		location = strings.TrimSpace(*p.Location)
	}

	distance := existing.DistanceMeters
	if p.DistanceMeters != nil {
		if *p.DistanceMeters <= 0 {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "distanceMeters must be positive"}
		}
		distance = int32(*p.DistanceMeters)
	}

	trackType := existing.TrackType
	if p.TrackType != nil {
		tt, tErr := normalizeTrackType(*p.TrackType)
		if tErr != nil {
			return nil, tErr
		}
		trackType = tt
	}

	vrcURL := existing.VrchatWorldUrl
	if p.VrchatWorldURL != nil {
		if strings.TrimSpace(*p.VrchatWorldURL) != "" {
			if _, uErr := ValidateHTTPURL(*p.VrchatWorldURL); uErr != nil {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: "vrchatWorldUrl " + uErr.Error()}
			}
		}
		vrcURL = strToNull(p.VrchatWorldURL)
	}

	thumbURL := existing.ThumbnailUrl
	if p.ThumbnailURL != nil {
		if strings.TrimSpace(*p.ThumbnailURL) != "" {
			if _, uErr := ValidateHTTPURL(*p.ThumbnailURL); uErr != nil {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: "thumbnailUrl " + uErr.Error()}
			}
		}
		thumbURL = strToNull(p.ThumbnailURL)
	}

	description := existing.Description
	if p.Description != nil {
		description = strings.TrimSpace(*p.Description)
	}

	isActive := existing.IsActive
	if p.IsActive != nil {
		isActive = *p.IsActive
	}

	updated, err := q().UpdateRacecourse(ctx, sqlc.UpdateRacecourseParams{
		ID:             existing.ID,
		Slug:           slug,
		Name:           name,
		Location:       location,
		DistanceMeters: distance,
		TrackType:      trackType,
		VrchatWorldUrl: vrcURL,
		ThumbnailUrl:   thumbURL,
		Description:    description,
		IsActive:       isActive,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to update racecourse")
	}
	v := racecourseViewFromModel(updated)
	return &v, nil
}

// DeleteRacecourse permanently deletes a racecourse (SITE_ADMIN only, and only
// when it has zero approved records; otherwise archive it via UpdateRacecourse).
//
//encore:api auth method=POST path=/api/timetrials/racecourses/delete
func (s *Service) DeleteRacecourse(ctx context.Context, p *DeleteRacecourseRequest) error {
	actor := encoreauth.Data().(*auth.Actor)
	return deleteRacecourse(ctx, actor, p)
}

func deleteRacecourse(ctx context.Context, actor *auth.Actor, p *DeleteRacecourseRequest) error {
	if actor == nil {
		return &errs.Error{Code: errs.Unauthenticated, Message: "authentication required"}
	}
	if !auth.IsSiteAdmin(actor.SiteRole) {
		return &errs.Error{Code: errs.PermissionDenied, Message: "site admin access required to delete a racecourse"}
	}
	if p == nil || strings.TrimSpace(p.ID) == "" {
		return &errs.Error{Code: errs.InvalidArgument, Message: "id is required"}
	}
	id := strings.TrimSpace(p.ID)
	approvedCount, err := q().CountApprovedSubmissionsForRacecourse(ctx, id)
	if err != nil {
		return errs.WrapCode(err, errs.Internal, "failed to check approved submissions")
	}
	if approvedCount > 0 {
		return &errs.Error{
			Code:    errs.FailedPrecondition,
			Message: "cannot delete a racecourse with verified records; archive it instead",
		}
	}
	if err := q().DeleteRacecourse(ctx, id); err != nil {
		return errs.WrapCode(err, errs.Internal, "failed to delete racecourse")
	}
	return nil
}
