package timetrials

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"encore.dev/beta/errs"

	"encore.app/shared"
	"encore.app/timetrials/sqlc"
)

// CourseLeaderboardEntry is a single runner's verified personal best on a racecourse.
type CourseLeaderboardEntry struct {
	Rank             int     `json:"rank"`
	SubmissionID     string  `json:"submissionId"`
	UserID           string  `json:"userId"`
	Name             string  `json:"name"`
	Slug             *string `json:"slug,omitempty"`
	Image            *string `json:"image,omitempty"`
	SiteRole         string  `json:"siteRole"`
	TimeMs           int     `json:"timeMs"`
	TimeFormatted    string  `json:"timeFormatted"`
	GapMs            int     `json:"gapMs"`
	EvidenceURL      *string `json:"evidenceUrl,omitempty"`
	EvidenceImageURL *string `json:"evidenceImageUrl,omitempty"`
	Notes            string  `json:"notes"`
	ReviewedByName   *string `json:"reviewedByName,omitempty"`
	ReviewedBySlug   *string `json:"reviewedBySlug,omitempty"`
	ReviewedAt       *string `json:"reviewedAt,omitempty"`
	SubmittedAt      string  `json:"submittedAt"`
}

type GetCourseLeaderboardRequest struct {
	CourseSlug string `query:"courseSlug"`
	CourseID   string `query:"courseId"`
	Page       int    `query:"page"`
	PageSize   int    `query:"pageSize"`
}

type GetCourseLeaderboardResponse struct {
	Racecourse RacecourseView           `json:"racecourse"`
	Entries    []CourseLeaderboardEntry `json:"entries"`
	Total      int                      `json:"total"`
	Page       int                      `json:"page"`
	PageSize   int                      `json:"pageSize"`
}

type RecentVerifiedEntry struct {
	SubmissionID             string  `json:"submissionId"`
	RacecourseID             string  `json:"racecourseId"`
	RacecourseName           string  `json:"racecourseName"`
	RacecourseSlug           string  `json:"racecourseSlug"`
	RacecourseDistanceMeters int     `json:"racecourseDistanceMeters"`
	RacecourseTrackType      string  `json:"racecourseTrackType"`
	UserID                   string  `json:"userId"`
	UserName                 string  `json:"userName"`
	UserSlug                 *string `json:"userSlug,omitempty"`
	UserImage                *string `json:"userImage,omitempty"`
	UserSiteRole             string  `json:"userSiteRole"`
	TimeMs                   int     `json:"timeMs"`
	TimeFormatted            string  `json:"timeFormatted"`
	EvidenceURL              *string `json:"evidenceUrl,omitempty"`
	EvidenceImageURL         *string `json:"evidenceImageUrl,omitempty"`
	ReviewedByName           *string `json:"reviewedByName,omitempty"`
	ReviewedBySlug           *string `json:"reviewedBySlug,omitempty"`
	ReviewedAt               *string `json:"reviewedAt,omitempty"`
}

type ListRecentVerifiedRequest struct {
	Limit int `query:"limit"`
}

type ListRecentVerifiedResponse struct {
	Entries []RecentVerifiedEntry `json:"entries"`
}

// GetCourseLeaderboard returns the public, staff-verified PB leaderboard for a racecourse.
//
//encore:api public method=GET path=/api/timetrials/leaderboard
func (s *Service) GetCourseLeaderboard(ctx context.Context, p *GetCourseLeaderboardRequest) (*GetCourseLeaderboardResponse, error) {
	return getCourseLeaderboard(ctx, p)
}

