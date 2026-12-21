package teammanager

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	encoreauth "encore.dev/beta/auth"
	"encore.dev/beta/errs"
	"encore.app/auth"
	"encore.app/shared"
	"encore.app/teammanager/sqlc"
)

// --- listTeamMembers (mirrors listTeamMembers; publicly accessible) ---

type ListTeamMembersResponse struct {
	Members []MemberListItem `json:"members"`
	Total   int              `json:"total"`
}

func listTeamMembers(ctx context.Context, id, search string, limit, offset int) (*ListTeamMembersResponse, error) {
	// Try roster for team first
	teamRow, teamErr := q().GetTeamByID(ctx, id)
	if errors.Is(teamErr, sql.ErrNoRows) {
		teamRow, teamErr = q().GetTeamBySlug(ctx, id)
	}
	if teamErr == nil {
		roster, err := q().ListRosterForTeam(ctx, teamRow.ID)
		if err != nil {
			return nil, err
		}
		members := make([]MemberListItem, 0, len(roster))
		for _, m := range roster {
			var slug *string
			if m.Slug.Valid && m.Slug.String != "" {
				s := m.Slug.String
				slug = &s
			}
			var img *string
			if m.Image.Valid && m.Image.String != "" {
				i := m.Image.String
				img = &i
			}
			role := "member"
			if m.Role.Valid && m.Role.String != "" {
				role = m.Role.String
			}
			mName := displayName(m.Name, m.VrchatUsername)
			if search != "" {
				sLower := strings.ToLower(search)
				matchName := strings.Contains(strings.ToLower(mName), sLower)
				matchSlug := slug != nil && strings.Contains(strings.ToLower(*slug), sLower)
				if !matchName && !matchSlug {
					continue
				}
			}
			members = append(members, MemberListItem{
				UserID: m.UserId,
				Name:   mName,
				Slug:   slug,
				Role:   role,
				Image:  shared.ResolveAvatarURLPtr(m.UserId, img),
			})
		}
		total := len(members)
		if offset > 0 {
			if offset >= len(members) {
				members = []MemberListItem{}
			} else {
				members = members[offset:]
			}
		}
		if limit > 0 && len(members) > limit {
			members = members[:limit]
		}
		return &ListTeamMembersResponse{Members: members, Total: total}, nil
	}

	// Fallback to org members (resolve ID or slug)
	targetOrgID := id
	if orgID, oErr := q().OrgIDByID(ctx, id); oErr == nil {
		targetOrgID = orgID
	} else if slugID, sErr := q().OrgIDBySlug(ctx, id); sErr == nil {
		targetOrgID = slugID
	}

	var total int64
	var stubs []memberStub
	var err error
	if search == "" {
		if total, err = q().CountTeamMembers(ctx, targetOrgID); err != nil {
			return nil, err
		}
		rows, err := q().ListTeamMemberRows(ctx, sqlc.ListTeamMemberRowsParams{
			OrganizationId: targetOrgID,
			Column2:        int32(limit),
			Offset:         int32(offset),
		})
		if err != nil {
			return nil, err
		}
		stubs = make([]memberStub, 0, len(rows))
		for _, r := range rows {
			stubs = append(stubs, memberStub{
				UserID: r.UserId, Role: r.Role, Name: r.Name,
				VrchatUsername: r.VrchatUsername, Slug: r.Slug, Image: r.Image,
			})
		}
	} else {
		if total, err = q().CountTeamMembersBySearch(ctx, sqlc.CountTeamMembersBySearchParams{
			OrganizationId: targetOrgID,
			Column2:        search,
		}); err != nil {
			return nil, err
		}
		rows, err := q().ListTeamMemberRowsBySearch(ctx, sqlc.ListTeamMemberRowsBySearchParams{
			OrganizationId: targetOrgID,
			Column2:        search,
			Column3:        int32(limit),
			Offset:         int32(offset),
		})
		if err != nil {
			return nil, err
		}
		stubs = make([]memberStub, 0, len(rows))
		for _, r := range rows {
			stubs = append(stubs, memberStub{
				UserID: r.UserId, Role: r.Role, Name: r.Name,
				VrchatUsername: r.VrchatUsername, Slug: r.Slug, Image: r.Image,
			})
		}
	}
	members := []MemberListItem{}
	for _, m := range stubs {
		var slug *string
		if m.Slug.Valid {
			s := m.Slug.String
			slug = &s
		}
		var img *string
		if m.Image.Valid && m.Image.String != "" {
			i := m.Image.String
			img = &i
		}
		members = append(members, MemberListItem{
			UserID: m.UserID,
			Name:   displayName(m.Name, m.VrchatUsername),
			Slug:   slug,
			Role:   m.Role,
			Image:  shared.ResolveAvatarURLPtr(m.UserID, img),
		})
	}
	return &ListTeamMembersResponse{Members: members, Total: int(total)}, nil
}

