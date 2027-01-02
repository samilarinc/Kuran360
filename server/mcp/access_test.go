package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

const listTools = `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`

// fakeFirestore answers like the REST address of mcpLinks: a link whose holder is no tester looks like one that never was
type fakeFirestore struct {
	*httptest.Server
	mu      sync.Mutex
	holders map[string]string
	asked   map[string]int
	total   int
	// answer replaces the usual one
	answer http.HandlerFunc
	// without the rules for mcpLinks
	noRules bool
}

func newFakeFirestore(t *testing.T) *fakeFirestore {
	f := &fakeFirestore{holders: map[string]string{}, asked: map[string]int{}}
	f.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/mcpLinks/")
		f.mu.Lock()
		f.asked[name]++
		f.total++
		uid, found := f.holders[name]
		answer, noRules := f.answer, f.noRules
		f.mu.Unlock()
		switch {
		case answer != nil:
			answer(w, r)
		case name == "rules" && !noRules:
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error":{"code":404,"message":"Document not found.","status":"NOT_FOUND"}}`)
		case found:
			fmt.Fprintf(w, `{"name":"projects/p/databases/(default)/documents/mcpLinks/%s","fields":{"uid":{"stringValue":"%s"}}}`, name, uid)
		default:
			deny(w)
		}
	}))
	t.Cleanup(f.Close)
	return f
}

func deny(w http.ResponseWriter) {
	w.WriteHeader(http.StatusForbidden)
	_, _ = io.WriteString(w, `{"error":{"code":403,"message":"Missing or insufficient permissions.","status":"PERMISSION_DENIED"}}`)
}

func (f *fakeFirestore) set(answer http.HandlerFunc) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.answer = answer
}

func (f *fakeFirestore) questions(secret string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	if secret == "" {
		return f.total
	}
	return f.asked[hashOf(secret)]
}

func (f *fakeFirestore) give(secret, uid string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if uid == "" {
		delete(f.holders, hashOf(secret))
	} else {
		f.holders[hashOf(secret)] = uid
	}
}

func hashOf(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

func newSecret() string {
	random := make([]byte, secretLength/2)
	_, _ = rand.Read(random)
	return hex.EncodeToString(random)
}

type clock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *clock) read() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.now }

func (c *clock) pass(d time.Duration) { c.mu.Lock(); defer c.mu.Unlock(); c.now = c.now.Add(d) }

func guarded(t *testing.T) (*fakeFirestore, *guard, *clock, http.Handler) {
	firestore := newFakeFirestore(t)
	links := newGuard(firestore.URL + "/mcpLinks/")
	time := &clock{now: time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)}
	links.now = time.read
	lib := &library{hadiths: map[string]*hadithBook{}, entries: map[string][]entry{}}
	return firestore, links, time, newHandler(newServer(lib, "test"), newGate(4, 200, maxWait), links, []string{"kuran360.com"}, nil)
}

func with(secret string) func(*http.Request) {
	return func(r *http.Request) { r.URL.Path = "/mcp/" + secret }
}

func from(address, secret string) func(*http.Request) {
	return func(r *http.Request) { with(secret)(r); r.Header.Set(addressHeader, address) }
}

func TestLink(t *testing.T) {
	firestore, _, time, handler := guarded(t)
	secret := newSecret()
	firestore.give(secret, "ali")
	status := func(change func(*http.Request)) int { t.Helper(); return post(t, handler, listTools, change).status }

	for name, change := range map[string]func(*http.Request){
		"path":        with(secret),
		"slash":       with(secret + "/"),
		"bearer":      func(r *http.Request) { r.Header.Set("Authorization", "Bearer "+secret) },
		"lower case":  func(r *http.Request) { r.Header.Set("Authorization", "bearer  "+secret) },
		"empty path":  func(r *http.Request) { with("")(r); r.Header.Set("Authorization", "Bearer "+secret) },
		"path counts": func(r *http.Request) { with(secret)(r); r.Header.Set("Authorization", "Bearer x") },
	} {
		if got := status(change); got != http.StatusOK {
			t.Errorf("%s: %d", name, got)
		}
	}
	if asked := firestore.questions(""); asked != 1 {
		t.Errorf("asked %d times about one link", asked)
	}

	// Taken away: closed when the answer is old, and open again when it is given back
	firestore.give(secret, "")
	time.pass(validFor - 1)
	if got := status(with(secret)); got != http.StatusOK {
		t.Errorf("asked again too early: %d", got)
	}
	time.pass(1)
	if got := status(with(secret)); got != http.StatusNotFound {
		t.Errorf("a revoked link gave %d", got)
	}
	firestore.give(secret, "ali")
	if got := status(with(secret)); got != http.StatusNotFound || firestore.questions("") != 2 {
		t.Errorf("a refusal was not remembered: %d after %d questions", got, firestore.questions(""))
	}
	time.pass(refusedFor)
	if got := status(with(secret)); got != http.StatusOK {
		t.Errorf("a renewed role gave %d", got)
	}
}

