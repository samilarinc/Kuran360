package main

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// maxPages is for one reference
const maxPages = 20

// verseRange is a run of verses in one surah
type verseRange struct{ surah, from, to int }

func (r verseRange) String() string {
	if r.to > r.from {
		return fmt.Sprintf("%d:%d-%d", r.surah, r.from, r.to)
	}
	return fmt.Sprintf("%d:%d", r.surah, r.from)
}

// The Arabic names as written in English, without the article; from VoiceQuery.kt in modules/android-auto
const englishNames = "Fatihah,Baqarah,Imran,Nisa,Maidah,Anam,Araf,Anfal,Tawbah,Yunus,Hud,Yusuf,Rad,Ibrahim,Hijr,Nahl,Isra,Kahf,Maryam,Taha,Anbiya,Hajj," +
	"Muminun,Nur,Furqan,Shuara,Naml,Qasas,Ankabut,Rum,Luqman,Sajdah,Ahzab,Saba,Fatir,Yaseen,Saffat,Saad,Zumar,Ghafir,Fussilat,Shura,Zukhruf," +
	"Dukhan,Jathiyah,Ahqaf,Muhammad,Fath,Hujurat,Qaf,Dhariyat,Tur,Najm,Qamar,Rahman,Waqiah,Hadid,Mujadila,Hashr,Mumtahanah,Saff,Jumuah," +
	"Munafiqun,Taghabun,Talaq,Tahrim,Mulk,Qalam,Haqqah,Maarij,Nuh,Jinn,Muzzammil,Muddaththir,Qiyamah,Insan,Mursalat,Naba,Naziat,Abasa," +
	"Takwir,Infitar,Mutaffifin,Inshiqaq,Buruj,Tariq,Ala,Ghashiyah,Fajr,Balad,Shams,Layl,Duha,Sharh,Tin,Alaq,Qadr,Bayyinah,Zalzalah,Adiyat," +
	"Qariah,Takathur,Asr,Humazah,Fil,Quraysh,Maun,Kawthar,Kafirun,Nasr,Masad,Ikhlas,Falaq,Nas"

var otherNames = map[string]verseRange{
	"Ayatul Kursi": {2, 255, 255}, "Ayet el Kürsi": {2, 255, 255}, "Ayetül Kürsi": {2, 255, 255}, "Amene Resulü": {2, 285, 286},
	"Ali İmran": {surah: 3}, "Al Imran": {surah: 3}, "Berae": {surah: 9}, "Kehif": {surah: 18}, "Hicir": {surah: 15}, "Gafir": {surah: 40},
	"Haşir": {surah: 59}, "Necim": {surah: 53}, "Tebareke": {surah: 67}, "Dehr": {surah: 76}, "Amme": {surah: 78}, "Fecir": {surah: 89},
	"Leyil": {surah: 92}, "Şerh": {surah: 94}, "Asır": {surah: 103}, "Nasır": {surah: 110}, "Mesed": {surah: 111}, "Leheb": {surah: 111},
	"Lahab": {surah: 111}, "Kadr": {surah: 97}, "Vakıa": {surah: 56}, "Baqara": {surah: 2}, "Ya Sin": {surah: 36},
}

// surahNames maps every known name to its surah (a range without verses) or passage
func surahNames(surahs []surah) map[string]verseRange {
	names := map[string]verseRange{}
	for name, r := range otherNames {
		names[nameKey(name)] = r
	}
	for i, name := range strings.Split(englishNames, ",") {
		names[nameKey(name)] = verseRange{surah: i + 1}
	}
	for _, s := range surahs {
		for _, name := range []string{s.Name.EN, s.Name.TR, s.Turkish} {
			names[nameKey(name)] = verseRange{surah: s.Number}
		}
	}
	return names
}