// memberStub is the shared shape of both member-row query variants.
type memberStub struct {
	UserID         string
	Role           string
	Name           string
	VrchatUsername sql.NullString
	Slug           sql.NullString
	Image          sql.NullString
}

func resolveOrgIDByIDOrSlug(ctx context.Context, idOrSlug string) (string, string, error) {
	if orgRow, err := q().GetOrgByID(ctx, idOrSlug); err == nil {
		return orgRow.ID, orgRow.Slug, nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return "", "", err
	}
	slugRow, err := q().GetOrgBySlug(ctx, idOrSlug)
	if err != nil {
		return "", "", err
	}
	return slugRow.ID, slugRow.Slug, nil
}

func resolvePrimaryOrgOrTarget(ctx context.Context, idOrSlug string) (string, error) {
	teamID := idOrSlug
	if teamRow, err := q().GetTeamByID(ctx, idOrSlug); err == nil {
		teamID = teamRow.ID
	} else if errors.Is(err, sql.ErrNoRows) {
		if slugTeam, sErr := q().GetTeamBySlug(ctx, idOrSlug); sErr == nil {
			teamID = slugTeam.ID
		}
	} else {
		return "", err
	}

	primOrg, err := q().GetPrimaryOrgForTeam(ctx, teamID)
	if err == nil {
		return primOrg.ID, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", err
	}
	// Fallback: check if idOrSlug is an organization directly (by ID or slug)
	orgID, _, err := resolveOrgIDByIDOrSlug(ctx, idOrSlug)
	if err != nil {
		return "", err
	}
	return orgID, nil
}

// --- addTeamMember (mirrors addTeamMember) ---

