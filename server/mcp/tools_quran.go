package main

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const referenceHelp = `Places in the Quran, each like "2:255", "2:255-257", "Bakara 255", "Yasin" (a whole surah), "Ayetel Kürsi", "page 50" or "page 50-52"`

func addQuranTools(server *mcp.Server, lib *library) {
	type versesInput struct {
		References      []string `json:"references" jsonschema:"REFERENCES"`
		Translations    []string `json:"translations,omitempty" jsonschema:"Names of translations as in list_sources, or an unmistakable part of one (Elmalılı Hamdi Yazır, Yusuf Ali). Default: Kur'an Yolu (Diyanet), or Yusuf Ali for English"`
		Transliteration bool     `json:"transliteration,omitempty" jsonschema:"Also give the reading in Latin letters (Turkish spelling)"`
		Words           bool     `json:"words,omitempty" jsonschema:"Also give every word with its Turkish meaning and Arabic root"`
		Offset          int      `json:"offset,omitempty" jsonschema:"Verses to skip, for the next page"`
		Language        string   `json:"language,omitempty"`
	}
	addTool(server, "get_verses", "Quran Verses",
		"Get verses of the Quran: the Arabic text with one or more of 61 translations (mostly Turkish, also English, Kurdish, Uzbek, Azerbaijani), and on request the transliteration and a word by word meaning with roots. Use it whenever a verse is quoted or discussed.",
		func(schema *jsonschema.Schema) { schema.Properties["references"].Description = referenceHelp },
		func(_ context.Context, in versesInput) (string, error) {
			ranges, err := lib.parseReferences(in.References)
			if err != nil {
				return "", wrong("%v", err)
			}
			columns, err := lib.findTranslations(in.Translations, in.Language)
			if err != nil {
				return "", err
			}
			rows := lib.rowsOf(ranges)
			if in.Offset >= len(rows) {
				return "", wrong("There are only %d verses there.", len(rows))
			}
			var out result
			for i, row := range rows[in.Offset:] {
				block, err := lib.verseBlock(row, columns, in.Transliteration, in.Words, in.Language)
				if err != nil {
					return "", err
				}
				if !out.add(block) {
					out.more("%d more verses; call get_verses again with the same arguments and offset=%d", len(rows)-in.Offset-i, in.Offset+i)
					break
				}
			}
			return out.String(), nil
		})

	type topicInput struct {
		Query       string `json:"query" jsonschema:"A topic in Turkish, in a few words: sabır, kul hakkı, anne babaya iyi davranmak"`
		Limit       int    `json:"limit,omitempty" jsonschema:"How many verses, best first (default 10, at most 30)"`
		Offset      int    `json:"offset,omitempty" jsonschema:"Results to skip, for the next page"`
		Translation string `json:"translation,omitempty" jsonschema:"Translation to show the verses in; see get_verses"`
		Language    string `json:"language,omitempty"`
	}
	addTool(server, "search_verses_by_topic", "Verses About a Topic",
		"Find the verses about a topic, best first, also when they do not use the word itself. The query must be Turkish: translate the user's topic first. If the results miss the point, search again with a synonym or a narrower topic. The ranking is automatic, so read a verse before presenting it as being about the topic.",
		func(schema *jsonschema.Schema) { limits(schema, "limit", 30) },
		func(_ context.Context, in topicInput) (string, error) {
			rows := lib.topics.search(in.Query, in.Offset+defaultTo(in.Limit, 10))
			if in.Offset > 0 && in.Offset >= len(rows) {
				return "", wrong("There are only %d results.", len(rows))
			}
			if len(rows) == 0 {
				return fmt.Sprintf("No verse was found for %q. Try other Turkish words, or search_verses_by_text for exact words.", in.Query), nil
			}
			return lib.verseList(rows[in.Offset:], in.Translation, in.Language, func(written int) string {
				return fmt.Sprintf("%d more verses; call search_verses_by_topic again with the same arguments and offset=%d", len(rows)-in.Offset-written, in.Offset+written)
			})
		})

	type textInput struct {
		Query       string `json:"query" jsonschema:"Words or a phrase, in the language of the searched text or in Arabic. Accents, vowel marks and upper case are ignored"`
		In          string `json:"in,omitempty" jsonschema:"What to search: the name of a translation (see get_verses), or transliteration. An Arabic query always searches the Arabic text. Default: the default translation of the language"`
		Offset      int    `json:"offset,omitempty" jsonschema:"Results to skip, for the next page"`
		Translation string `json:"translation,omitempty" jsonschema:"Translation to show the verses in. Default: the searched one"`
		Language    string `json:"language,omitempty"`
	}
	addTool(server, "search_verses_by_text", "Search the Quran's Text",
		"Find every verse that contains the given words, in the Arabic text, the transliteration or one translation, in mushaf order; also tells how many there are. For topics use search_verses_by_topic.",
		nil,
		func(_ context.Context, in textInput) (string, error) {
			m, arabic := newMatcher(in.Query, lib.skeletons)
			if m == nil || len([]rune(foldText(in.Query))) < 2 {
				return "", wrong("The query needs at least two letters.")
			}
			column, name, shown := 0, "", in.Translation
			switch {
			case arabic:
				column, name = len(lib.translations)+1, "the Arabic text"
			case nameKey(in.In) == "transliteration":
				column, name = len(lib.translations), "the transliteration"
			default:
				var names []string
				if in.In != "" {
					names = []string{in.In}
				}
				columns, err := lib.findTranslations(names, in.Language)
				if err != nil {
					return "", err
				}
				column, name = columns[0], lib.translations[columns[0]]
				if shown == "" {
					shown = name
				}
			}
			var phrases, others []int32
			if err := lib.folded.search(column, func(row int, line []byte) {
				phrase, words := m.match(row, line)
				if phrase {
					phrases = append(phrases, int32(row))
				} else if words {
					others = append(others, int32(row))
				}
			}); err != nil {
				return "", err
			}
			rows := slices.Concat(phrases, others)
			if len(rows) == 0 {
				return fmt.Sprintf("No verse contains %q in %s.", in.Query, name), nil
			}
			if in.Offset >= len(rows) {
				return "", wrong("There are only %d results.", len(rows))
			}
			head := fmt.Sprintf("%d verses in %s: %d with the phrase, then %d with all the words apart.", len(rows), name, len(phrases), len(others))
			if len(m.words) == 0 {
				head = fmt.Sprintf("%d verses in %s.", len(rows), name)
			}
			list, err := lib.verseList(rows[in.Offset:], shown, in.Language, func(written int) string {
				return fmt.Sprintf("%d more verses; call search_verses_by_text again with the same arguments and offset=%d", len(rows)-in.Offset-written, in.Offset+written)
			})
			return head + "\n\n" + list, err
		})

	type rootInput struct {
		Root     string `json:"root" jsonschema:"The root in Arabic letters: كتب or ك ت ب. Latin letters are ambiguous (s is س or ص, h is ه or ح)"`
		Offset   int    `json:"offset,omitempty" jsonschema:"Verses to skip, for the next page"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "get_verses_by_root", "Verses by Arabic Root",
		"List the verses with a word from an Arabic root. Roots of a verse's words come from get_verses with words=true.",
		nil,
		func(_ context.Context, in rootInput) (string, error) {
			found := lib.findRoots(in.Root)
			if len(found) == 0 {
				return "", wrong("No word in the Quran has the root %q here. Get the root from get_verses with words=true.", in.Root)
			}
			if len(found) > 1 {
				var options []string
				for _, letters := range found {
					options = append(options, fmt.Sprintf("%s (%d verses)", spacedRoot(letters), len(lib.roots[letters].Rows)))
				}
				return "", wrong("%q can be any of these roots: %s. Call again with the Arabic letters of the one you mean.", in.Root, strings.Join(options, "; "))
			}
			letters, root := found[0], lib.roots[found[0]]
			if in.Offset >= len(root.Rows) {
				return "", wrong("There are only %d verses.", len(root.Rows))
			}
			list, err := lib.verseList(root.Rows[in.Offset:], "", in.Language, func(written int) string {
				return fmt.Sprintf("%d more verses; call get_verses_by_root again with the same arguments and offset=%d", len(root.Rows)-in.Offset-written, in.Offset+written)
			})
			return fmt.Sprintf("%s: %d verses\n%s/root/%s\n\n%s", spacedRoot(letters), len(root.Rows), siteURL, root.Slug, list), err
		})

	type audioInput struct {
		References []string `json:"references" jsonschema:"REFERENCES"`
		Reciter    string   `json:"reciter,omitempty" jsonschema:"Reciter id from list_sources (default: Mishary Rashid Alafasy)"`
		Offset     int      `json:"offset,omitempty" jsonschema:"Verses to skip, for the next page"`
	}
	addTool(server, "get_recitation_audio", "Recitation Audio",
		"Get links to mp3 recordings of verses by one of 18 reciters, one file per verse.",
		func(schema *jsonschema.Schema) {
			schema.Properties["references"].Description = referenceHelp
			for _, r := range lib.reciters {
				oneOf(schema, "reciter", r.ID)
			}
		},
		func(_ context.Context, in audioInput) (string, error) {
			ranges, err := lib.parseReferences(in.References)
			if err != nil {
				return "", wrong("%v", err)
			}
			id := in.Reciter
			if id == "" {
				id = lib.defaultReciter
			}
			reciter := lib.reciters[slices.IndexFunc(lib.reciters, func(r reciter) bool { return r.ID == id })]
			var out result
			out.put(reciter.Name)
			for _, r := range ranges {
				if s := lib.surahs[r.surah-1]; in.Offset == 0 && reciter.SurahURL != "" && r.from == 1 && r.to == s.Verses {
					out.put(fmt.Sprintf("%s, whole surah: %s/%03d.mp3", s.Turkish, reciter.SurahURL, s.Number))
				}
			}
			rows := lib.rowsOf(ranges)
			if in.Offset >= len(rows) {
				return "", wrong("There are only %d verses there.", len(rows))
			}
			for i, row := range rows[in.Offset:] {
				s, number := lib.at(int(row))
				if !out.addLine(fmt.Sprintf("%d:%d %s%03d%03d.mp3", s.Number, number, reciter.URL, s.Number, number)) {
					out.more("%d more verses; call get_recitation_audio again with the same arguments and offset=%d", len(rows)-in.Offset-i, in.Offset+i)
					break
				}
			}
			return out.String(), nil
		})

	type sourcesInput struct {
		Kind     string `json:"kind" jsonschema:"What to list"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "list_sources", "Surahs, Translations, Tafsirs and Reciters",
		"List the 114 surahs (with verse counts and order of revelation), the names of the translations, the tafsirs with their descriptions, or the reciters.",
		func(schema *jsonschema.Schema) {
			oneOf(schema, "kind", "surahs", "translations", "tafsirs", "reciters")
		},
		func(_ context.Context, in sourcesInput) (string, error) {
			var lines []string
			switch in.Kind {
			case "surahs":
				lines = append(lines, say(in.Language, "No. Sure (Arapça), ayet sayısı, indiği yer, iniş sırası", "No. Surah (Arabic), verses, place of revelation, order of revelation"))
				for _, s := range lib.surahs {
					name := s.Name.in(in.Language)
					if in.Language == "en" {
						name = fmt.Sprintf("%s [%s]", name, strings.Split(englishNames, ",")[s.Number-1])
					}
					place := s.Place
					if in.Language == "en" {
						place = map[string]string{"Mekkî": "Meccan", "Medenî": "Medinan"}[place]
					}
					lines = append(lines, fmt.Sprintf("%d. %s (%s), %d, %s, %d", s.Number, name, s.Arabic, s.Verses, place, s.Revealed))
				}
			case "translations":
				for _, name := range lib.translations {
					lines = append(lines, "- "+name)
				}
			case "tafsirs":
				for _, t := range lib.tafsirs {
					line := fmt.Sprintf("- %s (%s): %s. %s %s", t.ID, t.Language, t.Name.in(in.Language), t.Description.in(in.Language), t.Credit.in(in.Language))
					if t.missing > 0 {
						line += fmt.Sprintf(say(in.Language, " %d ayetin tefsiri yok.", " %d verses have no commentary."), t.missing)
					}
					lines = append(lines, line)
				}
			case "reciters":
				for _, r := range lib.reciters {
					lines = append(lines, fmt.Sprintf("- %s: %s", r.ID, r.Name))
				}
			}
			return strings.Join(lines, "\n"), nil
		})
}

