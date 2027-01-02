package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// The tests read the folder written by build_data.mjs: MCP_DATA, or data/ here. Without one they are skipped.
func testLibrary(t *testing.T) *library {
	folder := os.Getenv("MCP_DATA")
	if folder == "" {
		folder = "data"
	}
	if _, err := os.Stat(filepath.Join(folder, "index.json")); err != nil {
		t.Skip("no data folder: node server/mcp/build_data.mjs server/mcp/data")
	}
	lib, err := openLibrary(folder, "testdata/site")
	if err != nil {
		t.Fatal(err)
	}
	// Noon in Türkiye on 30 December 2026
	lib.now = func() time.Time { return time.Date(2026, 12, 30, 9, 0, 0, 0, time.UTC) }
	return lib
}

type answer struct {
	status int
	header http.Header
	body   string
	Result struct {
		IsError bool
		Content []struct{ Text string }
		Tools   []struct {
			Name        string
			Annotations map[string]any
		}
	}
	Error *struct{ Message string }
}

func post(t *testing.T, handler http.Handler, body string, change func(*http.Request)) answer {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "https://kuran360.com/mcp", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Accept", "application/json, text/event-stream")
	r.Header.Set("MCP-Protocol-Version", "2025-06-18")
	if change != nil {
		change(r)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	a := answer{status: w.Code, header: w.Header(), body: w.Body.String()}
	_ = json.Unmarshal(w.Body.Bytes(), &a)
	return a
}

func testHandler(lib *library) http.Handler {
	return newHandler(newServer(lib, "test"), newGate(2, 2, 50*time.Millisecond), nil, []string{"kuran360.com"}, []string{"https://claude.ai"})
}

func TestTools(t *testing.T) {
	lib := testLibrary(t)
	handler := testHandler(lib)
	call := func(name, arguments string) (string, bool) {
		t.Helper()
		a := post(t, handler, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"`+name+`","arguments":`+arguments+`}}`, nil)
		if a.status != http.StatusOK || a.Error != nil || len(a.Result.Content) != 1 {
			return a.body, true
		}
		return a.Result.Content[0].Text, a.Result.IsError
	}

	for _, test := range []struct{ tool, arguments, want string }{
		{"get_verses", `{"references":["Bakara 255"]}`, "/surah/2/verse/255"},
		{"get_verses", `{"references":["2:254-255","ihlas"],"translations":["Yusuf Ali"],"words":true}`, "/surah/112/verse/4"},
		{"get_verses", `{"references":["Bakara"]}`, `call get_verses again with the same arguments and offset=`},
		{"search_verses_by_topic", `{"query":"sabır"}`, "/verse/"},
		{"search_verses_by_text", `{"query":"الحمد لله رب العالمين"}`, "/surah/1/verse/2"},
		{"search_verses_by_text", `{"query":"kul huva llahu ehad","in":"transliteration"}`, "/surah/112/verse/1"},
		{"get_verses_by_root", `{"root":"ك ت ب"}`, "/root/k-t-b"},
		{"get_tafsir", `{"reference":"ihlas","tafsirs":["elmalilitam"]}`, "part="},
		{"search_hadiths", `{"query":"niyet"}`, "/hadisler/"},
		{"get_hadith", `{}`, "HadeethEnc.com"},
		{"list_hadith_topics", `{}`, "Fıkıh"},
		{"get_prayer_times", `{"place":"İstanbul","date":"2026-12-31","days":3}`, "2026-12-31 Perşembe (1 Recep 1448): İmsak 06:01"},
		{"convert_hijri_date", `{"hijri":"1 Ramazan 1448"}`, "2027-02-08"},
		{"convert_hijri_date", `{"date":"2027-02-08","language":"en"}`, "1 Ramadan 1448 AH"},
		{"convert_hijri_date", `{"date":"1453-05-29","language":"en"}`, "proleptic"},
		{"get_special_days", `{"hijri_year":1448}`, "Kadir Gecesi"},
		{"get_duas", `{"collection":"quran","group":"musa"}`, "/quran-duas/"},
		{"get_umrah_guide", `{"id":"tawaf"}`, "/umrah-guide"},
		{"get_dhikr", `{}`, "kucukTesbihat"},
		{"get_names_of_allah", `{"id":"2"}`, "er-Rahmân"},
		{"get_siyer", `{"query":"bedir"}`, "Bedir"},
		{"get_friday_sermon", `{}`, "Bir cümle.[1]"},
		{"get_recitation_audio", `{"references":["1:1"]}`, "001001.mp3"},
		{"list_sources", `{"kind":"surahs","language":"en"}`, "Meccan"},
		{"list_sources", `{"kind":"tafsirs"}`, "168 ayetin tefsiri yok"},
		{"list_sources", `{"kind":"tafsirs","language":"en"}`, "57 verses have no commentary"},
	} {
		if text, failed := call(test.tool, test.arguments); failed || !strings.Contains(text, test.want) {
			t.Errorf("%s %s: no %q in %.300s", test.tool, test.arguments, test.want, text)
		}
	}

	for _, test := range []struct{ tool, arguments string }{
		{"get_verses", `{}`},
		{"get_verses", `{"references":[]}`},
		{"get_verses", `{"references":null}`},
		{"get_verses", `{"references":["2:900"]}`},
		{"get_verses", `{"references":["` + strings.Repeat("a", 201) + `"]}`},
		{"get_verses", `{"references":["1","1","1","1","1","1","1","1","1","1","1"]}`},
		{"get_verses", `{"references":["1:1"],"language":"de"}`},
		{"get_verses", `{"references":["1:1"],"translations":["Nobody"]}`},
		{"search_verses_by_topic", `{"query":"sabır","limit":100000}`},
		{"search_verses_by_topic", `{"query":"sabır","limit":-1}`},
		{"search_verses_by_text", `{"query":"a"}`},
		{"search_verses_by_text", `{"query":"allah","offset":100000}`},
		{"search_verses_by_text", `{"query":"allah","offset":-5}`},
		{"get_verses_by_root", `{"root":"../../etc/passwd"}`},
		{"get_tafsir", `{"reference":"2:255","tafsirs":["taberi"]}`},
		{"get_tafsir", `{"reference":"2:255","part":999999}`},
		{"get_hadith", `{"id":-1}`},
		{"search_hadiths", `{}`},
		{"get_prayer_times", `{"place":"Berlin"}`},
		{"get_prayer_times", `{"place":"İstanbul","date":"../2027"}`},
		{"get_prayer_times", `{"place":"İstanbul","days":400}`},
		{"convert_hijri_date", `{"hijri":"31 Ramazan 1448"}`},
		{"convert_hijri_date", `{"date":"9999-01-01"}`},
		{"get_duas", `{"collection":"secret"}`},
		{"get_verses", `{"references":["1:1"],"offset":1}`},
		{"get_verses_by_root", `{"root":"n-s-r"}`},
		{"get_prayer_times", `{"place":"Konak"}`},
		{"get_friday_sermon", `{"date":"../index"}`},
		{"get_recitation_audio", `{"references":["1:1"],"reciter":"nobody"}`},
		{"no_such_tool", `{}`},
	} {
		if text, failed := call(test.tool, test.arguments); !failed {
			t.Errorf("%s %s was accepted: %.200s", test.tool, test.arguments, text)
		}
	}

	tools := post(t, handler, `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`, nil).Result.Tools
	if len(tools) != 19 {
		t.Errorf("%d tools", len(tools))
	}
	for _, tool := range tools {
		if tool.Annotations["readOnlyHint"] != true {
			t.Errorf("%s is not marked as read-only", tool.Name)
		}
	}
}

// Following every [MORE] must give each part once, and what was split must be whole again
func TestTafsirParts(t *testing.T) {
	lib := testLibrary(t)
	ranges, err := lib.parseReference("ihlas")
	if err != nil {
		t.Fatal(err)
	}
	headings, all := 0, 0
	for part := 1; part > 0; {
		text, err := lib.tafsirText(ranges, []string{"elmalilitam"}, part, "tr")
		if err != nil {
			t.Fatal(err)
		}
		headings += strings.Count(text, "\n## Hak Dini") + 1
		next := 0
		if _, more, found := strings.Cut(text, "and part="); found {
			next = int(more[0] - '0')
			if more[1] != ']' {
				next = next*10 + int(more[1]-'0')
			}
		}
		part = next
	}
	edition := lib.tafsirEdition("elmalilitam", "tr")
	for _, passage := range edition.Passages {
		if passage[0] == 112 {
			all += int(passage[4])
		}
	}
	if headings != all || all < 2 {
		t.Errorf("%d parts were given, there are %d", headings, all)
	}
}

func TestReferences(t *testing.T) {
	lib := testLibrary(t)
	for text, want := range map[string]string{
		"2:255": "2:255", "Bakara 255": "2:255", "Bakara suresi 255. ayet": "2:255", "Bakara 255-257": "2:255-257",
		"2:255 - 2:257": "", "Yasin": "36:1-83", "yâsîn suresi": "36:1-83", "36. sure": "36:1-83", "al-Baqarah 2:255": "2:255",
		"Ayetel Kürsi": "2:255", "Ayet el Kürsi": "2:255", "Âyetü'l-Kürsî": "2:255", "Bakara'nın 5. ayeti": "2:5", "Al-i İmran 3": "3:3",
		"sayfa 604": "112:1-4 113:1-5 114:1-6", "sayfa 700": "", "115:1": "", "0:1": "", "": "", "Bakara 1, 5": "", "Nebe 1 ile 5": "78:1-5",
		"sayfa 5-6": "2:25-37", "page 3–4": "2:6-24", "3 ile 4. sayfalar": "2:6-24", "sayfa 5 - 6": "2:25-37", "sayfa 6-5": "", "sayfa 1-604": "",
		"sayfa 5,6": "", "sayfa 0": "", "sayfa 1000": "", "50. sayfası": "3:1-9", "cüz 1-2": "", "30. cüz": "", "1-3": "", "36–38. sure": "",
		"sure 1-3": "", "2. sure 255-257": "2:255-257", "2. sure 255–257. ayetler": "2:255-257", "Bakara 255–257": "2:255-257", "2:255—257": "2:255-257",
		"2:255-3:5": "", "99999999999999999999": "", "2:0": "", "2:5-3": "",
	} {
		ranges, err := lib.parseReference(text)
		var got []string
		for _, r := range ranges {
			got = append(got, r.String())
		}
		if strings.Join(got, " ") != want || (err == nil) != (want != "") {
			t.Errorf("%q is %v (%v), not %q", text, got, err, want)
		}
	}
	// Every surah is found by each of its names
	for _, s := range lib.surahs {
		for _, name := range []string{s.Turkish, s.Name.TR, s.Name.EN, strings.Split(englishNames, ",")[s.Number-1]} {
			if ranges, err := lib.parseReference(name); err != nil || ranges[0].surah != s.Number || ranges[0].to != s.Verses {
				t.Errorf("%q is %v (%v), not surah %d", name, ranges, err, s.Number)
			}
		}
	}
}

// Folding the texts here must give the folded texts of the data folder, which the app's own code made
func TestFold(t *testing.T) {
	lib := testLibrary(t)
	verses := make([]*verse, 0, len(lib.pages))
	for row := range lib.pages {
		v, err := lib.verse(row)
		if err != nil {
			t.Fatal(err)
		}
		verses = append(verses, v)
	}
	for column := range len(lib.translations) + 1 {
		wrongLines := 0
		if err := lib.folded.search(column, func(row int, line []byte) {
			text := verses[row].Transliteration
			if column < len(lib.translations) {
				text = verses[row].Translations[column]
			}
			if got := foldText(text); got != string(line) {
				if wrongLines == 0 {
					t.Errorf("column %d, row %d: %q is not %q", column, row, got, line)
				}
				wrongLines++
			}
		}); err != nil {
			t.Fatal(err)
		}
	}
}

// Leaving lines out by their skeleton must not lose a match
func TestSkeletons(t *testing.T) {
	lib := testLibrary(t)
	for _, query := range []string{"الحمد لله", "كتاب", "الرحمن", "السماوات", "الصلاة", "صلوة", "ايات", "اسرائيل", "يا ايها", "قران", "او", "موسى", "الملائكة", "مؤمن"} {
		m, _ := newMatcher(query, lib.skeletons)
		pattern := arabicPattern(foldArabicQuery(query))
		found := 0
		if err := lib.folded.search(len(lib.translations)+1, func(row int, line []byte) {
			want := pattern.Match(line)
			if got := m.phrase(row, line); got != want {
				t.Errorf("%s in row %d: %v", query, row, got)
			}
			if want {
				found++
			}
		}); err != nil {
			t.Fatal(err)
		}
		if found == 0 {
			t.Errorf("%s is nowhere", query)
		}
	}
}

// Every place must be found by what the server itself calls it
func TestPlaces(t *testing.T) {
	lib := testLibrary(t)
	if len(lib.places) != 862 {
		t.Errorf("%d places", len(lib.places))
	}
	byName := map[string]place{}
	for _, p := range lib.places {
		if other, taken := byName[p.Name]; taken {
			t.Errorf("%s and %s are both %s", p.File, other.File, p.Name)
		}
		byName[p.Name] = p
	}
	twins := 0
	for _, p := range lib.places {
		for _, text := range []string{p.Name, strings.ToUpper(p.Name), p.District + " " + p.City, p.City + " / " + p.District} {
			if found, err := lib.findPlace(text); err != nil || found.File != p.File {
				t.Errorf("%q is %q (%v), not %s", text, found.File, err, p.File)
			}
		}
		district, _, _ := strings.Cut(p.Name, ",")
		found, err := lib.findPlace(district)
		if err != nil {
			twins++
			if !strings.Contains(err.Error(), p.Name) {
				t.Errorf("%q does not offer %s: %v", district, p.Name, err)
			}
			_, list, _ := strings.Cut(err.Error(), " can be: ")
			list, _, _ = strings.Cut(list, ". Give")
			for _, name := range strings.Split(list, "; ") {
				if _, known := byName[name]; !known {
					t.Errorf("%q offers %q, which is no place", district, name)
				}
			}
		} else if found.File != p.File {
			t.Errorf("%q alone gives %s, not %s", district, found.File, p.File)
		}
	}
	// 18 pairs of names, and Ereğli, which Zonguldak's is called too
	if twins != 38-1 {
		t.Errorf("%d places need their province", twins)
	}
	for text, wants := range map[string][]string{
		"Konak": {"no place called", "Guclukonak, Sirnak", "ask for its province"}, "Karaköy": {"no place called", "Karakoyunlu, Igdir"},
		"Kadıköy, İstanbul": {"no place called", "It has for Istanbul: Istanbul; "}, "Çankaya": {"no place called"}, "Berlin": {"no place called"},
		"Pazar": {"Pazar, Rize", "Pazar, Tokat"}, "Saray": {"Saray, Tekirdag", "Saray, Van"}, "Ereğli": {"Eregli, Konya", "Karadeniz Eregli, Zonguldak"},
		"Gebz": {"Gebze, Kocaeli"}, "a": {"no place called"}, "merkez": {"Name a province"},
	} {
		found, err := lib.findPlace(text)
		if err == nil {
			t.Errorf("%q is answered with %s", text, found.Name)
			continue
		}
		for _, want := range wants {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("%q: no %q in %v", text, want, err)
			}
		}
	}
	for text, want := range map[string]string{
		"Saray Van": "9929", "Edremit-Van": "9924", "Mustafakemalpaşa": "9344", "Ereğli Zonguldak": "9954", "Kdz. Ereğli": "9954", "Konya Ereğlisi": "",
		"19 Mayıs": "9809", "Ankara merkez": "9206", "Gebze ilçesi, Kocaeli": "9651",
	} {
		found, err := lib.findPlace(text)
		if want == "" && err == nil || want != "" && !strings.HasPrefix(found.File, want+"_") {
			t.Errorf("%q is %q (%v), not %s", text, found.File, err, want)
		}
	}
}

func TestRoots(t *testing.T) {
	lib := testLibrary(t)
	for text, want := range map[string]string{
		"كتب": "كتب", "ك ت ب": "كتب", "k-t-b": "كتب", "ktb": "كتب", "n-ss-r": "نصر", "امن": "أمن", "xyz": "", "": "", "../../etc": "",
	} {
		if got := strings.Join(lib.findRoots(text), " "); got != want {
			t.Errorf("%q gives %q, not %q", text, got, want)
		}
	}
	for text, wants := range map[string][]string{"n-s-r": {"نسر", "نصر"}, "h-m-d": {"همد", "حمد"}} {
		found := lib.findRoots(text)
		for _, want := range wants {
			if !slices.Contains(found, want) {
				t.Errorf("%q gives %v without %s", text, found, want)
			}
		}
	}
	for letters, root := range lib.roots {
		if found := lib.findRoots(letters); len(found) != 1 || found[0] != letters {
			t.Errorf("%s gives %v", letters, found)
		}
		if found := lib.findRoots(root.Slug); !slices.Contains(found, letters) {
			t.Errorf("%s gives %v without %s", root.Slug, found, letters)
		}
	}
}

var (
	moreLine = regexp.MustCompile(`\[MORE: [^\n]*call (\w+) again with the same arguments and (\w+)=(\d+)\]$`)
	verseIn  = regexp.MustCompile(`/surah/(\d+/verse/\d+)`)
)

// The next call a result suggests must be accepted, and all of them together must give everything once, in order
func TestPaging(t *testing.T) {
	lib := testLibrary(t)
	handler := testHandler(lib)
	follow := func(tool string, arguments map[string]any) (texts []string) {
		t.Helper()
		for {
			call, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": map[string]any{"name": tool, "arguments": arguments}})
			a := post(t, handler, string(call), nil)
			if a.Result.IsError || len(a.Result.Content) != 1 || len(texts) > 200 {
				t.Fatalf("%s %v: %.300s", tool, arguments, a.body)
			}
			text := a.Result.Content[0].Text
			texts = append(texts, text)
			more := moreLine.FindStringSubmatch(text)
			if more == nil {
				if strings.Contains(text, "[MORE") {
					t.Fatalf("%s %v does not end with its [MORE]: %s", tool, arguments, text[len(text)-300:])
				}
				return texts
			}
			arguments[more[2]], _ = strconv.Atoi(more[3])
			if more[1] != tool {
				t.Fatalf("%s suggests %s", tool, more[1])
			}
		}
	}
	versesOf := func(texts []string) (rows []int32) {
		for _, match := range verseIn.FindAllStringSubmatch(strings.Join(texts, "\n"), -1) {
			surah, verse, _ := strings.Cut(match[1], "/verse/")
			s, _ := strconv.Atoi(surah)
			v, _ := strconv.Atoi(verse)
			rows = append(rows, int32(lib.row(s, v)))
		}
		return rows
	}

	// All 604 pages: ten in a call as pages, as ranges, and with everything that makes a verse long
	read := []int32{}
	for first := 1; first <= 604; first += 10 {
		var references []any
		for page := first; page <= min(first+9, 604); page++ {
			references = append(references, fmt.Sprintf("page %d", page))
		}
		got := versesOf(follow("get_verses", map[string]any{"references": references, "words": true}))
		if again := versesOf(follow("get_verses", map[string]any{"references": []any{fmt.Sprintf("sayfa %d-%d", first, min(first+9, 604))}})); !slices.Equal(got, again) {
			t.Errorf("pages from %d as a range are not the same", first)
		}
		read = append(read, got...)
	}
	for row := range lib.pages {
		if row >= len(read) || read[row] != int32(row) {
			t.Fatalf("row %d of the Quran is missing or not in its place", row)
		}
	}

	audio := strings.Join(follow("get_recitation_audio", map[string]any{"references": []any{"Bakara", "page 585-604", "Yasin"}}), "\n")
	if want := 286 + len(lib.rowsOf(lib.pageRanges(585, 604))) + 83; strings.Count(audio, ".mp3") != want {
		t.Errorf("%d recordings, not %d", strings.Count(audio, ".mp3"), want)
	}
	root := lib.roots["كتب"]
	if got := versesOf(follow("get_verses_by_root", map[string]any{"root": "كتب"})); !slices.Equal(got, root.Rows) {
		t.Errorf("%d verses of the root, not %d", len(got), len(root.Rows))
	}
	texts := follow("search_verses_by_text", map[string]any{"query": "rahmet"})
	total, _ := strconv.Atoi(strings.Fields(texts[0])[0])
	if got := versesOf(texts); len(got) != total || len(unique32(got)) != total || total < 50 {
		t.Errorf("%d verses with the word, not %d", len(got), total)
	}
	if got := versesOf(follow("search_verses_by_topic", map[string]any{"query": "sabır", "limit": 30, "translation": "Mehmet Okuyan"})); len(unique32(got)) < 30 {
		t.Errorf("%d verses about the topic", len(got))
	}
	hadiths := strings.Join(follow("search_hadiths", map[string]any{"query": "namaz"}), "\n")
	total, _ = strconv.Atoi(strings.Fields(hadiths)[0])
	if got := strings.Count(hadiths, "/hadisler/"); got != total || total < 50 {
		t.Errorf("%d hadiths, not %d", got, total)
	}
	for _, test := range []struct {
		tool, collection string
		arguments        map[string]any
	}{
		{"get_siyer", "siyer", map[string]any{"query": "a"}},
		{"get_names_of_allah", "names", map[string]any{}},
		{"get_names_of_allah", "attributes", map[string]any{"kind": "attributes"}},
		{"get_duas", "umrah_duas", map[string]any{"collection": "umrah", "query": "a"}},
		{"get_duas", "quran_duas", map[string]any{"collection": "quran", "query": "a"}},
	} {
		all := strings.Join(follow(test.tool, test.arguments), "\n")
		for _, e := range lib.entries[test.collection] {
			if strings.Count(all, "(id: "+e.ID+")\n") != 1 {
				t.Errorf("%s: %s is not there once", test.tool, e.ID)
			}
		}
	}
	follow("get_tafsir", map[string]any{"reference": "Nisa", "tafsirs": []any{"elmalilitam", "saadi"}})
}

func unique32(rows []int32) []int32 {
	rows = slices.Clone(rows)
	slices.Sort(rows)
	return slices.Compact(rows)
}

func TestPrayerYears(t *testing.T) {
	lib := testLibrary(t)
	place, err := lib.findPlace("istanbul")
	if err != nil {
		t.Fatal(err)
	}
	// 2026 is only in the folder that holds the running year, 2027 has its own
	for year, want := range map[int]string{2026: "06:01", 2027: "06:02"} {
		days, err := lib.prayerYear(place, year)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, day := range days {
			found = found || day.Imsak == want
		}
		if !found {
			t.Errorf("%d: %v", year, days)
		}
	}
	// After New Year: the running year has moved into 2025_ezan, the finished one stays in its own
	ankara, err := lib.findPlace("Ankara")
	if err != nil {
		t.Fatal(err)
	}
	for date, want := range map[string]string{"2026-12-31": "06:11", "2027-01-01": "06:12"} {
		day, _ := time.Parse(isoDate, date)
		days, err := lib.prayerYear(ankara, day.Year())
		if err != nil || days[date].Imsak != want {
			t.Errorf("%s is %v (%v)", date, days[date], err)
		}
	}
	if days, err := lib.prayerYear(place, 2030); err != nil || len(days) != 0 {
		t.Errorf("2030 gave %v (%v)", days, err)
	}
}

func TestHijri(t *testing.T) {
	c := &testLibrary(t).calendar
	for day := c.first(); day.Before(c.last()); day = day.AddDate(0, 0, 97) {
		hijri, known := c.hijri(day)
		if !known {
			t.Fatal(day)
		}
		back, err := c.parseHijri(strings.Trim(strings.Join(strings.Fields(c.hijriText(hijri, "tr"))[3:], ""), "()"))
		if err != nil || !back.Equal(day) {
			t.Fatalf("%s is %v, which is %s (%v)", day.Format(isoDate), hijri, back.Format(isoDate), err)
		}
	}
}

func TestHTTP(t *testing.T) {
	lib := &library{hadiths: map[string]*hadithBook{}, entries: map[string][]entry{}}
	handler := testHandler(lib)
	const list = `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`
	for name, test := range map[string]struct {
		body   string
		change func(*http.Request)
		status int
	}{
		"plain":          {list, nil, http.StatusOK},
		"own origin":     {list, func(r *http.Request) { r.Header.Set("Origin", "https://claude.ai") }, http.StatusOK},
		"local origin":   {list, func(r *http.Request) { r.Header.Set("Origin", "http://localhost:6274") }, http.StatusOK},
		"other origin":   {list, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, http.StatusForbidden},
		"look-alike":     {list, func(r *http.Request) { r.Header.Set("Origin", "https://claude.ai.evil.example") }, http.StatusForbidden},
		"null origin":    {list, func(r *http.Request) { r.Header.Set("Origin", "null") }, http.StatusForbidden},
		"other host":     {list, func(r *http.Request) { r.Host = "evil.example" }, http.StatusForbidden},
		"host with port": {list, func(r *http.Request) { r.Host = "kuran360.com:443" }, http.StatusOK},
		"get":            {"", func(r *http.Request) { r.Method = http.MethodGet }, http.StatusMethodNotAllowed},
		"delete":         {"", func(r *http.Request) { r.Method = http.MethodDelete }, http.StatusMethodNotAllowed},
		"batch":          {" [" + list + "]", nil, http.StatusBadRequest},
		"too large":      {`{"jsonrpc":"2.0","id":1,"method":"` + strings.Repeat("x", maxBody) + `"}`, nil, http.StatusRequestEntityTooLarge},
		"not json":       {"hello", nil, http.StatusBadRequest},
		"form":           {list, func(r *http.Request) { r.Header.Set("Content-Type", "text/plain") }, http.StatusUnsupportedMediaType},
	} {
		if a := post(t, handler, test.body, test.change); a.status != test.status {
			t.Errorf("%s: %d instead of %d: %.200s", name, a.status, test.status, a.body)
		}
	}

	// Nobody may hold a stream open: a listener is told that there is nothing to hear and let go, however it asks
	for _, body := range []string{
		`{"jsonrpc":"2.0","id":1,"method":"subscriptions/listen","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"t","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}},"notifications":{"toolsListChanged":true,"promptsListChanged":true,"resourcesListChanged":true,"resourceSubscriptions":["a"]}}}`,
	} {
		for _, body := range []string{body, strings.Replace(body, `"id":1`, `"id":1,"Method":"tools/list"`, 1), body + " {}"} {
			done := make(chan answer, 1)
			go func() {
				done <- post(t, handler, body, func(r *http.Request) {
					r.Header.Set("MCP-Protocol-Version", "2026-07-28")
					r.Header.Set("Mcp-Method", "subscriptions/listen")
				})
			}()
			select {
			case a := <-done:
				t.Logf("listen: %d %.200s", a.status, a.body)
			case <-time.After(5 * time.Second):
				t.Fatalf("a stream stays open for %s", body)
			}
		}
	}
	if caps := post(t, handler, `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}`, nil); !strings.Contains(caps.body, `"tools":{}`) || strings.Contains(caps.body, "listChanged") {
		t.Errorf("capabilities: %s", caps.body)
	}

	// This library has no surahs: a panic in a tool is an error for its caller and nothing more
	logged := captureLog(t)
	a := post(t, handler, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_verses","arguments":{"references":["sayfa 9"]}}}`, nil)
	if !a.Result.IsError || !strings.Contains(a.body, "something went wrong") || !strings.Contains(logged(), "panic in get_verses") {
		t.Errorf("a panic gave %s", a.body)
	}
}

