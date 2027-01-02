package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	// maxBody leaves room for what clients add to a call; the longest arguments of these tools have about 10 KB
	maxBody        = 16 << 10
	maxConnections = 256
	// maxRunning requests are worked on at once, which is enough to keep two processors busy and little in memory. A burst
	// of maxWaiting more waits its turn for at most maxWait.
	maxRunning = 4
	maxWaiting = 200
	maxWait    = 5 * time.Second
)

// gate lets a few requests run at a time. AI services send everybody's requests from a few shared addresses, so the
// protection is this total limit and not one for each address.
type gate struct {
	running chan struct{}
	waiting chan struct{}
	wait    time.Duration
}

func newGate(running, waiting int, wait time.Duration) *gate {
	return &gate{make(chan struct{}, running), make(chan struct{}, waiting), wait}
}

func (g *gate) enter(r *http.Request) bool {
	select {
	case g.running <- struct{}{}:
		return true
	default:
	}
	select {
	case g.waiting <- struct{}{}:
		defer func() { <-g.waiting }()
	default:
		return false
	}
	timer := time.NewTimer(g.wait)
	defer timer.Stop()
	select {
	case g.running <- struct{}{}:
		return true
	case <-timer.C:
	case <-r.Context().Done():
	}
	return false
}

func (g *gate) leave() { <-g.running }

// refuse answers in JSON-RPC's own form; no id, as the specification allows when a request is turned away
func refuse(w http.ResponseWriter, status, code int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"jsonrpc": "2.0", "id": nil, "error": map[string]any{"code": code, "message": message},
	})
}

// fromHere checks the Host header against DNS rebinding, and the Origin header, which only browsers send, against pages
// of other sites. The SDK's own check expects a local Host, which a server behind nginx does not get.
func fromHere(hosts, origins []string, r *http.Request) bool {
	host := r.Host
	if name, _, err := net.SplitHostPort(host); err == nil {
		host = name
	}
	if !slices.Contains(hosts, strings.ToLower(host)) {
		return false
	}
	for _, origin := range r.Header.Values("Origin") {
		parsed, err := url.Parse(origin)
		local := err == nil && slices.Contains([]string{"localhost", "127.0.0.1"}, parsed.Hostname())
		if !local && !slices.Contains(origins, origin) {
			return false
		}
	}
	return true
}

func newHandler(server *mcp.Server, limit *gate, hosts, origins []string) http.Handler {
	protocol := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{
		Stateless:                    true,
		JSONResponse:                 true,
		DisableLocalhostProtection:   true, // fromHere does it
		MaxRequestBodyBytes:          maxBody,
		PropagateRequestCancellation: true,
	})
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "ok\n") })
	mux.HandleFunc("/mcp", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if !fromHere(hosts, origins, r) {
			refuse(w, http.StatusForbidden, -32600, "Forbidden host or origin")
			return
		}
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", "POST")
			refuse(w, http.StatusMethodNotAllowed, -32600, "This is an MCP server: add its address to an AI app as a connector. It answers POST only.")
			return
		}
		// Read before it takes a place among the running ones, so a slow sender holds up nobody
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
		if err != nil {
			var tooBig *http.MaxBytesError
			if errors.As(err, &tooBig) {
				refuse(w, http.StatusRequestEntityTooLarge, -32600, "Request too large")
			} else {
				refuse(w, http.StatusBadRequest, -32700, "Request could not be read")
			}
			return
		}
		// A batch is hundreds of calls in one request; the protocol dropped them in 2025-06-18
		if first := bytes.TrimLeft(body, " \t\r\n"); len(first) > 0 && first[0] == '[' {
			refuse(w, http.StatusBadRequest, -32600, "Batches are not supported")
			return
		}
		if !limit.enter(r) {
			w.Header().Set("Retry-After", "2")
			refuse(w, http.StatusServiceUnavailable, -32000, "The server is busy, try again in a few seconds")
			return
		}
		defer limit.leave()
		r.Body = io.NopCloser(bytes.NewReader(body))
		protocol.ServeHTTP(w, r)
	})
	return mux
}

// limitedListener accepts only so many connections at once; the others wait in the system's queue
type limitedListener struct {
	net.Listener
	places chan struct{}
}

func (l *limitedListener) Accept() (net.Conn, error) {
	l.places <- struct{}{}
	connection, err := l.Listener.Accept()
	if err != nil {
		<-l.places
		return nil, err
	}
	return &limitedConn{Conn: connection, places: l.places}, nil
}

type limitedConn struct {
	net.Conn
	places chan struct{}
	once   sync.Once
}

func (c *limitedConn) Close() error {
	err := c.Conn.Close()
	c.once.Do(func() { <-c.places })
	return err
}
