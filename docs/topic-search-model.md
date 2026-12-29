# Topic search: finding a better embedding model

To be run on the home PC; this machine is too slow. Nothing below has been downloaded or measured yet, except the
September 2026 results.

## Now

- `Xenova/multilingual-e5-small` q8 (118 MB, 136 MB with the other files), 384 dimensions, `query: ` / `passage: ` prefixes, mean pooling.
- One int8 vector per verse in `public/embeddings/topics-e5-small.bin`: the average of 50 translations, NOT normalized
  again after averaging (doing so dropped hit@10 from 0.85 to 0.67).
- Merged with a BM25 keyword score over 4 translations (`src/utils/topicSearch.ts`). Its score limits
  (0.83 / 0.85 / 0.03) are fitted to e5 and must be measured again for another model.
- Known gaps: words the translations don't use ("alkol", "intihar", "dedikodu", "çok eşlilik").

## Measured in September 2026 (34 questions, Diyanet translation only, hit@10 / MRR)

| Model | Embedding only | With BM25 |
|---|---|---|
| multilingual-e5-small | 0.88 / 0.675 | 0.91 / 0.679 |
| multilingual-e5-base | 0.73 / 0.523 | 0.91 / 0.644 |
| EmbeddingGemma 300M (first version) | 0.76 / 0.606 | 0.91 / 0.640 |
| Qwen3-Embedding-0.6B | 0.55 / 0.415 | 0.79 / 0.613 |
| BM25 alone | | 0.73 / 0.589 |

e5-small with 50 translations and BM25 (what is live): 0.97 / 0.757. MiniLM was clearly worse.

## To try, in this order

All have ONNX files; sizes are of the model file, the tokenizer comes on top.

| Model | Size | License | Notes |
|---|---|---|---|
| `onnx-community/granite-embedding-97m-multilingual-r2-ONNX` | q8 98 MB (+25) | Apache 2.0 | 384 dimensions like now. Its card claims 59.6 against e5-small's 50.9 on multilingual retrieval |
| `onnx-community/embeddinggemma-2-ONNX` | q4 174 MB, q4f16 157 MB (+32) | Apache 2.0 | text model only (`onnx/model_q4*`); 768 dimensions, can be cut to 256 |
| `onnx-community/harrier-oss-v1-270m-ONNX` | q4 205 MB (+20) | MIT | last-token pooling, `Instruct: ...\nQuery: ` on queries |
| `onnx-community/voyage-4-nano-ONNX` | q4 243 MB (+9) | Apache 2.0 | query prefix `Represent the query for retrieving supporting documents: ` |
| `onnx-community/granite-embedding-311m-multilingual-r2-ONNX` | q8 313 MB (+33) | Apache 2.0 | only if the 97M one is promising |

## How

1. Take prefixes and pooling from each model's own card. Check that a text gives the same vector alone and in a batch
   (Qwen's first result was wrong because of padding).
2. Embed the 6236 verses with the 4 keyword translations, average without normalizing again, compare with e5-small done
   the same way, with and without BM25. Then the best one or two with all 50 translations.
3. 34 questions can't tell ±0.03 apart: add 40-60 everyday ones first ("moralim bozuk", "kul hakkı", "komşuluk",
   "namazı kılmayanlar"), and judge the top 10s by eye, as the lists of right verses are incomplete.
4. Pick by quality first, then download size and query time on a phone.

If one wins: new vectors under a new file name (old app versions keep reading `topics-e5-small`), `services/topicSearch.ts`,
`public/workers/embedding-worker.js`, the score limits, and the native embedder. `E5Embedder.kt` and its iOS twin contain
e5's own tokenizer and mean pooling, so another model needs native work and a new AAB/iOS build; the web can switch first.

If none wins clearly, the model isn't the limit: have a large language model write topic tags per verse offline and
add them to the keyword index. That needs no download and closes the "alkol" kind of gap. Done, see "Topic tags".

## Running it

`scripts/topic-models/compare.py` does steps 1-3 (its head says how); `questions.json` beside it holds the questions below
and 50 everyday ones. The keyword search alone, 29 December 2026: hit@10 0.66, MRR 0.50, recall@10 0.28 over all 83.

Models with 4 translations and the keyword search (hit@10 / MRR / recall@10, 83 questions): e5-small 0.73 / 0.58 / 0.30,
Granite 97M 0.69 / 0.49 / 0.25, EmbeddingGemma 2 0.78 / 0.51 / 0.31, Harrier 270M 0.76 / 0.60 / 0.34. None closed the gap.

## Topic tags (30 December 2026)