// Nothing may tell a link that never was from one that is missing, misspelled or taken away
func TestRefusalsAreAlike(t *testing.T) {
	firestore, _, _, handler := guarded(t)
	secret := newSecret()
	want := post(t, handler, listTools, with(secret))
	if want.status != http.StatusNotFound || firestore.questions("") != 1 || want.header.Get("WWW-Authenticate") != "" {
		t.Fatalf("an unknown link gave %d %v", want.status, want.header)
	}
	for name, change := range map[string]func(*http.Request){
		"missing":     nil,
		"empty":       with(""),
		"short":       with(secret[1:]),
		"long":        with(secret + "0"),
		"upper case":  with(strings.ToUpper(secret[:47]) + "A"),
		"other signs": with(secret[:47] + "é"),
		"two parts":   with(secret + "/" + secret),
		"up":          with("../healthz"),
		"double":      func(r *http.Request) { r.URL.Path = "/mcp//" + secret },
		"basic":       func(r *http.Request) { r.Header.Set("Authorization", "Basic "+secret) },
		"short token": func(r *http.Request) { r.Header.Set("Authorization", "Bearer x") },
	} {
		got := post(t, handler, listTools, change)
		if got.status != want.status || got.body != want.body || fmt.Sprint(got.header) != fmt.Sprint(want.header) {
			t.Errorf("%s: %d %v %s", name, got.status, got.header, got.body)
		}
	}
	if asked := firestore.questions(""); asked != 1 {
		t.Errorf("%d questions about secrets that can't be", asked-1)
	}
	for name, change := range map[string]func(*http.Request){"with": with(secret), "without": nil} {
		got := post(t, handler, "", func(r *http.Request) {
			r.Method = http.MethodGet
			if change != nil {
				change(r)
			}
		})
		if got.status != http.StatusMethodNotAllowed {
			t.Errorf("GET %s a secret gave %d", name, got.status)
		}
	}
}

type unread struct{ t *testing.T }

func (u unread) Read([]byte) (int, error) { u.t.Error("the body was read"); return 0, io.EOF }

func TestBodyOfStrangersIsNotRead(t *testing.T) {
	_, _, _, handler := guarded(t)
	r := httptest.NewRequest(http.MethodPost, "https://kuran360.com/mcp/"+newSecret(), unread{t})
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	if w.Code != http.StatusNotFound {
		t.Error(w.Code)
	}
}

func TestFirestoreIsDown(t *testing.T) {
	logged := captureLog(t)
	firestore, links, time, handler := guarded(t)
	known, unknown := newSecret(), newSecret()
	firestore.give(known, "ali")
	if got := post(t, handler, listTools, with(known)); got.status != http.StatusOK {
		t.Fatal(got.status)
	}
	for name, answer := range map[string]http.HandlerFunc{
		"error": func(w http.ResponseWriter, _ *http.Request) { http.Error(w, `{"error":{"status":"INTERNAL"}}`, 500) },
		"over quota": func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, `{"error":{"status":"RESOURCE_EXHAUSTED"}}`, 429)
		},
		"some page": func(w http.ResponseWriter, _ *http.Request) { http.Error(w, "<html>", 403) },
		"other link": func(w http.ResponseWriter, _ *http.Request) {
			_, _ = io.WriteString(w, `{"name":"x/y","fields":{"uid":{"stringValue":"ali"}}}`)
		},
		"redirect": func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, "/elsewhere", http.StatusFound) },
	} {
		firestore.set(answer)
		time.pass(validFor)
		if got := post(t, handler, listTools, with(known)); got.status != http.StatusOK {
			t.Errorf("%s: a known link gave %d", name, got.status)
		}
		got := post(t, handler, listTools, with(unknown))
		if got.status != http.StatusServiceUnavailable || got.header.Get("Retry-After") == "" {
			t.Errorf("%s: an unknown link gave %d", name, got.status)
		}
	}
	firestore.Close()
	asked := firestore.questions("")
	time.pass(trustedFor - 5*validFor - 1)
	if got := post(t, handler, listTools, with(known)); got.status != http.StatusOK {
		t.Errorf("a link confirmed within a day gave %d", got.status)
	}
	time.pass(retryAfter)
	if got := post(t, handler, listTools, with(known)); got.status != http.StatusServiceUnavailable {
		t.Errorf("a link confirmed over a day ago gave %d", got.status)
	}
	if len(links.valid) != 0 || firestore.questions("") != asked {
		t.Error("it is still remembered")
	}
	if text := logged(); strings.Count(text, "can't be checked") != 1 || strings.Contains(text, hashOf(known)) || strings.Contains(text, known) ||
		strings.Contains(text, unknown) || strings.Contains(text, hashOf(unknown)) {
		t.Errorf("logged %s", text)
	}
}

