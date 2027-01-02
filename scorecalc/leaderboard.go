package scorecalc

import (
	"context"
	"encoding/json"
	"sort"
	"strings"
	"sync"
	"time"

	"encore.app/scorecalc/glicko2"
	"encore.app/shared"
	"encore.dev/beta/errs"
	"encore.dev/rlog"
	"encore.dev/storage/cache"
)

// LeaderboardEntry represents one row on the overall leaderboard.
type LeaderboardEntry struct {
	Rank                   int     `json:"rank"`
	UserID                 string  `json:"userId"`
	Name                   string  `json:"name"`
	Slug                   *string `json:"slug"`
	Image                  *string `json:"image"`
	ClassTier              *string `json:"classTier"`
	SiteRole               string  `json:"siteRole,omitempty"`
	TotalPoints            int     `json:"totalPoints"`
	AveragePosition        float64 `json:"averagePosition"`
	AveragePointsPerSeason float64 `json:"averagePointsPerSeason"`
	EventsParticipated     int     `json:"eventsParticipated"`
	RacesParticipated      int     `json:"racesParticipated"`
	Wins                   int     `json:"wins"`
	Rating                 int     `json:"rating"`
	RatingDeviation        int     `json:"ratingDeviation"`
	RatingVolatility       float64 `json:"ratingVolatility"`
	PeakRating             int     `json:"peakRating"`
	SeasonRatingDelta      int     `json:"seasonRatingDelta"`
	RatedRaces             int     `json:"ratedRaces"`
	IsUnrated              bool    `json:"isUnrated"`
	IsProvisional          bool    `json:"isProvisional"`
}

// LeaderboardResponse holds paginated leaderboard rows along with total count.
type LeaderboardResponse struct {
	Entries        []LeaderboardEntry `json:"entries"`
	Total          int                `json:"total"`
	Year           int                `json:"year"`
	AvailableYears []int              `json:"availableYears"`
	CalculatedAt   string             `json:"calculatedAt"`
}

// GetLeaderboardParams specifies sorting, filtering, and pagination query params.
type GetLeaderboardParams struct {
	SortBy    string `query:"sortBy"`    // "points", "rating", "avgPosition", "avgPointsPerSeason"
	Search    string `query:"search"`    // search participant name or @username
	ClassTier string `query:"classTier"` // filter by class tier e.g. "G1", "G2", "G3", "OP"
	Year      int    `query:"year"`      // calendar year cutoff (defaults to current UTC year unless allTime is true)
	AllTime   bool   `query:"allTime"`   // when true, aggregates across all seasons (year = 0)
	Limit     int    `query:"limit"`     // pagination limit
	Offset    int    `query:"offset"`    // pagination offset
}

// Internal cache struct for the calculated leaderboard data.
type cachedLeaderboardData struct {
	Entries      []LeaderboardEntry
	CalculatedAt time.Time
}

type leaderboardCacheKey struct {
	ID string
}

type leaderboardCacheValue struct {
	DataJSON string `json:"dataJson"`
}

var (
	leaderboardCache = cache.NewStructKeyspace[leaderboardCacheKey, leaderboardCacheValue](shared.Cache, cache.KeyspaceConfig{
		KeyPattern:    "leaderboard/:ID",
		DefaultExpiry: cache.ExpireIn(10 * time.Minute),
	})

	inMemoryLeaderboardMu sync.RWMutex
	inMemoryLeaderboards  = make(map[int]*cachedLeaderboardData)

	recomputeMu sync.Mutex
)

func yearCacheID(year int) string {
	if year <= 0 {
		return "global:alltime"
	}
	return "global:" + string(rune('0'+year/1000)) + string(rune('0'+(year/100)%10)) + string(rune('0'+(year/10)%10)) + string(rune('0'+year%10))
}