func addTeamMember(ctx context.Context, actor *auth.Actor, id, userID, role string) (*Team, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}

	if !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
		allowed, pErr := hasTeamAdminPermission(ctx, actor, id)
		if pErr != nil {
			return nil, pErr
		}
		if !allowed {
			targetOrgID, err := resolvePrimaryOrgOrTarget(ctx, id)
			if err != nil {
				return nil, &errs.Error{Code: errs.PermissionDenied, Message: "cannot update team roster"}
			}

			if _, _, err := auth.RequirePermission(ctx, actor, targetOrgID, "member", "create"); err != nil {
				return nil, err
			}
		}
	}
	targetRole := role
	if targetRole == "" {
		targetRole = "member"
	}

	if _, err := q().UserIDByID(ctx, userID); errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "user not found"}
	} else if err != nil {
		return nil, err
	}

	// Check if this is a team (by ID or slug)
	teamRow, teamErr := q().GetTeamByID(ctx, id)
	if errors.Is(teamErr, sql.ErrNoRows) {
		teamRow, teamErr = q().GetTeamBySlug(ctx, id)
	}
	if teamErr == nil {
		if err := q().InsertTeamMemberRow(ctx, sqlc.InsertTeamMemberRowParams{
			TeamId: teamRow.ID,
			UserId: userID,
			Role:   sql.NullString{String: targetRole, Valid: true},
		}); isUniqueViolation(err) {
			return nil, &errs.Error{Code: errs.AlreadyExists, Message: "user is already a member of this team"}
		} else if err != nil {
			return nil, err
		}
		invalidateTeamCache(ctx, id)
		invalidateTeamCache(ctx, teamRow.ID)
		invalidateTeamCache(ctx, teamRow.Slug)
		return loadTeam(ctx, teamRow.ID)
	}

	// Else organization fallback (resolve ID or slug)
	targetOrgID, targetOrgSlug, orgResolveErr := resolveOrgIDByIDOrSlug(ctx, id)
	if errors.Is(orgResolveErr, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "organization not found"}
	} else if orgResolveErr != nil {
		return nil, orgResolveErr
	}
	if targetRole == auth.AdministratorRole {
		if err := assertAdminCapNotReached(ctx, targetOrgID); err != nil {
			return nil, err
		}
	}
	if _, err := q().MemberIDByOrgAndUser(ctx, sqlc.MemberIDByOrgAndUserParams{
		OrganizationId: targetOrgID,
		UserId:         userID,
	}); err == nil {
		return nil, &errs.Error{Code: errs.AlreadyExists, Message: "user is already a member of this team"}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if err := q().InsertMember(ctx, sqlc.InsertMemberParams{
		OrganizationId: targetOrgID,
		UserId:         userID,
		Role:           targetRole,
	}); isUniqueViolation(err) {
		return nil, &errs.Error{Code: errs.AlreadyExists, Message: "user is already a member of this team"}
	} else if err != nil {
		return nil, err
	}
	if err := touchOrg(ctx, targetOrgID); err != nil {
		return nil, err
	}
	invalidateTeamCache(ctx, id)
	invalidateTeamCache(ctx, targetOrgID)
	invalidateTeamCache(ctx, targetOrgSlug)
	_ = auth.InvalidateMemberRole(ctx, targetOrgID, userID)

	if loaded, err := loadTeam(ctx, targetOrgID); err == nil {
		return loaded, nil
	}
	orgDetail, orgErr := getAdminOrganization(ctx, targetOrgID)
	if orgErr == nil {
		return &Team{
			ID:                          orgDetail.ID,
			Name:                        orgDetail.Name,
			Slug:                        orgDetail.Slug,
			Logo:                        orgDetail.Logo,
			Status:                      orgDetail.Status,
			PrimaryOrganizationID:       orgDetail.ID,
			IsOrganization:              true,
			Organizations:               []LinkedOrganization{},
			AdministratorSlotsRemaining: orgDetail.AdministratorSlotsRemaining,
			Members:                     orgDetail.Members,
		}, nil
	}
	return nil, orgErr
}

// --- updateTeamMemberRole (mirrors updateTeamMemberRole) ---

