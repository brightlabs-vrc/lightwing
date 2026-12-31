package timetrials

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	encoreauth "encore.dev/beta/auth"
	"encore.dev/beta/errs"

	"encore.app/auth"
	"encore.app/shared"
	"encore.app/timetrials/sqlc"
)

const (
	maxPendingSubmissionsPerCourse = 3
	submissionCooldown             = 6 * time.Hour
)

// SubmissionView represents a time trial submission (for My Submissions and Admin Queue).
type SubmissionView struct {
	ID                       string  `json:"id"`
	RacecourseID             string  `json:"racecourseId"`
	RacecourseName           string  `json:"racecourseName"`
	RacecourseSlug           string  `json:"racecourseSlug"`
	RacecourseDistanceMeters int     `json:"racecourseDistanceMeters"`
	RacecourseTrackType      string  `json:"racecourseTrackType"`
	UserID                   string  `json:"userId"`
	UserName                 string  `json:"userName,omitempty"`
	UserSlug                 *string `json:"userSlug,omitempty"`
	UserImage                *string `json:"userImage,omitempty"`
	UserSiteRole             string  `json:"userSiteRole,omitempty"`
	TimeMs                   int     `json:"timeMs"`
	TimeFormatted            string  `json:"timeFormatted"`
	EvidenceURL              *string `json:"evidenceUrl,omitempty"`
	EvidenceImageURL         *string `json:"evidenceImageUrl,omitempty"`
	Notes                    string  `json:"notes"`
	Status                   string  `json:"status"`
	ReviewedBy               *string `json:"reviewedBy,omitempty"`
	ReviewedByName           *string `json:"reviewedByName,omitempty"`
	ReviewedBySlug           *string `json:"reviewedBySlug,omitempty"`
	ReviewedAt               *string `json:"reviewedAt,omitempty"`
	ReviewNote               string  `json:"reviewNote"`
	CurrentWrMs              *int    `json:"currentWrMs,omitempty"`
	CurrentWrFormatted       *string `json:"currentWrFormatted,omitempty"`
	UserPbMs                 *int    `json:"userPbMs,omitempty"`
	UserPbFormatted          *string `json:"userPbFormatted,omitempty"`
	CreatedAt                string  `json:"createdAt"`
	UpdatedAt                string  `json:"updatedAt"`
}

type SubmitTimeTrialRequest struct {
	RacecourseID     string  `json:"racecourseId"`
	TimeMs           *int    `json:"timeMs,omitempty"`
	TimeFormatted    *string `json:"timeFormatted,omitempty"`
	EvidenceURL      *string `json:"evidenceUrl,omitempty"`
	EvidenceImageURL *string `json:"evidenceImageUrl,omitempty"`
	Notes            string  `json:"notes"`
}

type WithdrawSubmissionRequest struct {
	ID string `json:"id"`
}

type ListMySubmissionsResponse struct {
	Submissions []SubmissionView `json:"submissions"`
}

type ListAdminQueueRequest struct {
	Status       string `query:"status"` // "PENDING" (default), "APPROVED", "REJECTED", or "ALL"
	RacecourseID string `query:"racecourseId"`
	Search       string `query:"search"`
	Limit        int    `query:"limit"`
	Offset       int    `query:"offset"`
}

type ListAdminQueueResponse struct {
	Submissions  []SubmissionView `json:"submissions"`
	PendingCount int              `json:"pendingCount"`
}

type ReviewTimeTrialRequest struct {
	SubmissionID string `json:"submissionId"`
	Action       string `json:"action"` // "APPROVE" | "REJECT" | "REVOKE"
	ReviewNote   string `json:"reviewNote"`
}

func nullTimeRFC3339Ptr(t sql.NullTime) *string {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC().Format(time.RFC3339)
	return &v
}

// SubmitTimeTrial lets an authenticated user submit a time trial run with
// required evidence (at least one of video URL or uploaded screenshot; both allowed).
//
//encore:api auth method=POST path=/api/timetrials/submissions
func (s *Service) SubmitTimeTrial(ctx context.Context, p *SubmitTimeTrialRequest) (*SubmissionView, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return submitTimeTrial(ctx, actor, p)
}