// InvalidateLeaderboardCache clears cached leaderboard calculation so the next query re-aggregates.
func InvalidateLeaderboardCache(ctx context.Context) {
	inMemoryLeaderboardMu.Lock()
	years := make([]int, 0, len(inMemoryLeaderboards))
	for y := range inMemoryLeaderboards {
		years = append(years, y)
	}
	inMemoryLeaderboards = make(map[int]*cachedLeaderboardData)
	inMemoryLeaderboardMu.Unlock()

	if leaderboardCache != nil {
		_, _ = leaderboardCache.Delete(ctx, leaderboardCacheKey{ID: "global"})
		_, _ = leaderboardCache.Delete(ctx, leaderboardCacheKey{ID: "global:alltime"})
		_, _ = leaderboardCache.Delete(ctx, leaderboardCacheKey{ID: yearCacheID(time.Now().UTC().Year())})
		for _, y := range years {
			_, _ = leaderboardCache.Delete(ctx, leaderboardCacheKey{ID: yearCacheID(y)})
		}
	}
}

// CalculateAndCacheLeaderboard performs full database aggregation for the current year and updates cache.
func CalculateAndCacheLeaderboard(ctx context.Context) ([]LeaderboardEntry, time.Time, error) {
	return CalculateAndCacheLeaderboardForYear(ctx, time.Now().UTC().Year())
}

// CalculateAndCacheLeaderboardForYear performs full database aggregation for a given year and updates cache.
func CalculateAndCacheLeaderboardForYear(ctx context.Context, year int) ([]LeaderboardEntry, time.Time, error) {
	if err := EnsureRatingsBackfilled(ctx); err != nil {
		rlog.Warn("Failed to ensure initial Glicko-2 ratings backfill", "err", err)
	}

	rows, err := q().CalculateLeaderboardStats(ctx, int32(year))
	if err != nil {
		return nil, time.Time{}, err
	}

	now := time.Now().UTC()
	entries := make([]LeaderboardEntry, 0, len(rows))
	for _, r := range rows {
		name := r.Name
		if r.VrchatUsername.Valid && r.VrchatUsername.String != "" {
			name = r.VrchatUsername.String
		}

		var slug *string
		if r.Slug.Valid && r.Slug.String != "" {
			s := r.Slug.String
			slug = &s
		}

		var img *string
		if r.Image.Valid && r.Image.String != "" {
			im := r.Image.String
			img = &im
		}

		var ct *string
		if r.ClassTier != nil {
			if s, ok := r.ClassTier.(string); ok && s != "" {
				ct = &s
			} else if s, ok := r.ClassTier.([]byte); ok && len(s) > 0 {
				str := string(s)
				ct = &str
			}
		}

		ratedRaces := int(r.RatedRaces)
		isUnrated := glicko2.IsUnrated(ratedRaces)
		rating := int(r.Rating)
		ratingDeviation := int(r.RatingDeviation)
		peakRating := int(r.PeakRating)
		seasonRatingDelta := int(r.SeasonRatingDelta)
		if isUnrated {
			rating = 0
			ratingDeviation = 0
			peakRating = 0
			seasonRatingDelta = 0
		}

		entries = append(entries, LeaderboardEntry{
			UserID:                 r.UserID,
			Name:                   name,
			Slug:                   slug,
			Image:                  shared.ResolveAvatarURLPtr(r.UserID, img),
			ClassTier:              ct,
			TotalPoints:            int(r.TotalPoints),
			AveragePosition:        r.AvgPosition,
			AveragePointsPerSeason: r.AvgPointsPerSeason,
			EventsParticipated:     int(r.EventsParticipated),
			RacesParticipated:      int(r.RacesParticipated),
			Wins:                   int(r.Wins),
			Rating:                 rating,
			RatingDeviation:        ratingDeviation,
			RatingVolatility:       r.RatingVolatility,
			PeakRating:             peakRating,
			SeasonRatingDelta:      seasonRatingDelta,
			RatedRaces:             ratedRaces,
			IsUnrated:              isUnrated,
			IsProvisional:          r.IsProvisional,
		})
	}

	if len(entries) > 0 {
		userIDs := make([]string, 0, len(entries))
		for _, e := range entries {
			userIDs = append(userIDs, e.UserID)
		}
		if rowsRole, rErr := db.Query(ctx, `SELECT id, COALESCE("siteRole"::text, 'USER') FROM "user" WHERE id = ANY($1)`, userIDs); rErr == nil {
			defer rowsRole.Close()
			roleMap := make(map[string]string, len(userIDs))
			for rowsRole.Next() {
				var uid, role string
				if err := rowsRole.Scan(&uid, &role); err == nil {
					roleMap[uid] = role
				}
			}
			for i := range entries {
				if role, ok := roleMap[entries[i].UserID]; ok {
					entries[i].SiteRole = role
				}
			}
		}
	}

	data := &cachedLeaderboardData{
		Entries:      entries,
		CalculatedAt: now,
	}

	inMemoryLeaderboardMu.Lock()
	inMemoryLeaderboards[year] = data
	inMemoryLeaderboardMu.Unlock()

	if leaderboardCache != nil {
		if b, err := json.Marshal(data); err == nil {
			_ = leaderboardCache.Set(ctx, leaderboardCacheKey{ID: yearCacheID(year)}, leaderboardCacheValue{DataJSON: string(b)})
		}
	}

	rlog.Info("Successfully calculated and cached global leaderboard", "year", year)
	return entries, now, nil
}