func updateTeamMemberRole(ctx context.Context, actor *auth.Actor, id, userID, role string) (*Team, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}

	if !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
		allowed, pErr := hasTeamAdminPermission(ctx, actor, id)
		if pErr != nil {
			return nil, pErr
		}
		if !allowed {
			targetOrgID, err := resolvePrimaryOrgOrTarget(ctx, id)
			if err != nil {
				return nil, &errs.Error{Code: errs.PermissionDenied, Message: "cannot update team roster"}
			}

			if _, _, err := auth.RequirePermission(ctx, actor, targetOrgID, "member", "update"); err != nil {
				return nil, err
			}
		}
	}

	// Check if this is a team (by ID or slug)
	teamRow, teamErr := q().GetTeamByID(ctx, id)
	if errors.Is(teamErr, sql.ErrNoRows) {
		teamRow, teamErr = q().GetTeamBySlug(ctx, id)
	}
	if teamErr == nil {
		if err := q().UpdateTeamMemberRoleRow(ctx, sqlc.UpdateTeamMemberRoleRowParams{
			Role:   sql.NullString{String: role, Valid: true},
			TeamId: teamRow.ID,
			UserId: userID,
		}); err != nil {
			return nil, err
		}
		invalidateTeamCache(ctx, id)
		invalidateTeamCache(ctx, teamRow.ID)
		invalidateTeamCache(ctx, teamRow.Slug)
		return loadTeam(ctx, teamRow.ID)
	}

	// Org fallback (resolve ID or slug)
	targetOrgID, targetOrgSlug, orgResolveErr := resolveOrgIDByIDOrSlug(ctx, id)
	if errors.Is(orgResolveErr, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "organization not found"}
	} else if orgResolveErr != nil {
		return nil, orgResolveErr
	}
	currentRole, err := q().MemberRoleByOrgAndUser(ctx, sqlc.MemberRoleByOrgAndUserParams{
		OrganizationId: targetOrgID,
		UserId:         userID,
	})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "member not found"}
	}
	if err != nil {
		return nil, err
	}
	if role == auth.AdministratorRole && currentRole != auth.AdministratorRole {
		if err := assertAdminCapNotReached(ctx, targetOrgID); err != nil {
			return nil, err
		}
	}
	if err := q().UpdateMemberRole(ctx, sqlc.UpdateMemberRoleParams{
		Role:           role,
		OrganizationId: targetOrgID,
		UserId:         userID,
	}); err != nil {
		return nil, err
	}
	if err := touchOrg(ctx, targetOrgID); err != nil {
		return nil, err
	}
	invalidateTeamCache(ctx, id)
	invalidateTeamCache(ctx, targetOrgID)
	invalidateTeamCache(ctx, targetOrgSlug)
	_ = auth.InvalidateMemberRole(ctx, targetOrgID, userID)

	if loaded, err := loadTeam(ctx, targetOrgID); err == nil {
		return loaded, nil
	}
	orgDetail, orgErr := getAdminOrganization(ctx, targetOrgID)
	if orgErr == nil {
		return &Team{
			ID:                          orgDetail.ID,
			Name:                        orgDetail.Name,
			Slug:                        orgDetail.Slug,
			Logo:                        orgDetail.Logo,
			Status:                      orgDetail.Status,
			PrimaryOrganizationID:       orgDetail.ID,
			Organizations:               []LinkedOrganization{},
			AdministratorSlotsRemaining: orgDetail.AdministratorSlotsRemaining,
			Members:                     orgDetail.Members,
		}, nil
	}
	return nil, orgErr
}

// --- removeTeamMember (mirrors removeTeamMember) ---