func submitTimeTrial(ctx context.Context, actor *auth.Actor, p *SubmitTimeTrialRequest) (*SubmissionView, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "authentication required"}
	}
	if p == nil || strings.TrimSpace(p.RacecourseID) == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "racecourseId is required"}
	}

	var timeMs int
	if p.TimeMs != nil && *p.TimeMs > 0 {
		timeMs = *p.TimeMs
	} else if p.TimeFormatted != nil && strings.TrimSpace(*p.TimeFormatted) != "" {
		parsed, err := ParseTimeMs(*p.TimeFormatted)
		if err != nil {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: err.Error()}
		}
		timeMs = parsed
	} else {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "timeMs or timeFormatted is required"}
	}

	evidenceURL := ""
	if p.EvidenceURL != nil && strings.TrimSpace(*p.EvidenceURL) != "" {
		validated, err := ValidateHTTPURL(*p.EvidenceURL)
		if err != nil {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "evidenceUrl " + err.Error()}
		}
		evidenceURL = validated
	}

	evidenceImageURL := ""
	if p.EvidenceImageURL != nil && strings.TrimSpace(*p.EvidenceImageURL) != "" {
		validated, err := ValidateHTTPURL(*p.EvidenceImageURL)
		if err != nil {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "evidenceImageUrl " + err.Error()}
		}
		evidenceImageURL = validated
	}

	if evidenceURL == "" && evidenceImageURL == "" {
		return nil, &errs.Error{
			Code:    errs.InvalidArgument,
			Message: "at least one form of evidence (screenshot or video URL) is required",
		}
	}

	rc, err := q().GetRacecourseByID(ctx, strings.TrimSpace(p.RacecourseID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "racecourse not found"}
	}
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load racecourse")
	}
	if !rc.IsActive {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "this racecourse is archived and no longer accepting submissions"}
	}

	// Enforce 1 submission per 6 hours per user across all racecourses.
	lastSubmittedAt, err := q().GetUserLatestSubmissionTime(ctx, actor.UserID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, errs.WrapCode(err, errs.Internal, "failed to check submission cooldown")
	}
	if err == nil {
		elapsed := time.Since(lastSubmittedAt.UTC())
		if elapsed < submissionCooldown {
			remaining := submissionCooldown - elapsed
			hours := int(remaining.Hours())
			minutes := int(remaining.Minutes()) % 60
			if hours == 0 && minutes == 0 {
				minutes = 1
			}
			var waitStr string
			if hours > 0 {
				waitStr = fmt.Sprintf("%dh %dm", hours, minutes)
			} else {
				waitStr = fmt.Sprintf("%dm", minutes)
			}
			return nil, &errs.Error{
				Code:    errs.ResourceExhausted,
				Message: fmt.Sprintf("you can only submit one time trial record every 6 hours; please try again in %s", waitStr),
			}
		}
	}

	pendingCount, err := q().CountUserPendingForCourse(ctx, sqlc.CountUserPendingForCourseParams{
		UserId:       actor.UserID,
		RacecourseId: rc.ID,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to check pending submissions")
	}
	if int(pendingCount) >= maxPendingSubmissionsPerCourse {
		return nil, &errs.Error{
			Code:    errs.ResourceExhausted,
			Message: "you already have the maximum number of pending submissions for this racecourse",
		}
	}

	var evURLNull sql.NullString
	if evidenceURL != "" {
		evURLNull = sql.NullString{String: evidenceURL, Valid: true}
	}
	var evImgNull sql.NullString
	if evidenceImageURL != "" {
		evImgNull = sql.NullString{String: evidenceImageURL, Valid: true}
	}

	notes := strings.TrimSpace(p.Notes)
	if len(notes) > 500 {
		notes = notes[:500]
	}

	sub, err := q().CreateTimeTrialSubmission(ctx, sqlc.CreateTimeTrialSubmissionParams{
		ID:               shared.NewID(),
		RacecourseId:     rc.ID,
		UserId:           actor.UserID,
		TimeMs:           int32(timeMs),
		EvidenceUrl:      evURLNull,
		EvidenceImageUrl: evImgNull,
		Notes:            notes,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to create time trial submission")
	}

	return &SubmissionView{
		ID:                       sub.ID,
		RacecourseID:             rc.ID,
		RacecourseName:           rc.Name,
		RacecourseSlug:           rc.Slug,
		RacecourseDistanceMeters: int(rc.DistanceMeters),
		RacecourseTrackType:      rc.TrackType,
		UserID:                   sub.UserId,
		TimeMs:                   int(sub.TimeMs),
		TimeFormatted:            FormatTimeMs(int(sub.TimeMs)),
		EvidenceURL:              nullStrPtr(sub.EvidenceUrl),
		EvidenceImageURL:         nullStrPtr(sub.EvidenceImageUrl),
		Notes:                    sub.Notes,
		Status:                   sub.Status,
		ReviewNote:               sub.ReviewNote,
		CreatedAt:                sub.CreatedAt.UTC().Format(time.RFC3339),
		UpdatedAt:                sub.UpdatedAt.UTC().Format(time.RFC3339),
	}, nil
}

// ListMySubmissions lists the current authenticated user's time trial submissions.
//
//encore:api auth method=GET path=/api/timetrials/submissions/mine
func (s *Service) ListMySubmissions(ctx context.Context) (*ListMySubmissionsResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return listMySubmissions(ctx, actor)
}

func listMySubmissions(ctx context.Context, actor *auth.Actor) (*ListMySubmissionsResponse, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "authentication required"}
	}
	rows, err := q().ListMySubmissions(ctx, actor.UserID)
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to list submissions")
	}
	out := make([]SubmissionView, 0, len(rows))
	for _, r := range rows {
		var reviewerName *string
		if r.ReviewedBy.Valid && r.ReviewedBy.String != "" {
			rn := displayName(r.ReviewerName.String, r.ReviewerVrc)
			if rn != "" {
				reviewerName = &rn
			}
		}
		out = append(out, SubmissionView{
			ID:                       r.ID,
			RacecourseID:             r.RacecourseId,
			RacecourseName:           r.RacecourseName,
			RacecourseSlug:           r.RacecourseSlug,
			RacecourseDistanceMeters: int(r.RacecourseDistanceMeters),
			RacecourseTrackType:      r.RacecourseTrackType,
			UserID:                   r.UserId,
			TimeMs:                   int(r.TimeMs),
			TimeFormatted:            FormatTimeMs(int(r.TimeMs)),
			EvidenceURL:              nullStrPtr(r.EvidenceUrl),
			EvidenceImageURL:         nullStrPtr(r.EvidenceImageUrl),
			Notes:                    r.Notes,
			Status:                   r.Status,
			ReviewedBy:               nullStrPtr(r.ReviewedBy),
			ReviewedByName:           reviewerName,
			ReviewedBySlug:           nullStrPtr(r.ReviewerSlug),
			ReviewedAt:               nullTimeRFC3339Ptr(r.ReviewedAt),
			ReviewNote:               r.ReviewNote,
			CreatedAt:                r.CreatedAt.UTC().Format(time.RFC3339),
			UpdatedAt:                r.UpdatedAt.UTC().Format(time.RFC3339),
		})
	}
	return &ListMySubmissionsResponse{Submissions: out}, nil
}

