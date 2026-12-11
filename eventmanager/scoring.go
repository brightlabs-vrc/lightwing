package eventmanager

import (
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"

	"encore.dev/beta/errs"
)

// Race grades and scoring tables.
//
// Mirrors ts-legacy/eventmanager/scoring.ts.
type RaceGrade string

const (
	RaceGradeOP   RaceGrade = "OP"
	RaceGradeGIII RaceGrade = "GIII"
	RaceGradeGII  RaceGrade = "GII"
	RaceGradeGI   RaceGrade = "GI"
)

var raceGrades = []RaceGrade{RaceGradeOP, RaceGradeGIII, RaceGradeGII, RaceGradeGI}

// GradeScoringTable maps finishing positions (1-10) to points.
type GradeScoringTable struct {
	Points    map[int]int
	AutoDefer bool
}

// EventScoringTables holds one table per grade.
type EventScoringTables map[RaceGrade]GradeScoringTable

func defaultTable(points map[int]int, autoDefer bool) GradeScoringTable {
	return GradeScoringTable{Points: points, AutoDefer: autoDefer}
}

// DefaultScoringTables returns a fresh copy of the standard tables.
func DefaultScoringTables() EventScoringTables {
	return EventScoringTables{
		RaceGradeOP:   defaultTable(map[int]int{1: 12, 2: 10, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1}, true),
		RaceGradeGIII: defaultTable(map[int]int{1: 15, 2: 12, 3: 10, 4: 8, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1}, false),
		RaceGradeGII:  defaultTable(map[int]int{1: 19, 2: 15, 3: 12, 4: 9, 5: 8, 6: 6, 7: 5, 8: 3, 9: 2, 10: 1}, false),
		RaceGradeGI:   defaultTable(map[int]int{1: 25, 2: 18, 3: 15, 4: 12, 5: 10, 6: 8, 7: 6, 8: 4, 9: 2, 10: 1}, false),
	}
}

// toPointsNumber mirrors TS Number(val): accepts numerics and numeric
// strings ("" and whitespace parse as 0, like Number), requiring a
// non-negative integer. Booleans follow Number(true) === 1.
func toPointsNumber(v any) (int, bool) {
	switch n := v.(type) {
	case float64:
		if n < 0 || n != math.Trunc(n) {
			return 0, false
		}
		return int(n), true
	case float32:
		return toPointsNumber(float64(n))
	case int:
		if n < 0 {
			return 0, false
		}
		return n, true
	case int64:
		if n < 0 {
			return 0, false
		}
		return int(n), true
	case bool:
		if n {
			return 1, true
		}
		return 0, true
	case string:
		f, err := strconv.ParseFloat(strings.TrimSpace(n), 64)
		if err != nil {
			return 0, false
		}
		return toPointsNumber(f)
	case json.Number:
		return toPointsNumber(string(n))
	default:
		return 0, false
	}
}

// truthy mirrors TS Boolean(val) for decoded JSON values.
func truthy(v any) bool {
	switch n := v.(type) {
	case nil:
		return false
	case bool:
		return n
	case string:
		return n != ""
	case float64:
		return n != 0
	case int:
		return n != 0
	default:
		return true
	}
}

func validGrade(s string) bool {
	switch RaceGrade(s) {
	case RaceGradeOP, RaceGradeGIII, RaceGradeGII, RaceGradeGI:
		return true
	}
	return false
}

// ValidateCustomScoringTables validates a custom scoring tables payload
// (decoded JSON: grade -> position -> points, plus optional autoDefer).
// Returns InvalidArgument errors mirroring the TS APIError messages.
func ValidateCustomScoringTables(input any) (EventScoringTables, error) {
	obj, ok := input.(map[string]any)
	if !ok || obj == nil {
		return nil, &errs.Error{Code: errs.InvalidArgument, Message: "Custom scoring tables must be an object"}
	}
	tables := EventScoringTables{}
	for _, grade := range raceGrades {
		raw, ok := obj[string(grade)]
		if !ok {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("Custom scoring table for grade %s is missing or not an object", grade)}
		}
		table, ok := raw.(map[string]any)
		if !ok || table == nil {
			return nil, &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("Custom scoring table for grade %s is missing or not an object", grade)}
		}
		gt := GradeScoringTable{Points: map[int]int{}}
		for pos := 1; pos <= 10; pos++ {
			val, present := table[strconv.Itoa(pos)]
			if !present || val == nil {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("Custom scoring table for grade %s is missing value for position %d", grade, pos)}
			}
			parsed, ok := toPointsNumber(val)
			if !ok {
				return nil, &errs.Error{Code: errs.InvalidArgument, Message: fmt.Sprintf("Custom scoring table for grade %s position %d must be a non-negative integer", grade, pos)}
			}
			gt.Points[pos] = parsed
		}
		if b, ok := table["autoDefer"].(bool); ok {
			gt.AutoDefer = b
		} else if v, present := table["autoDefer"]; present && v != nil {
			gt.AutoDefer = truthy(v)
		} else {
			gt.AutoDefer = grade == RaceGradeOP
		}
		tables[grade] = gt
	}
	return tables, nil
}

