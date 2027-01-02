package main

import (
	"bytes"
	"regexp"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// The same folding as src/utils/searchFold.ts and verseSearch.ts, which made the folded texts in the data folder.
// TestFold checks it against those texts.

const (
	dagger              = 'ٰ'
	sentencePunctuation = `.,;:!?"(){}[]<>/\|@#$%^&*_+=~`
	wordPunctuation     = "’‘'`´ʼʻ-"
)

func isArabicMark(r rune) bool {
	return r >= 0x0610 && r <= 0x061A || r >= 0x064B && r <= 0x065F || r >= 0x06D6 && r <= 0x06ED || r == 0x06D4 ||
		r == 0x200C || r == 0x200D
}

// isSpace is JavaScript's \s
func isSpace(r rune) bool {
	return r == 0xFEFF || r != 0x85 && unicode.IsSpace(r)
}

func foldForSearch(text string, keepDagger bool) string {
	lowered := strings.Map(func(r rune) rune {
		switch r {
		case 'İ', 'I', 'ı':
			return 'i'
		case 'ٱ':
			return 'ا'
		case 'ى':
			return 'ي'
		case 'ـ':
			return -1
		}
		return unicode.ToLower(r)
	}, text)
	var folded strings.Builder
	folded.Grow(len(lowered))
	space := false
	for _, r := range norm.NFD.String(lowered) {
		switch {
		case isSpace(r):
			space = folded.Len() > 0
		case r >= 0x0300 && r <= 0x036F, isArabicMark(r), strings.ContainsRune(wordPunctuation, r), r == dagger && !keepDagger:
		default:
			if space {
				folded.WriteByte(' ')
				space = false
			}
			folded.WriteRune(r)
		}
	}
	return folded.String()
}

func foldText(text string) string {
	return foldForSearch(strings.Map(func(r rune) rune {
		if strings.ContainsRune(sentencePunctuation, r) {
			return ' '
		}
		return r
	}, text), false)
}

// nameKey is a name as compared: one word of Latin letters and digits, doubled letters as one
func nameKey(text string) string {
	var key strings.Builder
	var last rune
	for _, r := range foldText(text) {
		if (r >= 'a' && r <= 'z' && r != last) || (r >= '0' && r <= '9') {
			key.WriteRune(r)
		}
		if r != ' ' {
			last = r
		}
	}
	return key.String()
}

var arabicLetter = regexp.MustCompile(`[\x{0621}-\x{064A}\x{0671}-\x{06D3}]`)

// Folding drops the hamza of these letters, so a query has them as private characters until its pattern is made
const (
	hamzaOnYa  = '\uE000'
	hamzaOnWaw = '\uE001'
)

const typedAlef = `(?:ءا|[وي]ٰ|ٰ[وي]|[اٰ])`

// arabicPattern finds everyday spelling in the Uthmani text, where many long a's are a small "dagger" alef
// and a hamza that sits on a letter today can stand by itself (اسرائيل is اسراءيل). The app does not do the latter.
func arabicPattern(phrase string) *regexp.Regexp {
	var parts []string
	for _, r := range phrase {
		switch r {
		case 'ا':
			parts = append(parts, typedAlef)
		case hamzaOnYa:
			parts = append(parts, "[ءي]")
		case hamzaOnWaw:
			parts = append(parts, "[ءو]")
		default:
			parts = append(parts, regexp.QuoteMeta(string(r)))
		}
	}
	return regexp.MustCompile(strings.Join(parts, "ٰ?"))
}

// skeleton leaves out every letter that arabicPattern is flexible about. A line can only match when its skeleton has the
// query's, which is many times faster to see than the pattern.
func skeleton(text string) string {
	return strings.Map(func(r rune) rune {
		if strings.ContainsRune("اءوي\u0670\uE000\uE001", r) {
			return -1
		}
		return r
	}, text)
}

func foldArabicQuery(query string) string {
	return foldText(strings.NewReplacer("ئ", string(hamzaOnYa), "ؤ", string(hamzaOnWaw), "ة", "ه").Replace(norm.NFC.String(query)))
}

// matcher looks for a query in the lines of a folded text
type matcher struct {
	phrase func(row int, line []byte) bool
	words  []func(row int, line []byte) bool
}

// newMatcher returns nil when nothing is left to look for. An Arabic query looks in the Arabic text, folded with the
// dagger alef kept, whose skeletons are given.
func newMatcher(query string, skeletons []string) (m *matcher, arabic bool) {
	arabic = arabicLetter.MatchString(query)
	phrase := foldText(query)
	if phrase == "" {
		return nil, arabic
	}
	find := func(term string) func(int, []byte) bool {
		wanted := []byte(term)
		return func(_ int, line []byte) bool { return bytes.Contains(line, wanted) }
	}
	if arabic {
		phrase = foldArabicQuery(query)
		find = func(term string) func(int, []byte) bool {
			bones, pattern := skeleton(term), arabicPattern(term)
			return func(row int, line []byte) bool { return strings.Contains(skeletons[row], bones) && pattern.Match(line) }
		}
	}
	m = &matcher{phrase: find(phrase)}
	if words := strings.Split(phrase, " "); len(words) > 1 {
		for _, word := range unique(words) {
			m.words = append(m.words, find(word))
		}
	}
	return m, arabic
}

// match tells whether the line has the whole phrase, or else every word of it
func (m *matcher) match(row int, line []byte) (phrase, words bool) {
	if m.phrase(row, line) {
		return true, true
	}
	for _, word := range m.words {
		if !word(row, line) {
			return false, false
		}
	}
	return false, len(m.words) > 0
}
