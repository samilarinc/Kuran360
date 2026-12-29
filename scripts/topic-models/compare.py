#!/usr/bin/env python3
"""Compares embedding models for the topic search on the questions in questions.json (docs/topic-search-model.md).

    python3 -m venv .venv && .venv/bin/pip install numpy onnxruntime tokenizers huggingface_hub
    compare.py --verses allVerses.json --models bm25                    the keyword search alone, no download
    compare.py --verses allVerses.json --models e5-small,granite-97m    downloads what is missing
      --meals 4|all     the 4 translations of the keyword index (default), or all the Turkish ones
      --threads 5       processor cores to use
      --show 10         also prints each question's first 10 verses, to judge by eye
      --estimate        only measures the speed and says how long each model would take

Verse vectors are kept in --work, so an interrupted run goes on where it stopped.
"""
import argparse
import hashlib
import json
import math
import re
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
KEYWORD_MEALS = ['Diyanet İşleri Meali (Yeni)', 'Ali Bulaç Meali', 'Süleyman Ateş Meali', 'Elmalılı Hamdi Yazır Meali']
MAX_TOKENS = 512

# Prefixes and pooling are from each model's card. `output:` takes a vector the model has already pooled.
MODELS = {
    'e5-small': dict(repo='Xenova/multilingual-e5-small', file='model_quantized', pool='mean', query='query: ', verse='passage: '),
    'granite-97m': dict(repo='onnx-community/granite-embedding-97m-multilingual-r2-ONNX', file='model_quantized', pool='cls'),
    # Not quantized: too big for a phone, shows what the quantized one loses
    'granite-97m-full': dict(repo='onnx-community/granite-embedding-97m-multilingual-r2-ONNX', file='model', pool='cls'),
    'gemma-2': dict(repo='onnx-community/embeddinggemma-2-ONNX', file='model_q4', pool='mean',
                    query='task: search result | query: ', verse='title: none | text: '),
    'gemma-2-256': dict(repo='onnx-community/embeddinggemma-2-ONNX', file='model_q4', pool='mean', dim=256,
                        query='task: search result | query: ', verse='title: none | text: '),
    'harrier-270m': dict(repo='onnx-community/harrier-oss-v1-270m-ONNX', file='model_q4', pool='output:sentence_embedding',
                         query='Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery: '),
    'voyage-4-nano': dict(repo='onnx-community/voyage-4-nano-ONNX', file='model_q4', pool='output:pooler_output',
                          query='Represent the query for retrieving supporting documents: '),
    'granite-311m': dict(repo='onnx-community/granite-embedding-311m-multilingual-r2-ONNX', file='model_quantized', pool='cls'),
}


def normalize(vectors):
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-12)


class Embedder:
    def __init__(self, name, threads):
        import onnxruntime as ort
        from huggingface_hub import snapshot_download
        from tokenizers import Tokenizer
        self.config = MODELS[name]
        file = self.config['file']
        folder = Path(snapshot_download(self.config['repo'], allow_patterns=['*.json', f'onnx/{file}.onnx', f'onnx/{file}.onnx_data*']))
        self.tokenizer = Tokenizer.from_file(str(folder / 'tokenizer.json'))
        self.tokenizer.enable_truncation(MAX_TOKENS)
        self.tokenizer.no_padding()
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        self.session = ort.InferenceSession(str(folder / 'onnx' / f'{file}.onnx'), options, providers=['CPUExecutionProvider'])
        self.inputs = {i.name for i in self.session.get_inputs()}
        # A model that also takes pictures and sound gets none
        self.nothing = {i.name: np.zeros((0, i.shape[1]), np.float32) for i in self.session.get_inputs() if i.name.endswith('_features')}
        self.outputs = [o.name for o in self.session.get_outputs()]
        unknown = self.inputs - {'input_ids', 'attention_mask', 'token_type_ids', 'position_ids'} - set(self.nothing)
        if unknown:
            raise SystemExit(f'{name}: inputs this script does not fill: {unknown}')

    def one(self, text):
        # One text at a time, as in the app: in a batch a quantized model's vector shifts with the texts beside it
        ids = np.array([self.tokenizer.encode(text).ids], np.int64)
        feed = {'input_ids': ids, 'attention_mask': np.ones_like(ids), 'token_type_ids': np.zeros_like(ids),
                'position_ids': np.arange(ids.shape[1])[None], **self.nothing}
        pool = self.config['pool']
        wanted = pool[7:] if pool.startswith('output:') else next((n for n in ('last_hidden_state', 'token_embeddings') if n in self.outputs), self.outputs[0])
        result = self.session.run([wanted], {k: v for k, v in feed.items() if k in self.inputs})[0].astype(np.float32)[0]
        if pool == 'cls':
            result = result[0]
        elif pool == 'mean':
            result = result.mean(0)
        return normalize(result)

    def embed(self, texts, label=None):
        vectors, started, told = [], time.time(), time.time()
        for text in texts:
            vectors.append(self.one(text))
            if label and time.time() - told > 20:
                told = time.time()
                print(f'  {label}: {len(vectors)}/{len(texts)}, about {(told - started) / len(vectors) * (len(texts) - len(vectors)) / 60:.1f} min left', flush=True)
        return np.vstack(vectors)

    def queries(self, texts):
        return self.short(self.embed([self.config.get('query', '') + t for t in texts]))

    def short(self, vectors):
        """The first numbers only, for the models that allow it."""
        return normalize(vectors[:, :self.config.get('dim')])