func getCourseLeaderboard(ctx context.Context, p *GetCourseLeaderboardRequest) (*GetCourseLeaderboardResponse, error) {
	key := ""
	page := 1
	pageSize := 25
	if p != nil {
		if strings.TrimSpace(p.CourseSlug) != "" {
			key = strings.TrimSpace(p.CourseSlug)
		} else if strings.TrimSpace(p.CourseID) != "" {
			key = strings.TrimSpace(p.CourseID)
		}
		if p.Page > 0 {
			page = p.Page
		}
		if p.PageSize > 0 && p.PageSize <= 100 {
			pageSize = p.PageSize
		}
	}
	if key == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "courseSlug or courseId is required"}
	}

	rcRow, err := q().GetRacecourseWithWRBySlugOrID(ctx, key)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "racecourse not found"}
	}
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load racecourse")
	}

	course := racecourseViewFromWR(
		rcRow.ID, rcRow.Slug, rcRow.Name, rcRow.Location, rcRow.DistanceMeters, rcRow.TrackType,
		rcRow.VrchatWorldUrl, rcRow.ThumbnailUrl, rcRow.Description, rcRow.IsActive,
		rcRow.CreatedBy, rcRow.CreatedAt, rcRow.UpdatedAt,
		rcRow.WrTimeMs, rcRow.WrUserID, rcRow.WrUserName, rcRow.WrUserVrc, rcRow.WrUserSlug, rcRow.WrUserImage,
		rcRow.VerifiedRunnerCount, rcRow.VerifiedRunCount,
	)

	total, err := q().CountCourseLeaderboardRunners(ctx, rcRow.ID)
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to count leaderboard runners")
	}
	bestTimeMs, err := q().GetCourseBestTimeMs(ctx, rcRow.ID)
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load course best time")
	}

	offset := (page - 1) * pageSize
	rows, err := q().ListCourseLeaderboard(ctx, sqlc.ListCourseLeaderboardParams{
		RacecourseId: rcRow.ID,
		Limit:        int32(pageSize),
		Offset:       int32(offset),
	})
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to list course leaderboard")
	}

	entries := make([]CourseLeaderboardEntry, 0, len(rows))
	for i, r := range rows {
		gap := 0
		if bestTimeMs > 0 && r.TimeMs > bestTimeMs {
			gap = int(r.TimeMs - bestTimeMs)
		}
		var reviewerName *string
		if r.ReviewedBy.Valid && r.ReviewedBy.String != "" {
			rn := displayName(r.ReviewerName.String, r.ReviewerVrc)
			if rn != "" {
				reviewerName = &rn
			}
		}
		entries = append(entries, CourseLeaderboardEntry{
			Rank:             offset + i + 1,
			SubmissionID:     r.ID,
			UserID:           r.UserId,
			Name:             displayName(r.UserName, r.UserVrc),
			Slug:             nullStrPtr(r.UserSlug),
			Image:            shared.ResolveAvatarURLPtr(r.UserId, nullStrPtr(r.UserImage)),
			SiteRole:         r.UserSiteRole,
			TimeMs:           int(r.TimeMs),
			TimeFormatted:    FormatTimeMs(int(r.TimeMs)),
			GapMs:            gap,
			EvidenceURL:      nullStrPtr(r.EvidenceUrl),
			EvidenceImageURL: nullStrPtr(r.EvidenceImageUrl),
			Notes:            r.Notes,
			ReviewedByName:   reviewerName,
			ReviewedBySlug:   nullStrPtr(r.ReviewerSlug),
			ReviewedAt:       nullTimeRFC3339Ptr(r.ReviewedAt),
			SubmittedAt:      r.CreatedAt.UTC().Format(time.RFC3339),
		})
	}

	return &GetCourseLeaderboardResponse{
		Racecourse: course,
		Entries:    entries,
		Total:      int(total),
		Page:       page,
		PageSize:   pageSize,
	}, nil
}

// ListRecentVerified returns the latest staff-verified time trial runs across active racecourses.
//
//encore:api public method=GET path=/api/timetrials/recent
func (s *Service) ListRecentVerified(ctx context.Context, p *ListRecentVerifiedRequest) (*ListRecentVerifiedResponse, error) {
	return listRecentVerified(ctx, p)
}

func listRecentVerified(ctx context.Context, p *ListRecentVerifiedRequest) (*ListRecentVerifiedResponse, error) {
	limit := 5
	if p != nil && p.Limit > 0 && p.Limit <= 25 {
		limit = p.Limit
	}
	rows, err := q().ListRecentVerifiedSubmissions(ctx, int32(limit))
	if err != nil {
		return nil, errs.WrapCode(err, errs.Internal, "failed to load recent verified time trials")
	}
	out := make([]RecentVerifiedEntry, 0, len(rows))
	for _, r := range rows {
		var reviewerName *string
		if r.ReviewedBy.Valid && r.ReviewedBy.String != "" {
			rn := displayName(r.ReviewerName.String, r.ReviewerVrc)
			if rn != "" {
				reviewerName = &rn
			}
		}
		out = append(out, RecentVerifiedEntry{
			SubmissionID:             r.ID,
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
			ReviewedByName:           reviewerName,
			ReviewedBySlug:           nullStrPtr(r.ReviewerSlug),
			ReviewedAt:               nullTimeRFC3339Ptr(r.ReviewedAt),
		})
	}
	return &ListRecentVerifiedResponse{Entries: out}, nil
}
