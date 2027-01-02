// The MCP server of kuran360.com: the site's Quran, tafsirs, hadiths, prayer times and the rest as read-only tools for
// AI assistants, at https://kuran360.com/mcp/<secret>. See README.md.
package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net"
	"net/http"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

// version is the commit, set by build.sh
var version = "dev"

func main() {
	port := flag.String("port", "8791", "port on 127.0.0.1")
	data := flag.String("data", "data", "folder written by build_data.mjs")
	site := flag.String("site", "site", "web root, for the prayer times and sermons")
	hosts := flag.String("hosts", "kuran360.com,dev.kuran360.com,localhost,127.0.0.1", "names the server answers to")
	origins := flag.String("origins", "https://kuran360.com,https://dev.kuran360.com,https://claude.ai,https://claude.com,https://chatgpt.com,https://gemini.google.com",
		"sites whose pages may call it; programs send no origin and are always let in")
	open := flag.Bool("open", false, "let everybody in, without a link made in the app")
	linksAt := flag.String("links", "https://firestore.googleapis.com/v1/projects/kuran-360/databases/(default)/documents/mcpLinks/",
		"where the links are looked up")
	flag.Parse()
	log.SetFlags(0)
	var links *guard
	if !*open {
		links = newGuard(*linksAt)
	}
	if err := run(*port, *data, *site, links, strings.Split(*hosts, ","), strings.Split(*origins, ",")); err != nil {
		log.Fatal(err)
	}
}

func run(port, data, site string, links *guard, hosts, origins []string) error {
	library, err := openLibrary(data, site)
	if err != nil {
		return err
	}
	server := &http.Server{
		Handler:           newHandler(newServer(library, version), newGate(maxRunning, maxWaiting, maxWait), links, hosts, origins),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    16 << 10,
	}
	listener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", port))
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	failed := make(chan error, 1)
	go func() { failed <- server.Serve(&limitedListener{listener, make(chan struct{}, maxConnections)}) }()
	log.Printf("Kuran360 MCP %s on %s", version, listener.Addr())
	if links == nil {
		log.Print("Open to everybody")
	} else {
		go links.tryOut()
	}

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	closing, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(closing); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