func TestFirestoreIsSlow(t *testing.T) {
	firestore, links, _, handler := guarded(t)
	links.client.Timeout = 200 * time.Millisecond
	release := make(chan struct{})
	defer close(release)
	firestore.set(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-release:
		case <-r.Context().Done():
		}
	})
	secret := newSecret()
	started := time.Now()
	var all sync.WaitGroup
	for range 50 {
		all.Go(func() {
			if got := post(t, handler, listTools, with(secret)); got.status != http.StatusServiceUnavailable {
				t.Errorf("%d", got.status)
			}
		})
	}
	// One that goes away is let go at once
	gone, leave := context.WithCancel(t.Context())
	leave()
	if answer, _ := links.check(gone, newSecret(), ""); answer != unavailable {
		t.Error(answer)
	}
	all.Wait()
	if took := time.Since(started); took > 2*time.Second || firestore.questions(secret) > 2 {
		t.Errorf("%v and %d questions", took, firestore.questions(secret))
	}
}

func TestOneQuestionAtATime(t *testing.T) {
	firestore, links, _, _ := guarded(t)
	secret := newSecret()
	firestore.give(secret, "ali")
	var all sync.WaitGroup
	for range 100 {
		all.Go(func() {
			if answer, _ := links.check(t.Context(), secret, ""); answer != allowed {
				t.Error(answer)
			}
		})
	}
	all.Wait()
	if asked := firestore.questions(secret); asked != 1 {
		t.Errorf("%d questions", asked)
	}
}

func TestGuessing(t *testing.T) {
	firestore, links, time, handler := guarded(t)
	status := func(address, secret string) int {
		t.Helper()
		return post(t, handler, listTools, from(address, secret)).status
	}
	guess := func(address string, times int) {
		t.Helper()
		var all sync.WaitGroup
		for range 4 {
			all.Go(func() {
				for range times / 4 {
					if got := status(address, newSecret()); got != http.StatusNotFound && got != http.StatusServiceUnavailable {
						t.Errorf("a guess gave %d", got)
					}
				}
			})
		}
		all.Wait()
	}
	known := newSecret()
	firestore.give(known, "ali")
	if got := status("home", known); got != http.StatusOK {
		t.Fatal(got)
	}

	// One address uses up its own allowance, and new links from elsewhere get in
	guess("guesser", 2000)
	if asked := firestore.questions("") - 1; asked != refusalBurst {
		t.Errorf("2000 guesses made %d questions, not %d", asked, refusalBurst)
	}
	added := newSecret()
	firestore.give(added, "veli")
	if got := status("guesser", added); got != http.StatusServiceUnavailable {
		t.Errorf("a new link from the guesser's address gave %d", got)
	}
	if got := status("home", added); got != http.StatusOK {
		t.Errorf("a new link from another address gave %d", got)
	}
	time.pass(refusalEvery)
	before := firestore.questions("")
	guess("guesser", 100)
	if asked := firestore.questions("") - before; asked != 1 {
		t.Errorf("%d questions after one came back", asked)
	}

	// Many addresses use up the total; the links in use are asked about all the same
	for n := range 20 {
		guess(fmt.Sprint(n), 100)
	}
	if asked := firestore.questions(""); asked > askUnknownBurst+10 {
		t.Errorf("many addresses made %d questions", asked)
	}
	time.pass(validFor - refusalEvery)
	for n := range 40 {
		guess(fmt.Sprint("again", n), 100)
	}
	if got := status("home", known); got != http.StatusOK || firestore.questions(known) != 2 {
		t.Errorf("the known link gave %d after %d questions", got, firestore.questions(known))
	}
	links.mu.Lock()
	defer links.mu.Unlock()
	if day := 24 * 60 * 60 / int(askUnknownEvery.Seconds()); day > 20000 {
		t.Errorf("guessing can ask %d times a day", day)
	}
}

