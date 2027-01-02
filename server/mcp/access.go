package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
	"golang.org/x/time/rate"
)

const (
	// 192 random bits in hex, as src/services/mcpLink.ts makes them
	secretLength = 48

	validFor   = 5 * time.Minute
	refusedFor = time.Minute
	// When Firestore can't be asked, a link it confirmed this recently keeps working, and is asked about again after retryAfter
	trustedFor = 24 * time.Hour
	retryAfter = 30 * time.Second

	// As many as askKnownEvery can ask about in validFor, or a link that was taken away would stay open for longer
	maxValid     = 150
	maxPerPerson = 3

	askTimeout = 3 * time.Second
	// The database's daily quota is shared with the app, so what strangers can make the server ask is kept small: 17,000
	// questions a day. Links that are known have a budget of their own, which guessing does not touch.
	askUnknownEvery, askUnknownBurst = 5 * time.Second, 60
	askKnownEvery, askKnownBurst     = 2 * time.Second, 50
	// What one address may have refused of it, so that somebody who guesses does not use it up. A link that turns out to
	// be good is not counted: AI services send many people's requests from a few addresses.
	refusalEvery, refusalBurst = 30 * time.Second, 20

	// What one person gets of the 150 heavy to 1000 light requests a second the server can answer
	personRate, personBurst = 10, 40
)

type linkID [sha256.Size]byte

type link struct {
	uid       string
	confirmed time.Time
	nextCheck time.Time
	// One for all links of a person
	requests *rate.Limiter
}

type verdict int

const (
	unavailable verdict = iota
	denied
	absent
	allowed
)

// guard lets in who has a link made in the app. Firestore holds the links by the hash of their secret, and its rules
// (mcpLinks in firestore.rules) give one to a stranger only while the person who made it is a tester.
type guard struct {
	address string
	client  *http.Client
	now     func() time.Time

	asking                 singleflight.Group
	askUnknown, askRenewal *rate.Limiter

	mu    sync.Mutex
	valid map[linkID]link
	// Until when. Nothing has to limit its size, or that of addresses: every entry is a question that was allowed
	refused map[linkID]time.Time
	// When the address has all of its allowance back
	addresses map[string]time.Time
	failing   bool
}

// newGuard takes the REST address of the collection, with a slash at its end
func newGuard(address string) *guard {
	dialer := &net.Dialer{Timeout: 2 * time.Second}
	return &guard{
		address: address,
		client: &http.Client{
			Timeout:       askTimeout,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
			// HTTP/1.1, where a connection that died is left after one timeout
			Transport: &http.Transport{
				// The service has no IPv6 (RestrictAddressFamilies)
				DialContext: func(ctx context.Context, _, address string) (net.Conn, error) {
					return dialer.DialContext(ctx, "tcp4", address)
				},
				TLSHandshakeTimeout:    2 * time.Second,
				MaxConnsPerHost:        4,
				MaxIdleConnsPerHost:    2,
				IdleConnTimeout:        90 * time.Second,
				MaxResponseHeaderBytes: 16 << 10,
			},
		},
		now:        time.Now,
		askUnknown: rate.NewLimiter(rate.Every(askUnknownEvery), askUnknownBurst),
		askRenewal: rate.NewLimiter(rate.Every(askKnownEvery), askKnownBurst),
		valid:      map[linkID]link{},
		refused:    map[linkID]time.Time{},
		addresses:  map[string]time.Time{},
	}
}

// secretOf finds the secret in /mcp/<secret>, or on /mcp in the Authorization header
func secretOf(r *http.Request) string {
	if secret := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/mcp/"), "/"); secret != "" && secret != "/mcp" {
		return secret
	}
	scheme, token, _ := strings.Cut(r.Header.Get("Authorization"), " ")
	if !strings.EqualFold(scheme, "Bearer") {
		return ""
	}
	return strings.TrimSpace(token)
}

func wellFormed(secret string) bool {
	return len(secret) == secretLength && strings.Trim(secret, "0123456789abcdef") == ""
}

// check says whether the secret opens the server, and gives the limiter of the person who made it. The address is the
// visitor's, as nginx tells it.
func (g *guard) check(ctx context.Context, secret, address string) (verdict, *rate.Limiter) {
	if !wellFormed(secret) {
		return denied, nil
	}
	id := linkID(sha256.Sum256([]byte(secret)))
	if answer, requests, known := g.remembered(id); known {
		return answer, requests
	}
	// Not with the caller's context: others may wait for the same answer
	done := g.asking.DoChan(string(id[:]), func() (any, error) {
		if _, _, known := g.remembered(id); !known {
			g.refresh(id, address)
		}
		return nil, nil
	})
	select {
	case <-done:
	case <-ctx.Done():
		return unavailable, nil
	}
	answer, requests, _ := g.remembered(id)
	return answer, requests
}

func (g *guard) remembered(id linkID) (answer verdict, requests *rate.Limiter, known bool) {
	now := g.now()
	g.mu.Lock()
	defer g.mu.Unlock()
	if l, found := g.valid[id]; found && now.Before(l.nextCheck) {
		return allowed, l.requests, true
	}
	if until, found := g.refused[id]; found && now.Before(until) {
		return denied, nil, true
	}
	return unavailable, nil, false
}

