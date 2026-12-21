package teammanager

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
	"encore.app/teammanager/sqlc"
)

const (
	NewsletterStatusDraft     = "DRAFT"
	NewsletterStatusPublished = "PUBLISHED"

	NewsletterOwnerTypeOrganization = "ORGANIZATION"
	NewsletterOwnerTypeTeam         = "TEAM"
)

// Newsletter is an organization or team's community newsletter post.
type Newsletter struct {
	ID               string  `json:"id"`
	OrganizationID   string  `json:"organizationId"`
	OrganizationName string  `json:"organizationName"`
	OrganizationSlug string  `json:"organizationSlug"`
	OrganizationLogo *string `json:"organizationLogo,omitempty"`
	OwnerType        string  `json:"ownerType"`
	TeamID           *string `json:"teamId,omitempty"`
	AuthorID         string  `json:"authorId"`
	AuthorName       string  `json:"authorName"`
	AuthorSlug       *string `json:"authorSlug,omitempty"`
	AuthorImage      *string `json:"authorImage,omitempty"`
	AuthorSiteRole   string  `json:"authorSiteRole,omitempty"`
	Title            string  `json:"title"`
	Slug             string  `json:"slug"`
	Summary          *string `json:"summary,omitempty"`
	ThumbnailURL     *string `json:"thumbnailUrl,omitempty"`
	Content          string  `json:"content"`
	Status           string  `json:"status"`
	PublishedAt      *string `json:"publishedAt,omitempty"`
	EditedAt         *string `json:"editedAt,omitempty"`
	EditedByUserID   *string `json:"editedByUserId,omitempty"`
	EditedByName     *string `json:"editedByName,omitempty"`
	EditedBySlug     *string `json:"editedBySlug,omitempty"`
	EditedBySiteRole *string `json:"editedBySiteRole,omitempty"`
	CreatedAt        string  `json:"createdAt"`
	UpdatedAt        string  `json:"updatedAt"`
}

// ListNewslettersResponse is a paginated list of newsletters.
type ListNewslettersResponse struct {
	Newsletters []Newsletter `json:"newsletters"`
	Total       int          `json:"total"`
}

func nullStrToPtr(n sql.NullString) *string {
	if !n.Valid || n.String == "" {
		return nil
	}
	v := n.String
	return &v
}

func nullTimeToRFC3339Ptr(n sql.NullTime) *string {
	if !n.Valid {
		return nil
	}
	v := n.Time.UTC().Format(time.RFC3339)
	return &v
}

func newsletterFromFields(
	id string,
	teamID sql.NullString,
	ownerID, ownerName, ownerSlug string,
	ownerLogo sql.NullString,
	ownerType string,
	authorID, authorName string,
	authorVRC, authorSlug, authorImage sql.NullString,
	title, slug string,
	summary, thumbnailURL sql.NullString,
	content, status string,
	publishedAt, editedAt sql.NullTime,
	editedByUserID, editorName, editorVRC, editorSlug sql.NullString,
	createdAt, updatedAt time.Time,
) Newsletter {
	if ownerType == "" {
		if teamID.Valid && teamID.String != "" {
			ownerType = NewsletterOwnerTypeTeam
		} else {
			ownerType = NewsletterOwnerTypeOrganization
		}
	}

	var editedByName *string
	if editedByUserID.Valid && editedByUserID.String != "" {
		nameStr := ""
		if editorName.Valid {
			nameStr = editorName.String
		}
		resolved := displayName(nameStr, editorVRC)
		if resolved != "" {
			editedByName = &resolved
		}
	}

	return Newsletter{
		ID:               id,
		OrganizationID:   ownerID,
		OrganizationName: ownerName,
		OrganizationSlug: ownerSlug,
		OrganizationLogo: nullStrToPtr(ownerLogo),
		OwnerType:        ownerType,
		TeamID:           nullStrToPtr(teamID),
		AuthorID:         authorID,
		AuthorName:       displayName(authorName, authorVRC),
		AuthorSlug:       nullStrToPtr(authorSlug),
		AuthorImage:      shared.ResolveAvatarURLPtr(authorID, nullStrToPtr(authorImage)),
		Title:            title,
		Slug:             slug,
		Summary:          nullStrToPtr(summary),
		ThumbnailURL:     nullStrToPtr(thumbnailURL),
		Content:          content,
		Status:           status,
		PublishedAt:      nullTimeToRFC3339Ptr(publishedAt),
		EditedAt:         nullTimeToRFC3339Ptr(editedAt),
		EditedByUserID:   nullStrToPtr(editedByUserID),
		EditedByName:     editedByName,
		EditedBySlug:     nullStrToPtr(editorSlug),
		CreatedAt:        createdAt.UTC().Format(time.RFC3339),
		UpdatedAt:        updatedAt.UTC().Format(time.RFC3339),
	}
}