// An AI service sends everybody's requests from one address: after a restart all their links are new at once
func TestManyNewLinksFromOneAddress(t *testing.T) {
	firestore, links, _, handler := guarded(t)
	for n := range askUnknownBurst {
		secret := newSecret()
		firestore.give(secret, fmt.Sprint("person", n))
		if got := post(t, handler, listTools, from("service", secret)); got.status != http.StatusOK {
			t.Fatalf("link %d gave %d", n, got.status)
		}
	}
	if answer, _ := links.check(t.Context(), newSecret(), "service"); answer != unavailable {
		t.Errorf("the total was not used: %d", answer)
	}
}

// Somebody with more links than are remembered has them asked about again and again, at the cost of their own address
func TestManyLinksOfOnePerson(t *testing.T) {
	firestore, links, time, handler := guarded(t)
	other := newSecret()
	firestore.give(other, "veli")
	post(t, handler, listTools, from("b", other))
	many := make([]string, 50)
	for n := range many {
		many[n] = newSecret()
		firestore.give(many[n], "ali")
	}
	for range 2 {
		for _, secret := range many {
			post(t, handler, listTools, from("a", secret))
			time.pass(1)
		}
	}
	if asked := firestore.questions("") - 1; asked != maxPerPerson+refusalBurst {
		t.Errorf("%d questions, not %d", asked, maxPerPerson+refusalBurst)
	}
	people := map[string]int{}
	for _, l := range links.valid {
		people[l.uid]++
	}
	if people["ali"] != maxPerPerson || people["veli"] != 1 {
		t.Errorf("remembered %v", people)
	}
}

func TestLostRoleClosesAllLinks(t *testing.T) {
	firestore, _, time, handler := guarded(t)
	secrets := []string{newSecret(), newSecret(), newSecret()}
	other := newSecret()
	firestore.give(other, "veli")
	status := func(secret string) int { return post(t, handler, listTools, with(secret)).status }
	status(other)
	// Checked a minute apart, so they would be due a minute apart
	for _, secret := range secrets {
		firestore.give(secret, "ali")
		status(secret)
		time.pass(60e9)
	}
	for _, secret := range secrets {
		firestore.give(secret, "")
	}
	time.pass(validFor - 3*60e9)
	for n, secret := range secrets {
		if got := status(secret); got != http.StatusNotFound {
			t.Errorf("link %d gave %d", n, got)
		}
	}
	if status(other) != http.StatusOK || firestore.questions(other) != 2 {
		t.Errorf("somebody else's link was asked about %d times", firestore.questions(other))
	}
	// Only one link deleted: the others are asked about once and stay
	for _, secret := range secrets[1:] {
		firestore.give(secret, "ali")
	}
	time.pass(validFor)
	for _, secret := range secrets[1:] {
		if got := status(secret); got != http.StatusOK {
			t.Errorf("another link of the person gave %d", got)
		}
	}
}

func TestMemoryIsBounded(t *testing.T) {
	_, links, time, _ := guarded(t)
	if time := validFor / askKnownEvery; maxValid > time {
		t.Errorf("only %d of %d links can be asked about in time", time, maxValid)
	}
	first := linkID(sha256.Sum256([]byte("0")))
	for n := range 3 * maxValid {
		id := linkID(sha256.Sum256(fmt.Append(nil, n)))
		links.remember(id, link{uid: fmt.Sprint(n), confirmed: time.read(), nextCheck: time.read().Add(validFor)})
		if len(links.valid) > maxValid {
			t.Fatalf("%d valid", len(links.valid))
		}
		time.pass(1)
	}
	if _, found := links.valid[first]; found || len(links.valid) != maxValid {
		t.Error("the oldest did not go first")
	}
	// Two hours of guesses, each from a new address: what is kept is what was asked lately
	mostRefused, mostAddresses := 0, 0
	for n := range 2 * 60 * 60 * 5 {
		links.check(t.Context(), newSecret(), fmt.Sprint("address", n))
		mostRefused, mostAddresses = max(mostRefused, len(links.refused)), max(mostAddresses, len(links.addresses))
		time.pass(200e6)
	}
	t.Logf("at most %d refusals and %d addresses", mostRefused, mostAddresses)
	if mostRefused > askUnknownBurst+int(refusedFor/askUnknownEvery)+1 || mostAddresses > askUnknownBurst+int(refusalBurst*refusalEvery/askUnknownEvery)+1 {
		t.Errorf("%d refusals and %d addresses", mostRefused, mostAddresses)
	}
}