def load_verses(path):
    def walk(node):
        if isinstance(node, dict) and 'translations' in node and 'verse_number' in node:
            yield node
        elif isinstance(node, (dict, list)):
            for child in (node.values() if isinstance(node, dict) else node):
                yield from walk(child)
    verses = sorted(walk(json.loads(Path(path).read_text())), key=lambda v: (v['surah_number'], v['verse_number']))
    if len(verses) != 6236:
        raise SystemExit(f'{len(verses)} verses instead of 6236 in {path}')
    return [(f"{v['surah_number']}:{v['verse_number']}", v['translations']) for v in verses]


# The keyword search and the merging, as in src/utils/topicSearch.ts

def stems(text):
    text = text.replace('İ', 'i').replace('I', 'ı').lower()
    return [w[:5] for w in re.sub(r'[^\w\s]|[\d_]', ' ', text).split() if len(w) > 2]


class Keywords:
    def __init__(self, docs):
        self.postings, self.lengths = defaultdict(list), []
        for row, doc in enumerate(docs):
            words = stems(doc)
            self.lengths.append(len(words))
            for stem, count in Counter(words).items():
                self.postings[stem].append((row, count))
        self.average = sum(self.lengths) / len(docs)

    def ranking(self, query):
        size, scores = len(self.lengths), defaultdict(float)
        for stem in dict.fromkeys(stems(query)):
            found = self.postings.get(stem, [])
            if not found or len(found) > size * 0.05:
                continue
            idf = math.log(1 + (size - len(found) + 0.5) / (len(found) + 0.5))
            for row, count in found:
                scores[row] += idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * self.lengths[row] / self.average))
        return sorted(scores, key=lambda row: -scores[row])[:50]


def merge(*rankings):
    fused = defaultdict(float)
    for ranking in rankings:
        for place, row in enumerate(ranking):
            fused[row] += 1 / (60 + place)
    return sorted(fused, key=lambda row: -fused[row])


def measure(rankings, answers):
    """Per question: a right verse in the first 10, 1/place of the first right one, share of the right ones in the first 10."""
    rows = []
    for ranking, right in zip(rankings, answers):
        places = [place for place, row in enumerate(ranking) if row in right]
        rows.append((bool(places and places[0] < 10), 1 / (places[0] + 1) if places else 0, sum(p < 10 for p in places) / min(10, len(right))))
    return np.array(rows, float)