func getLeaderboardData(ctx context.Context, year int) ([]LeaderboardEntry, time.Time, error) {
	inMemoryLeaderboardMu.RLock()
	if cached, ok := inMemoryLeaderboards[year]; ok && cached != nil && time.Since(cached.CalculatedAt) < 10*time.Minute {
		entries := cached.Entries
		ts := cached.CalculatedAt
		inMemoryLeaderboardMu.RUnlock()
		return entries, ts, nil
	}
	inMemoryLeaderboardMu.RUnlock()

	cacheID := yearCacheID(year)
	if leaderboardCache != nil {
		if val, err := leaderboardCache.Get(ctx, leaderboardCacheKey{ID: cacheID}); err == nil && val.DataJSON != "" {
			var cached cachedLeaderboardData
			if err := json.Unmarshal([]byte(val.DataJSON), &cached); err == nil && time.Since(cached.CalculatedAt) < 10*time.Minute {
				inMemoryLeaderboardMu.Lock()
				inMemoryLeaderboards[year] = &cached
				inMemoryLeaderboardMu.Unlock()
				return cached.Entries, cached.CalculatedAt, nil
			}
		}
	}

	recomputeMu.Lock()
	defer recomputeMu.Unlock()

	inMemoryLeaderboardMu.RLock()
	if cached, ok := inMemoryLeaderboards[year]; ok && cached != nil && time.Since(cached.CalculatedAt) < 10*time.Minute {
		entries := cached.Entries
		ts := cached.CalculatedAt
		inMemoryLeaderboardMu.RUnlock()
		return entries, ts, nil
	}
	inMemoryLeaderboardMu.RUnlock()

	if leaderboardCache != nil {
		if val, err := leaderboardCache.Get(ctx, leaderboardCacheKey{ID: cacheID}); err == nil && val.DataJSON != "" {
			var cached cachedLeaderboardData
			if err := json.Unmarshal([]byte(val.DataJSON), &cached); err == nil && time.Since(cached.CalculatedAt) < 10*time.Minute {
				inMemoryLeaderboardMu.Lock()
				inMemoryLeaderboards[year] = &cached
				inMemoryLeaderboardMu.Unlock()
				return cached.Entries, cached.CalculatedAt, nil
			}
		}
	}

	return CalculateAndCacheLeaderboardForYear(ctx, year)
}

func getAvailableYears(ctx context.Context, currentYear int) []int {
	years32, err := q().ListLeaderboardYears(ctx)
	if err != nil {
		return []int{currentYear}
	}
	seen := make(map[int]bool, len(years32)+1)
	years := make([]int, 0, len(years32)+1)
	for _, y := range years32 {
		yi := int(y)
		if !seen[yi] {
			seen[yi] = true
			years = append(years, yi)
		}
	}
	if !seen[currentYear] {
		years = append(years, currentYear)
	}
	sort.Slice(years, func(i, j int) bool { return years[i] > years[j] })
	return years
}