func removeTeamMember(ctx context.Context, actor *auth.Actor, id, userID string) (*Team, error) {
	if actor == nil {
		return nil, &errs.Error{Code: errs.Unauthenticated, Message: "missing session token"}
	}

	if !auth.IsSiteAdmin(actor.SiteRole) && !auth.IsEventAdmin(actor.SiteRole) {
		allowed, pErr := hasTeamAdminPermission(ctx, actor, id)
		if pErr != nil {
			return nil, pErr
		}
		if !allowed {
			targetOrgID, err := resolvePrimaryOrgOrTarget(ctx, id)
			if err != nil {
				return nil, &errs.Error{Code: errs.PermissionDenied, Message: "cannot update team roster"}
			}

			if _, _, err := auth.RequirePermission(ctx, actor, targetOrgID, "member", "delete"); err != nil {
				return nil, err
			}
		}
	}

	// Check if this is a team (by ID or slug)
	teamRow, teamErr := q().GetTeamByID(ctx, id)
	if errors.Is(teamErr, sql.ErrNoRows) {
		teamRow, teamErr = q().GetTeamBySlug(ctx, id)
	}
	if teamErr == nil {
		if err := q().DeleteTeamMemberRow(ctx, sqlc.DeleteTeamMemberRowParams{
			TeamId: teamRow.ID,
			UserId: userID,
		}); err != nil {
			return nil, err
		}
		invalidateTeamCache(ctx, id)
		invalidateTeamCache(ctx, teamRow.ID)
		invalidateTeamCache(ctx, teamRow.Slug)
		return loadTeam(ctx, teamRow.ID)
	}

	// Org fallback (resolve ID or slug)
	targetOrgID, targetOrgSlug, orgResolveErr := resolveOrgIDByIDOrSlug(ctx, id)
	if errors.Is(orgResolveErr, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "organization not found"}
	} else if orgResolveErr != nil {
		return nil, orgResolveErr
	}
	if _, err := q().MemberIDByOrgAndUser(ctx, sqlc.MemberIDByOrgAndUserParams{
		OrganizationId: targetOrgID,
		UserId:         userID,
	}); errors.Is(err, sql.ErrNoRows) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "member not found"}
	} else if err != nil {
		return nil, err
	}
	if err := q().DeleteMember(ctx, sqlc.DeleteMemberParams{
		OrganizationId: targetOrgID,
		UserId:         userID,
	}); err != nil {
		return nil, err
	}
	if err := touchOrg(ctx, targetOrgID); err != nil {
		return nil, err
	}
	invalidateTeamCache(ctx, id)
	invalidateTeamCache(ctx, targetOrgID)
	invalidateTeamCache(ctx, targetOrgSlug)
	_ = auth.InvalidateMemberRole(ctx, targetOrgID, userID)

	if loaded, err := loadTeam(ctx, targetOrgID); err == nil {
		return loaded, nil
	}
	orgDetail, orgErr := getAdminOrganization(ctx, targetOrgID)
	if orgErr == nil {
		return &Team{
			ID:                          orgDetail.ID,
			Name:                        orgDetail.Name,
			Slug:                        orgDetail.Slug,
			Logo:                        orgDetail.Logo,
			Status:                      orgDetail.Status,
			PrimaryOrganizationID:       orgDetail.ID,
			Organizations:               []LinkedOrganization{},
			AdministratorSlotsRemaining: orgDetail.AdministratorSlotsRemaining,
			Members:                     orgDetail.Members,
		}, nil
	}
	return nil, orgErr
}

// --- HTTP endpoints ---

type ListTeamMembersRequest struct {
	ID     string `query:"id"`
	Search string `query:"search"`
	Limit  int    `query:"limit"`
	Offset int    `query:"offset"`
}

//encore:api public method=GET path=/api/team-members
func (s *Service) ListTeamMembers(ctx context.Context, p *ListTeamMembersRequest) (*ListTeamMembersResponse, error) {
	return listTeamMembers(ctx, p.ID, p.Search, p.Limit, p.Offset)
}

type AddTeamMemberRequest struct {
	ID     string `json:"id"`
	UserID string `json:"userId"`
	Role   string `json:"role,omitempty"`
}

//encore:api auth method=POST path=/api/team-members
func (s *Service) AddTeamMember(ctx context.Context, p *AddTeamMemberRequest) (*Team, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return addTeamMember(ctx, actor, p.ID, p.UserID, p.Role)
}

type UpdateTeamMemberRoleRequest struct {
	ID     string `json:"id"`
	UserID string `json:"userId"`
	Role   string `json:"role"`
}

//encore:api auth method=PATCH path=/api/team-members
func (s *Service) UpdateTeamMemberRole(ctx context.Context, p *UpdateTeamMemberRoleRequest) (*Team, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return updateTeamMemberRole(ctx, actor, p.ID, p.UserID, p.Role)
}

type RemoveTeamMemberRequest struct {
	ID     string `query:"id"`
	UserID string `query:"userId"`
}

//encore:api auth method=DELETE path=/api/team-members
func (s *Service) RemoveTeamMember(ctx context.Context, p *RemoveTeamMemberRequest) (*Team, error) {
	actor := encoreauth.Data().(*auth.Actor)
	return removeTeamMember(ctx, actor, p.ID, p.UserID)
}