var (
	wordOrNumber = regexp.MustCompile(`\p{L}[\p{L}\p{M}'’‘` + "`" + `]*|\d+`)
	plainRef     = regexp.MustCompile(`(\d+)\s*[:/]\s*(\d+)`)
	listRef      = regexp.MustCompile(`\d\s*(?:[,;&+]|\b(?:ve|and)\b)\s*\d`)
	// firstRange is a range that the very first number begins
	firstRange = regexp.MustCompile(`^\D*\d+\s*(?:\.|'?[a-zA-Zıüöş]{0,4})?\s*(?:-|\bile\b|\bila\b|\bto\b)\s*\d`)
	rangeMark  = regexp.MustCompile(`\d\s*(?:\.|'?[a-zA-Zıüöş]{0,4})?\s*(?:-|\bile\b|\bila\b|\bto\b)\s*\d`)
	dashes     = regexp.MustCompile(`\s*[-‐‑‒–—―−]\s*`)
	pageWord   = regexp.MustCompile(`\b(?:sayfa|page|pages)\b|\b(?:sayfalar|sayfasi)`)
	pageRef    = regexp.MustCompile(`^(?:sayfa|sayfalar|pages?) (\d{1,4})(?: (?:ile|ila|to) (\d{1,4}))?$|^(\d{1,4})(?: (?:ile|ila|to) (\d{1,4}))? (?:sayfa|sayfasi|sayfalar|sayfalari|pages?)$`)
	partRef    = regexp.MustCompile(`\b(?:cuz|cuzu|juz|hizb|hizip)\b`)
	fillerWord = regexp.MustCompile(`^(sure(si|sini|sinden|sinin|yi)?|surah?|surat|ayet(i|ler|leri|in|ini)?|verses?|ayahs?|ayat|ile|ila|to)$`)
	article    = regexp.MustCompile(`^(al|el|as|es|ash|an|en|ar|er|at|et|az|ez|ad|ed|adh)$`)
)

// parseReference reads what people write for a place in the Quran: "2:255", "Bakara 255-257", "Yasin suresi",
// "Ayetel Kürsi", "36. sure", "sayfa 50". A whole surah is its full range; a page can hold several surahs.
func (l *library) parseReference(text string) ([]verseRange, error) {
	help := `Write it like "2:255", "2:255-257", "Bakara 255", "Yasin", "page 50" or "page 50-52".`
	fail := func(format string, args ...any) ([]verseRange, error) {
		return nil, fmt.Errorf("%s %s", fmt.Sprintf(format, args...), help)
	}
	text = dashes.ReplaceAllString(text, "-")
	// Folding drops a dash, which would make "5-6" one number
	folded := foldText(strings.ReplaceAll(text, "-", " ile "))
	if match := pageRef.FindStringSubmatch(folded); match != nil {
		first, _ := strconv.Atoi(match[1] + match[3])
		last, _ := strconv.Atoi(match[2] + match[4])
		if last == 0 && match[2]+match[4] == "" {
			last = first
		}
		count := l.pages[len(l.pages)-1]
		switch {
		case first < 1 || last > count || last < first:
			return fail("The mushaf has pages 1-%d, not %q.", count, text)
		case last-first >= maxPages:
			return fail("%q is more than %d pages: ask for fewer at a time.", text, maxPages)
		}
		return l.pageRanges(first, last), nil
	}
	if pageWord.MatchString(folded) {
		return fail("The pages in %q could not be understood.", text)
	}
	if partRef.MatchString(folded) {
		return fail("A juz or hizb cannot be asked for, only pages or verses.")
	}
	if listRef.MatchString(text) {
		return fail("%q names several places: give each as a reference of its own.", text)
	}

	var numbers []int
	var said, words []string
	for _, token := range wordOrNumber.FindAllString(text, 40) {
		if token[0] >= '0' && token[0] <= '9' {
			number, err := strconv.Atoi(token)
			if err != nil || number > 1000 {
				return fail("There is no verse %s.", token)
			}
			numbers = append(numbers, number)
		} else {
			said = append(said, token)
			// Şura is a surah, "sura" the word for one
			if !fillerWord.MatchString(foldText(token)) || strings.ContainsAny(token, "şŞ") {
				words = append(words, token)
			}
		}
	}

	place := verseRange{}
	if len(words) > 0 {
		// "Ayet el Kürsi" is a name with a word that otherwise only says what follows
		found, known := l.findName(said)
		if !known {
			found, known = l.findName(words)
		}
		if !known {
			return fail("No surah is called %q.%s", strings.Join(words, " "), l.similarNames(words))
		}
		place = found
		if at := plainRef.FindStringSubmatch(text); at != nil && len(numbers) > 1 && at[1] == strconv.Itoa(place.surah) {
			numbers = numbers[1:]
		}
	} else if len(numbers) > 0 {
		// "1-3" or "36-38. sureler" can be surahs, and is not a verse of one
		if firstRange.MatchString(text) {
			return fail("%q can be several surahs or verses of one: give each surah as a reference of its own.", text)
		}
		place.surah, numbers = numbers[0], numbers[1:]
	}
	if place.surah < 1 || place.surah > len(l.surahs) {
		return fail("%q is not a place in the Quran: surahs are 1-%d.", text, len(l.surahs))
	}
	count := l.surahs[place.surah-1].Verses
	switch {
	case len(numbers) == 0 && place.from > 0:
		return []verseRange{place}, nil
	case len(numbers) == 0:
		return []verseRange{{place.surah, 1, count}}, nil
	case len(numbers) == 1:
		place.from, place.to = numbers[0], numbers[0]
	case len(numbers) == 2 && rangeMark.MatchString(text):
		place.from, place.to = numbers[0], numbers[1]
	default:
		return fail("%q could not be understood.", text)
	}
	if place.from < 1 || place.to < place.from || place.to > count {
		return fail("%s (surah %d) has verses 1-%d, not %q.", l.surahs[place.surah-1].Name.TR, place.surah, count, text)
	}
	return []verseRange{place}, nil
}