func TestGate(t *testing.T) {
	gate := newGate(1, 1, 30*time.Millisecond)
	handler := newHandler(newServer(&library{}, "test"), gate, nil, []string{"kuran360.com"}, nil)
	const list = `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`
	gate.running <- struct{}{}
	busy := make(chan answer)
	go func() { busy <- post(t, handler, list, nil) }()
	a := <-busy
	if a.status != http.StatusServiceUnavailable || a.header.Get("Retry-After") == "" {
		t.Errorf("a full server answered %d", a.status)
	}
	// One that waits gets the place when it is free
	gate.wait = 5 * time.Second
	go func() { busy <- post(t, handler, list, nil) }()
	for len(gate.waiting) == 0 {
		time.Sleep(time.Millisecond)
	}
	if a := post(t, handler, list, nil); a.status != http.StatusServiceUnavailable {
		t.Errorf("a full queue answered %d", a.status)
	}
	gate.leave()
	if a := <-busy; a.status != http.StatusOK {
		t.Errorf("the one that waited got %d", a.status)
	}
	if len(gate.running) != 0 || len(gate.waiting) != 0 {
		t.Error("places were not given back")
	}
}

func captureLog(t *testing.T) func() string {
	var written bytes.Buffer
	before := log.Writer()
	log.SetOutput(&written)
	t.Cleanup(func() { log.SetOutput(before) })
	return written.String
}