`src/data/topicTags.json` holds about 20,000 tags, written per verse by a language model that did not see the questions;
the rules are in `scripts/topic-models/tag-rules.md`. With the live vectors and the app's own ranking: 0.78 / 0.62 / 0.30
without tags, 0.95 / 0.78 / 0.47 with them. The matching was tuned on these same questions, so expect a little less.

## The 34 questions and their verses

```js
  ['sabır', '2:153 2:155 2:156 3:200 39:10 103:3 8:46 2:45 11:115 16:127 70:5 20:130 31:17 90:17 16:126 42:43'],
  ['yetim hakkı', '4:2 4:6 4:10 6:152 17:34 89:17 93:9 107:1 107:2 2:220 4:127 4:36'],
  ['yetimin malını yemek', '4:2 4:6 4:10 6:152 17:34 89:17'],
  ['faiz', '2:275 2:276 2:278 2:279 3:130 4:161 30:39 2:277'],
  ['tefecilik ve haksız kazanç', '2:275 2:276 2:278 2:279 3:130 4:29 4:161 2:188'],
  ['anne babaya iyi davranmak', '17:23 17:24 31:14 46:15 4:36 29:8 2:83 6:151 31:15 19:14 19:32'],
  ['alkol yasağı', '5:90 5:91 2:219 4:43 16:67'],
  ['ölçü ve tartıda hile yapmamak', '83:1 83:2 83:3 11:84 11:85 6:152 17:35 55:9 7:85 26:181 26:182'],
  ['miras paylaşımı', '4:11 4:12 4:176 4:7 4:8 2:180'],
  ['oruç tutmak', '2:183 2:184 2:185 2:187'],
  ['boşanma', '2:229 2:230 65:1 2:231 2:228 2:232 33:49 2:236 2:237 65:2'],
  ['dedikodu yapmak', '49:12 104:1 49:11 24:19 68:11 33:58'],
  ['domuz eti yasağı', '2:173 5:3 6:145 16:115'],
  ['zekat verilecek kişiler', '9:60 2:177 2:215 2:273'],
  ['insanın topraktan yaratılışı', '23:12 23:13 23:14 32:7 32:8 15:26 38:71 6:2 55:14 22:5 3:59 30:20 35:11 7:12 40:67'],
  ['adil olmak', '4:135 5:8 16:90 4:58 49:9 6:152 5:42 60:8 7:29 57:25'],
  ['intihar', '4:29 2:195 4:30'],
  ['hırsızlık cezası', '5:38 5:39 60:12'],
  ['birden fazla evlilik', '4:3 4:129 4:20 4:25'],
  ['şükretmek', '14:7 2:152 31:12 2:172 16:114 27:40 34:13 2:185 3:144 3:145 7:10 16:78'],
  ['Allah\'a güvenmek', '3:159 65:3 8:2 9:51 14:12 11:123 25:58 3:160 3:173 8:49 39:38 33:3 9:129'],
  ['tövbe', '66:8 4:17 39:53 25:70 3:135 24:31 9:104 4:18 5:39 2:222 42:25 4:110'],
  ['kibir ve büyüklenmek', '31:18 17:37 7:146 40:35 16:23 4:36 2:34 7:13 40:60 16:29 39:60 31:18 57:23'],
  ['cimrilik', '3:180 4:37 47:38 92:8 57:24 9:76 17:29 92:8 64:16 4:128 59:9'],
  ['borç yazılması ve şahit tutulması', '2:282 2:283'],
  ['sözünde durmak, ahde vefa', '5:1 17:34 23:8 16:91 2:177 2:40 13:20 6:152 8:58 9:4 70:32'],
  ['kadınların örtünmesi', '24:31 33:59 24:60 33:53 7:26 24:30'],
  ['Yusuf\'un kuyuya atılması', '12:8 12:9 12:10 12:11 12:12 12:13 12:14 12:15 12:19 12:17 12:18'],
  ['denizin yarılması ve Firavun\'un boğulması', '26:63 26:60 26:61 26:62 26:64 26:65 26:66 20:77 20:78 2:50 10:90 7:138 44:24 10:92 28:40 17:103 43:55'],
  ['Nuh tufanı', '11:40 23:27 11:42 29:14 54:11 7:64 71:1 11:44 11:43 21:76 54:12 54:13 25:37 69:11'],
  ['savaşta esirlere muamele', '47:4 8:67 8:70 8:71 76:8 8:68 33:26'],
  ['gökten yağmur yağması ve yeryüzünün dirilmesi', '2:164 30:48 30:24 7:57 25:48 25:49 45:5 35:9 16:65 22:63 29:63 43:11 50:9 41:39'],
  ['ölümden sonra dirilmek', '36:78 36:79 75:3 75:4 75:40 22:5 17:49 17:50 17:51 50:3 56:47 56:48 23:82 23:83 36:51 36:52'],
```