def verse_vectors(embedder, name, verses, meals, work):
    """The average of a verse's translations, NOT normalized again: that lost much in September."""
    config = embedder.config
    total, counts = None, np.zeros(len(verses))
    for number, meal in enumerate(meals, 1):
        rows = [i for i, (_, texts) in enumerate(verses) if texts.get(meal)]
        texts = [config.get('verse', '') + re.sub(r'\s+', ' ', verses[i][1][meal]).strip() for i in rows]
        key = hashlib.sha1(json.dumps([config['repo'], config['file'], config['pool'], texts]).encode()).hexdigest()[:16]
        cached = work / f'{key}.npy'
        if cached.exists():
            vectors = np.load(cached)
        else:
            vectors = embedder.embed(texts, label=f'{name} {number}/{len(meals)}')
            temporary = work / f'{key}.part.npy'
            np.save(temporary, vectors)
            temporary.rename(cached)
        vectors = embedder.short(vectors)
        if total is None:
            total = np.zeros((len(verses), vectors.shape[1]), np.float32)
        total[rows] += vectors
        counts[rows] += 1
    return total / np.maximum(counts, 1)[:, None]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--verses', required=True)
    parser.add_argument('--models', default='bm25', help=f"from: bm25, {', '.join(MODELS)}")
    parser.add_argument('--meals', choices=['4', 'all'], default='4')
    parser.add_argument('--threads', type=int, default=5)
    parser.add_argument('--show', type=int, default=0)
    parser.add_argument('--estimate', action='store_true')
    parser.add_argument('--work', default=str(Path.home() / '.cache' / 'topic-models'))
    args = parser.parse_args()
    names = [n for n in args.models.split(',') if n]
    for name in names:
        if name != 'bm25' and name not in MODELS:
            parser.error(f'unknown model: {name}')
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)

    verses = load_verses(args.verses)
    row_of = {ref: row for row, (ref, _) in enumerate(verses)}
    questions = json.loads((HERE / 'questions.json').read_text())
    answers = [{row_of[ref] for ref in q['verses']} for q in questions]
    texts = [q['query'] for q in questions]
    keywords = Keywords([' '.join(t[m] for m in KEYWORD_MEALS if t.get(m)) for _, t in verses])
    by_keyword = [keywords.ranking(t) for t in texts]
    meals = KEYWORD_MEALS if args.meals == '4' else sorted({m for _, t in verses for m in t})
    sample = [verses[i][1][KEYWORD_MEALS[0]] for i in range(0, len(verses), 197) if verses[i][1].get(KEYWORD_MEALS[0])]

    results = {'bm25 alone': (by_keyword, None)}
    for name in names:
        if name == 'bm25':
            continue
        print(name, flush=True)
        embedder = Embedder(name, args.threads)
        if args.estimate:
            started = time.time()
            embedder.embed([embedder.config.get('verse', '') + t for t in sample])
            print(f'  {(time.time() - started) / len(sample) * len(verses) * len(meals) / 60:.0f} min for {len(meals)} translations')
            continue
        vectors = verse_vectors(embedder, name, verses, meals, work)
        started = time.time()
        asked = embedder.queries(texts)
        print(f'  {(time.time() - started) / len(texts) * 1000:.0f} ms a question')
        scores = asked @ vectors.T
        by_meaning = [list(np.argsort(-line)[:50]) for line in scores]
        right = np.array([max(line[list(a)]) for line, a in zip(scores, answers)])
        print(f'  best score {scores.max(1).mean():.3f}, best right verse {right.mean():.3f}, middle verse {np.median(scores):.3f}')
        results[name] = (by_meaning, [merge(a, b) for a, b in zip(by_meaning, by_keyword)])
    if args.estimate:
        return

    sets = {'all': range(len(questions)), **{s: [i for i, q in enumerate(questions) if q['set'] == s] for s in dict.fromkeys(q['set'] for q in questions)}}
    print('\nhit@10 / MRR / recall@10')
    lines = {}
    for name, (alone, merged) in results.items():
        lines[name] = measure(alone, answers)
        if merged:
            lines[f'{name} + bm25'] = measure(merged, answers)
    for label, line in lines.items():
        print(f'{label:24}' + '   '.join(f'{s} ({len(rows)}): ' + ' / '.join(f'{x:.3f}' for x in line[list(rows)].mean(0)) for s, rows in sets.items()))
    base = lines.get('e5-small + bm25')
    if base is not None:
        # The same questions drawn again and again: a difference whose range crosses 0 says nothing
        draws = np.random.default_rng(1).integers(0, len(questions), (5000, len(questions)))
        print('\nMRR and recall@10 against e5-small + bm25, 95% range')
        for label, line in lines.items():
            if label.endswith('+ bm25') and label != 'e5-small + bm25':
                spread = (line - base)[draws].mean(1)
                low, high = np.percentile(spread, [2.5, 97.5], axis=0)
                print(f'{label:24}' + '   '.join(f'{(line - base).mean(0)[k]:+.3f} ({low[k]:+.3f} … {high[k]:+.3f})' for k in (1, 2)))
    if args.show:
        for i, question in enumerate(questions):
            print(f"\n# {question['query']}")
            for name, (alone, merged) in results.items():
                print(f'  {name}')
                for row in (merged or alone)[i][:args.show]:
                    text = re.sub(r'\s+', ' ', verses[row][1].get(KEYWORD_MEALS[0]) or '')
                    print(f"    {'+' if row in answers[i] else ' '} {verses[row][0]:8}{text[:110]}")


if __name__ == '__main__':
    main()