func normalizeNewsletterStatus(s string) (string, error) {
	u := strings.ToUpper(strings.TrimSpace(s))
	if u == "" {
		return NewsletterStatusDraft, nil
	}
	if u != NewsletterStatusDraft && u != NewsletterStatusPublished {
		return "", &errs.Error{
			Code:    errs.InvalidArgument,
			Message: "status must be DRAFT or PUBLISHED",
		}
	}
	return u, nil
}

func normalizeNewsletterOwnerTypeFilter(s string) (string, error) {
	u := strings.ToUpper(strings.TrimSpace(s))
	if u == "" {
		return "", nil
	}
	if u != NewsletterOwnerTypeOrganization && u != NewsletterOwnerTypeTeam {
		return "", &errs.Error{
			Code:    errs.InvalidArgument,
			Message: "ownerType must be ORGANIZATION or TEAM",
		}
	}
	return u, nil
}

func uniqueNewsletterSlug(ctx context.Context, ownerType, ownerID, title, excludeID string) string {
	base := slugifyTeamName(title)
	if base == "" {
		base = "newsletter"
	}
	candidate := base
	for i := 2; i <= 50; i++ {
		_, err := q().NewsletterSlugExistsForOwner(ctx, sqlc.NewsletterSlugExistsForOwnerParams{
			OwnerType: ownerType,
			OwnerID:   ownerID,
			Slug:      candidate,
			ExcludeID: excludeID,
		})
		if errors.Is(err, sql.ErrNoRows) {
			return candidate
		}
		candidate = fmt.Sprintf("%s-%d", base, i)
	}
	return fmt.Sprintf("%s-%s", base, shared.NewID()[:8])
}

type resolvedNewsletterOwner struct {
	ID        string
	OwnerType string // "ORGANIZATION" | "TEAM"
	Status    string // "APPROVED" | "PENDING" | "REJECTED"
}