// GetLeaderboard returns global leaderboard rankings with filtering, sorting, and pagination.
// Results are cut off by calendar year (defaulting to current UTC year) and cached for 10 minutes.
//
//encore:api public method=GET path=/api/leaderboard
func GetLeaderboard(ctx context.Context, p *GetLeaderboardParams) (*LeaderboardResponse, error) {
	year := p.Year
	if p.AllTime {
		year = 0
	} else if year <= 0 {
		year = time.Now().UTC().Year()
	}
	entries, calculatedAt, err := getLeaderboardData(ctx, year)
	if err != nil {
		return nil, &errs.Error{Code: errs.Internal, Message: "failed to calculate leaderboard"}
	}

	// Make a copy of entries to sort and assign global ranks before filtering
	allEntries := make([]LeaderboardEntry, len(entries))
	copy(allEntries, entries)

	// Sort all entries according to sortBy criteria
	sortBy := strings.TrimSpace(p.SortBy)
	switch sortBy {
	case "rating":
		sort.SliceStable(allEntries, func(i, j int) bool {
			if allEntries[i].IsUnrated != allEntries[j].IsUnrated {
				return !allEntries[i].IsUnrated
			}
			if allEntries[i].IsUnrated {
				if allEntries[i].RatedRaces != allEntries[j].RatedRaces {
					return allEntries[i].RatedRaces > allEntries[j].RatedRaces
				}
				return allEntries[i].TotalPoints > allEntries[j].TotalPoints
			}
			if allEntries[i].Rating != allEntries[j].Rating {
				return allEntries[i].Rating > allEntries[j].Rating
			}
			if allEntries[i].RatingDeviation != allEntries[j].RatingDeviation {
				return allEntries[i].RatingDeviation < allEntries[j].RatingDeviation
			}
			return allEntries[i].TotalPoints > allEntries[j].TotalPoints
		})
	case "avgPosition":
		// Best average position first (1.0 is better than 2.0). 0 means unplaced.
		sort.SliceStable(allEntries, func(i, j int) bool {
			pi := allEntries[i].AveragePosition
			pj := allEntries[j].AveragePosition
			if pi == 0 && pj == 0 {
				return allEntries[i].TotalPoints > allEntries[j].TotalPoints
			}
			if pi == 0 {
				return false
			}
			if pj == 0 {
				return true
			}
			if pi == pj {
				return allEntries[i].TotalPoints > allEntries[j].TotalPoints
			}
			return pi < pj
		})
	case "avgPointsPerSeason":
		sort.SliceStable(allEntries, func(i, j int) bool {
			if allEntries[i].AveragePointsPerSeason == allEntries[j].AveragePointsPerSeason {
				return allEntries[i].TotalPoints > allEntries[j].TotalPoints
			}
			return allEntries[i].AveragePointsPerSeason > allEntries[j].AveragePointsPerSeason
		})
	default: // "points" or default
		sort.SliceStable(allEntries, func(i, j int) bool {
			if allEntries[i].TotalPoints == allEntries[j].TotalPoints {
				return allEntries[i].AveragePosition < allEntries[j].AveragePosition
			}
			return allEntries[i].TotalPoints > allEntries[j].TotalPoints
		})
	}

	// Assign global rank based on sorted overall standings
	for i := range allEntries {
		allEntries[i].Rank = i + 1
	}

	// Filter
	filtered := make([]LeaderboardEntry, 0, len(allEntries))
	searchLower := strings.ToLower(strings.TrimSpace(p.Search))
	classTierUpper := strings.ToUpper(strings.TrimSpace(p.ClassTier))

	for _, e := range allEntries {
		if searchLower != "" {
			nameMatch := strings.Contains(strings.ToLower(e.Name), searchLower)
			slugMatch := e.Slug != nil && strings.Contains(strings.ToLower(*e.Slug), searchLower)
			if !nameMatch && !slugMatch {
				continue
			}
		}

		if classTierUpper != "" {
			if e.ClassTier == nil || strings.ToUpper(*e.ClassTier) != classTierUpper {
				continue
			}
		}

		filtered = append(filtered, e)
	}

	total := len(filtered)

	// Paginate
	offset := p.Offset
	if offset < 0 {
		offset = 0
	}
	if offset > total {
		offset = total
	}

	end := total
	if p.Limit > 0 && offset+p.Limit < total {
		end = offset + p.Limit
	}

	pageEntries := filtered[offset:end]

	return &LeaderboardResponse{
		Entries:        pageEntries,
		Total:          total,
		Year:           year,
		AvailableYears: getAvailableYears(ctx, time.Now().UTC().Year()),
		CalculatedAt:   calculatedAt.Format(time.RFC3339),
	}, nil
}

