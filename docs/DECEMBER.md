# TrendLens · December research report

[Live experiments](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments) · [Seven-slide viva presentation](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/viva) · [Machine-readable outcomes](../live/models/current.json) · [Validation comparisons](../results/challengers.json)

**26 December 2026.** A temporal graph predicts topic direction and category engagement. A separate XGBoost classifier predicts whether an individual video will gain at least 50% in views by the next chart day. An independent Show HN study predicts the discussion a new project will attract. Each task has its own outcome and evaluation.

## Video growth

The December context model classified **1,789 of 2,167 videos correctly (82.56%)**. It needs 162 additional correct decisions to exceed 90% on this set. In the latest slice, 25 December with outcomes on 26 December, it classified 288 of 366 correctly (78.69%). These are retrospective chart results.

| Same first eligible video pairs | Accuracy | Precision | Recall | F1 | ROC-AUC | Brier |
|---|---:|---:|---:|---:|---:|---:|
| Always breakout | 62.81% | 62.81% | 100% | .772 | .500 | .372 |
| 2018 release | 65.21% | 69.85% | 78.47% | .739 | .665 | .233 |
| 2021 expanded | 60.78% | 77.27% | 53.20% | .630 | .671 | .251 |
| Age only | 71.85% | 76.61% | 79.43% | .780 | .787 | .185 |
| December feed · 20 inputs | 79.19% | 87.23% | 78.32% | .825 | .878 | .138 |
| December chart · 41 inputs | 81.17% | 82.44% | 88.98% | .856 | .900 | .125 |
| December context · 61 inputs | **82.56%** | 86.11% | 86.11% | .861 | .906 | .120 |

Context caught 1,172 breakouts, missed 189, raised 189 false alerts and correctly rejected 617. It scored 77.87% on 1,089 videos from channel IDs absent from training. Its India slice scored 73.08% on 286 videos. Markets are assigned once by first eligible day then market code. The membership of a market slice depends on that convention. Market slices do not estimate national viewing behaviour.

**Selective mode.** We evaluated seven symmetric score bands on validation and chose the widest coverage achieving at least 93% validation accuracy. At scores ≤0.15 or ≥0.85 the context model got **1,164 of 1,235 right (94.25%)** with **56.99% coverage**. There were 932 abstentions. The majority rate on the covered videos was 73.93%. These are score cutoffs, not calibrated certainty. The full-set result remains the headline.

### Data and validation