// WithdrawSubmission lets a user cancel their own PENDING submission.
//
//encore:api auth method=POST path=/api/timetrials/submissions/withdraw
func (s *Service) WithdrawSubmission(ctx context.Context, p *WithdrawSubmissionRequest) error {
	actor := encoreauth.Data().(*auth.Actor)
	return withdrawSubmission(ctx, actor, p)
}

func withdrawSubmission(ctx context.Context, actor *auth.Actor, p *WithdrawSubmissionRequest) error {
	if actor == nil {
		return &errs.Error{Code: errs.Unauthenticated, Message: "authentication required"}
	}
	if p == nil || strings.TrimSpace(p.ID) == "" {
		return &errs.Error{Code: errs.InvalidArgument, Message: "id is required"}
	}
	n, err := q().DeletePendingSubmissionByUser(ctx, sqlc.DeletePendingSubmissionByUserParams{
		ID:     strings.TrimSpace(p.ID),
		UserId: actor.UserID,
	})
	if err != nil {
		return errs.WrapCode(err, errs.Internal, "failed to withdraw submission")
	}
	if n == 0 {
		return &errs.Error{Code: errs.NotFound, Message: "pending submission not found"}
	}
	return nil
}

// ListAdminQueue lists time trial submissions for EVENT_ADMIN / SITE_ADMIN review.
//
//encore:api auth method=GET path=/api/timetrials/admin/queue
func (s *Service) ListAdminQueue(ctx context.Context, p *ListAdminQueueRequest) (*ListAdminQueueResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return listAdminQueue(ctx, actor, p)
}

