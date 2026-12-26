# TrendLens live dashboard

**26 December 2026 update** · [Latest results, training and viva answers](../docs/DECEMBER.md) · [Presentation](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/viva) · [Experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments)

[Open the public site](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site) · [Hinglish viva guide](../docs/DEMO.md) · [Temporal GNN methods](../docs/METHODS.md)

The web app monitors public feeds and runs forecasts and on-device models. The Graph model tab explores results from the reproducible Python experiment in the parent directory. CSV training and the simulated campus example run in the local Streamlit app.

[**Download the model inputs**](../training/) · [File manifest and SHA-256 checksums](../training/manifest.json) · [Verify and refit offline](../training/verify.py)

## Creator feed

Open [Discover](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#creator) to search recent videos, compare category totals and open a forecast. Select **Personalize feed** to choose multiple interests. The dashboard covers **39 YouTube channels, 15 categories and 45 subtopics**. Try Food and Travel, narrow Food to Recipes, then choose a minimum breakout score. [Watchlist](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#alerts) shows only matching live uploads from the last 72 hours. Clear interests under Edit interests to return to general rules. The other social feeds remain available in the research views.

### How personalization works

- [Channel list](src/core.mjs) assigns a primary subject to each fixed feed. [Topic logic](src/interests.mjs) combines that prior with whole words and phrases in the title and a short description excerpt. It handles gaming terms before ambiguous food and travel cues. The fallback is the channel's subject. It can miss a subtopic or mislabel a mixed channel. Follow a whole category to include uploads that do not match a subtopic.
- Category selection is inclusive. A subtopic narrows only its parent category. A hidden upload or muted channel is excluded from both the feed and the alerts. More like this boosts a channel locally. Profile and feedback live in this browser. The optional title matcher adds suggestions for review. Refinement uses multilingual MiniLM on up to 24 matches and TinyCLIP on up to 10 supported thumbnails. These large downloads happen on demand. Text stays on the device. The public thumbnail relay receives video IDs. The AI pass can rerank eligible videos but cannot add excluded categories or change a score.
- Topics to watch groups recent live uploads by subtopic and shows the highest available score in each. The 24-hour expected count adds the available XGBoost scores. A breakout means at least 50% more views. The six-hour speed sums measured hourly gains on videos observed twice. Missing observations remain unavailable. This is an experimental estimate for the selected feeds, separate from the historical TGNN evaluation. There is no measured accuracy claim for individual niches.
- Alerts use fresh captures only. Any score accepts recent uploads without a prediction. Positive thresholds require a supported score. General rules pause during personalization. Tab notifications need permission and an open page. Provide explicit consent on each browser for background alerts. Existing matches are skipped on enrollment. Pause stops the subscription. After resuming, enable background delivery again.
- Background delivery uses a same-origin module service worker and the existing hourly pulse. D1 stores an opaque device identifier, restricted subscription endpoint, filters, recent seen IDs and the last digest for up to 90 days since configuration. A push carries no payload. The service worker uses a device secret to retrieve its digest. Opting out removes the row. The sender processes up to 20 due devices per pulse, so delivery can be delayed. Browser support, push service availability and device power settings affect delivery. The supported endpoint list covers FCM, Mozilla and Apple. In-app alerts remain available.
- For a separate deployment apply the ordered migrations, configure the public contact URL in src/push.mjs and set TL_VAPID as a **server secret** containing a private ES256 P-256 JWK. Use a dedicated signing key and keep it stable across releases. No keys are bundled. When the variable is absent the background endpoint is unavailable and in-app matches still run. Keep D1 and the existing authenticated subscription API on the same origin. A public feed request cannot choose a push destination, message or arbitrary feed URL.
- Tests in tests/creator.test.mjs use local SQLite and a simulated push service. They verify the key signature, per-device settings, filtering, deduplication and unsubscribe without contacting any subscriber.

## Run locally

Use Node.js 22.13 or later (Node 24 recommended). No npm dependencies or API keys are needed. From the repository root run the following.

```bash
cd live
npm test
npm run dev
```

Open [localhost:5173](http://localhost:5173). Restart the server after source edits. The build reads the parent repository's `results/reddit.json`. Keep the checkout together. Running `npm run build` produces a standalone ES module in `dist/worker.mjs` that exports a Fetch API handler. The published site runs the same module. A GitHub push alone does not republish the site.

## Data sources and timing

| View | Source | Interpretation |
| --- | --- | --- |
| YouTube | Public Atom feeds for [39 selected channels](src/core.mjs) | Up to 15 recent entries per channel with cumulative views, publication times and titles. Coverage depends on each channel. |
| Hashtags | [Mastodon](https://mastodon.social/api/v1/trends/tags?limit=24) | Up to seven daily observations for tags currently trending on this server. The latest UTC day is partial. An account can appear under several tags. |
| Social feeds | [Bluesky trends](https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25) and [Hacker News via Algolia](https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=40) | Public topic counts, story points and comments. The Bluesky endpoint is experimental. |
| Graph model | [JODIE Reddit](https://snap.stanford.edu/jodie/) | Historical six-hour windows for 48 communities. The live feeds do not enter the Reddit model. |

Opening the dashboard, clicking Refresh or leaving it visible for five minutes requests new data. The server caches successful responses for five minutes per running instance. A transient network or server failure gets one retry. Rate limits and explicit retry instructions are respected. Each result includes a capture time. A source may itself report delayed counts.

If a source fails, the app can show cached results or a small [public snapshot](models/fallback.json) collected on 18 and 26 December 2026 UTC. The header, row labels and Sources & methods distinguish these states. Scores always use a video's age at capture. The total shown on a partial refresh can include marked saved records. Filters and exports use the same displayed data. Closing the tab stops browser polling. The public deployment also has an hourly schedule for the fixed feeds. A schedule can be delayed or miss a run.

Feed responses are parsed into fixed fields. The server accepts only the named routes and model files. It does not accept an arbitrary URL. Public feed records are cached locally in the browser. Typed sentiment text stays in browser memory until reload unless the visitor exports it. Remote services can see requests for feeds, thumbnails or model files. Public titles are unmoderated and can change.

## Experiments and watchlist updates

[Experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments) compares the 14-input XGBoost model with a 21-input candidate. Filter by India or US, inspect the two scores on a fresh video, and open either score for a Tree SHAP breakdown. The live trial joins immutable forecasts on the same ID, capture time, starting views and target. Only equal observed counts settle a pair. Videos already archived before the trial cannot be counted retrospectively. New pairs accumulate as eligible uploads arrive. The monitored model remains the default for historical continuity.

Use the two graph tabs for chronological TGNN experiments on YouTube and Wikipedia. Change the event stream to replay estimated and observed values. The [synopsis audit](../docs/SYNOPSIS_AUDIT.md) lists source data, evaluation boundaries, limitations and checkpoint replay commands.

In [Watchlist](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#alerts), notifications need explicit browser permission. Existing matches are marked known when enabled. Automatic refresh checks the visible tab every five minutes. An email or Telegram link opens a user-controlled draft with the selected public item. It sends no message automatically.

## The 15 capabilities

| # | Capability | Where to see it and its limits |
| --- | --- | --- |
| 1 | Periodic collection | The hosted Worker stores compact hourly samples in D1 for 30 days. Local Node uses SQLite. Optional Python collection writes PostgreSQL. |
| 2 | Prediction vs actual | Prediction history, the public stream and an optional FastAPI service. Each video has one frozen forecast per model version. |
| 3 | Cross-platform detection | Shared words by default. Optional MiniLM sentence embeddings run locally in a worker and compare cosine similarity across platforms. |
| 4 | Next-day growth | XGBoost with 14 inputs, with a 21-input model in a paired trial. The original logistic model remains a benchmark. |
| 5 | Network exploration | Select a linked headline or historical Reddit community. The optional PyTorch Geometric service aggregates live platform and word associations. |
| 6 | Multilingual sentiment | English BERT, plus a three-class Hindi and Hinglish classifier trained on 37,872 examples. Manual language selection handles ambiguous input. |
| 7 | Retraining | Automatic time-validated intercept recalibration on mature labels. The full offline training command can log to MLflow. |
| 8 | Explanations | Exact path-dependent Tree SHAP in log odds on individual scored videos. An intercept adjustment is separate from the tree effects. |
| 9 | Unusual activity review | Bursts and high uses per account relative to Mastodon history. These aggregate signals cannot identify bots or confirm manipulation. |
| 10 | Personal watchlists | Keyword, platform and threshold matching on fresh items, opt-in browser notifications and sharing drafts. The optional server has opt-in SMTP and Telegram delivery. |
| 11 | Briefing | Source links and a downloadable digest. Optional FLAN-T5-small selects verbatim English topic phrases using constrained decoding. |
| 12 | Drift | Browser population stability index on age, views and speed, with at least 20 scored videos. Optional Evidently compares subsequent forecast batches. |
| 13 | Visual topics | TinyCLIP compares prompt scores, colours and sampled frames for a local file or feed thumbnails. Relative scores depend on the prompts. |
| 14 | Event pipeline | Optional PostgreSQL outbox, Kafka and bounded Spark coverage replay. |
| 15 | Deployment | Public Worker with managed D1. [Separate Docker Compose and Kubernetes configurations](../ops/README.md) for service hosting. |

The public site does not run a PostgreSQL, Kafka, Spark or Kubernetes cluster, send outbound messages, or upload user files for inference. Larger language and image models require network downloads on supported devices. If blocked, use the direct source links, keyword matches and text digest. Match and sentiment outputs are research aids.

## Evaluating the YouTube model

The target is at least 50% growth over the next chart day. A 20,000 view video needs at least 30,000 views. The hosted app uses a 24-hour horizon. The first valid measurement at or after the deadline, up to 75 minutes late, settles the forecast. Unknown outcomes are excluded. The public read-only endpoints are [summary](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/api/pulse) and [feed and forecast data](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/api/stream). Requests refresh only allowlisted sources. Forecast retention is 90 days. The stream returns the latest 300 and aggregate counts.

Leading and trailing whitespace is removed from titles before title length, punctuation and character ratios are calculated. Preserve this normalization when comparing runs. Omitting it changed the features of 16 training examples and selected a different model with 1,500 correct predictions. The release check compares the trees, counts and historical metrics.

The [DataSnaek YouTube chart archive](https://www.kaggle.com/datasets/datasnaek/youtube-new) contributes 375,942 daily rows from India, the US, Canada, Germany, France, Great Britain, Japan, South Korea, Mexico and Russia. We require a valid ID, positive views, an age from one hour to two weeks and non-decreasing views on consecutive days in the same market. Dates use noon UTC as a capture approximation. One qualifying pair survives per video. Original IN and US videos take priority over foreign duplicates. Training ends with target days before May 1, 2018. The 45,011 training videos include 11,658 in the original markets. A separate April split of 1,277 examples selects training weight and tree count. The shipped 45 depth-three trees use age, views, speed, upload time, title statistics, rating ratio and earlier channel performance. The live rating count is a proxy for archived likes.

| Historical cohort | Videos | Original accuracy | XGBoost accuracy | Original ROC-AUC | XGBoost ROC-AUC |
| --- | ---: | ---: | ---: | ---: | ---: |
| IN and US | 2,028 | 73.32% | 74.06% | 0.776 | 0.806 |
| India | 1,420 | 68.66% | 69.44% | 0.696 | 0.728 |
| US | 608 | 84.21% | 84.87% | 0.860 | 0.900 |
| Additional eight markets | 8,862 | 63.72% | 69.63% | 0.693 | 0.746 |
| IN and US within supported bounds | 1,886 | 74.13% | 74.76% | 0.795 | 0.824 |

The primary comparison improved from 1,487 to 1,502 correct, with Brier score falling from 0.196 to 0.178. The benchmark was inspected during development. An earlier expanded trial scored 72.53%. Results are exploratory and do not establish a statistically significant improvement or a guarantee for current uploads. With every channel treated as unseen, accuracy is 72.58%. The app withholds scores outside the historical age, view and speed ranges. Only a subset of monitored channels have stored priors. The old charts selected trending videos that persisted for consecutive days, so live eligible videos have a different distribution.

On at least 100 valid recent outcomes the Worker tries fitting a single intercept on the earlier portion, holding back the newest 20% and excluding labels that overlap the validation feature period. It requires both classes, at least 50 usable fitting rows, a Brier improvement above 0.002 and no accuracy loss. It never rewrites old predictions. Full XGBoost tree replacement is manual.

## Hindi and Hinglish sentiment

[Hindi-Sentiment-30K](https://huggingface.co/datasets/satyapal2240/Hindi-Sentiment-30K) contributed 23,883 cleaned training rows and [SentiMix](https://huggingface.co/datasets/RTT1/SentiMix) contributed 13,989. The compact classifier uses hashed word and character features, TF-IDF, logistic regression and a short-text dictionary adjustment. The [release weights and metrics](models/indic.json) report 62.76% accuracy on 2,983 Hindi test examples and 61.17% on 2,995 Hinglish development examples. The development split is not a blind test. Sarcasm, dialect and script switching remain challenging. Check dataset terms before redistribution.

The candidate trainer uses an explicit stricter duplicate check across splits, folding case and removing all but Latin letters and Devanagari characters for the deduplication key. A separate audit of the **same** released weights on these reconstructed splits gave 62.77% on 2,987 Hindi test items and 61.04% on 2,880 Hinglish development items. These sample sets differ from the original release. Use `python live/tools/train_indic.py --evaluate-release` to repeat this audit and omit that option to train a new candidate.

## English sentiment

A Web Worker runs the two-layer [M-FAC BERT-tiny SST-2 checkpoint](https://huggingface.co/M-FAC/bert-tiny-finetuned-sst2/tree/41ad6709ec46b414749b37daf49cf5ca1c7dba7c). First use downloads about 17.6 MB of weights plus a vocabulary. Each file is checked against a pinned byte length and SHA-256 digest. The implementation reads known float offsets without running pickle code. The tokenizer approximates uncased WordPiece and caps input at 128 tokens, including special tokens. Inference uses a tanh approximation of GELU.

This is binary English text sentiment. There is no neutral class. Headlines, sarcasm, Hindi and mixed-language input can give misleading scores. A headline's wording gives no direct evidence of how viewers feel about a video.

## Graph analysis and reproduction

The interactive network links the selected community to up to six others by shared authors summed over the final eight intervals. The replay uses 18 held-out windows. For explanations we load the seed-42 checkpoint, zero one relation at a time, then subtract the modified forecast from the full prediction. The resulting effects can interact. No model is retrained during this comparison.

Run these commands from the repository root with the Python environment described in the [main README](../README.md). The global trainer verifies ten individual Kaggle ZIPs against [the release manifest](models/global.json). If direct downloads fail, save the original single-file archives under `data/youtube/`, for example `INvideos.csv.kag`. The two-market audit only needs IN and US. The training scripts write candidates under `runs/` to keep the released versions intact. Verify candidate metrics and hashes before promotion. Model generation was checked using Python 3.12, scikit-learn 1.8.0, pandas 2.2.3 and NumPy 2.3.5.

```bash
python -m pip install -r requirements-dev.txt
python -m pip install xgboost-cpu==3.0.4 mlflow-skinny==3.4.0
python live/tools/audit_release.py
python live/tools/train_global.py --mlflow --verify-release
python live/tools/train_indic.py
python live/tools/explain_graph.py
python -m pytest -q
cd live
npm run build
npm test
```

The default Node tests require no network. To include real BERT inference, set the environment variable `BERT_DIR` to a directory containing the pinned `pytorch_model.bin` and `vocab.txt` before running `npm test`. Keep those files outside the repository. For a fresh backup, save each original feed response as `<key>.dat` in a local data directory when retrieved. From this folder run `node tools/snapshot.mjs ../data/feeds`. The tool reads the files' modification times as capture times.
