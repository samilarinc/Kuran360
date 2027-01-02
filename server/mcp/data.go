package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// dataFormat must be FORMAT of build_data.ts, which writes everything read here
const dataFormat = 1

// localized is a text in both languages of the site
type localized struct{ TR, EN string }

func (l localized) in(language string) string {
	if language == "en" {
		return l.EN
	}
	return l.TR
}

// pack is a file of records, read one at a time so the texts stay out of memory
type pack struct {
	file    *os.File
	offsets []uint32
}

func openPack(folder, name string) (*pack, error) {
	index, err := os.ReadFile(filepath.Join(folder, name+".idx"))
	if err != nil {
		return nil, err
	}
	if len(index) < 4 || len(index)%4 != 0 {
		return nil, fmt.Errorf("%s.idx is damaged", name)
	}
	offsets := make([]uint32, len(index)/4)
	for i := range offsets {
		offsets[i] = binary.LittleEndian.Uint32(index[i*4:])
		if i > 0 && offsets[i] < offsets[i-1] {
			return nil, fmt.Errorf("%s.idx is damaged", name)
		}
	}
	file, err := os.Open(filepath.Join(folder, name+".pack"))
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if info.Size() != int64(offsets[len(offsets)-1]) {
		return nil, fmt.Errorf("%s.pack does not belong to its index", name)
	}
	return &pack{file, offsets}, nil
}

func (p *pack) count() int { return len(p.offsets) - 1 }

func (p *pack) read(i int) ([]byte, error) {
	if i < 0 || i >= p.count() {
		return nil, fmt.Errorf("no record %d", i)
	}
	buffer := make([]byte, p.offsets[i+1]-p.offsets[i])
	if _, err := p.file.ReadAt(buffer, int64(p.offsets[i])); err != nil && err != io.EOF {
		return nil, err
	}
	return buffer, nil
}

func (p *pack) readJSON(i int, into any) error {
	raw, err := p.read(i)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, into)
}

var searchBuffers = sync.Pool{New: func() any { return new([64 << 10]byte) }}

// search calls visit with every line of a record and its number. Such a record has megabytes, so it is never in memory
// as a whole: many searches at once would fill it.
func (p *pack) search(i int, visit func(row int, line []byte)) error {
	if i < 0 || i >= p.count() {
		return fmt.Errorf("no record %d", i)
	}
	buffer := searchBuffers.Get().(*[64 << 10]byte)
	defer searchBuffers.Put(buffer)
	lines := bufio.NewScanner(io.NewSectionReader(p.file, int64(p.offsets[i]), int64(p.offsets[i+1]-p.offsets[i])))
	lines.Buffer(buffer[:], 1<<20)
	for row := 0; lines.Scan(); row++ {
		visit(row, lines.Bytes())
	}
	return lines.Err()
}

type surah struct {
	Number   int       `json:"number"`
	Arabic   string    `json:"arabic"`
	Verses   int       `json:"verses"`
	Place    string    `json:"place"`
	Revealed int       `json:"revealed"`
	Name     localized `json:"name"`
	Turkish  string    `json:"turkish"`
	// first is the row of its first verse in mushaf order
	first int
}

// verse is a record of verses.pack
type verse struct {
	Arabic          string      `json:"a"`
	Transliteration string      `json:"l"`
	Words           [][3]string `json:"w"`
	// Translations are in the order of index.Translations
	Translations []string `json:"t"`
}

type tafsir struct {
	ID          string    `json:"id"`
	Language    string    `json:"language"`
	SourceURL   string    `json:"sourceUrl"`
	Name        localized `json:"name"`
	Description localized `json:"description"`
	Credit      localized `json:"credit"`
	// Passages are [surah, from, to, first record, records]
	Passages [][5]int32 `json:"passages"`
	// missing is the number of verses it says nothing about
	missing int
}

type hadithTopic struct {
	id, parent int
	title      string
	count      int
}

type hadithBook struct {
	topics   []*hadithTopic
	topic    map[int]*hadithTopic
	ids      []int
	titles   []string
	inTopics [][]int
	row      map[int]int
	daily    []int
	credit   string
	// pack holds the hadiths and, last, the folded texts to search in
	pack *pack
}

type reciter struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	URL      string `json:"url"`
	SurahURL string `json:"surahUrl"`
}