func listAdminQueue(ctx context.Context, actor *auth.Actor, p *ListAdminQueueRequest) (*ListAdminQueueResponse, error) {
	if err := requireStaff(actor); err != nil {
		return nil, err
	}
	status := "PENDING"
	racecourseID := ""
	search := ""
	limit := 50
	offset := 0
	if p != nil {
		if s := strings.ToUpper(strings.TrimSpace(p.Status)); s != "" {
			if s == "ALL" {
				status = ""
			} else if s == "PENDING" || s == "APPROVED" || s == "REJECTED" {
				status = s
			} else {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: "invalid status filter"}
			}
		}
		racecourseID = strings.TrimSpace(p.RacecourseID)
		search = strings.TrimSpace(p.Search)
		if p.Limit > 0 && p.Limit <= 100 {
			limit = p.Limit
		}
		if p.Offset > 0 {
			offset = p.Offset
		}
	}

	rows, err := q().ListAdminSubmissionQueue(ctx, sqlc.ListAdminSubmissionQueueParams{
		Limit:        int32(limit),
		Offset:       int32(offset),
		Status:       status,
		RacecourseID: racecourseID,
		Search:       search,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load time trial queue")
	}
	pendingCount, err := q().CountPendingSubmissions(ctx)
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to count pending time trials")
	}

	out := make([]SubmissionView, 0, len(rows))
	for _, r := range rows {
		var reviewerName *string
		if r.ReviewedBy.Valid && r.ReviewedBy.String != "" {
			rn := displayName(r.ReviewerName.String, r.ReviewerVrc)
			if rn != "" {
				reviewerName = &rn
			}
		}
		item := SubmissionView{
			ID:                       r.ID,
			RacecourseID:             r.RacecourseId,
			RacecourseName:           r.RacecourseName,
			RacecourseSlug:           r.RacecourseSlug,
			RacecourseDistanceMeters: int(r.RacecourseDistanceMeters),
			RacecourseTrackType:      r.RacecourseTrackType,
			UserID:                   r.UserId,
			UserName:                 displayName(r.UserName, r.UserVrc),
			UserSlug:                 nullStrPtr(r.UserSlug),
			UserImage:                shared.ResolveAvatarURLPtr(r.UserId, nullStrPtr(r.UserImage)),
			UserSiteRole:             r.UserSiteRole,
			TimeMs:                   int(r.TimeMs),
			TimeFormatted:            FormatTimeMs(int(r.TimeMs)),
			EvidenceURL:              nullStrPtr(r.EvidenceUrl),
			EvidenceImageURL:         nullStrPtr(r.EvidenceImageUrl),
			Notes:                    r.Notes,
			Status:                   r.Status,
			ReviewedBy:               nullStrPtr(r.ReviewedBy),
			ReviewedByName:           reviewerName,
			ReviewedBySlug:           nullStrPtr(r.ReviewerSlug),
			ReviewedAt:               nullTimeRFC3339Ptr(r.ReviewedAt),
			ReviewNote:               r.ReviewNote,
			CreatedAt:                r.CreatedAt.UTC().Format(time.RFC3339),
			UpdatedAt:                r.UpdatedAt.UTC().Format(time.RFC3339),
		}
		if r.CurrentWrMs > 0 {
			wr := int(r.CurrentWrMs)
			wrFmt := FormatTimeMs(wr)
			item.CurrentWrMs = &wr
			item.CurrentWrFormatted = &wrFmt
		}
		if r.UserPbMs > 0 {
			pb := int(r.UserPbMs)
			pbFmt := FormatTimeMs(pb)
			item.UserPbMs = &pb
			item.UserPbFormatted = &pbFmt
		}
		out = append(out, item)
	}
	return &ListAdminQueueResponse{
		Submissions:  out,
		PendingCount: int(pendingCount),
	}, nil
}