func resolveNewsletterOwner(ctx context.Context, idOrSlug string) (*resolvedNewsletterOwner, error) {
	key := strings.TrimSpace(idOrSlug)
	if key == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "organization or team ID is required"}
	}

	if org, err := q().GetOrgByID(ctx, key); err == nil {
		status := "APPROVED"
		if org.Status.Valid && org.Status.String != "" {
			status = org.Status.String
		}
		return &resolvedNewsletterOwner{
			ID:        org.ID,
			OwnerType: NewsletterOwnerTypeOrganization,
			Status:    status,
		}, nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	if orgSlug, err := q().GetOrgBySlug(ctx, key); err == nil {
		status := "APPROVED"
		if orgSlug.Status.Valid && orgSlug.Status.String != "" {
			status = orgSlug.Status.String
		}
		return &resolvedNewsletterOwner{
			ID:        orgSlug.ID,
			OwnerType: NewsletterOwnerTypeOrganization,
			Status:    status,
		}, nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	if teamRow, err := q().GetTeamByID(ctx, key); err == nil {
		return &resolvedNewsletterOwner{
			ID:        teamRow.ID,
			OwnerType: NewsletterOwnerTypeTeam,
			Status:    teamRow.Status,
		}, nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	if teamSlug, err := q().GetTeamBySlug(ctx, key); err == nil {
		return &resolvedNewsletterOwner{
			ID:        teamSlug.ID,
			OwnerType: NewsletterOwnerTypeTeam,
			Status:    teamSlug.Status,
		}, nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	return nil, &errs.Error{Code: errs.NotFound, Message: "organization or team not found"}
}

func requireNewsletterOwnerPermission(ctx context.Context, actor *auth.Actor, ownerType, ownerID string, action auth.Action) error {
	if actor == nil {
		return &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	if ownerType == NewsletterOwnerTypeTeam {
		allowed, err := hasTeamAdminPermission(ctx, actor, ownerID)
		if err != nil {
			return err
		}
		if !allowed {
			return &errs.Error{
				Code:    errs.PermissionDenied,
				Message: "role is not permitted to " + string(action) + " newsletter",
			}
		}
		return nil
	}
	_, _, err := auth.RequirePermission(ctx, actor, ownerID, auth.ResourceNewsletter, action)
	return err
}

func requireAdminNewsletterAccess(actor *auth.Actor) error {
	if actor == nil {
		return &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	if !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
		return &errs.Error{Code: errs.PermissionDenied, Message: "administrative access required"}
	}
	return nil
}

func enrichNewsletterSiteRoles(ctx context.Context, items []Newsletter) {
	if len(items) == 0 {
		return
	}
	seen := make(map[string]bool, len(items)*2)
	ids := make([]string, 0, len(items)*2)
	for _, n := range items {
		if n.AuthorID != "" && !seen[n.AuthorID] {
			seen[n.AuthorID] = true
			ids = append(ids, n.AuthorID)
		}
		if n.EditedByUserID != nil && *n.EditedByUserID != "" && !seen[*n.EditedByUserID] {
			seen[*n.EditedByUserID] = true
			ids = append(ids, *n.EditedByUserID)
		}
	}
	roles := loadUserSiteRoles(ctx, ids)
	for i := range items {
		if role, ok := roles[items[i].AuthorID]; ok {
			items[i].AuthorSiteRole = role
		}
		if items[i].EditedByUserID != nil {
			if role, ok := roles[*items[i].EditedByUserID]; ok {
				r := role
				items[i].EditedBySiteRole = &r
			}
		}
	}
}

func enrichSingleNewsletterSiteRole(ctx context.Context, n *Newsletter) {
	if n == nil {
		return
	}
	slice := []Newsletter{*n}
	enrichNewsletterSiteRoles(ctx, slice)
	*n = slice[0]
}

// --- Core handlers ---

func listPublicNewsletters(ctx context.Context, orgID, search string, limit, offset int) (*ListNewslettersResponse, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	resolvedOwnerID := strings.TrimSpace(orgID)
	if resolvedOwnerID != "" {
		if owner, err := resolveNewsletterOwner(ctx, resolvedOwnerID); err == nil {
			resolvedOwnerID = owner.ID
		}
	}

	search = strings.TrimSpace(search)

	total, err := q().CountPublishedNewsletters(ctx, sqlc.CountPublishedNewslettersParams{
		OrganizationID: resolvedOwnerID,
		Search:         search,
	})
	if err != nil {
		return nil, err
	}

	rows, err := q().ListPublishedNewsletters(ctx, sqlc.ListPublishedNewslettersParams{
		OrganizationID: resolvedOwnerID,
		Search:         search,
		LimitVal:       int32(limit),
		OffsetVal:      int32(offset),
	})
	if err != nil {
		return nil, err
	}

	items := make([]Newsletter, 0, len(rows))
	for _, r := range rows {
		items = append(items, newsletterFromFields(
			r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
			r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
			r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
			r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
			r.CreatedAt, r.UpdatedAt,
		))
	}
	enrichNewsletterSiteRoles(ctx, items)

	return &ListNewslettersResponse{
		Newsletters: items,
		Total:       int(total),
	}, nil
}

func getPublicNewsletter(ctx context.Context, idOrSlug string) (*Newsletter, error) {
	r, err := q().GetPublishedNewsletterByIDOrSlug(ctx, strings.TrimSpace(idOrSlug))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "newsletter not found"}
	}
	if err != nil {
		return nil, err
	}
	n := newsletterFromFields(
		r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
		r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
		r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
		r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
		r.CreatedAt, r.UpdatedAt,
	)
	enrichSingleNewsletterSiteRole(ctx, &n)
	return &n, nil
}

func listOrgNewsletters(ctx context.Context, actor *auth.Actor, orgID string, limit, offset int) (*ListNewslettersResponse, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	owner, err := resolveNewsletterOwner(ctx, orgID)
	if err != nil {
		return nil, err
	}
	if err := requireNewsletterOwnerPermission(ctx, actor, owner.OwnerType, owner.ID, auth.ActionCreate); err != nil {
		return nil, err
	}

	if limit <= 0 || limit > 100 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	total, err := q().CountOrgNewsletters(ctx, sql.NullString{String: owner.ID, Valid: true})
	if err != nil {
		return nil, err
	}
	rows, err := q().ListOrgNewsletters(ctx, sqlc.ListOrgNewslettersParams{
		OrganizationID: owner.ID,
		LimitVal:       int32(limit),
		OffsetVal:      int32(offset),
	})
	if err != nil {
		return nil, err
	}

	items := make([]Newsletter, 0, len(rows))
	for _, r := range rows {
		items = append(items, newsletterFromFields(
			r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
			r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
			r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
			r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
			r.CreatedAt, r.UpdatedAt,
		))
	}
	enrichNewsletterSiteRoles(ctx, items)

	return &ListNewslettersResponse{
		Newsletters: items,
		Total:       int(total),
	}, nil
}

func listAdminNewsletters(ctx context.Context, actor *auth.Actor, search, status, ownerType, ownerID string, limit, offset int) (*ListNewslettersResponse, error) {
	if err := requireAdminNewsletterAccess(actor); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	statusFilter := strings.ToUpper(strings.TrimSpace(status))
	if statusFilter != "" && statusFilter != NewsletterStatusDraft && statusFilter != NewsletterStatusPublished {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "status must be DRAFT or PUBLISHED"}
	}

	ownerTypeFilter, err := normalizeNewsletterOwnerTypeFilter(ownerType)
	if err != nil {
		return nil, err
	}

	resolvedOwnerID := strings.TrimSpace(ownerID)
	if resolvedOwnerID != "" {
		if owner, oErr := resolveNewsletterOwner(ctx, resolvedOwnerID); oErr == nil {
			resolvedOwnerID = owner.ID
		}
	}

	search = strings.TrimSpace(search)

	total, err := q().CountAdminNewsletters(ctx, sqlc.CountAdminNewslettersParams{
		Status:    statusFilter,
		OwnerType: ownerTypeFilter,
		OwnerID:   resolvedOwnerID,
		Search:    search,
	})
	if err != nil {
		return nil, err
	}

	rows, err := q().ListAdminNewsletters(ctx, sqlc.ListAdminNewslettersParams{
		Status:    statusFilter,
		OwnerType: ownerTypeFilter,
		OwnerID:   resolvedOwnerID,
		Search:    search,
		LimitVal:  int32(limit),
		OffsetVal: int32(offset),
	})
	if err != nil {
		return nil, err
	}

	items := make([]Newsletter, 0, len(rows))
	for _, r := range rows {
		items = append(items, newsletterFromFields(
			r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
			r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
			r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
			r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
			r.CreatedAt, r.UpdatedAt,
		))
	}
	enrichNewsletterSiteRoles(ctx, items)

	return &ListNewslettersResponse{
		Newsletters: items,
		Total:       int(total),
	}, nil
}

func getAdminNewsletter(ctx context.Context, actor *auth.Actor, id string) (*Newsletter, error) {
	if err := requireAdminNewsletterAccess(actor); err != nil {
		return nil, err
	}
	r, err := q().GetNewsletterByID(ctx, strings.TrimSpace(id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "newsletter not found"}
	}
	if err != nil {
		return nil, err
	}
	n := newsletterFromFields(
		r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
		r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
		r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
		r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
		r.CreatedAt, r.UpdatedAt,
	)
	enrichSingleNewsletterSiteRole(ctx, &n)
	return &n, nil
}

type createNewsletterParams struct {
	OrganizationID string
	Title          string
	Summary        *string
	ThumbnailURL   *string
	Content        string
	Status         string
}

func createNewsletter(ctx context.Context, actor *auth.Actor, p *createNewsletterParams) (*Newsletter, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	owner, err := resolveNewsletterOwner(ctx, p.OrganizationID)
	if err != nil {
		return nil, err
	}
	if err := requireNewsletterOwnerPermission(ctx, actor, owner.OwnerType, owner.ID, auth.ActionCreate); err != nil {
		return nil, err
	}

	if owner.Status != "APPROVED" && !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
		if owner.OwnerType == NewsletterOwnerTypeTeam {
			return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only approved teams can publish newsletters"}
		}
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only approved organizations can publish newsletters"}
	}

	title := strings.TrimSpace(p.Title)
	if title == "" {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "title is required"}
	}
	if len(title) > 200 {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "title must be 200 characters or fewer"}
	}

	status, err := normalizeNewsletterStatus(p.Status)
	if err != nil {
		return nil, err
	}

	id := shared.NewID()
	slug := uniqueNewsletterSlug(ctx, owner.OwnerType, owner.ID, title, id)

	var summaryVal, thumbVal sql.NullString
	if p.Summary != nil && strings.TrimSpace(*p.Summary) != "" {
		summaryVal = sql.NullString{String: strings.TrimSpace(*p.Summary), Valid: true}
	}
	if p.ThumbnailURL != nil && strings.TrimSpace(*p.ThumbnailURL) != "" {
		thumbVal = sql.NullString{String: strings.TrimSpace(*p.ThumbnailURL), Valid: true}
	}

	var publishedAt sql.NullTime
	if status == NewsletterStatusPublished {
		publishedAt = sql.NullTime{Time: time.Now().UTC(), Valid: true}
	}

	var orgIDParam, teamIDParam sql.NullString
	if owner.OwnerType == NewsletterOwnerTypeTeam {
		teamIDParam = sql.NullString{String: owner.ID, Valid: true}
	} else {
		orgIDParam = sql.NullString{String: owner.ID, Valid: true}
	}

	_, err = q().CreateNewsletter(ctx, sqlc.CreateNewsletterParams{
		ID:             id,
		OrganizationId: orgIDParam,
		TeamId:         teamIDParam,
		AuthorId:       actor.UserID,
		Title:          title,
		Slug:           slug,
		Summary:        summaryVal,
		ThumbnailUrl:   thumbVal,
		Content:        p.Content,
		Status:         status,
		PublishedAt:    publishedAt,
	})
	if err != nil {
		return nil, err
	}

	r, err := q().GetNewsletterByID(ctx, id)
	if err != nil {
		return nil, err
	}
	n := newsletterFromFields(
		r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
		r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
		r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
		r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
		r.CreatedAt, r.UpdatedAt,
	)
	enrichSingleNewsletterSiteRole(ctx, &n)
	return &n, nil
}