// rootLetters are the letters somebody may mean by one; the site's own spelling (rootToSlug in src/utils/arabicText.ts) has
// two Latin letters where one would be ambiguous
var rootLetters = map[string]string{
	"a": "اأءع", "b": "ب", "c": "ج", "d": "دضذ", "e": "اأءع", "f": "ف", "g": "غج", "h": "هحخ", "i": "ءأيع", "j": "ج", "k": "كق", "l": "ل",
	"m": "م", "n": "ن", "o": "و", "p": "ب", "q": "ق", "r": "ر", "s": "سصثش", "t": "تط", "u": "وؤ", "v": "و", "w": "و", "x": "خ", "y": "ي",
	"z": "زذظض", "ew": "ؤ", "ee": "ء", "th": "ث", "hh": "ح", "kh": "خ", "dh": "ذ", "sh": "ش", "ss": "ص", "dd": "ض", "tt": "ط", "zz": "ظ",
	"ay": "ع", "gh": "غ", "ا": "اأءؤ", "إ": "أاء", "ئ": "ءأي", "ى": "يو",
}

// findRoots returns every root that can be meant, the exact one alone if the letters are Arabic
func (l *library) findRoots(text string) []string {
	parts := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return isSpace(r) || r == '-' || r == '.' })
	if _, known := l.roots[strings.Join(parts, "")]; known {
		return []string{strings.Join(parts, "")}
	}
	if len(parts) == 1 {
		parts = strings.Split(parts[0], "")
	}
	found := []string{""}
	for _, part := range parts[:min(len(parts), 6)] {
		letters := rootLetters[part]
		if letters == "" {
			letters = part
		}
		var longer []string
		for _, start := range found {
			for _, letter := range letters {
				if start := start + string(letter); l.startsRoot(start) {
					longer = append(longer, start)
				}
			}
		}
		found = longer
	}
	return slices.DeleteFunc(found, func(letters string) bool {
		_, known := l.roots[letters]
		return !known || utf8.RuneCountInString(letters) != len(parts)
	})
}

