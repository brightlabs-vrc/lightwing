package timetrials

import (
	"fmt"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

var slugNonAlnumRe = regexp.MustCompile(`[^a-z0-9]+`)

// FormatTimeMs formats milliseconds as "m:ss.mmm" (e.g. 142418 -> "2:22.418")
// or "ss.mmm" when under one minute (e.g. 54120 -> "0:54.120").
func FormatTimeMs(ms int) string {
	if ms < 0 {
		ms = 0
	}
	minutes := ms / 60000
	seconds := (ms % 60000) / 1000
	millis := ms % 1000
	return fmt.Sprintf("%d:%02d.%03d", minutes, seconds, millis)
}

// ParseTimeMs parses finish time strings such as:
// - "2:22.418" (m:ss.mmm)
// - "02:22.41" (mm:ss.cc -> 410ms)
// - "2:22.4"   (m:ss.t  -> 400ms)
// - "58.104"   (ss.mmm)
// - "2:22"     (m:ss)
func ParseTimeMs(raw string) (int, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0, fmt.Errorf("time string is required")
	}

	var minutes int
	var secPart string

	if strings.Contains(s, ":") {
		parts := strings.Split(s, ":")
		if len(parts) != 2 {
			return 0, fmt.Errorf("invalid time format %q: expected mm:ss.mmm", raw)
		}
		m, err := strconv.Atoi(strings.TrimSpace(parts[0]))
		if err != nil || m < 0 || m > 599 {
			return 0, fmt.Errorf("invalid minutes in %q", raw)
		}
		minutes = m
		secPart = strings.TrimSpace(parts[1])
	} else {
		secPart = s
	}

	var seconds int
	var millis int
	if strings.Contains(secPart, ".") {
		dotParts := strings.Split(secPart, ".")
		if len(dotParts) != 2 {
			return 0, fmt.Errorf("invalid seconds in %q", raw)
		}
		sec, err := strconv.Atoi(dotParts[0])
		if err != nil || sec < 0 || (minutes > 0 && sec >= 60) {
			return 0, fmt.Errorf("invalid seconds in %q", raw)
		}
		frac := dotParts[1]
		if len(frac) == 0 || len(frac) > 3 {
			return 0, fmt.Errorf("invalid fractional seconds in %q: expected 1 to 3 digits", raw)
		}
		for len(frac) < 3 {
			frac += "0"
		}
		msVal, err := strconv.Atoi(frac)
		if err != nil || msVal < 0 {
			return 0, fmt.Errorf("invalid milliseconds in %q", raw)
		}
		seconds = sec
		millis = msVal
	} else {
		sec, err := strconv.Atoi(secPart)
		if err != nil || sec < 0 || (minutes > 0 && sec >= 60) {
			return 0, fmt.Errorf("invalid seconds in %q", raw)
		}
		seconds = sec
	}

	total := minutes*60000 + seconds*1000 + millis
	if total <= 0 {
		return 0, fmt.Errorf("time must be greater than 0")
	}
	return total, nil
}

// NormalizeSlug turns a course name or raw slug into a clean URL-safe slug.
func NormalizeSlug(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = slugNonAlnumRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if len(s) > 80 {
		s = strings.Trim(s[:80], "-")
	}
	return s
}

// ValidateHTTPURL validates that a non-empty URL uses http or https with a host.
func ValidateHTTPURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	u, err := url.Parse(trimmed)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return "", fmt.Errorf("must be a valid http(s) URL")
	}
	return trimmed, nil
}