type updateNewsletterParams struct {
	ID             string
	Title          *string
	Summary        *string
	ClearSummary   bool
	ThumbnailURL   *string
	ClearThumbnail bool
	Content        *string
	Status         *string
}

func updateNewsletter(ctx context.Context, actor *auth.Actor, p *updateNewsletterParams) (*Newsletter, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	existing, err := q().GetNewsletterByID(ctx, strings.TrimSpace(p.ID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "newsletter not found"}
	}
	if err != nil {
		return nil, err
	}

	if err := requireNewsletterOwnerPermission(ctx, actor, existing.OwnerType, existing.OwnerID, auth.ActionUpdate); err != nil {
		return nil, err
	}

	title := existing.Title
	slug := existing.Slug
	if p.Title != nil {
		trimmed := strings.TrimSpace(*p.Title)
		if trimmed == "" {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "title cannot be empty"}
		}
		if len(trimmed) > 200 {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: "title must be 200 characters or fewer"}
		}
		if trimmed != existing.Title {
			title = trimmed
			slug = uniqueNewsletterSlug(ctx, existing.OwnerType, existing.OwnerID, title, existing.ID)
		}
	}

	summary := existing.Summary
	if p.ClearSummary {
		summary = sql.NullString{}
	} else if p.Summary != nil {
		trimmed := strings.TrimSpace(*p.Summary)
		if trimmed == "" {
			summary = sql.NullString{}
		} else {
			summary = sql.NullString{String: trimmed, Valid: true}
		}
	}

	thumb := existing.ThumbnailUrl
	if p.ClearThumbnail {
		thumb = sql.NullString{}
	} else if p.ThumbnailURL != nil {
		trimmed := strings.TrimSpace(*p.ThumbnailURL)
		if trimmed == "" {
			thumb = sql.NullString{}
		} else {
			thumb = sql.NullString{String: trimmed, Valid: true}
		}
	}

	content := existing.Content
	if p.Content != nil {
		content = *p.Content
	}

	status := existing.Status
	publishedAt := existing.PublishedAt
	if p.Status != nil {
		nextStatus, sErr := normalizeNewsletterStatus(*p.Status)
		if sErr != nil {
			return nil, sErr
		}
		if nextStatus == NewsletterStatusPublished && !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
			if owner, oErr := resolveNewsletterOwner(ctx, existing.OwnerID); oErr == nil && owner.Status != "APPROVED" {
				if owner.OwnerType == NewsletterOwnerTypeTeam {
					return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only approved teams can publish newsletters"}
				}
				return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "only approved organizations can publish newsletters"}
			}
		}
		status = nextStatus
		if status == NewsletterStatusPublished && !publishedAt.Valid {
			publishedAt = sql.NullTime{Time: time.Now().UTC(), Valid: true}
		} else if status == NewsletterStatusDraft {
			publishedAt = sql.NullTime{}
		}
	}

	// Only mark as edited when content/metadata actually changes; pure status toggles
	// (e.g. publishing a draft or unpublishing) do not overwrite edit metadata.
	contentChanged := title != existing.Title ||
		summary != existing.Summary ||
		thumb != existing.ThumbnailUrl ||
		content != existing.Content

	editedAt := existing.EditedAt
	editedByUserID := existing.EditedByUserId
	if contentChanged {
		editedAt = sql.NullTime{Time: time.Now().UTC(), Valid: true}
		editedByUserID = sql.NullString{String: actor.UserID, Valid: true}
	}

	err = q().UpdateNewsletter(ctx, sqlc.UpdateNewsletterParams{
		ID:             existing.ID,
		Title:          title,
		Slug:           slug,
		Summary:        summary,
		ThumbnailUrl:   thumb,
		Content:        content,
		Status:         status,
		PublishedAt:    publishedAt,
		EditedAt:       editedAt,
		EditedByUserID: editedByUserID,
	})
	if err != nil {
		return nil, err
	}

	r, err := q().GetNewsletterByID(ctx, existing.ID)
	if err != nil {
		return nil, err
	}
	n := newsletterFromFields(
		r.ID, r.TeamId, r.OwnerID, r.OwnerName, r.OwnerSlug, r.OwnerLogo, r.OwnerType,
		r.AuthorId, r.AuthorName, r.AuthorVrc, r.AuthorSlug, r.AuthorImage,
		r.Title, r.Slug, r.Summary, r.ThumbnailUrl, r.Content, r.Status,
		r.PublishedAt, r.EditedAt, r.EditedByUserId, r.EditorName, r.EditorVrc, r.EditorSlug,
		r.CreatedAt, r.UpdatedAt,
	)
	enrichSingleNewsletterSiteRole(ctx, &n)
	return &n, nil
}