- [Rishav Sharma's source archive](https://www.kaggle.com/datasets/rsrishav/youtube-trending-video-dataset) resumes on 5 December 2026 after 15 April 2024. [YouTube's 21 July 2025 change](https://developers.google.com/youtube/data/revision_history) shifted the popular chart to Music, Movies and Gaming. We isolate the resumed period and never fill the gap.
- The 22 days through 26 December cover 47,766 entries across IN, US, BR, CA, DE, FR, GB, JP, KR, MX and RU. 47,764 remain after cleaning and deduplication. Each accepted video needs positive views, nondecreasing counts on consecutive dates in one market, and an estimated age of 1–336 hours under the historical noon convention. Disappearance from a chart leaves the outcome unobserved. The sample favours videos that stay on charts.
- New features use an approximate capture time one hour after the most recent upload in that day's charts. Old models keep their noon estimate, deployed channel tables and unadjusted scores. All eligible test rows are scored without live input filters. Differences include the timestamp convention. The feed model uses title, publication time, age, views and engagement. Feed rating counts approximate archival likes. The chart adds same-day market reach, position in the source file, category and comment signals. Context adds delayed channel outcomes and within-day comparisons. Channel names can collide.
- 3,458 development targets precede 16 December. 959 validation forecasts from 16–18 December have outcomes before 20 December. Each variant compares 3 depths, 3 class weights, 4 tree counts and 5 classification cutoffs. We maximize validation accuracy and use Brier score, then F1, then fewer trees as tie breakers. Channel histories use only outcomes strictly before the forecast date, frozen at evaluation boundaries.
- The refit includes 4,768 distinct training videos with outcomes before 20 December. The 268 boundary pairs are excluded. Test decisions span 20–25 December. All 7,203 eligible IDs are unique across the three groups. The 61-input variant was explored after viewing earlier model results on these dates. Its own settings were selected on validation. This is an exploratory comparison on reused dates. A prospective test remains necessary.
- The dashboard replays a deterministic video per date, selected by ID without using its outcome. It computes the score from released trees. The six examples illustrate inference and do not determine the metrics.

## Temporal graph results

The [December checkpoint](../results/december.pt) uses 7,480 distinct first daily view gains. The initial five windows select 24 topics and 11 category nodes. The graph covers 7,479 observations. Shared channels and posts define two relations. A GRU reads five daily embeddings. Training determines the thresholds and feature scales. Validation loss chooses the epoch. The 21 input dates give 11 training, 2 validation and 3 test targets. The last three days yield just 72 topic decisions and 33 category forecasts.

| Model | Mean macro F1 | Mean absolute error in thousands of views |
|---|---:|---:|
| Moving average | .467 | 2,332 |
| Random Forest | .558 | 2,295 |
| Static GNN | .609 | 3,407 |
| GRU | .570 | 3,296 |
| Temporal GNN | .624 | 4,150 |

These are means over seeds 42, 7, 19, 73 and 101 on identical dates. The seed-42 graph achieved 66.67% direction accuracy and .668 macro F1. Use the graph for direction and consider Random Forest for absolute engagement. Seeds quantify initialization variation, while a longer test is needed to quantify calendar effects. Latin title tokens underrepresent some languages. Categories are event proxies.

## Independent launch study

[Show HN via Algolia](https://hn.algolia.com/api) supplied 4,321 launch posts dated 1–24 December and 7,775 indexed comments through 25 December. The first two hours contain 1,807 comments and hours 2–24 contain 4,170. Later comments are excluded. We model reply timing, distinct parents and direct responses. The experiment uses no final score, final comment total or user profile as a predictor. Missing or deleted comments can affect counts.

3,108 launches trained a log-count Random Forest. 189 crossing the time boundary were excluded. In 1,024 test launches from 19–24 December, only 129 had subsequent comments. The forest's MAE was 1.069 versus 1.083 using the early count and 1.139 for the training median. Its top 50 captured 74.10% of 1,166 subsequent comments versus 64.49% for the early count. Early count won on RMSE (6.86 vs 7.61) and rank correlation (.356 vs .252). This evaluates discussion of real submissions separately from the graph.

## Live trial

The site preserves the existing alert model and the 2021 trial. A new parallel feed model uses threshold 0.55. The 41- and 61-input models run in chart replay because live feeds lack chart context and comment counts. A pair requires identical ID, channel, start time, initial views, goal, deadline, actual views and observation time. Follow-ups must arrive between 24 hours and 25 hours 15 minutes. Expired or inconsistent pairs never enter accuracy. A separate recent-speed column uses two observations about six hours apart. It has no effect on scores.

The next prospective study should freeze the models, report settled and missing counts by channel, and compare accuracy, recall, precision and calibration after more outcomes arrive. Hourly snapshots alone cannot reconstruct an unobserved outcome.

## Reproduce

Use Python 3.12 and Node 24 from the repository root. This run used CPU PyTorch 2.8.0, pandas 2.2.3, NumPy 2.3.5, scikit-learn 1.8.0 and XGBoost 3.0.4. The optional ops suite uses its own environment. The replay allows 0.0051 rounding error and two parts per million for CPU variation after the inverse log transform. The metric checks remain separate.

```bash
python -m pip install -r requirements-current.txt
python -m pytest -q tests live/tests
python -m trendlens.extension --replay december
npm --prefix live test
npm --prefix live run dev
```

For full training, reserve several GB for the source files. If automatic loading is unavailable, save each country CSV under data/current with its two-letter name, such as IN.csv. Run in a fresh directory for each snapshot. Compare normalized country hashes in the [release](../live/models/current.json). The checkpoint replay above needs no data download.

```bash
python live/tools/current_data.py data/current --download
python live/tools/train_current.py data/current/window.parquet --out runs/current
python live/tools/challenge.py data/current/window.parquet --out runs/current/challengers.json
python live/tools/export_current.py data/current/window.parquet runs/current
python -m trendlens.december data/current/window.parquet
mkdir -p data/launches
(cd data/launches && python ../../live/tools/collect_launches.py)
python live/tools/evaluate_launches.py data/launches
```

The Kaggle and Algolia archives can change. Keep raw charts and story identifiers local. Review the release before replacing files. The older [recall and calibration lab](../live/tools/recall_lab.py) is also included. The [paired audit](../live/tools/audit_paired.py) covers the 2018 and 2021 versions.

## Viva and interview

**30-second introduction.** “Maine TrendLens mein ek temporal graph se topic direction aur engagement dono predict kiye. Individual videos ke liye alag XGBoost model banaya. Usko 11 markets ke December data par train karke baad ki dates par test kiya. Full accuracy 82.56% thi. Jab model uncertain cases skip karta hai, 57% videos par accuracy 94.25% hoti hai. Live dashboard par hum har forecast lock karte hain aur agle din uska outcome check karte hain.”

**Why use a graph?** The same creator or video links several topics. Comparing the temporal GNN with GRU and static GNN separates some of the effects of neighbour messages and memory. The graph helped direction on this sample but the forest predicted view counts more accurately.

**What would you improve?** Collect more days, measure the timing of uploads more precisely and test the value of recent growth on an untouched period. Evaluate whether high-volume channels lose more follow-ups before promoting a replacement.

**Reproducible sources.** [Temporal Graph Networks](https://arxiv.org/abs/2006.10637), [Inductive Representation Learning on Temporal Graphs](https://arxiv.org/abs/2002.07962) and [Longa et al.'s temporal graph survey](https://arxiv.org/abs/2302.01018) provide background on time-aware graph learning. This project implements its own snapshot encoder. [XGBoost](https://arxiv.org/abs/1603.02754) describes the boosted tree method used for video growth. See [methods](METHODS.md) for earlier experiments.
