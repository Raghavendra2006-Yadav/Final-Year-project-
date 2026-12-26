# TrendLens · synopsis se working project tak

**26 December 2026 update** · [Latest results, training and viva answers](DECEMBER.md) · [Presentation](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/viva) · [Experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments)

[Public demo](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site) · [Model experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments) · [All 15 capabilities](../live/README.md) · [Methods](METHODS.md)

Review date 20 December 2026. Phase II synopsis ke pages 7 aur 9–12 ke against implementation ka review.

## Hame kya banana tha?

Social network par do alag sawalon ka jawab chahiye tha.

1. **Trend direction** — Pichhle interactions dekhkar batao ki agle interval mein kisi topic ki activity badhegi, stable rahegi ya giregi.
2. **Popularity** — Usi history se estimate karo ki agle interval mein event ko kitna engagement milega. Events ki relative ranking bhi compare karo.

Example ke liye, koi chhota topic tezi se badh sakta hai aur phir bhi ek bade stable topic se kam views la sakta hai. Isliye classifier aur regressor ke scores alag rakhe hain. Ek shared temporal graph encoder dono tasks ko input deta hai.

## Humne kya banaya?

| Synopsis mein plan | Working implementation aur evidence | Kahan tak pahunch gaye |
| --- | --- | --- |
| Structured input, timestamps, cleaning | [CSV validator](../trendlens/data.py), [schema](DATA.md), daily chart loaders, missing observations and duplicate checks | Implemented. Raw data ko local rakha hai. |
| User, post, topic aur event relations | [Typed export and snapshots](../trendlens/graph.py) keep links to authors, posts and topics. Shared authors and shared posts connect forecast nodes. | Implemented as projections. The neural layers operate on topic and event nodes. |
| Temporal, engagement, structural, text features | 15 graph inputs, including activity deltas, idle duration, audience overlap and text length. YouTube titles supply tokens. | Partial for text and diffusion. Anonymous sources have no recoverable reply trees. MiniLM powers a separate live similarity view. |
| Shared temporal GNN with two outputs | [PyTorch encoder](../trendlens/model.py), relation-specific messages and a GRU over eight windows. One head returns class probabilities. The other estimates next-window engagement. | Implemented and replayable on three real historical sources. |
| Chronological comparisons | Moving average, Random Forest, static GNN, GRU and temporal GNN share the same graph splits. [Scoring](../trendlens/evaluate.py) reports precision, recall, macro F1, emerging-class average precision, MAE, RMSE and Spearman. | Implemented. Reddit also has [five-seed results](../results/seeds.csv) and relation ablations. The two newer runs use seed 42. |
| Dashboard and exports | [Streamlit](../app.py) supports custom CSV training. The hosted site shows live feeds, recorded predictions, explanations, historical graphs, replay and CSV export. | Implemented as two interfaces. The site does not retrain a GNN when someone visits. |
| Scalability and privacy | Fixed cohorts selected in the initial windows, aggregate snapshots, bounded history and local input handling. | Research scale. Dense graph tensors limit node count. No claim of production-scale throughput. |

**Semester check.** Page 9 placed the proposal and literature review in semester 5. Data preparation, graphs and initial models from semester 6 are running. From semester 7, baseline comparisons, some tuning, uncertainty across seeds on Reddit and dashboard work are available. Remaining academic work includes reconciling the bibliography with the source papers, an independent event-labelled evaluation, final write-up and presentation. The target of 90% is an additional goal for the video classifier.

## Kaunsa data kis model mein gaya?