func deleteNewsletter(ctx context.Context, actor *auth.Actor, id string) error {
	if actor == nil {
		return &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}
	existing, err := q().GetNewsletterByID(ctx, strings.TrimSpace(id))
	if errors.Is(err, sql.ErrNoRows) {
		return &errs.Error{Code: errs.NotFound, Message: "newsletter not found"}
	}
	if err != nil {
		return err
	}
	if err := requireNewsletterOwnerPermission(ctx, actor, existing.OwnerType, existing.OwnerID, auth.ActionDelete); err != nil {
		return err
	}
	return q().DeleteNewsletter(ctx, existing.ID)
}

// --- Encore HTTP Endpoints ---

type ListPublicNewslettersRequest struct {
	OrganizationID string `query:"organizationId"`
	Search         string `query:"search"`
	Limit          int    `query:"limit"`
	Offset         int    `query:"offset"`
}

//encore:api public method=GET path=/api/newsletters
func (s *Service) ListPublicNewsletters(ctx context.Context, p *ListPublicNewslettersRequest) (*ListNewslettersResponse, error) {
	return listPublicNewsletters(ctx, p.OrganizationID, p.Search, p.Limit, p.Offset)
}

//encore:api public method=GET path=/api/newsletters/:id
func (s *Service) GetPublicNewsletter(ctx context.Context, id string) (*Newsletter, error) {
	return getPublicNewsletter(ctx, id)
}

