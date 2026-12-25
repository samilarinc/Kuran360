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
# The word verifier only reports letters learners often confuse and drops any other wrong letter it hears. Report those
# too, but only on clear evidence: not at the word's end or like a letter close by, where sounds run into each other.
python3 - package/dist/runtime/word-verifier.js <<'PATCH'
import sys
path = sys.argv[1]
source = open(path).read()
def replace(old, new):
    global source
    assert source.count(old) == 1, f'The library changed: {old}'
    source = source.replace(old, new)
replace('const errClass = confusionClass(ch, obsCh);', """const vowel = ALL_VOWELS.has(ch);
                const near = curText.slice(Math.max(0, ci - 2), ci) + curText.slice(ci + 1, ci + 3);
                const errClass = vowel !== ALL_VOWELS.has(obsCh) || near.includes(obsCh) || (!vowel && ci === curText.length - 1)
                    ? null
                    : vowel ? confusionClass(ch, obsCh) : 'wrong_word';""")
replace('(errClass === "short_vowel" ? 6.0 : 6.8)', '(errClass === "short_vowel" ? 6.0 : 8.0)')
open(path, 'w').write(source)
PATCH
"$ESBUILD" package/dist/web.js --bundle --minify --format=esm --target=es2020 '--external:https://*' \
  "--banner:js=$(cat banner.txt)" "--outfile=$OUT"