type place struct {
	City     string `json:"cityName"`
	District string `json:"districtName"`
	File     string `json:"fileName"`
	// Name is how it is shown
	Name string `json:"-"`
	// keys are everything it is found by, its own name first
	keys    []string
	cityKey string
}

// entry is a dua, a name, an event...: one text of a small collection
type entry struct {
	Collection string    `json:"collection"`
	ID         string    `json:"id"`
	Groups     []string  `json:"groups"`
	Title      localized `json:"title"`
	Text       localized `json:"text"`
	Path       string    `json:"path"`
	Search     localized `json:"search"`
}

type specialDay struct {
	Arabic string    `json:"arabic"`
	Night  bool      `json:"night"`
	Name   localized `json:"name"`
	Text   localized `json:"text"`
}

type calendarDay struct {
	ID     string `json:"id"`
	Hijri  [3]int `json:"hijri"`
	Date   string `json:"date"`
	Starts string `json:"starts"`
}

type calendar struct {
	FirstYear   int                   `json:"firstYear"`
	MonthStarts []int                 `json:"monthStarts"`
	KnownFrom   string                `json:"knownFrom"`
	KnownTo     string                `json:"knownTo"`
	Months      map[string][]string   `json:"months"`
	SpecialDays map[string]specialDay `json:"specialDays"`
	Days        []calendarDay         `json:"days"`
}

type library struct {
	surahs              []surah
	pages               []int
	translations        []string
	defaultTranslations localized
	roots               map[string]root
	names               map[string]verseRange
	tafsirs             []tafsir
	hadiths             map[string]*hadithBook
	hadithSource        string
	reciters            []reciter
	defaultReciter      string
	places              []place
	entries             map[string][]entry
	groups              map[string]map[string]localized
	credits             map[string]localized
	calendar            calendar
	topics              *topicIndex

	verses, folded, tafsirTexts *pack
	// skeletons are of the Arabic verses, see skeleton
	skeletons []string

	// site is the web root, for the files that change there by themselves: prayer times and sermons
	site string
	now  func() time.Time
}

type root struct {
	Slug string  `json:"slug"`
	Rows []int32 `json:"rows"`
}

var placeFile = regexp.MustCompile(`^[a-z0-9_-]+\.json$`)

func readJSON(folder, name string, into any) error {
	raw, err := os.ReadFile(filepath.Join(folder, name))
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, into); err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	return nil
}

