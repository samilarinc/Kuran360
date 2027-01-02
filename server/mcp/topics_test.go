package main

import (
	"cmp"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
)

func readTestJSON(t *testing.T, path string, into any) {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, into); err != nil {
		t.Fatal(path, err)
	}
}

// The app's side of this is tests/unit/topicSearchGolden.test.ts, which also says how to write the file again.
func TestTopicsLikeTheApp(t *testing.T) {
	var golden struct {
		Meals   []string
		Results map[string]string
		Folded  map[string]string
	}
	readTestJSON(t, "testdata/topics.golden.json", &golden)
	var questions []struct {
		Query  string
		Verses []string
	}
	readTestJSON(t, "../../scripts/topic-models/questions.json", &questions)

	var source topicSource
	readTestJSON(t, "../../src/data/topicSearchWords.json", &source)
	var tags map[string][]string
	readTestJSON(t, "../../src/data/topicTags.json", &tags)
	var verses map[string]struct {
		Surah        int               `json:"surah_number"`
		Verse        int               `json:"verse_number"`
		Translations map[string]string `json:"translations"`
	}
	readTestJSON(t, "../../public/allVerses.json", &verses)
	var names []string
	for id := range verses {
		names = append(names, id)
	}
	slices.SortFunc(names, func(a, b string) int {
		return cmp.Or(verses[a].Surah-verses[b].Surah, verses[a].Verse-verses[b].Verse)
	})
	var refs []string
	for _, name := range names {
		verse := verses[name]
		var texts []string
		for _, meal := range golden.Meals {
			if text := verse.Translations[meal]; text != "" {
				texts = append(texts, text)
			}
		}
		source.Docs = append(source.Docs, strings.Join(texts, " "))
		source.Tags = append(source.Tags, tags[fmt.Sprint(verse.Surah)][verse.Verse-1])
		refs = append(refs, fmt.Sprintf("%d:%d", verse.Surah, verse.Verse))
	}
	index := newTopicIndex(source)

	search := func(query string, limit int) []string {
		var found []string
		for _, row := range index.search(query, limit) {
			found = append(found, refs[row])
		}
		return found
	}
	for query, want := range golden.Results {
		if got := strings.Join(search(query, 50), " "); got != want {
			t.Errorf("%q\n got %s\nwant %s", query, got, want)
		}
	}
	for query, want := range golden.Folded {
		if got := foldText(query); got != want {
			t.Errorf("foldText(%q) = %q, the app has %q", query, got, want)
		}
	}

	hits, reciprocal, recall := 0, 0.0, 0.0
	for _, question := range questions {
		if _, known := golden.Results[question.Query]; !known {
			t.Errorf("%q is not in the golden file", question.Query)
		}
		found := search(question.Query, 10)
		right := 0
		for i, verse := range found {
			if slices.Contains(question.Verses, verse) {
				if right == 0 {
					hits++
					reciprocal += 1 / float64(i+1)
				}
				right++
			}
		}
		recall += float64(right) / float64(len(question.Verses))
	}
	n := float64(len(questions))
	t.Logf("%d questions: hit@10 %.3f, MRR %.3f, recall@10 %.3f", len(questions), float64(hits)/n, reciprocal/n, recall/n)
}