// findName looks the words up as one name, with and without an Arabic article and a Turkish ending after an apostrophe
// ("Bakara'nın").
func (l *library) findName(words []string) (found verseRange, known bool) {
	withoutEndings := make([]string, len(words))
	for i, word := range words {
		withoutEndings[i] = word
		if at := strings.LastIndexAny(word, "'’‘`"); at > 0 {
			withoutEndings[i] = word[:at]
		}
	}
	for _, reading := range [][]string{words, withoutEndings} {
		for {
			if r, known := l.names[nameKey(strings.Join(reading, ""))]; known {
				return r, true
			}
			if len(reading) < 2 || !article.MatchString(foldText(reading[0])) {
				break
			}
			reading = reading[1:]
		}
	}
	return verseRange{}, false
}

func (l *library) similarNames(words []string) string {
	said := nameKey(strings.Join(words, ""))
	var close []string
	for _, s := range l.surahs {
		for _, name := range []string{s.Turkish, s.Name.EN} {
			if key := nameKey(name); distance(said, key) <= max(1, len(key)/3) {
				close = append(close, fmt.Sprintf("%s (%d)", s.Turkish, s.Number))
				break
			}
		}
	}
	if len(close) == 0 || len(close) > 6 {
		return ""
	}
	return " Similar: " + strings.Join(close, ", ") + "."
}

// distance is the number of letters to change, add or remove
func distance(a, b string) int {
	previous := make([]int, len(a)+1)
	for i := range previous {
		previous[i] = i
	}
	for j := range len(b) {
		current := make([]int, len(a)+1)
		current[0] = j + 1
		for i := range len(a) {
			change := 1
			if a[i] == b[j] {
				change = 0
			}
			current[i+1] = min(current[i]+1, previous[i+1]+1, previous[i]+change)
		}
		previous = current
	}
	return previous[len(a)]
}

func (l *library) pageRanges(from, to int) []verseRange {
	var ranges []verseRange
	for row := slices.Index(l.pages, from); row < len(l.pages) && l.pages[row] <= to; row++ {
		s, verse := l.at(row)
		if n := len(ranges); n > 0 && ranges[n-1].surah == s.Number {
			ranges[n-1].to = verse
		} else {
			ranges = append(ranges, verseRange{s.Number, verse, verse})
		}
	}
	return ranges
}

// parseReferences reads several references, which may overlap
func (l *library) parseReferences(texts []string) ([]verseRange, error) {
	var all []verseRange
	for _, text := range texts {
		ranges, err := l.parseReference(text)
		if err != nil {
			return nil, err
		}
		all = append(all, ranges...)
	}
	return all, nil
}

// rowsOf lists the verses of ranges one by one
func (l *library) rowsOf(ranges []verseRange) []int32 {
	var rows []int32
	for _, r := range ranges {
		for number := r.from; number <= r.to; number++ {
			rows = append(rows, int32(l.row(r.surah, number)))
		}
	}
	return rows
}
