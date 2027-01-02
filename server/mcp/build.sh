#!/usr/bin/env bash
# Builds what the server needs into server/mcp/dist: the program and its data folder.
# The data comes from the site's public folder; part of it is not in git, so give the main checkout's in a worktree:
#   server/mcp/build.sh [public folder]
set -euo pipefail
cd "$(dirname "$0")"
public=$(realpath "${1:-../../public}")
version=$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . ../../src || echo -dirty)

mkdir -p dist
node build_data.mjs dist/data "$public"
MCP_DATA="$PWD/dist/data" go test ./...
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.version=$version" -o dist/kuran360-mcp .
du -sh dist/kuran360-mcp dist/data