// --- Team Leaderboard ---

// TeamLeaderboardEntry represents one row on the global team leaderboard.
type TeamLeaderboardEntry struct {
	Rank                    int     `json:"rank"`
	TeamID                  string  `json:"teamId"`
	Name                    string  `json:"name"`
	Slug                    string  `json:"slug"`
	Logo                    *string `json:"logo"`
	MemberCount             int     `json:"memberCount"`
	TeamEventsParticipated  int     `json:"teamEventsParticipated"`
	TeamTotalPoints         int     `json:"teamTotalPoints"`
	TeamAveragePoints       float64 `json:"teamAveragePoints"`
	TeamEventRankAverage    float64 `json:"teamEventRankAverage"`
	MemberPointsAverage     float64 `json:"memberPointsAverage"`
	MemberRankingAverage    float64 `json:"memberRankingAverage"`
	MemberAvgPointsPerEvent float64 `json:"memberAvgPointsPerEvent"`
	RankingSource           string  `json:"rankingSource"` // "TEAM_EVENTS" | "MEMBER_AVERAGE"
}

// TeamLeaderboardResponse holds paginated team leaderboard rows along with total count.
type TeamLeaderboardResponse struct {
	Entries        []TeamLeaderboardEntry `json:"entries"`
	Total          int                    `json:"total"`
	Year           int                    `json:"year"`
	AvailableYears []int                  `json:"availableYears"`
	RankingSource  string                 `json:"rankingSource"`
	CalculatedAt   string                 `json:"calculatedAt"`
}

// GetTeamLeaderboardParams specifies sorting, filtering, and pagination query params for teams.
type GetTeamLeaderboardParams struct {
	SortBy  string `query:"sortBy"`  // "points", "avgRank", "avgPoints"
	Search  string `query:"search"`  // search team name or @slug
	Year    int    `query:"year"`    // calendar year (defaults to current UTC year unless allTime is true)
	AllTime bool   `query:"allTime"` // when true, aggregates across all seasons (year = 0)
	Limit   int    `query:"limit"`
	Offset  int    `query:"offset"`
}

