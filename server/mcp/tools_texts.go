package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// textQuery picks from a small collection: one text by its id, or those of a group, with words, or all
type textQuery struct {
	tool, collection, id, group, query string
	offset                             int
	language                           string
	// whole gives the texts themselves even when nothing narrows the list down
	whole bool
}

func addTextTools(server *mcp.Server, lib *library) {
	groupsOf := func(collections ...string) (ids []string) {
		for _, collection := range collections {
			for _, e := range lib.entries[collection] {
				for _, group := range e.Groups {
					if !slices.Contains(ids, group) {
						ids = append(ids, group)
					}
				}
			}
		}
		return ids
	}

	type duaInput struct {
		Collection string `json:"collection" jsonschema:"quran: the duas in the Quran; umrah: the duas said at each stage of an umrah; general: other long duas (qunut)"`
		ID         string `json:"id,omitempty" jsonschema:"One dua by its id"`
		Group      string `json:"group,omitempty" jsonschema:"For quran: who said it (musa, ibrahim, muhammad, believers...) or its topic (forgiveness, distress, family...). For umrah: the stage (ihram, tawaf, say...)"`
		Query      string `json:"query,omitempty" jsonschema:"Words to find in the duas and their meanings, in the chosen language"`
		Offset     int    `json:"offset,omitempty" jsonschema:"Duas to skip, for the next page"`
		Language   string `json:"language,omitempty"`
	}
	addTool(server, "get_duas", "Duas",
		"Get duas with Arabic text, transliteration where there is one, and meaning: those in the Quran by person or topic, those of the umrah by stage, and others. With only a collection it lists titles and ids.",
		func(schema *jsonschema.Schema) {
			oneOf(schema, "collection", "quran", "umrah", "general")
			oneOf(schema, "group", groupsOf("quran_duas", "umrah_duas")...)
		},
		func(_ context.Context, in duaInput) (string, error) {
			collection := map[string]string{"quran": "quran_duas", "umrah": "umrah_duas", "general": "duas"}[in.Collection]
			return lib.texts(textQuery{"get_duas", collection, in.ID, in.Group, in.Query, in.Offset, in.Language, false})
		})

	type listInput struct {
		ID       string `json:"id,omitempty" jsonschema:"One text by its id; without it a list of titles and ids"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "get_dhikr", "Dhikr and Tasbihat",
		"Get dhikr sets step by step with counts, Arabic, transliteration and meaning: the tasbihat after prayer, the longer tasbihat (Küçük Tesbihat), and single ones such as istighfar and salawat.",
		nil,
		func(_ context.Context, in listInput) (string, error) {
			return lib.texts(textQuery{tool: "get_dhikr", collection: "dhikr", id: in.ID, language: in.Language})
		})
	addTool(server, "get_umrah_guide", "Umrah Guide",
		"Get the umrah guide: its steps in order (ihram, tawaf, sa'y, haircut) and topics such as ihram prohibitions, problems on the way, rules for women and visiting Medina, with the Hanafi and Shafi'i rulings where they differ. From Diyanet's fatwas; for penalties point to a scholar.",
		nil,
		func(_ context.Context, in listInput) (string, error) {
			return lib.texts(textQuery{tool: "get_umrah_guide", collection: "umrah_guide", id: in.ID, language: in.Language})
		})

	type namesInput struct {
		Kind     string `json:"kind,omitempty" jsonschema:"names: the 99 names, by number (default); attributes: Allah's attributes as the ilmihal teaches them, with a verse for each"`
		ID       string `json:"id,omitempty" jsonschema:"Number of a name (1-99), or id of an attribute"`
		Query    string `json:"query,omitempty" jsonschema:"Words in the name or its meaning"`
		Offset   int    `json:"offset,omitempty" jsonschema:"Entries to skip, for the next page"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "get_names_of_allah", "Names and Attributes of Allah",
		"Get the 99 names of Allah (Esmaül Hüsna, in Tirmidhi's order) or His attributes (sıfatlar), with Arabic and meaning.",
		func(schema *jsonschema.Schema) { oneOf(schema, "kind", "names", "attributes") },
		func(_ context.Context, in namesInput) (string, error) {
			if in.Kind == "" {
				in.Kind = "names"
			}
			return lib.texts(textQuery{"get_names_of_allah", in.Kind, in.ID, "", in.Query, in.Offset, in.Language, true})
		})

	type siyerInput struct {
		ID       string `json:"id,omitempty" jsonschema:"One event by its id"`
		Period   string `json:"period,omitempty" jsonschema:"Only events of this period"`
		Query    string `json:"query,omitempty" jsonschema:"Words in the event, in the chosen language: Bedir, hicret, Hz. Hatice"`
		Offset   int    `json:"offset,omitempty" jsonschema:"Events to skip, for the next page"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "get_siyer", "The Prophet's Life",
		"Get events of the Prophet Muhammad's life (siyer), what led up to it and the era of the four caliphs, in order of time, with year, place, related verses and a link to the TDV Encyclopedia of Islam. Without arguments it lists titles and ids.",
		func(schema *jsonschema.Schema) { oneOf(schema, "period", groupsOf("siyer")...) },
		func(_ context.Context, in siyerInput) (string, error) {
			return lib.texts(textQuery{"get_siyer", "siyer", in.ID, in.Period, in.Query, in.Offset, in.Language, false})
		})

	type sermonInput struct {
		Date string `json:"date,omitempty" jsonschema:"Date of a sermon from the list, YYYY-MM-DD; without it the newest"`
		List bool   `json:"list,omitempty" jsonschema:"List the sermons there are instead"`
	}
	addTool(server, "get_friday_sermon", "Friday Sermons",
		"Get the Friday sermon (hutbe) Diyanet published for a week, in Turkish, whole and with its footnotes, or the list of sermons since June 2026.",
		nil,
		func(_ context.Context, in sermonInput) (string, error) { return lib.sermon(in.Date, in.List) })
}

func (l *library) texts(q textQuery) (string, error) {
	all := l.entries[q.collection]
	if q.id != "" {
		at := slices.IndexFunc(all, func(e entry) bool { return e.ID == q.id })
		if at < 0 {
			return "", wrong("There is no id %q there; call %s without an id for the list.", q.id, q.tool)
		}
		// Whole, whatever its size: the longest is about 20,000 characters
		return strings.TrimSpace(l.entryBlock(&all[at], q.language) + "\n\n" + l.credit(q.collection, q.language)), nil
	}
	if q.group != "" && !slices.ContainsFunc(all, func(e entry) bool { return slices.Contains(e.Groups, q.group) }) {
		return "", wrong("There is no group %q in this collection. It has: %s.", q.group, l.groupList(q.collection, q.language))
	}
	query := foldText(q.query)
	var found []*entry
	for i := range all {
		e := &all[i]
		if (q.group == "" || slices.Contains(e.Groups, q.group)) && (query == "" || containsWords(e.Search.in(q.language), query)) {
			found = append(found, e)
		}
	}
	// What has the words in its title is about them
	if inTitle := func(e *entry) bool { return containsWords(foldText(e.Title.in(q.language)), query) }; query != "" {
		slices.SortStableFunc(found, func(a, b *entry) int {
			if inTitle(a) == inTitle(b) {
				return 0
			} else if inTitle(a) {
				return -1
			}
			return 1
		})
	}
	if len(found) == 0 {
		return fmt.Sprintf("Nothing found for %q. Try fewer or other words.", q.query), nil
	}
	if q.offset >= len(found) {
		return "", wrong("There are only %d.", len(found))
	}
	var out result
	titles := query == "" && q.group == "" && !q.whole && len(found) > 1
	if titles {
		out.put(fmt.Sprintf("%d texts. Call %s again with an id for the text.", len(found), q.tool))
		if groups := l.groupList(q.collection, q.language); groups != "" {
			out.put("Groups: " + groups)
		}
	} else {
		out.put(fmt.Sprintf("%s: %d", say(q.language, "Sonuç", "Results"), len(found)))
	}
	if credit := l.credit(q.collection, q.language); credit != "" {
		out.put(credit)
	}
	for i, e := range found[q.offset:] {
		written := false
		if titles {
			written = out.addLine(fmt.Sprintf("- %s: %s", e.ID, e.Title.in(q.language)))
		} else {
			written = out.add(l.entryBlock(e, q.language))
		}
		if !written {
			out.more("%d more; call %s again with the same arguments and offset=%d", len(found)-q.offset-i, q.tool, q.offset+i)
			break
		}
	}
	return out.String(), nil
}

func (l *library) entryBlock(e *entry, language string) string {
	return fmt.Sprintf("# %s (id: %s)\n%s\n%s%s", e.Title.in(language), e.ID, e.Text.in(language), siteURL, e.Path)
}

func (l *library) credit(collection, language string) string {
	return l.credits[collection].in(language)
}

func (l *library) groupList(collection, language string) string {
	var ids []string
	for _, e := range l.entries[collection] {
		for _, group := range e.Groups {
			if name, known := l.groups[collection][group]; known {
				if text := fmt.Sprintf("%s (%s)", group, name.in(language)); !slices.Contains(ids, text) {
					ids = append(ids, text)
				}
			}
		}
	}
	return strings.Join(ids, ", ")
}

// ── Friday sermons ──────────────────────────────────────────────────────────

var sermonID = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}(-\d+)?$`)

type sermonEntry struct {
	ID    string `json:"id"`
	Date  string `json:"date"`
	Title string `json:"title"`
	PDF   string `json:"pdf"`
	Audio string `json:"audio"`
	// Text is false when the text could not be read from Diyanet's file well enough to show
	Text bool `json:"text"`
}

func (s sermonEntry) url() string { return siteURL + "/cuma-hutbesi/" + s.ID }

func (l *library) sermon(date string, list bool) (string, error) {
	var index struct {
		Sermons []sermonEntry `json:"sermons"`
	}
	folder := filepath.Join(l.site, "hutbe")
	if err := readJSON(folder, "index.json", &index); err != nil {
		return "", err
	}
	sermons := slices.DeleteFunc(index.Sermons, func(s sermonEntry) bool { return !sermonID.MatchString(s.ID) })
	if len(sermons) == 0 {
		return "", fmt.Errorf("no sermons in %s", folder)
	}
	if list {
		var out result
		for _, s := range sermons {
			if !out.addLine(fmt.Sprintf("- %s: %s %s", s.ID, s.Title, s.url())) {
				out.put("(older sermons are on " + siteURL + "/cuma-hutbesi/onceki)")
				break
			}
		}
		return out.String(), nil
	}
	chosen := sermons[0]
	if date != "" {
		at := slices.IndexFunc(sermons, func(s sermonEntry) bool { return s.ID == date || s.Date == date })
		if at < 0 {
			return "", wrong("There is no sermon of %q; call get_friday_sermon with list=true for the dates.", date)
		}
		chosen = sermons[at]
	}
	head := []string{"# " + chosen.Title, chosen.Date + " · Din Hizmetleri Genel Müdürlüğü (Diyanet)", chosen.url(), "PDF: " + chosen.PDF}
	if chosen.Audio != "" {
		head = append(head, "Ses: "+chosen.Audio)
	}
	if !chosen.Text {
		return strings.Join(append(head, "The text of this sermon is only in the PDF."), "\n"), nil
	}
	var sermon struct {
		Sections []struct {
			Heading    string              `json:"heading"`
			Paragraphs [][]json.RawMessage `json:"paragraphs"`
		} `json:"sections"`
		Notes []struct {
			Text string `json:"text"`
		} `json:"notes"`
	}
	// The name comes from the site's own index and has passed sermonID
	raw, err := os.ReadFile(filepath.Join(folder, chosen.ID+".json"))
	if err != nil {
		return "", err
	}
	if err := json.Unmarshal(raw, &sermon); err != nil {
		return "", err
	}
	blocks := []string{strings.Join(head, "\n")}
	for _, section := range sermon.Sections {
		if section.Heading != "" {
			blocks = append(blocks, "## "+section.Heading)
		}
		for _, paragraph := range section.Paragraphs {
			var text strings.Builder
			for _, run := range paragraph {
				var piece struct {
					T string `json:"t"`
					N int    `json:"n"`
				}
				if err := json.Unmarshal(run, &piece); err != nil {
					return "", err
				}
				text.WriteString(piece.T)
				if piece.N > 0 {
					fmt.Fprintf(&text, "[%d]", piece.N)
				}
			}
			blocks = append(blocks, text.String())
		}
	}
	for i, note := range sermon.Notes {
		blocks = append(blocks, fmt.Sprintf("[%d] %s", i+1, note.Text))
	}
	return strings.Join(blocks, "\n\n"), nil
}
