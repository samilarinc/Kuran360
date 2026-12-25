#!/bin/bash
# Bundles @tilawa/core (MIT) into public/workers/tilawa-engine.js for tilawa-worker.js.
# onnxruntime-web comes from the same CDN build the FastConformer worker uses, so its wasm is downloaded once.
set -e
# 3.x hears real phone audio worse and withholds more of the mistakes it suspects
VERSION=2.5.1
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/workers/tilawa-engine.js"
ESBUILD="$(cd "$(dirname "$0")/.." && pwd)/node_modules/.bin/esbuild"
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT
cd "$DIR"
npm pack "@tilawa/core@$VERSION" --silent > /dev/null
tar xzf ./*.tgz
{
  echo '/* eslint-disable */'
  echo "/*! @tilawa/core $VERSION, built by scripts/build_tilawa_engine.sh"
  cat package/LICENSE
  echo '*/'
} > banner.txt
sed -i 's#"onnxruntime-web/all"#"https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs"#' package/dist/web.js package/dist/runtime/web.js
"$ESBUILD" package/dist/web.js --bundle --minify --format=esm --target=es2020 '--external:https://*' \
  "--banner:js=$(cat banner.txt)" "--outfile=$OUT"