func (l *library) startsRoot(start string) bool {
	for letters := range l.roots {
		if strings.HasPrefix(letters, start) {
			return true
		}
	}
	return false
}

func limits(schema *jsonschema.Schema, property string, most float64) {
	schema.Properties[property].Minimum = jsonschema.Ptr(1.0)
	schema.Properties[property].Maximum = jsonschema.Ptr(most)
}

func defaultTo(value, standard int) int {
	if value == 0 {
		return standard
	}
	return value
}

// findTranslations returns the columns of the named translations. A part of a name is enough when only one has it.
func (l *library) findTranslations(names []string, language string) ([]int, error) {
	if len(names) == 0 {
		names = []string{l.defaultTranslations.in(language)}
	}
	var columns []int
	for _, name := range names {
		said := foldText(name)
		var found []int
		for i, known := range l.translations {
			folded := foldText(known)
			if folded == said {
				found = []int{i}
				break
			}
			if said != "" && containsWords(folded, said) {
				found = append(found, i)
			}
		}
		if len(found) != 1 {
			var options []string
			for _, i := range found {
				options = append(options, l.translations[i])
			}
			if len(found) == 0 || len(found) > 12 {
				return nil, wrong("No single translation is called %q. list_sources with kind=translations has the names.", name)
			}
			return nil, wrong("%q can be any of %s: give the whole name.", name, quoted(options))
		}
		if !slices.Contains(columns, found[0]) {
			columns = append(columns, found[0])
		}
	}
	return columns, nil
}

