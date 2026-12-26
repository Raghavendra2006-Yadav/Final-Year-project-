# TrendLens

**Predicting Emerging Trends and Event Popularity in Social Networks Using a Graph Neural Network**

[**Open the public dashboard**](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site) · [Live app guide](live/README.md) · [Viva walkthrough](docs/DEMO.md)

[**Download the model inputs**](training/) · [File manifest and SHA-256 checksums](training/manifest.json) · [Verify and refit offline](training/verify.py)

## Creator feed

Open [Discover](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#creator) to search recent videos, compare category totals and open a forecast. Select **Personalize feed** to choose multiple interests. The dashboard covers **39 YouTube channels, 15 categories and 45 subtopics**. Try Food and Travel, narrow Food to Recipes, then choose a minimum breakout score. [Watchlist](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#alerts) shows only matching live uploads from the last 72 hours. Clear interests under Edit interests to return to general rules. The other social feeds remain available in the research views.

## December 2026 results

[**Compare models and replay predictions**](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments) · [**Present the project**](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/viva) · [Methods, limitations and interview guide](docs/DECEMBER.md)

The 61-input XGBoost model classified **1,789 of 2,167 videos correctly (82.56%)** across 11 markets on 20–25 December. The old model scored 65.21% on those same videos. The exploratory context model reached **94.25% on 56.99% of videos** when allowed to skip uncertain cases. The 90% overall target remains open. The new feed model runs in parallel with existing alerts.

The temporal GNN led direction prediction across five seeds on the December graph. Random Forest estimated view gains more accurately. A separate study of 4,321 Show HN launches measured how well two hours of replies predict discussion over the following 22 hours.

## Earlier benchmarks

The **temporal GNN** predicts topic direction and engagement from the same graph history. You can now replay the trained weights for Reddit, Wikipedia and YouTube. On the 2021 daily YouTube graph, the TGNN had the best macro F1 (0.6674) and Random Forest had the lowest engagement error. The categories are proxies for events.

A **separate XGBoost model** estimates whether an individual video will gain 50% in views within a day. The 2021 candidate uses 78,258 training videos and 191,598 daily examples from two chart archives. On the same 5,046 unseen videos from June and July 2021, it improved accuracy from 58.11% to **81.91%**. The majority baseline was 77.15%. Breakout recall fell from 75.46% to 35.91%. Both versions run in a live comparison while the earlier version continues to power alerts. The 90% target remains open.

[**Compare the models**](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#experiments) · [**Synopsis vs implementation, results and viva answers**](docs/SYNOPSIS_AUDIT.md)

## Public dashboard

TrendLens checks public feeds from 39 selected YouTube channels, Mastodon, Bluesky and Hacker News. The dashboard refreshes every five minutes while visible. The public deployment also has an hourly collection schedule. Open [prediction history](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#history) for next-day outcomes or [model monitoring](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#quality) for historical evaluation.

The original 14-input XGBoost release uses **45,011 distinct training videos** from 375,942 chart records in ten markets. On the same 2,028 historical India and US examples, accuracy rose from 73.32% to 74.06% and ROC-AUC from 0.776 to 0.806. An all-new-channel simulation scored 72.58%. Only future settled forecasts can measure current accuracy. See [datasets, training and all 15 capabilities](live/README.md) and the [optional backend](ops/README.md).

The [graph model](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site/#research) shows a separate historical Reddit experiment, a clickable community network, held-out forecast replay and the effect of removing each graph relation.

## Python research dashboard

The B.Tech research project uses a temporal graph neural network. Given up to eight consecutive graph snapshots by default, one PyTorch encoder predicts each tracked topic's direction and estimates each event's engagement in the next six hours. The Streamlit interface opens with measured results, so you can demonstrate it without downloading the original dataset or running training first.

[Open the notebook in Google Colab](https://colab.research.google.com/github/Raghavendra2006-Yadav/Final-Year-project-/blob/main/TrendLens.ipynb) · [Demo notes in Hinglish](docs/DEMO.md) · [Research design](docs/METHODS.md)

## Start the local research app

**On Windows** install 64-bit Python 3.12, extract the project and double-click **Start-Windows.cmd**. It creates a project-local environment, installs the full dependencies on first use and starts Streamlit on the local machine. The first install requires internet access. Close the terminal to stop the server.

For a manual setup on Windows, use a terminal in the project directory.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m streamlit run app.py
```

On Linux or macOS, use Python 3.11 or 3.12.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run app.py
```

Open [localhost:8501](http://localhost:8501). For a lighter installation with the two built-in views only, install `requirements-dashboard.txt` instead. For CPU-only Linux, installing the CPU build of PyTorch first can reduce the download size.

```bash
python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
```

## What to demonstrate

1. Choose **Reddit**. The overview separates recorded comments, one-step test estimates and the next unobserved forecast. Filter topic signals or export forecasts.
2. In **Interaction graph**, select a topic to see shared authors and event membership. Links summarize the last eight windows.
3. In **Model comparison**, compare five methods, examine class errors and inspect learning curves. **Forecast replay** compares each held-out estimate with the outcome and flags missed trends. **Data audit** shows the chronological split and cleaning counts.
4. Choose **Campus demo** for a clearly labelled simulation with named events and overlapping hashtags. To try a new run, use **Import CSV** and the small example file.

The Reddit analysis covers a historical sample. A topic represents an anonymized community. An event stream is the discussion activity of that community, and each comment contributes one unit of engagement. The data cannot identify a named real-world event or measure its likes. Custom CSVs support explicit event groups spanning multiple topics. See the [data contract](docs/DATA.md), [research design](docs/METHODS.md) and [Hinglish demo guide](docs/DEMO.md).

## Measured Reddit results

The source contains **672,447** interactions. The 48 most active communities during the first 48 hours accounted for **422,774** interactions over the full period. The final 18 intervals yield 864 topic decisions and 864 event forecasts. Lower MAE and RMSE are better. Other columns reward higher values.

| Method | Macro F1 | MAE in comments | RMSE | Mean Spearman |
| --- | ---: | ---: | ---: | ---: |
| Moving average | 0.5473 | 20.16 | 42.62 | 0.8455 |
| Random Forest | 0.6672 | 14.00 | 29.94 | **0.8980** |
| Static GNN | 0.5778 | 18.77 | 36.49 | 0.8068 |
| GRU only | **0.6920** | 13.55 | **26.00** | 0.8907 |
| Temporal GNN | 0.6775 | **13.48** | 26.04 | 0.8760 |

The temporal graph model had the smallest mean absolute error in this run. Removing message passing improved macro F1. The gap in MAE between the two recurrent models was only about 0.07 comments. This one split and seed do not establish a general advantage for graph learning. The original paper's task and metrics differ from this experiment.

### Does the result hold up across seeds?

We repeated training with seeds 7, 17, 42, 73 and 101 on the same chronological holdout. The GRU achieved better average macro F1 and MAE than the temporal graph model. Random Forest achieved the best average ranking. The table reports mean ± sample standard deviation across seeds. These measures describe training variability on one dataset. They do not measure uncertainty on new social networks.

| Method | Macro F1 | MAE | RMSE | Spearman |
| --- | ---: | ---: | ---: | ---: |
| Moving average | 0.547 ± 0.000 | 20.16 ± 0.00 | 42.62 ± 0.00 | 0.846 ± 0.000 |
| Random Forest | 0.670 ± 0.006 | 13.89 ± 0.10 | 29.79 ± 0.30 | 0.898 ± 0.001 |
| Static GNN | 0.583 ± 0.009 | 18.81 ± 0.99 | 36.25 ± 2.65 | 0.809 ± 0.004 |
| GRU only | 0.691 ± 0.005 | 13.20 ± 0.37 | 26.02 ± 0.99 | 0.890 ± 0.005 |
| Temporal GNN | 0.672 ± 0.009 | 13.72 ± 0.45 | 26.38 ± 1.32 | 0.881 ± 0.005 |

[All 25 measurements](results/seeds.csv) are available. Run `python -m trendlens.robustness` to repeat the study.

## Run experiments

The commands below assume an activated environment. On Windows you can use `.venv\Scripts\python.exe` in place of `python`.

```bash
# Replay the bundled trained model with the aggregate Reddit graph
python -m trendlens benchmark --checkpoint results/reddit.pt

# Retrain all five methods offline from that graph
python -m trendlens benchmark

# Rebuild the graph from Stanford's original CSV (2.37 GB download)
python -m trendlens reddit

# Regenerate the synthetic campus network or train on a user-supplied CSV
python -m trendlens demo
python -m trendlens csv --input examples/campus.csv --out runs/example

# Apply a saved model to compatible observations without retraining
python -m trendlens csv --input examples/campus.csv --checkpoint runs/example/model.pt --out runs/replay

# Verify the installation
python -m pip install -r requirements-dev.txt
python -m pytest -q
python -m ruff check .
```

The `benchmark` command uses the bundled aggregate graph. It requires no data download. To experiment with a different time interval, rebuild from observations. For example, use `python -m trendlens reddit --hours 12 --limit 32 --out runs/reddit12`. Use a separate output directory for each experiment. The dashboard's built-in reports stay fixed, while **Import CSV** runs a separate experiment in the current session.

| File | Purpose |
| --- | --- |
| `live/` | Public web app, feed adapters, BERT inference, YouTube training, graph explanations and tests |
| `trendlens/data.py` | Input adapters, cleaning, reproducible simulation |
| `trendlens/graph.py` | Timestamped edge list, projected graphs and features |
| `trendlens/model.py` | Graph convolution, GRU, two prediction heads and checkpointing |
| `trendlens/evaluate.py` | Chronological split, training-only thresholds, metrics and baselines |
| `trendlens/pipeline.py` | Experiment runner, export and dashboard summaries |
| `results/` | Trained checkpoints, aggregate graph and evaluation summaries |
| `runs/<source>/` | Local outputs, excluded from version control |

A training run produces `summary.json`, `model.pt`, `forecast.json`, `graph.npz` and `backtest.csv.gz`. Raw-input runs also produce `observations.csv.gz` and `edges.csv.gz` unless you pass `--skip-tables`. Inference writes `inference.json`. Only load checkpoints you trust.

## Sources and scope

- S. Kumar, X. Zhang and J. Leskovec (KDD 2019), [Predicting Dynamic Embedding Trajectory in Temporal Interaction Networks](https://snap.stanford.edu/jodie/). Source of the anonymized Reddit interaction benchmark.
- R. Jin, X. Liu and T. Murata (2024), [Predicting popularity trend in social media networks with multi-layer temporal graph neural networks](https://doi.org/10.1007/s40747-024-01402-6). Motivation for multi-relation snapshots and the Reddit evaluation.
- The [methods note](docs/METHODS.md) explains further sources, design choices and limits. Private research papers, account credentials and raw Reddit records stay out of the repository. A small public feed snapshot contains video titles, public topic names and aggregate statistics for use during outages.

Use authorized data. Review the source provider's terms and your institution's rules before further distribution. The checked-in results are research estimates for historical intervals.
