package main

import (
	"cmp"
	"math"
	"slices"
	"strings"
	"unicode"
)

// Topic search: src/utils/topicSearch.ts without the embeddings. A change there belongs here too and the other way
// round; testdata/topics.golden.json holds what both must return (see topics_test.go).

const (
	commonWordShare = 0.05
	stemLength      = 5
	rrfK            = 60
	candidateCount  = 50
	tagWeight       = 2
	tagWindow       = 0.35
	synonymWeight   = 0.6
)

type topicSource struct {
	// Docs are the verses' words, Tags their comma-separated topics, in mushaf order
	Docs     []string   `json:"docs"`
	Tags     []string   `json:"tags"`
	Fillers  []string   `json:"fillers"`
	Synonyms [][]string `json:"synonyms"`
}

type posting struct{ verse, count int32 }

type topicIndex struct {
	postings      map[string][]posting
	docLength     []int32
	averageLength float64

	// tagWords is in the order the words first appear, which decides between equal scores
	tagWords  []string
	tagRunes  [][]rune
	tagVerses [][]int32
	tags      [][][]string

	fillers  map[string]bool
	synonyms [][]string
}

func lowerTurkish(text string) string { return strings.ToLowerSpecial(unicode.TurkishCase, text) }

func lettersOnly(text string) []string {
	return strings.FieldsFunc(text, func(r rune) bool { return !unicode.IsLetter(r) })
}

func stemWords(text string) []string {
	var stems []string
	for _, word := range lettersOnly(lowerTurkish(text)) {
		letters := []rune(word)
		if len(letters) > 2 {
			stems = append(stems, string(letters[:min(stemLength, len(letters))]))
		}
	}
	return stems
}

var withoutHats = strings.NewReplacer("â", "a", "î", "i", "û", "u")

func tagWordsOf(text string) []string {
	return slices.DeleteFunc(lettersOnly(withoutHats.Replace(lowerTurkish(text))), func(word string) bool {
		return len([]rune(word)) <= 2
	})
}

func newTopicIndex(source topicSource) *topicIndex {
	index := &topicIndex{postings: map[string][]posting{}, fillers: map[string]bool{}, synonyms: source.Synonyms}
	for _, word := range source.Fillers {
		index.fillers[word] = true
	}
	total := 0
	for verse, doc := range source.Docs {
		stems := stemWords(doc)
		total += len(stems)
		index.docLength = append(index.docLength, int32(len(stems)))
		counts := map[string]int32{}
		for _, stem := range stems {
			counts[stem]++
		}
		for stem, count := range counts {
			list, known := index.postings[stem]
			if !known {
				// Its own memory, so the index does not hold the whole document
				stem = strings.Clone(stem)
			}
			index.postings[stem] = append(list, posting{int32(verse), count})
		}
	}
	index.averageLength = float64(total) / float64(max(1, len(source.Docs)))

	position := map[string]int{}
	for verse, doc := range source.Tags {
		var tags [][]string
		for tag := range strings.SplitSeq(doc, ",") {
			words := tagWordsOf(tag)
			for i, word := range words {
				at, known := position[word]
				if !known {
					at = len(index.tagWords)
					word = strings.Clone(word)
					position[word] = at
					index.tagWords = append(index.tagWords, word)
					index.tagRunes = append(index.tagRunes, []rune(word))
					index.tagVerses = append(index.tagVerses, nil)
				}
				words[i] = index.tagWords[at]
				if verses := index.tagVerses[at]; len(verses) == 0 || verses[len(verses)-1] != int32(verse) {
					index.tagVerses[at] = append(verses, int32(verse))
				}
			}
			tags = append(tags, words)
		}
		index.tags = append(index.tags, tags)
	}
	return index
}

// scores keeps the order verses were first scored in, as a JavaScript Map does: equal scores rank in that order
type scores struct {
	order []int32
	value map[int32]float64
}

func newScores() *scores { return &scores{value: map[int32]float64{}} }

func (s *scores) add(verse int32, score float64) {
	if _, known := s.value[verse]; !known {
		s.order = append(s.order, verse)
	}
	s.value[verse] += score
}

func (s *scores) best(limit int) []int32 {
	ranked := slices.Clone(s.order)
	slices.SortStableFunc(ranked, func(a, b int32) int { return cmp.Compare(s.value[b], s.value[a]) })
	return ranked[:min(limit, len(ranked))]
}

func unique(words []string) []string {
	var seen []string
	for _, word := range words {
		if !slices.Contains(seen, word) {
			seen = append(seen, word)
		}
	}
	return seen
}

