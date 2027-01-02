package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"runtime/debug"
	"strings"
	"unicode/utf8"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	// resultBudget is about how many characters a result may have; what does not fit is left for the next call
	resultBudget = 24_000
	maxTextInput = 200
	maxItems     = 10
)

const instructions = `Kuran360 (kuran360.com) serves the Quran with 61 translations, tafsirs, hadiths, duas, Diyanet prayer times for Türkiye, the Hijri calendar and the Prophet's life. Everything is read-only.

- Take verses, hadiths and duas from these tools instead of memory, and quote them word for word. Never complete or correct a text yourself.
- Name the source (translation, tafsir, hadith collection and grade) and give the kuran360.com link that comes with each text.
- A result that ends with [MORE: ...] is not complete; the line says which call gives the rest.
- Texts are Turkish by default. Use language "en" for English where it exists; most tafsirs are only in Turkish. If you translate a text yourself, say that the translation is yours.
- These are sources, not rulings: for a personal religious question, point the user to a scholar or their religious authority.`

// addTool registers a read-only tool. Its text is the whole result: structured output would send everything twice.
func addTool[In any](server *mcp.Server, name, title, description string, adjust func(schema *jsonschema.Schema), run func(context.Context, In) (string, error)) {
	schema, err := jsonschema.For[In](nil)
	if err != nil {
		panic(err)
	}
	for _, property := range schema.Properties {
		switch property.Type {
		case "string":
			property.MaxLength = jsonschema.Ptr(maxTextInput)
		case "integer":
			property.Minimum = jsonschema.Ptr(0.0)
			property.Maximum = jsonschema.Ptr(1e6)
		}
		if property.Items != nil {
			// A Go slice may be null, a list of a tool may not
			property.Type, property.Types = "array", nil
			property.Items.MaxLength = jsonschema.Ptr(maxTextInput)
			property.MinItems, property.MaxItems = jsonschema.Ptr(1), jsonschema.Ptr(maxItems)
		}
	}
	if language := schema.Properties["language"]; language != nil {
		language.Enum = []any{"tr", "en"}
		language.Description = "Language of the texts and labels: tr (default) or en"
	}
	if adjust != nil {
		adjust(schema)
	}
	no := false
	tool := &mcp.Tool{
		Name: name, Title: title, Description: description, InputSchema: schema,
		Annotations: &mcp.ToolAnnotations{Title: title, ReadOnlyHint: true, IdempotentHint: true, DestructiveHint: &no, OpenWorldHint: &no},
	}
	mcp.AddTool(server, tool, func(ctx context.Context, _ *mcp.CallToolRequest, input In) (result *mcp.CallToolResult, _ any, err error) {
		// The handler runs in a goroutine of its own: a panic here would end the program
		defer func() {
			if caught := recover(); caught != nil {
				log.Printf("panic in %s: %T\n%s", name, caught, debug.Stack())
				result, err = nil, errors.New("something went wrong on the server")
			}
		}()
		// A caller that hangs up frees its place at the gate while its tool still runs, so the tools are counted too
		select {
		case working <- struct{}{}:
			defer func() { <-working }()
		case <-ctx.Done():
			return nil, nil, ctx.Err()
		}
		text, err := run(ctx, input)
		if err != nil {
			var wrong *inputError
			if !errors.As(err, &wrong) {
				// The reason can hold paths of the server
				log.Printf("%s failed: %v", name, err)
				err = errors.New("the text could not be read on the server, try again later")
			}
			return nil, nil, err
		}
		return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}, nil, nil
	})
}

var working = make(chan struct{}, maxRunning)

// inputError is a mistake in the arguments, explained so the model can correct it
type inputError struct{ message string }

func (e *inputError) Error() string { return e.message }

func wrong(format string, args ...any) error { return &inputError{fmt.Sprintf(format, args...)} }

func oneOf(schema *jsonschema.Schema, property string, values ...string) {
	target := schema.Properties[property]
	if target.Items != nil {
		target = target.Items
	}
	for _, value := range values {
		target.Enum = append(target.Enum, value)
	}
}

// result collects blocks of text until the budget is used up
type result struct {
	text   strings.Builder
	length int
}

// add writes a block and tells whether it did; the first one always fits
func (r *result) add(block string) bool { return r.addAfter("\n\n", block) }

func (r *result) addLine(line string) bool { return r.addAfter("\n", line) }

func (r *result) addAfter(separator, block string) bool {
	length := utf8.RuneCountInString(block)
	if r.length > 0 && r.length+length > resultBudget {
		return false
	}
	if r.text.Len() > 0 {
		r.text.WriteString(separator)
	}
	r.text.WriteString(block)
	r.length += length
	return true
}

// put writes a block whatever its size
func (r *result) put(block string) {
	if r.text.Len() > 0 {
		r.text.WriteString("\n\n")
	}
	r.text.WriteString(block)
	r.length += utf8.RuneCountInString(block)
}

func (r *result) more(format string, args ...any) {
	r.put("[MORE: " + fmt.Sprintf(format, args...) + "]")
}

func (r *result) String() string { return r.text.String() }

func quoted(texts []string) string {
	var all []string
	for _, text := range texts {
		all = append(all, fmt.Sprintf("%q", text))
	}
	return "[" + strings.Join(all, ", ") + "]"
}

// say picks a label in the language of the result
func say(language, turkish, english string) string {
	if language == "en" {
		return english
	}
	return turkish
}

func newServer(lib *library, version string) *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{
		Name: "kuran360", Title: "Kuran360", Version: version, WebsiteURL: siteURL,
		Icons: []mcp.Icon{{Source: siteURL + "/icons/icon-192x192.png", MIMEType: "image/png", Sizes: []string{"192x192"}}},
	}, &mcp.ServerOptions{
		Instructions: instructions,
		// The tools never change while it runs. With ListChanged on, the SDK would keep a stream open, and its place at the
		// gate, for everyone who wants to hear of changes.
		Capabilities: &mcp.ServerCapabilities{Tools: &mcp.ToolCapabilities{}},
		SchemaCache:  mcp.NewSchemaCache(),
	})
	addQuranTools(server, lib)
	addTafsirTools(server, lib)
	addHadithTools(server, lib)
	addTimeTools(server, lib)
	addTextTools(server, lib)
	return server
}
