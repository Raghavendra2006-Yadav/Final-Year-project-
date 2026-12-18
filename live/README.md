# TrendLens live dashboard

[Open the public site](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site) · [Hinglish viva guide](../docs/DEMO.md) · [Temporal GNN methods](../docs/METHODS.md)

The web app monitors public feeds and runs two browser models. The Graph model tab explores results from the reproducible Python experiment in the parent directory. CSV training and the simulated campus example run in the local Streamlit app.

## Run locally

Use Node.js 22 or later. No npm dependencies or API keys are needed. From the repository root run the following.

```bash
cd live
npm test
npm run dev
```

Open [localhost:5173](http://localhost:5173). Restart the server after source edits. The build reads the parent repository's `results/reddit.json`. Keep the checkout together. Running `npm run build` produces a standalone ES module in `dist/worker.mjs` that exports a Fetch API handler. The published site runs the same module. A GitHub push alone does not republish the site.

## Data sources and timing

| View | Source | Interpretation |
| --- | --- | --- |
| YouTube | Public Atom feeds for [12 selected channels](src/core.mjs) | Up to 15 recent entries per channel with cumulative views, publication times and titles. Coverage depends on each channel. |
| Hashtags | [Mastodon](https://mastodon.social/api/v1/trends/tags?limit=24) | Up to seven daily observations for tags currently trending on this server. The latest UTC day is partial. An account can appear under several tags. |
| Social feeds | [Bluesky trends](https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25) and [Hacker News via Algolia](https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=40) | Public topic counts, story points and comments. The Bluesky endpoint is experimental. |
| Graph model | [JODIE Reddit](https://snap.stanford.edu/jodie/) | Historical six-hour windows for 48 communities. The live feeds do not enter the Reddit model. |

Opening the dashboard, clicking Refresh or leaving it visible for five minutes requests new data. The server caches successful responses for five minutes per running instance. A transient network or server failure gets one retry. Rate limits and explicit retry instructions are respected. Each result includes a capture time. A source may itself report delayed counts.

If a source fails, the app can show cached results or a small [public snapshot](models/fallback.json) collected on 18 December 2026 UTC. The header, row labels and Sources & methods distinguish these states. Scores always use a video's age at capture. The total shown on a partial refresh can include marked saved records. Filters and exports use the same displayed data. Closing the tab stops polling. There is no permanent data collector.

Feed responses are parsed into fixed fields. The server accepts only the named routes and model files. It does not accept an arbitrary URL. Public feed records are cached locally in the browser. Typed sentiment text stays in browser memory until reload unless the visitor exports it. Remote services can see requests for feeds, thumbnails or model files. Public titles are unmoderated and can change.

## What a breakout score measures

The target is a view count at least 1.5 times as high on the next chart day. For example, a video with 20,000 views would need 30,000 views. The site uses a 24-hour horizon as the practical approximation.

[Trending YouTube Video Statistics](https://www.kaggle.com/datasets/datasnaek/youtube-new) supplied the India and US daily charts. Only video ID, chart date, publication timestamp and views are read. Raw downloads stay outside version control. The script records SHA-256 hashes of the ZIP downloads in [breakout.json](models/breakout.json).

1. Begin with 78,301 rows. Remove missing fields, invalid IDs and nonpositive views. Deduplicate by video, market and chart day. Estimate capture at noon UTC because the source lacks exact observation times.
2. Keep same-market consecutive days with nondecreasing counts and an initial age of 1 hour to 14 days. Pick the first eligible pair per unique video across both markets. This yields 13,755 videos.
3. Train on 11,658 videos with both days before 1 May 2018. Test on 2,028 starting on or after that date. Exclude 69 pairs crossing the cutoff. IDs are disjoint.
4. Standardize the log of one plus each feature using training statistics. Fit logistic regression with age in hours, cumulative views and average views per hour. The score is the sigmoid of the intercept plus three signed contributions. These are exact log-odds contributions, with overlapping inputs. They cannot establish causation.

| Evaluation on historical videos | Count | ROC-AUC | Brier score |
| --- | ---: | ---: | ---: |
| Full held-out cohort | 2,028 | 0.776 | 0.196 |
| Within the web app's feature limits | 1,886 | 0.795 | 0.185 |

The web app withholds scores when any input falls outside its training 1st to 99th percentile. Exact bounds are in the model file. The original sample contains videos that stayed on a trending chart for consecutive days. This selection and the age of the dataset limit transfer to today's channel uploads. ROC-AUC measures ranking on the historical set. A high score cannot guarantee that a video will go viral.

## English sentiment

A Web Worker runs the two-layer [M-FAC BERT-tiny SST-2 checkpoint](https://huggingface.co/M-FAC/bert-tiny-finetuned-sst2/tree/41ad6709ec46b414749b37daf49cf5ca1c7dba7c). First use downloads about 17.6 MB of weights plus a vocabulary. Each file is checked against a pinned byte length and SHA-256 digest. The implementation reads known float offsets without running pickle code. The tokenizer approximates uncased WordPiece and caps input at 128 tokens, including special tokens. Inference uses a tanh approximation of GELU.

This is binary English text sentiment. There is no neutral class. Headlines, sarcasm, Hindi and mixed-language input can give misleading scores. A headline's wording gives no direct evidence of how viewers feel about a video.

## Graph analysis and reproduction

The interactive network links the selected community to up to six others by shared authors summed over the final eight intervals. The replay uses 18 held-out windows. For explanations we load the seed-42 checkpoint, zero one relation at a time, then subtract the modified forecast from the full prediction. The resulting effects can interact. No model is retrained during this comparison.

Run these commands from the repository root with the Python environment described in the [main README](../README.md). The YouTube step fetches two public archives if absent. If downloads require a Kaggle login, save the single-file ZIPs containing INvideos.csv and USvideos.csv as `data/youtube/INvideos.csv.kag` and `data/youtube/USvideos.csv.kag`. Model generation was checked using Python 3.12, scikit-learn 1.8.0, pandas 2.2.3 and NumPy 2.3.5.

```bash
python -m pip install -r requirements-dev.txt
python live/tools/train_breakout.py
python live/tools/explain_graph.py
python -m pytest -q
cd live
npm run build
npm test
```

The default Node tests require no network. To include real BERT inference, set the environment variable `BERT_DIR` to a directory containing the pinned `pytorch_model.bin` and `vocab.txt` before running `npm test`. Keep those files outside the repository. For a fresh backup, save each original feed response as `<key>.dat` in a local data directory when retrieved. From this folder run `node tools/snapshot.mjs ../data/feeds`. The tool reads the files' modification times as capture times.