// topicOf is the query without filler words, unless it has nothing else
func (t *topicIndex) topicOf(query string) string {
	words := slices.DeleteFunc(strings.FieldsFunc(query, isSpace), func(word string) bool { return t.fillers[lowerTurkish(word)] })
	if len(words) == 0 {
		return query
	}
	return strings.Join(words, " ")
}

// inOtherWords is the query with its words replaced by their synonyms; empty when none has any
func (t *topicIndex) inOtherWords(query string) string {
	words := strings.FieldsFunc(lowerTurkish(query), isSpace)
	changed := false
	for i, word := range words {
		for _, pair := range t.synonyms {
			if slices.Contains(pair, word) {
				if at := slices.IndexFunc(pair, func(synonym string) bool { return synonym != word }); at >= 0 {
					words[i], changed = pair[at], true
				}
				break
			}
		}
	}
	if !changed {
		return ""
	}
	return strings.Join(words, " ")
}

func (t *topicIndex) keywordScores(query string) *scores {
	result := newScores()
	topic, size := t.topicOf(query), float64(len(t.docLength))
	for _, stem := range unique(stemWords(topic + " " + t.inOtherWords(topic))) {
		list := t.postings[stem]
		count := float64(len(list))
		if count == 0 || count > size*commonWordShare {
			continue
		}
		idf := math.Log(1 + (size-count+0.5)/(count+0.5))
		for _, p := range list {
			lengthNorm := 0.25 + (0.75*float64(t.docLength[p.verse]))/t.averageLength
			result.add(p.verse, (idf*float64(p.count)*2.2)/(float64(p.count)+1.2*lengthNorm))
		}
	}
	return result
}

// wordLikeness is 0-1: how alike two words are when only their endings may differ
func wordLikeness(a, b []rune) float64 {
	shorter := min(len(a), len(b))
	same := 0
	for same < shorter && a[same] == b[same] {
		same++
	}
	if same < min(4, shorter) || same < shorter-2 {
		return 0
	}
	share := float64(same) / float64(max(len(a), len(b)))
	if likeness := share * share; likeness > 0.2 {
		return likeness
	}
	return 0
}

func (t *topicIndex) coverByTags(query string) *scores {
	type match struct {
		likeness map[string]float64
		idf      float64
	}
	size := float64(len(t.tags))
	queryWords := unique(tagWordsOf(query))
	candidates := newScores()
	var matches []match
	for _, queryWord := range queryWords {
		letters := []rune(queryWord)
		likeness := map[string]float64{}
		found := map[int32]bool{}
		for i, word := range t.tagWords {
			value := wordLikeness(letters, t.tagRunes[i])
			if value == 0 {
				continue
			}
			likeness[word] = value
			for _, verse := range t.tagVerses[i] {
				found[verse] = true
				candidates.add(verse, 0)
			}
		}
		count := float64(len(found))
		matches = append(matches, match{likeness, math.Log(1 + (size-count+0.5)/(count+0.5))})
	}

	result := newScores()
	for _, verse := range candidates.order {
		score := 0.0
		for _, tag := range t.tags[verse] {
			covered := 0.0
			for _, m := range matches {
				best := 0.0
				for _, word := range tag {
					best = max(best, m.likeness[word])
				}
				covered += m.idf * best
			}
			score = max(score, covered/(1+0.15*float64(max(0, len(tag)-len(queryWords)))))
		}
		result.add(verse, score)
	}
	return result
}

func (t *topicIndex) tagScores(query string) *scores {
	topic := t.topicOf(query)
	all := t.coverByTags(topic)
	if other := t.inOtherWords(topic); other != "" {
		cover := t.coverByTags(other)
		for _, verse := range cover.order {
			all.add(verse, synonymWeight*cover.value[verse])
		}
	}
	best := 0.0
	for _, score := range all.value {
		best = max(best, score)
	}
	result := newScores()
	for _, verse := range all.order {
		if score := all.value[verse]; score > 0 && score >= best*tagWindow {
			result.add(verse, score)
		}
	}
	return result
}

// search returns verse rows, best first: the keyword and tag rankings merged by reciprocal rank fusion
func (t *topicIndex) search(query string, limit int) []int32 {
	fused := newScores()
	for i, verse := range t.keywordScores(query).best(candidateCount) {
		fused.add(verse, 1/float64(rrfK+i))
	}
	for i, verse := range t.tagScores(query).best(candidateCount) {
		fused.add(verse, tagWeight/float64(rrfK+i))
	}
	return fused.best(limit)
}