// refresh asks Firestore about a link and remembers the answer
func (g *guard) refresh(id linkID, address string) {
	g.mu.Lock()
	old, wasValid := g.valid[id]
	mayAsk := false
	if wasValid {
		mayAsk = g.askRenewal.AllowN(g.now(), 1)
	} else {
		mayAsk = g.mayAskUnknown(address, g.now())
	}
	g.mu.Unlock()
	answer, uid := unavailable, ""
	if mayAsk {
		answer, uid = g.ask(hex.EncodeToString(id[:]))
	}

	now := g.now()
	g.mu.Lock()
	defer g.mu.Unlock()
	switch {
	case answer == allowed:
		delete(g.refused, id)
		replaced := g.remember(id, link{uid: uid, confirmed: now, nextCheck: now.Add(validFor)})
		// Somebody with many links would otherwise have as many questions for nothing
		if !wasValid && !replaced {
			g.addresses[address] = g.addresses[address].Add(-refusalEvery)
		}
	case answer == denied, answer == absent:
		delete(g.valid, id)
		g.refuse(id, now)
		// Firestore does not say whether only this link is gone or the person's role, and with it their other links
		for other, l := range g.valid {
			if wasValid && l.uid == old.uid {
				l.nextCheck = now
				g.valid[other] = l
			}
		}
	case wasValid && now.Sub(old.confirmed) < trustedFor:
		old.nextCheck = now.Add(retryAfter)
		g.valid[id] = old
	default:
		delete(g.valid, id)
	}
}

// mayAskUnknown takes a question about an unknown link from the address's allowance and the total one, or from neither
func (g *guard) mayAskUnknown(address string, now time.Time) bool {
	for other, full := range g.addresses {
		if !now.Before(full) {
			delete(g.addresses, other)
		}
	}
	full, used := g.addresses[address]
	if !used {
		full = now
	}
	full = full.Add(refusalEvery)
	if full.Sub(now) > refusalBurst*refusalEvery || !g.askUnknown.AllowN(now, 1) {
		return false
	}
	g.addresses[address] = full
	return true
}

// remember keeps a valid link, if need be in place of the person's oldest one, or else of the oldest of all
func (g *guard) remember(id linkID, l link) (replacedOwn bool) {
	var oldest, oldestOwn linkID
	var oldestTime, oldestOwnTime time.Time
	own := 0
	for other, known := range g.valid {
		if oldestTime.IsZero() || known.confirmed.Before(oldestTime) {
			oldest, oldestTime = other, known.confirmed
		}
		if known.uid != l.uid {
			continue
		}
		own++
		l.requests = known.requests
		if oldestOwnTime.IsZero() || known.confirmed.Before(oldestOwnTime) {
			oldestOwn, oldestOwnTime = other, known.confirmed
		}
	}
	if l.requests == nil {
		l.requests = rate.NewLimiter(personRate, personBurst)
	}
	if _, known := g.valid[id]; !known {
		if own >= maxPerPerson {
			delete(g.valid, oldestOwn)
			replacedOwn = true
		} else if len(g.valid) >= maxValid {
			delete(g.valid, oldest)
		}
	}
	g.valid[id] = l
	return replacedOwn
}

func (g *guard) refuse(id linkID, now time.Time) {
	for other, until := range g.refused {
		if !now.Before(until) {
			delete(g.refused, other)
		}
	}
	g.refused[id] = now.Add(refusedFor)
}

func (g *guard) ask(name string) (verdict, string) {
	answer, uid, err := g.askFirestore(name)
	g.mu.Lock()
	changed := g.failing != (err != nil)
	g.failing = err != nil
	g.mu.Unlock()
	if changed && err != nil {
		log.Printf("Links can't be checked: %v", err)
	} else if changed {
		log.Print("Links can be checked again")
	}
	return answer, uid
}

func (g *guard) askFirestore(name string) (verdict, string, error) {
	response, err := g.client.Get(g.address + name + "?mask.fieldPaths=uid")
	if err != nil {
		// Without the address, which names the link
		var inURL *url.Error
		if errors.As(err, &inURL) {
			err = inURL.Err
		}
		return unavailable, "", err
	}
	defer response.Body.Close()
	var document struct {
		Name   string
		Fields struct{ UID struct{ StringValue string } }
		Error  struct{ Status string }
	}
	// An answer that is not Firestore's own, such as an error page on the way, says nothing about the link
	if err := json.NewDecoder(io.LimitReader(response.Body, 16<<10)).Decode(&document); err != nil {
		return unavailable, "", fmt.Errorf("status %d, and no JSON", response.StatusCode)
	}
	uid := document.Fields.UID.StringValue
	switch {
	case response.StatusCode == http.StatusOK && strings.HasSuffix(document.Name, "/"+name) && uid != "":
		return allowed, uid, nil
	case response.StatusCode == http.StatusForbidden && document.Error.Status == "PERMISSION_DENIED":
		return denied, "", nil
	case response.StatusCode == http.StatusNotFound && document.Error.Status == "NOT_FOUND":
		return absent, "", nil
	}
	return unavailable, "", fmt.Errorf("status %d %.40q", response.StatusCode, document.Error.Status)
}

// tryOut tells the log after a start whether links can be looked up. firestore.rules lets everybody ask for a document
// called "rules", which does not exist: where the rules are missing, the answer is a refusal like any other.
func (g *guard) tryOut() {
	switch answer, _ := g.ask("rules"); answer {
	case absent:
		log.Print("Links are checked with Firestore")
	case denied:
		log.Print("Every link is refused: the Firestore rules for mcpLinks (firestore.rules) are not deployed")
	}
}