// GetTeamLeaderboard returns global team standings for a season or all-time.
//
//encore:api public method=GET path=/api/leaderboard/teams
func GetTeamLeaderboard(ctx context.Context, p *GetTeamLeaderboardParams) (*TeamLeaderboardResponse, error) {
	year := p.Year
	if p.AllTime {
		year = 0
	} else if year <= 0 {
		year = time.Now().UTC().Year()
	}

	rows, err := q().CalculateTeamLeaderboardStats(ctx, int32(year))
	if err != nil {
		return nil, &errs.Error{Code: errs.Internal, Message: "failed to calculate team leaderboard"}
	}

	hasAnyTeamEvents := false
	for _, r := range rows {
		if r.TeamEventsParticipated > 0 {
			hasAnyTeamEvents = true
			break
		}
	}
	rankingSource := "MEMBER_AVERAGE"
	if hasAnyTeamEvents {
		rankingSource = "TEAM_EVENTS"
	}

	allEntries := make([]TeamLeaderboardEntry, 0, len(rows))
	for _, r := range rows {
		var logo *string
		if r.Logo.Valid && r.Logo.String != "" {
			l := r.Logo.String
			logo = &l
		}
		entrySource := "MEMBER_AVERAGE"
		if r.TeamEventsParticipated > 0 {
			entrySource = "TEAM_EVENTS"
		}
		allEntries = append(allEntries, TeamLeaderboardEntry{
			TeamID:                  r.TeamID,
			Name:                    r.Name,
			Slug:                    r.Slug,
			Logo:                    logo,
			MemberCount:             int(r.MemberCount),
			TeamEventsParticipated:  int(r.TeamEventsParticipated),
			TeamTotalPoints:         int(r.TeamTotalPoints),
			TeamAveragePoints:       r.TeamAvgPoints,
			TeamEventRankAverage:    r.TeamEventRankAvg,
			MemberPointsAverage:     r.MemberPointsAvg,
			MemberRankingAverage:    r.MemberRankingAvg,
			MemberAvgPointsPerEvent: r.MemberAvgPointsPerEvent,
			RankingSource:           entrySource,
		})
	}

	sortBy := strings.TrimSpace(p.SortBy)
	switch sortBy {
	case "avgRank":
		sort.SliceStable(allEntries, func(i, j int) bool {
			if hasAnyTeamEvents {
				ri, rj := allEntries[i].TeamEventRankAverage, allEntries[j].TeamEventRankAverage
				if (ri > 0) != (rj > 0) {
					return ri > 0
				}
				if ri != rj {
					return ri < rj
				}
				return allEntries[i].TeamTotalPoints > allEntries[j].TeamTotalPoints
			}
			ri, rj := allEntries[i].MemberRankingAverage, allEntries[j].MemberRankingAverage
			if (ri > 0) != (rj > 0) {
				return ri > 0
			}
			if ri != rj {
				return ri < rj
			}
			return allEntries[i].MemberPointsAverage > allEntries[j].MemberPointsAverage
		})
	case "avgPoints":
		sort.SliceStable(allEntries, func(i, j int) bool {
			if hasAnyTeamEvents {
				if allEntries[i].TeamAveragePoints != allEntries[j].TeamAveragePoints {
					return allEntries[i].TeamAveragePoints > allEntries[j].TeamAveragePoints
				}
				return allEntries[i].TeamTotalPoints > allEntries[j].TeamTotalPoints
			}
			if allEntries[i].MemberAvgPointsPerEvent != allEntries[j].MemberAvgPointsPerEvent {
				return allEntries[i].MemberAvgPointsPerEvent > allEntries[j].MemberAvgPointsPerEvent
			}
			return allEntries[i].MemberPointsAverage > allEntries[j].MemberPointsAverage
		})
	default: // "points"
		sort.SliceStable(allEntries, func(i, j int) bool {
			if hasAnyTeamEvents {
				if allEntries[i].TeamTotalPoints != allEntries[j].TeamTotalPoints {
					return allEntries[i].TeamTotalPoints > allEntries[j].TeamTotalPoints
				}
				if allEntries[i].TeamEventsParticipated != allEntries[j].TeamEventsParticipated {
					return allEntries[i].TeamEventsParticipated > allEntries[j].TeamEventsParticipated
				}
				return allEntries[i].MemberPointsAverage > allEntries[j].MemberPointsAverage
			}
			if allEntries[i].MemberPointsAverage != allEntries[j].MemberPointsAverage {
				return allEntries[i].MemberPointsAverage > allEntries[j].MemberPointsAverage
			}
			return allEntries[i].Name < allEntries[j].Name
		})
	}

	for i := range allEntries {
		allEntries[i].Rank = i + 1
	}

	filtered := make([]TeamLeaderboardEntry, 0, len(allEntries))
	searchLower := strings.ToLower(strings.TrimSpace(p.Search))
	for _, e := range allEntries {
		if searchLower != "" {
			if !strings.Contains(strings.ToLower(e.Name), searchLower) &&
				!strings.Contains(strings.ToLower(e.Slug), searchLower) {
				continue
			}
		}
		filtered = append(filtered, e)
	}

	total := len(filtered)
	offset := p.Offset
	if offset < 0 {
		offset = 0
	}
	if offset > total {
		offset = total
	}
	end := total
	if p.Limit > 0 && offset+p.Limit < total {
		end = offset + p.Limit
	}

	return &TeamLeaderboardResponse{
		Entries:        filtered[offset:end],
		Total:          total,
		Year:           year,
		AvailableYears: getAvailableYears(ctx, time.Now().UTC().Year()),
		RankingSource:  rankingSource,
		CalculatedAt:   time.Now().UTC().Format(time.RFC3339),
	}, nil
}