func TestStartMessage(t *testing.T) {
	logged := captureLog(t)
	firestore, links, _, _ := guarded(t)
	links.tryOut()
	if text := logged(); text != "Links are checked with Firestore\n" && !strings.HasSuffix(text, " Links are checked with Firestore\n") {
		t.Errorf("with the rules: %q", text)
	}
	firestore.noRules = true
	links.tryOut()
	if text := logged(); !strings.Contains(text, "are not deployed") || strings.Count(text, "Links are checked") != 1 {
		t.Errorf("without the rules: %q", text)
	}
	firestore.Close()
	links.tryOut()
	if text := logged(); !strings.Contains(text, "can't be checked") || strings.Count(text, "Links are checked") != 1 {
		t.Errorf("without Firestore: %q", text)
	}
}

// One person's links share one allowance, so a second link gives nothing more, and nobody else is held up
func TestAllowance(t *testing.T) {
	firestore, _, time, handler := guarded(t)
	first, second, other := newSecret(), newSecret(), newSecret()
	firestore.give(first, "ali")
	firestore.give(second, "ali")
	firestore.give(other, "veli")
	passed := 0
	for n := range 100 {
		got := post(t, handler, listTools, with([]string{first, second}[n%2]))
		switch got.status {
		case http.StatusOK:
			passed++
		case http.StatusTooManyRequests:
			if got.header.Get("Retry-After") == "" {
				t.Error("no Retry-After")
			}
		default:
			t.Errorf("%d", got.status)
		}
	}
	if passed != personBurst {
		t.Errorf("%d requests passed, not %d", passed, personBurst)
	}
	if got := post(t, handler, listTools, with(other)); got.status != http.StatusOK {
		t.Errorf("somebody else got %d", got.status)
	}
	time.pass(1e9)
	if got := post(t, handler, listTools, with(first)); got.status != http.StatusOK {
		t.Errorf("a second later: %d", got.status)
	}
	// A new check keeps what is used up
	time.pass(validFor)
	for range personBurst {
		post(t, handler, listTools, with(first))
	}
	if got := post(t, handler, listTools, with(second)); got.status != http.StatusTooManyRequests {
		t.Errorf("the second link got %d", got.status)
	}
}

func TestOpenToEverybody(t *testing.T) {
	lib := &library{hadiths: map[string]*hadithBook{}, entries: map[string][]entry{}}
	handler := testHandler(lib)
	for _, change := range []func(*http.Request){nil, with(newSecret())} {
		if got := post(t, handler, listTools, change); got.status != http.StatusOK {
			t.Errorf("%d", got.status)
		}
	}
}

func TestSecretStaysOutside(t *testing.T) {
	logged := captureLog(t)
	firestore, _, _, handler := guarded(t)
	secret := newSecret()
	firestore.give(secret, "ali")
	// A panic in a tool is logged with all it knows
	got := post(t, handler, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_verses","arguments":{"references":["sayfa 9"]}}}`, with(secret))
	if !strings.Contains(logged(), "panic in get_verses") || strings.Contains(logged(), secret) || strings.Contains(got.body, secret) {
		t.Errorf("logged %s, answered %s", logged(), got.body)
	}
}

// The app hashes in tests/unit/mcpLink.test.ts the same secret to the same id
func TestHash(t *testing.T) {
	if got := hashOf(strings.Repeat("0123456789abcdef", 3)); got != "34c26e154bab5ff544f29f8747a691d0fedd3b8a51655f27d0f585b1b2753970" {
		t.Errorf("%s", got)
	}
}