// asCustomMap normalizes decoded custom-tables values (map, JSON bytes, or
// JSON string) to a map. Anything else yields nil.
func asCustomMap(v any) map[string]any {
	switch t := v.(type) {
	case map[string]any:
		return t
	case []byte:
		var m map[string]any
		if err := json.Unmarshal(t, &m); err != nil {
			return nil
		}
		return m
	case string:
		var m map[string]any
		if err := json.Unmarshal([]byte(t), &m); err != nil {
			return nil
		}
		return m
	default:
		return nil
	}
}

// GetActiveScoringTable selects the table for a mode + grade, or nil when
// none applies. Custom-table validation failures fall back to nil,
// mirroring the TS try/catch.
func GetActiveScoringTable(scoringRulesMode string, customScoringTables any, grade string) *GradeScoringTable {
	if !validGrade(grade) {
		return nil
	}
	g := RaceGrade(grade)
	if scoringRulesMode == "CUSTOM" && truthy(customScoringTables) {
		if m := asCustomMap(customScoringTables); m != nil {
			if validated, err := ValidateCustomScoringTables(m); err == nil {
				if t, ok := validated[g]; ok {
					t := t
					return &t
				}
			}
			return nil
		}
		return nil
	}
	t := DefaultScoringTables()[g]
	return &t
}

// IsAutoDeferEnabled reports whether auto-deferral is enabled at the event level.
func IsAutoDeferEnabled(scoringRulesMode string, customScoringTables any) bool {
	if truthy(customScoringTables) {
		if m := asCustomMap(customScoringTables); m != nil {
			if enabled, ok := m["autoDeferEnabled"].(bool); ok && !enabled {
				return false
			}
		}
	}
	return true
}

// ValidateStandardCustomScoringTables validates an optional customScoringTables
// override stored alongside STANDARD scoring mode. Accepts either a full valid
// custom scoring tables payload or a minimal object containing autoDeferEnabled.
func ValidateStandardCustomScoringTables(input any) error {
	obj, ok := input.(map[string]any)
	if !ok || obj == nil {
		return &errs.Error{Code: errs.InvalidArgument, Message: "customScoringTables must be an object"}
	}
	if _, err := ValidateCustomScoringTables(obj); err == nil {
		return nil
	}
	if _, ok := obj["autoDeferEnabled"].(bool); ok {
		return nil
	}
	return &errs.Error{Code: errs.InvalidArgument, Message: "customScoringTables in STANDARD mode must be valid scoring tables or include boolean autoDeferEnabled"}
}

// IsAutoDeferGrade reports whether a grade auto-defers under an event config.
func IsAutoDeferGrade(scoringRulesMode string, customScoringTables any, grade string) bool {
	if !validGrade(grade) {
		return false
	}
	if !IsAutoDeferEnabled(scoringRulesMode, customScoringTables) {
		return false
	}
	g := RaceGrade(grade)
	if scoringRulesMode == "CUSTOM" && truthy(customScoringTables) {
		if m := asCustomMap(customScoringTables); m != nil {
			if gm, ok := m[string(g)].(map[string]any); ok {
				if b, ok := gm["autoDefer"].(bool); ok {
					return b
				}
			}
		}
	}
	t := DefaultScoringTables()[g]
	return t.AutoDefer
}

// Result statuses that always resolve to 0 points.
var zeroPointStatuses = map[string]bool{
	"DSQ": true, "DNF": true, "DNS": true, "DEFERRED": true,
}

type RaceResultItem struct {
	UserID       string
	Position     *int
	ResultStatus string
}

type ActiveFinisher struct {
	UserID      string
	PosNum      int
	TargetPos   int
	PenaltyType string
	PenaltyAmt  int
	BasePoints  int
}