type ListOrgNewslettersRequest struct {
	OrganizationID string `query:"organizationId"`
	Limit          int    `query:"limit"`
	Offset         int    `query:"offset"`
}

//encore:api auth method=GET path=/api/org-newsletters
func (s *Service) ListOrgNewsletters(ctx context.Context, p *ListOrgNewslettersRequest) (*ListNewslettersResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return listOrgNewsletters(ctx, actor, p.OrganizationID, p.Limit, p.Offset)
}

type ListAdminNewslettersRequest struct {
	Search    string `query:"search"`
	Status    string `query:"status"`
	OwnerType string `query:"ownerType"`
	OwnerID   string `query:"ownerId"`
	Limit     int    `query:"limit"`
	Offset    int    `query:"offset"`
}

//encore:api auth method=GET path=/api/admin/newsletters
func (s *Service) ListAdminNewsletters(ctx context.Context, p *ListAdminNewslettersRequest) (*ListNewslettersResponse, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return listAdminNewsletters(ctx, actor, p.Search, p.Status, p.OwnerType, p.OwnerID, p.Limit, p.Offset)
}

//encore:api auth method=GET path=/api/admin/newsletters/:id
func (s *Service) GetAdminNewsletter(ctx context.Context, id string) (*Newsletter, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return getAdminNewsletter(ctx, actor, id)
}