| Source | Data used | Prediction |
| --- | --- | --- |
| [Stanford JODIE Reddit](https://snap.stanford.edu/jodie/) | 672,447 interactions, of which 422,774 belong to the 48 selected communities | Six-hour direction and comment totals |
| [Stanford JODIE Wikipedia](https://snap.stanford.edu/jodie/) | First seven days, 31,705 edit records from 2,891 editors. The fixed 24-page cohort covers 2,659 edits. State labels and embeddings are ignored. | Three-hour page activity and edit counts |
| [DataSnaek](https://www.kaggle.com/datasets/datasnaek/youtube-new) | 375,942 daily chart rows from India, US, UK, Canada, Germany, France, Russia, Japan, Korea and Mexico | Next-day growth on a video |
| [Rishav’s YouTube trending archive](https://www.kaggle.com/datasets/rsrishav/youtube-trending-video-dataset) | India and US, 139,012 chart rows before 1 August 2021. Records from this source support two separate experiments. | Video growth, plus a separate daily graph of title topics and categories |
| Live feeds | Selected YouTube feeds, Mastodon, Bluesky and Hacker News | Current observations and forecasts. A future view count must arrive before the video receives a label. |

The synopsis listed SMTPD as a candidate. It is absent from these training runs. Campus data are simulated. The sentiment, language, briefing and image components are independent of the growth labels.

## TGNN results

| Dataset and test | Three-class accuracy | Macro F1 | MAE | Best comparison to discuss |
| --- | ---: | ---: | ---: | --- |
| Reddit · 18 windows × 48 topics | 67.82% | 0.6775 | 13.48 comments | GRU achieved 0.6920 macro F1. Across five seeds it also had the lowest average MAE. |
| Wikipedia · 8 windows × 24 pages | 89.58% | 0.6461 | 0.4103 edits | GRU scored 0.6653 macro F1. TGNN had the lowest MAE. Sparse activity makes accuracy look stronger than class balance warrants. |
| YouTube · 12 windows × 24 topics | 68.06% | 0.6674 | 2,966.29 thousand views | TGNN led macro F1. Random Forest had the lowest MAE at 2,700.12 thousand views. |

YouTube graph ke liye March 1 se May 23, 2021 ka uninterrupted chart period mila. Har video ka pehla valid daily view gain ek baar count hua. Isse 6,407 observations mili, jinmein 6,403 fixed cohort mein cover hui. Title se Latin tokens aur event ki jagah 14 categories use hui. Pehle din ka view gain nikalne ke liye previous chart chahiye, isliye graph mein 83 days hain. Categories aur anonymous discussion streams proxy hain. Unhe kisi named concert, match ya election ke verified attendance data ke barabar mat batao.

**How to read the results.** Macro F1 har class ko equal importance deta hai. MAE ki unit source ke saath badalti hai. Wikipedia ke 89.58% ko YouTube growth ki accuracy bolna galat hoga.

## Did the YouTube classifier reach 90%?

**No.** The later model achieved 81.91% accuracy. A video qualifies as a breakout if its next observed chart-day count grows at least 50%. The threshold for predicting that event stays at 0.50. Each test counts the first eligible pair for a previously unseen video. Both models see exactly the same test IDs within each row.

| Test | Frozen 14-input model | Expanded 21-input method | Always pick the majority |
| --- | ---: | ---: | ---: |
| India + US, May–June 2018, previously examined | 1,502 / 2,028 · 74.06% | 1,522 / 2,028 · 75.05% | 52.27% |
| India + US, June–July 2021 | 2,932 / 5,046 · 58.11% | 4,133 / 5,046 · 81.91% | 77.15% |
| India only, June–July 2021 | 1,399 / 2,952 · 47.39% | 2,432 / 2,952 · 82.38% | 74.93% |
| US only, June–July 2021 | 1,533 / 2,094 · 73.21% | 1,701 / 2,094 · 81.23% | 80.28% |

The 2018 comparison refits the expanded method with 92,244 daily pairs from the original 45,011 training videos. The 2021 comparison uses 514,954 source rows, with 191,598 weighted training pairs from 78,258 distinct videos. The newer fit can use past 2018 outcomes because they precede the 2021 split. The results from different periods should never be subtracted to claim a single improvement.

**How the later fit was selected.** Only earlier labels enter historical channel summaries. A label becomes available after its target day. The 4,127 validation videos in April and May 2021 selected among 12 training configurations. The final fit used 130 depth-three trees. Repeated windows on the same video received 0.08 of the first window’s weight. It uses earlier channel activity, relative age, relative views, relative engagement, title features and publication time. No overlap of training and test IDs is allowed. Records with decreasing views or gaps between chart days are excluded. A chart date is approximated by noon UTC. Outcomes must be observed before 1 August. The historical test uses all eligible examples even if live guardrails would abstain.

| On 5,046 later videos | Previous | Expanded |
| --- | ---: | ---: |
| Precision among breakout calls | 32.21% | 70.41% |
| Recall among actual breakouts | 75.46% | 35.91% |
| Positive-class F1 | 0.4515 | 0.4756 |
| ROC-AUC | 0.7327 | 0.8277 |
| Brier score, lower is better | 0.2458 | 0.1313 |

**Where it fails.** The expanded fit caught 414 of 1,153 actual breakouts, missed 739, raised 174 false alerts and correctly rejected 3,719. Exceeding 90% on this test would require at least 4,542 correct decisions, another 409. US breakout recall is only 14.04%. A user looking for early alerts might prefer the previous model’s recall. The all-unseen-channel simulation scored 80.44%. Chart selection, title vocabulary, missing channels and approximate public rating counts all limit transfer to current feeds.

**Deployment decision.** Both models score eligible live videos. The 14-input version stays in charge of alerts while the new one is judged on matched live observations. The archive compares matching capture times, IDs, starting views, goals and later view counts. A delayed measurement beyond 75 minutes after the deadline remains unknown. A missing observation never becomes a negative example. Existing records are preserved. Live accuracy requires settled pairs.

**Feature status.** The public Worker serves the dashboard, browser tools, hourly archive, monitor, watchlist and paired trial. Browser alerts need permission and a running visible tab. Manual email and Telegram sharing open drafts. The optional backend has a separate delivery configuration. Live outbound delivery was not enabled. PostgreSQL, Kafka, Spark and model tracking have local workflows. The public site does not run a dedicated cluster. Docker and Kubernetes definitions still need a runtime deployment check.
## How to verify the work

From the repository root, install the existing research requirements and the optional training packages in a Python 3.12 environment. The following replays use only aggregate arrays and bundled weights.

```bash
python -m pip install -r requirements.txt
python -m pip install xgboost-cpu==3.0.4 pytest
python -m trendlens benchmark --checkpoint results/reddit.pt
python -m trendlens.extension --replay charts
python -m trendlens.extension --replay wikipedia
python -m pytest -q tests live/tests/test_expanded.py
cd live
npm test
npm run dev
```

For a new training run, return to the repository root. Obtain the two country CSVs from the Rishav archive linked above. Extract and rename them to `data/recent/IN.csv` and `data/recent/US.csv`. Both must include 1 August 2021 or later to demonstrate that the earlier interval is complete. The loader reads the ordered prefix. Compare the normalized hashes and counts in [the release](../live/models/expanded.json) before comparing results. The older archives are downloaded on demand and checked against the [previous release](../live/models/global.json). Download [the Wikipedia interaction file](https://snap.stanford.edu/jodie/wikipedia.csv) into `data/wikipedia.csv`.

```bash
python live/tools/train_expanded.py --cache data/youtube --recent data/recent --until 2021-08-01 --out runs/expanded
python -m trendlens.extension --charts data/recent --wikipedia data/wikipedia.csv --days 7 --until 2021-08-01 --out runs/extension
```

Each graph run writes a compressed aggregate graph, trained weights, a forecast, model scores and per-target backtest data. The replay checks the held-out regression estimates and all published TGNN metrics. The [ops guide](../ops/README.md) describes the additional service tests. The public dashboard needs no local training. The optional browser models require downloads. Set BERT_DIR and CLIP_DIR to local asset directories to include the two weight checks in the Node suite.

## Aage kaun sa kaam sabse valuable hoga?

1. **Get event labels.** Obtain a permitted dataset with event IDs, timestamps, an early observation window and verified later engagement. Use the CSV import. Hold entire future events out. Report the percentage of monitored events with a known outcome.
2. **Improve video evidence.** Store time-stamped view and rating changes before the prediction, then test whether the slope over the previous six hours helps beyond lifetime average speed. Freeze eligibility and thresholds before the next evaluation. Publish recall, calibration and missing outcomes beside accuracy.
3. **Measure transfer.** Train on earlier events, repeat across seeds, then reserve a later channel or market for a final audit. Include the no-graph GRU and Random Forest even when they win. The model choice should follow the metric that matters to the application.

## Viva mein 30-second answer

“TrendLens mein maine ek hi temporal graph se do predictions banayi hain. Pehli batati hai ki topic ki activity kis direction mein jaayegi. Doosri agle interval ka engagement estimate karti hai. Maine sabhi models ko same time split par compare kiya. YouTube graph par trend direction ke liye TGNN ka macro F1 best tha, lekin views ka error Random Forest ka kam tha. Live dashboard par ek alag XGBoost model video growth predict karta hai. Uski forecast lock hoti hai aur agle din actual views milne par check hoti hai.”
