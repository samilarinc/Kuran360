package main

import (
	"bytes"
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type hadith struct {
	ID          int      `json:"id"`
	Text        string   `json:"text"`
	Arabic      string   `json:"arabic"`
	Attribution string   `json:"attribution"`
	Grade       string   `json:"grade"`
	Explanation string   `json:"explanation"`
	Lessons     []string `json:"lessons"`
}

func addHadithTools(server *mcp.Server, lib *library) {
	type searchInput struct {
		Query    string `json:"query,omitempty" jsonschema:"Words the hadith must all contain, in the chosen language or Arabic"`
		TopicID  int    `json:"topic_id,omitempty" jsonschema:"Only hadiths of this topic, from list_hadith_topics"`
		Offset   int    `json:"offset,omitempty" jsonschema:"Results to skip, for the next page"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "search_hadiths", "Search Hadiths",
		"Find hadiths by words, by topic or both, among about 2,200 from HadeethEnc.com. Every result says who recorded it and its grade: always pass both on. This is a selection, so a hadith that is not found here may still exist; say so instead of calling it made up.",
		nil,
		func(_ context.Context, in searchInput) (string, error) {
			book := lib.book(in.Language)
			if in.Query == "" && in.TopicID == 0 {
				return "", wrong("Give a query, a topic_id or both.")
			}
			if in.TopicID != 0 && book.topic[in.TopicID] == nil {
				return "", wrong("There is no topic %d; list_hadith_topics has them.", in.TopicID)
			}
			rows, err := book.search(in.Query, in.TopicID)
			if err != nil {
				return "", err
			}
			if len(rows) == 0 {
				return "No hadith in this selection matches. Try fewer or other words, or list_hadith_topics.", nil
			}
			if in.Offset >= len(rows) {
				return "", wrong("There are only %d results.", len(rows))
			}
			var out result
			out.put(fmt.Sprintf("%d %s · %s", len(rows), say(in.Language, "hadis", "hadiths"), lib.hadithSource))
			for i, row := range rows[in.Offset:] {
				h, err := book.read(row)
				if err != nil {
					return "", err
				}
				block := strings.Join([]string{"# " + book.titles[row], h.Text, h.source(), h.url()}, "\n")
				if i == 2*maxItems || !out.add(block) {
					out.more("%d more hadiths; call search_hadiths again with the same arguments and offset=%d", len(rows)-in.Offset-i, in.Offset+i)
					break
				}
			}
			return out.String(), nil
		})

	type hadithInput struct {
		ID       int    `json:"id,omitempty" jsonschema:"Number of the hadith, from search_hadiths or a kuran360.com/hadisler link. Without it: the hadith of the day"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "get_hadith", "One Hadith",
		"Get one hadith whole: Arabic text, translation, who recorded it, grade, explanation and lessons. Without an id it gives the site's hadith of the day.",
		nil,
		func(_ context.Context, in hadithInput) (string, error) {
			book := lib.book(in.Language)
			if in.ID == 0 {
				// As the site picks it: by the number of the day in local time
				day := int(lib.today().Unix() / 86400)
				in.ID = book.daily[day%len(book.daily)]
			}
			row, known := book.row[in.ID]
			if !known {
				return "", wrong("There is no hadith %d in this language.", in.ID)
			}
			h, err := book.read(row)
			if err != nil {
				return "", err
			}
			blocks := []string{"# " + book.titles[row], h.Arabic, h.Text, h.source()}
			if h.Explanation != "" {
				blocks = append(blocks, "## "+say(in.Language, "Açıklama", "Explanation")+"\n"+h.Explanation)
			}
			if len(h.Lessons) > 0 {
				blocks = append(blocks, "## "+say(in.Language, "Çıkarılan Dersler", "Lessons")+"\n- "+strings.Join(h.Lessons, "\n- "))
			}
			return strings.Join(append(blocks, book.credit, h.url()), "\n\n"), nil
		})

	type topicsInput struct {
		ParentID int    `json:"parent_id,omitempty" jsonschema:"List the topics under this one; without it the main topics"`
		Query    string `json:"query,omitempty" jsonschema:"Find topics by name instead"`
		Language string `json:"language,omitempty"`
	}
	addTool(server, "list_hadith_topics", "Hadith Topics",
		"List the topics hadiths are sorted in, with their ids and number of hadiths: the main ones, those under one, or those with given words in the name.",
		func(schema *jsonschema.Schema) {},
		func(_ context.Context, in topicsInput) (string, error) {
			book := lib.book(in.Language)
			if in.ParentID != 0 && book.topic[in.ParentID] == nil {
				return "", wrong("There is no topic %d.", in.ParentID)
			}
			query := foldText(in.Query)
			lines := []string{"id: topic (hadiths)"}
			for _, t := range book.topics {
				if query == "" && t.parent != in.ParentID || query != "" && !containsWords(foldText(t.title), query) {
					continue
				}
				line := fmt.Sprintf("%d: %s (%d)", t.id, t.title, t.count)
				if slices.ContainsFunc(book.topics, func(other *hadithTopic) bool { return other.parent == t.id }) {
					line += ", has topics under it"
				}
				lines = append(lines, line)
			}
			if len(lines) == 1 {
				return "No topics there. Use the topic's own id in search_hadiths, or another query.", nil
			}
			return strings.Join(lines, "\n"), nil
		})
}

func (l *library) book(language string) *hadithBook {
	if book := l.hadiths[language]; book != nil {
		return book
	}
	return l.hadiths["tr"]
}

func (h *hadith) source() string { return h.Attribution + " · " + h.Grade }
func (h *hadith) url() string    { return fmt.Sprintf("%s/hadisler/%d", siteURL, h.ID) }

func (b *hadithBook) read(row int) (*hadith, error) {
	h := new(hadith)
	return h, b.pack.readJSON(row, h)
}

// search returns the rows that have every word, those with all of them in the title first
func (b *hadithBook) search(query string, topic int) ([]int, error) {
	var inTitle, inText []int
	if query == "" {
		for row := range b.ids {
			if slices.Contains(b.inTopics[row], topic) {
				inTitle = append(inTitle, row)
			}
		}
		return inTitle, nil
	}
	folded := foldText(query)
	if len([]rune(folded)) < 2 {
		return nil, wrong("The query needs at least two letters.")
	}
	words := bytes.Split([]byte(folded), []byte{' '})
	hasAll := func(text []byte) bool {
		return !slices.ContainsFunc(words, func(word []byte) bool { return !bytes.Contains(text, word) })
	}
	err := b.pack.search(len(b.ids), func(row int, line []byte) {
		if topic != 0 && !slices.Contains(b.inTopics[row], topic) {
			return
		}
		title, _, _ := bytes.Cut(line, []byte{'\t'})
		if !hasAll(line) {
			return
		}
		if hasAll(title) {
			inTitle = append(inTitle, row)
		} else {
			inText = append(inText, row)
		}
	})
	return append(inTitle, inText...), err
}

// turkey has had no clock changes since 2016, so the server needs no time zone files
var turkey = time.FixedZone("TRT", 3*60*60)

// today is the day in Türkiye, as midnight UTC: the whole program counts days that way
func (l *library) today() time.Time {
	year, month, day := l.now().In(turkey).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