type CreateNewsletterRequest struct {
	OrganizationID string  `json:"organizationId"`
	Title          string  `json:"title"`
	Summary        *string `json:"summary,omitempty"`
	ThumbnailURL   *string `json:"thumbnailUrl,omitempty"`
	Content        string  `json:"content"`
	Status         string  `json:"status"`
}

//encore:api auth method=POST path=/api/newsletters
func (s *Service) CreateNewsletter(ctx context.Context, p *CreateNewsletterRequest) (*Newsletter, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return createNewsletter(ctx, actor, &createNewsletterParams{
		OrganizationID: p.OrganizationID,
		Title:          p.Title,
		Summary:        p.Summary,
		ThumbnailURL:   p.ThumbnailURL,
		Content:        p.Content,
		Status:         p.Status,
	})
}

type UpdateNewsletterRequest struct {
	ID             string  `json:"id"`
	Title          *string `json:"title,omitempty"`
	Summary        *string `json:"summary,omitempty"`
	ClearSummary   bool    `json:"clearSummary,omitempty"`
	ThumbnailURL   *string `json:"thumbnailUrl,omitempty"`
	ClearThumbnail bool    `json:"clearThumbnail,omitempty"`
	Content        *string `json:"content,omitempty"`
	Status         *string `json:"status,omitempty"`
}

//encore:api auth method=PATCH path=/api/newsletters
func (s *Service) UpdateNewsletter(ctx context.Context, p *UpdateNewsletterRequest) (*Newsletter, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return updateNewsletter(ctx, actor, &updateNewsletterParams{
		ID:             p.ID,
		Title:          p.Title,
		Summary:        p.Summary,
		ClearSummary:   p.ClearSummary,
		ThumbnailURL:   p.ThumbnailURL,
		ClearThumbnail: p.ClearThumbnail,
		Content:        p.Content,
		Status:         p.Status,
	})
}

//encore:api auth method=DELETE path=/api/newsletters/:id
func (s *Service) DeleteNewsletter(ctx context.Context, id string) error {
	actor := encoreauth.Data().(*auth.Actor)
	return deleteNewsletter(ctx, actor, id)
}