// ResolveRacePoints calculates the effective points awarded to each participant in a race.
// It handles position reduction penalties PEN (POS-x), points reduction penalties PEN (PTS-x),
// terminal penalties (DSQ/DNF/DNS/DEFERRED), and re-ranks active finishers so promoted
// participants get the correct position points.
func ResolveRacePoints(scoringRulesMode string, customScoringTables any, grade string, items []*RaceResultItem) map[string]int {
	pointsMap := make(map[string]int)
	if len(items) == 0 {
		return pointsMap
	}

	getPointsForPos := func(p int) int {
		if p < 1 || p > 10 || !validGrade(grade) {
			return 0
		}
		table := GetActiveScoringTable(scoringRulesMode, customScoringTables, grade)
		if table == nil {
			return 0
		}
		return table.Points[p]
	}

	terminalPositions := make(map[int]bool)
	var activeFinishers []ActiveFinisher

	for _, item := range items {
		if item == nil {
			continue
		}
		statusUpper := strings.ToUpper(strings.TrimSpace(item.ResultStatus))
		if zeroPointStatuses[statusUpper] {
			if item.Position != nil && *item.Position >= 1 {
				terminalPositions[*item.Position] = true
			}
			pointsMap[item.UserID] = 0
			continue
		}

		if item.Position == nil || *item.Position < 1 {
			pointsMap[item.UserID] = 0
			continue
		}

		posNum := *item.Position
		basePts := getPointsForPos(posNum)

		if strings.HasPrefix(statusUpper, "PEN (POS-") && strings.HasSuffix(statusUpper, ")") {
			numStr := strings.TrimSuffix(strings.TrimPrefix(statusUpper, "PEN (POS-"), ")")
			penalty, err := strconv.Atoi(strings.TrimSpace(numStr))
			if err != nil || penalty < 0 {
				penalty = 0
			}
			targetPos := posNum + penalty
			activeFinishers = append(activeFinishers, ActiveFinisher{
				UserID:      item.UserID,
				PosNum:      posNum,
				TargetPos:   targetPos,
				PenaltyType: "POS",
				PenaltyAmt:  penalty,
				BasePoints:  basePts,
			})
		} else if strings.HasPrefix(statusUpper, "PEN (PTS-") && strings.HasSuffix(statusUpper, ")") {
			numStr := strings.TrimSuffix(strings.TrimPrefix(statusUpper, "PEN (PTS-"), ")")
			penalty, err := strconv.Atoi(strings.TrimSpace(numStr))
			if err != nil || penalty < 0 {
				penalty = 0
			}
			activeFinishers = append(activeFinishers, ActiveFinisher{
				UserID:      item.UserID,
				PosNum:      posNum,
				TargetPos:   posNum,
				PenaltyType: "PTS",
				PenaltyAmt:  penalty,
				BasePoints:  basePts,
			})
		} else {
			activeFinishers = append(activeFinishers, ActiveFinisher{
				UserID:      item.UserID,
				PosNum:      posNum,
				TargetPos:   posNum,
				PenaltyType: "NONE",
				PenaltyAmt:  0,
				BasePoints:  basePts,
			})
		}
	}

	// Sort active finishers by TargetPos ascending.
	// Tie-breaker: finisher with larger PosNum (unpenalized/less-penalized) ranks ahead.
	sort.SliceStable(activeFinishers, func(i, j int) bool {
		if activeFinishers[i].TargetPos != activeFinishers[j].TargetPos {
			return activeFinishers[i].TargetPos < activeFinishers[j].TargetPos
		}
		return activeFinishers[i].PosNum > activeFinishers[j].PosNum
	})

	prevEffectivePos := 0

	for _, finisher := range activeFinishers {
		numTerminalsAhead := 0
		for termPos := range terminalPositions {
			if termPos < finisher.PosNum {
				numTerminalsAhead++
			}
		}

		numDemotedPast := 0
		for _, other := range activeFinishers {
			if other.PosNum < finisher.PosNum && other.TargetPos >= finisher.PosNum {
				numDemotedPast++
			}
		}

		promotions := numTerminalsAhead + numDemotedPast
		rawEffectivePos := finisher.PosNum - promotions
		if finisher.PenaltyType == "POS" {
			if finisher.TargetPos > rawEffectivePos {
				rawEffectivePos = finisher.TargetPos
			}
		}

		effectivePos := rawEffectivePos
		if effectivePos < prevEffectivePos+1 {
			effectivePos = prevEffectivePos + 1
		}
		prevEffectivePos = effectivePos

		awardedPts := getPointsForPos(effectivePos)
		if finisher.PenaltyType == "PTS" {
			pts := awardedPts - finisher.PenaltyAmt
			if pts < 0 {
				pts = 0
			}
			awardedPts = pts
		}

		pointsMap[finisher.UserID] = awardedPts
	}

	return pointsMap
}

// ResolvePoints maps a single finishing position to points under event rules.
func ResolvePoints(scoringRulesMode string, customScoringTables any, grade string, position *int, resultStatus string) int {
	statusUpper := strings.ToUpper(strings.TrimSpace(resultStatus))
	if zeroPointStatuses[statusUpper] {
		return 0
	}

	if position == nil || *position < 1 || *position > 10 {
		return 0
	}

	table := GetActiveScoringTable(scoringRulesMode, customScoringTables, grade)
	if table == nil {
		return 0
	}

	if strings.HasPrefix(statusUpper, "PEN (POS-") && strings.HasSuffix(statusUpper, ")") {
		numStr := strings.TrimSuffix(strings.TrimPrefix(statusUpper, "PEN (POS-"), ")")
		penalty, err := strconv.Atoi(strings.TrimSpace(numStr))
		if err != nil || penalty < 0 {
			penalty = 0
		}
		effectivePos := *position + penalty
		if effectivePos > 10 {
			return 0
		}
		return table.Points[effectivePos]
	}

	if strings.HasPrefix(statusUpper, "PEN (PTS-") && strings.HasSuffix(statusUpper, ")") {
		numStr := strings.TrimSuffix(strings.TrimPrefix(statusUpper, "PEN (PTS-"), ")")
		penalty, err := strconv.Atoi(strings.TrimSpace(numStr))
		if err != nil || penalty < 0 {
			penalty = 0
		}
		basePts := table.Points[*position]
		pts := basePts - penalty
		if pts < 0 {
			return 0
		}
		return pts
	}

	return table.Points[*position]
}