// ReviewTimeTrial approves, rejects, or revokes a time trial submission (EVENT_ADMIN / SITE_ADMIN).
//
//encore:api auth method=POST path=/api/timetrials/admin/review
func (s *Service) ReviewTimeTrial(ctx context.Context, p *ReviewTimeTrialRequest) (*SubmissionView, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return reviewTimeTrial(ctx, actor, p)
}

func reviewTimeTrial(ctx context.Context, actor *auth.Actor, p *ReviewTimeTrialRequest) (*SubmissionView, error) {
	if err := requireStaff(actor); err != nil {
		return nil, err
	}
	if p == nil || strings.TrimSpace(p.SubmissionID) == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "submissionId is required"}
	}

	action := strings.ToUpper(strings.TrimSpace(p.Action))
	var nextStatus string
	switch action {
	case "APPROVE":
		nextStatus = "APPROVED"
	case "REJECT", "REVOKE":
		nextStatus = "REJECTED"
	default:
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "action must be APPROVE, REJECT, or REVOKE"}
	}

	reviewNote := strings.TrimSpace(p.ReviewNote)
	if (action == "REJECT" || action == "REVOKE") && reviewNote == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "reviewNote is required when rejecting or revoking a submission"}
	}
	if len(reviewNote) > 500 {
		reviewNote = reviewNote[:500]
	}

	sub, err := q().GetSubmissionByID(ctx, strings.TrimSpace(p.SubmissionID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "submission not found"}
	}
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load submission")
	}

	// Prevent EVENT_ADMIN from approving their own submission (SITE_ADMIN override allowed).
	if action == "APPROVE" && sub.UserId == actor.UserID && !auth.IsSiteAdmin(actor.SiteRole) {
		return nil, &errs.Error{
			Code:    errs.PermissionDenied,
			Message: "event admins cannot approve their own time trial submissions",
		}
	}

	if action == "REVOKE" && sub.Status != "APPROVED" {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only approved submissions can be revoked"}
	}

	updated, err := q().ReviewTimeTrialSubmission(ctx, sqlc.ReviewTimeTrialSubmissionParams{
		ID:         sub.ID,
		Status:     nextStatus,
		ReviewedBy: sql.NullString{String: actor.UserID, Valid: true},
		ReviewNote: reviewNote,
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to update submission review status")
	}

	rc, _ := q().GetRacecourseByID(ctx, updated.RacecourseId)
	return &SubmissionView{
		ID:                       updated.ID,
		RacecourseID:             updated.RacecourseId,
		RacecourseName:           rc.Name,
		RacecourseSlug:           rc.Slug,
		RacecourseDistanceMeters: int(rc.DistanceMeters),
		RacecourseTrackType:      rc.TrackType,
		UserID:                   updated.UserId,
		TimeMs:                   int(updated.TimeMs),
		TimeFormatted:            FormatTimeMs(int(updated.TimeMs)),
		EvidenceURL:              nullStrPtr(updated.EvidenceUrl),
		EvidenceImageURL:         nullStrPtr(updated.EvidenceImageUrl),
		Notes:                    updated.Notes,
		Status:                   updated.Status,
		ReviewedBy:               nullStrPtr(updated.ReviewedBy),
		ReviewedAt:               nullTimeRFC3339Ptr(updated.ReviewedAt),
		ReviewNote:               updated.ReviewNote,
		CreatedAt:                updated.CreatedAt.UTC().Format(time.RFC3339),
		UpdatedAt:                updated.UpdatedAt.UTC().Format(time.RFC3339),
	}, nil
}