// containsWords tells whether folded text has every word of a folded query
func containsWords(text, query string) bool {
	for word := range strings.SplitSeq(query, " ") {
		if !strings.Contains(text, word) {
			return false
		}
	}
	return true
}

func (l *library) translationLine(v *verse, column int, language string) string {
	text := v.Translations[column]
	if strings.TrimSpace(text) == "" {
		text = say(language, "(bu mealde bu ayetin metni yok)", "(this translation has no text for this verse)")
	}
	return l.translations[column] + ": " + text
}

func (l *library) verseBlock(row int32, columns []int, transliteration, words bool, language string) (string, error) {
	s, number := l.at(int(row))
	v, err := l.verse(int(row))
	if err != nil {
		return "", err
	}
	lines := []string{
		fmt.Sprintf("%s · %s %d", l.rangeName(verseRange{s.Number, number, number}, language), say(language, "sayfa", "page"), l.pages[row]),
		v.Arabic,
	}
	if transliteration {
		lines = append(lines, say(language, "Okunuş", "Transliteration")+": "+v.Transliteration)
	}
	for _, column := range columns {
		lines = append(lines, l.translationLine(v, column, language))
	}
	if words {
		lines = append(lines, say(language, "Kelimeler", "Words (Turkish meanings)")+":")
		for _, word := range v.Words {
			line := "- " + word[0]
			if word[1] != "" {
				line += " = " + word[1]
			}
			if word[2] != "" {
				line += fmt.Sprintf(" (%s: %s)", say(language, "kök", "root"), spacedRoot(word[2]))
			}
			lines = append(lines, line)
		}
	}
	return strings.Join(append(lines, verseURL(s.Number, number)), "\n"), nil
}

// verseList writes verses in one translation. more describes the next call after the given number of verses were written.
func (l *library) verseList(rows []int32, translation, language string, more func(written int) string) (string, error) {
	const perCall = 30
	var names []string
	if translation != "" {
		names = []string{translation}
	}
	columns, err := l.findTranslations(names, language)
	if err != nil {
		return "", err
	}
	var out result
	for i, row := range rows {
		block, err := l.verseBlock(row, columns, false, false, language)
		if err != nil {
			return "", err
		}
		if i == perCall || !out.add(block) {
			out.more("%s", more(i))
			break
		}
	}
	return out.String(), nil
}