func openLibrary(folder, site string) (*library, error) {
	var index struct {
		Format   int
		Surahs   []surah
		Passages []struct {
			Name     string
			Surah    int
			From, To int
		}
		Pages               []int
		Translations        []string
		DefaultTranslations localized
		Roots               map[string]root
		Tafsirs             []tafsir
		HadithSource        string
		Hadiths             map[string]struct {
			Topics  [][3]any
			Hadiths [][3]any
			Daily   []int
			Credit  string
		}
		Reciters       []reciter
		DefaultReciter string
		Places         []place
	}
	if err := readJSON(folder, "index.json", &index); err != nil {
		return nil, err
	}
	if index.Format != dataFormat {
		return nil, fmt.Errorf("the data folder has format %d, this program reads %d: build both from the same commit", index.Format, dataFormat)
	}
	lib := &library{
		surahs: index.Surahs, pages: index.Pages, translations: index.Translations, defaultTranslations: index.DefaultTranslations,
		roots: index.Roots, tafsirs: index.Tafsirs, hadiths: map[string]*hadithBook{},
		hadithSource: index.HadithSource, reciters: index.Reciters, defaultReciter: index.DefaultReciter, places: index.Places,
		site: site, now: time.Now,
	}
	rows := 0
	for i := range lib.surahs {
		lib.surahs[i].first = rows
		rows += lib.surahs[i].Verses
	}
	lib.names = surahNames(lib.surahs)
	for _, passage := range index.Passages {
		if _, taken := lib.names[nameKey(passage.Name)]; !taken {
			lib.names[nameKey(passage.Name)] = verseRange{passage.Surah, passage.From, passage.To}
		}
	}
	for i, place := range lib.places {
		if !placeFile.MatchString(place.File) {
			return nil, fmt.Errorf("unexpected prayer time file %q", place.File)
		}
		lib.places[i] = newPlace(place)
	}

	var err error
	open := func(name string, records int) *pack {
		if err != nil {
			return nil
		}
		var p *pack
		if p, err = openPack(folder, name); err == nil && records != p.count() {
			err = fmt.Errorf("%s has %d records instead of %d", name, p.count(), records)
		}
		return p
	}
	tafsirParts := 0
	for i := range lib.tafsirs {
		t := &lib.tafsirs[i]
		covered := make([]bool, rows)
		for _, passage := range t.Passages {
			tafsirParts += int(passage[4])
			for verse := passage[1]; verse <= passage[2]; verse++ {
				covered[lib.row(int(passage[0]), int(verse))] = true
			}
		}
		for _, known := range covered {
			if !known {
				t.missing++
			}
		}
	}
	lib.verses = open("verses", rows)
	// Every translation, the transliteration and the Arabic
	lib.folded = open("folded", len(lib.translations)+2)
	lib.tafsirTexts = open("tafsir", tafsirParts)
	for language, raw := range index.Hadiths {
		book := &hadithBook{topic: map[int]*hadithTopic{}, row: map[int]int{}, daily: raw.Daily, credit: raw.Credit}
		for _, t := range raw.Topics {
			topic := &hadithTopic{id: int(t[0].(float64)), parent: int(t[1].(float64)), title: t[2].(string)}
			book.topics = append(book.topics, topic)
			book.topic[topic.id] = topic
		}
		for i, h := range raw.Hadiths {
			id := int(h[0].(float64))
			book.ids = append(book.ids, id)
			book.titles = append(book.titles, h[1].(string))
			book.row[id] = i
			// A hadith is in its topics and in everything above them, counted once
			var topics []int
			above := map[int]bool{}
			for _, t := range h[2].([]any) {
				for topic := book.topic[int(t.(float64))]; topic != nil && !above[topic.id]; topic = book.topic[topic.parent] {
					above[topic.id] = true
					topics = append(topics, topic.id)
					topic.count++
				}
			}
			book.inTopics = append(book.inTopics, topics)
		}
		book.pack = open("hadiths-"+language, len(book.ids)+1)
		lib.hadiths[language] = book
	}
	if err != nil {
		return nil, err
	}

	var texts struct {
		Entries []entry
		Groups  map[string]map[string]localized
		Credits map[string]localized
	}
	if err := readJSON(folder, "entries.json", &texts); err != nil {
		return nil, err
	}
	lib.entries, lib.groups, lib.credits = map[string][]entry{}, texts.Groups, texts.Credits
	for _, e := range texts.Entries {
		lib.entries[e.Collection] = append(lib.entries[e.Collection], e)
	}
	if err := readJSON(folder, "calendar.json", &lib.calendar); err != nil {
		return nil, err
	}
	var source topicSource
	if err := readJSON(folder, "topics.json", &source); err != nil {
		return nil, err
	}
	if len(source.Docs) != rows || len(source.Tags) != rows || len(lib.pages) != rows {
		return nil, fmt.Errorf("the data folder does not have %d verses everywhere", rows)
	}
	lib.topics = newTopicIndex(source)
	err = lib.folded.search(len(lib.translations)+1, func(_ int, line []byte) {
		lib.skeletons = append(lib.skeletons, skeleton(string(line)))
	})
	if err == nil && len(lib.skeletons) != rows {
		err = fmt.Errorf("the Arabic text has %d lines instead of %d", len(lib.skeletons), rows)
	}
	if err != nil {
		return nil, err
	}
	return lib, nil
}

func (l *library) row(surah, verse int) int { return l.surahs[surah-1].first + verse - 1 }

// at is the surah and verse of a row
func (l *library) at(row int) (*surah, int) {
	for i := range l.surahs {
		if s := &l.surahs[i]; row < s.first+s.Verses {
			return s, row - s.first + 1
		}
	}
	panic("no such verse row")
}

func (l *library) verse(row int) (*verse, error) {
	v := new(verse)
	if err := l.verses.readJSON(row, v); err != nil {
		return nil, err
	}
	return v, nil
}

func (l *library) rangeName(r verseRange, language string) string {
	name := fmt.Sprintf("%s %d:%d", l.surahs[r.surah-1].Name.in(language), r.surah, r.from)
	if r.to > r.from {
		name += fmt.Sprintf("-%d", r.to)
	}
	return name
}

const siteURL = "https://kuran360.com"

func verseURL(surah, verse int) string {
	return fmt.Sprintf("%s/surah/%d/verse/%d", siteURL, surah, verse)
}

// spacedRoot writes root letters apart, as the site does
func spacedRoot(letters string) string { return strings.Join(strings.Split(letters, ""), " ") }
