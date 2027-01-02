package main

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func addTafsirTools(server *mcp.Server, lib *library) {
	type input struct {
		Reference string   `json:"reference" jsonschema:"A place in the Quran: 2:255, Bakara 255-257, İhlas"`
		Tafsirs   []string `json:"tafsirs,omitempty" jsonschema:"Ids of the tafsirs (default: muhtasar, which is short)"`
		Part      int      `json:"part,omitempty" jsonschema:"Where to go on in a long commentary, as the [MORE] line says (default 1)"`
		Language  string   `json:"language,omitempty"`
	}
	var ids []string
	for _, t := range lib.tafsirs {
		if !slices.Contains(ids, t.ID) {
			ids = append(ids, t.ID)
		}
	}
	addTool(server, "get_tafsir", "Tafsir",
		"Get the commentary on verses from one or more tafsirs, in Turkish (muhtasar also in English): muhtasar (short, every verse), saadi, kuranyolu (Diyanet), elmalili (simplified), elmalilitam (Elmalılı's full original text, very long), bilmen, tefhim (Mawdudi), elik. A commentary often covers several verses together. Long ones come in parts.",
		func(schema *jsonschema.Schema) { oneOf(schema, "tafsirs", ids...) },
		func(_ context.Context, in input) (string, error) {
			ranges, err := lib.parseReference(in.Reference)
			if err != nil {
				return "", wrong("%v", err)
			}
			if len(in.Tafsirs) == 0 {
				in.Tafsirs = ids[:1]
			}
			return lib.tafsirText(ranges, in.Tafsirs, defaultTo(in.Part, 1), in.Language)
		})
}

func (l *library) tafsirEdition(id, language string) *tafsir {
	var turkish *tafsir
	for i := range l.tafsirs {
		if t := &l.tafsirs[i]; t.ID == id {
			if t.Language == language {
				return t
			}
			if t.Language == "tr" {
				turkish = t
			}
		}
	}
	return turkish
}

func (l *library) tafsirText(ranges []verseRange, ids []string, part int, language string) (string, error) {
	// Everything asked for as one list of parts, so a number is enough to go on
	type piece struct {
		tafsir      *tafsir
		verses      verseRange
		record      int32
		number, all int32
		// missing are verses the tafsir says nothing about; no record then
		missing bool
	}
	var pieces []piece
	for _, id := range unique(ids) {
		t := l.tafsirEdition(id, language)
		for _, r := range ranges {
			next := r.from
			skipped := func(to int) {
				if next <= to {
					pieces = append(pieces, piece{tafsir: t, verses: verseRange{r.surah, next, to}, missing: true})
				}
			}
			for _, p := range t.Passages {
				from, to := int(p[1]), int(p[2])
				if int(p[0]) != r.surah || to < r.from || from > r.to {
					continue
				}
				skipped(from - 1)
				next = to + 1
				for i := range p[4] {
					pieces = append(pieces, piece{tafsir: t, verses: verseRange{r.surah, from, to}, record: p[3] + i, number: i + 1, all: p[4]})
				}
			}
			skipped(r.to)
		}
	}
	if part > len(pieces) {
		return "", wrong("There are only %d parts.", len(pieces))
	}
	var out result
	for i, p := range pieces[part-1:] {
		var block strings.Builder
		fmt.Fprintf(&block, "## %s: %s", p.tafsir.Name.in(language), l.rangeName(p.verses, language))
		if p.missing {
			block.WriteString("\n" + say(language, "Bu kaynakta bu ayetlerin tefsiri yok.", "This source has no commentary on these verses."))
		} else {
			text, err := l.tafsirTexts.read(int(p.record))
			if err != nil {
				return "", err
			}
			if p.all > 1 {
				fmt.Fprintf(&block, " (%d/%d)", p.number, p.all)
			}
			fmt.Fprintf(&block, "\n%s\n%s/tafsir/%d/%d\n\n%s", p.tafsir.Credit.in(language), siteURL, p.verses.surah, p.verses.from, strings.TrimSpace(string(text)))
		}
		if !out.add(block.String()) {
			out.more("%d of %d parts shown up to here; call get_tafsir again with the same arguments and part=%d", part-1+i, len(pieces), part+i)
			break
		}
	}
	return out.String(), nil
}
