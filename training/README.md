# TrendLens training data

These files contain the numerical inputs for the project’s models. You can reproduce the main forecast results offline. The same videos appear across several experiments, so adding up the row counts would count examples more than once. The historical sentiment release has a missing deduplication mask, described below.

## Start here

From the repository root, install NumPy and run `python training/verify.py` to check [file hashes, shapes and split sizes](manifest.json). For the tabular and text refits, use a fresh Python 3.12 environment and run the following commands.

```bash
python -m pip install numpy==2.3.5 pandas==2.2.3 scipy==1.17.0 scikit-learn==1.8.0 xgboost-cpu==3.0.4 pyarrow==25.0.1 requests
python training/verify.py --refit
```

The checks compare the baseline coefficients, the released global and expanded trees, four December test results and the Show HN error. The text check fits the current candidate. For graph replay with PyTorch, see [the main guide](../README.md) and [methods](../docs/METHODS.md).

```python
import numpy as np
with np.load("training/december.npz", allow_pickle=False) as d:
    X_train, y_train = d["X"][d["train"]], d["y"][d["train"]]
    X_test, y_test = d["X"][d["test"]], d["y"][d["test"]]
    print(X_train.shape, X_test.shape)  # (4768, 61), (2167, 61)
    print(d["columns"].tolist())
```

## Video forecasts and launch activity

For YouTube, `y` is true or 1 for a gain of at least 50% in views on the next chart day. Columns follow the order in `columns`. Use the published boolean masks. Boundary rows with incomplete follow-up, out-of-market rows and repeat observations can be outside both training and testing. Development rows are a subset of training. For validation, use `X_validation` when present, since it freezes history before the validation period.

| File | Training | Evaluation | Use |
| --- | ---: | ---: | --- |
| [baseline.npz](baseline.npz) | 11,658 | 2,028 | Three log-transformed inputs for logistic regression. Fit the scaler on training only. |
| [global.npz](global.npz) | 45,011 | 10,890 | Ten-market, 14-input XGBoost. Filter the test mask to IN and US to reproduce 1,502 correct out of 2,028. The rest are external markets. |
| [expanded.npz](expanded.npz) | 191,598 | 5,046 | 21 inputs from 78,258 training videos. First observations, period and market determine weights. 4,133 correct at a 0.5 threshold. |
| [legacy.npz](legacy.npz) | 92,244 | 2,028 | Earlier rolling-pair comparison. Take the first `rows` rows of expanded X and y, then use these masks and replace `X[test, 11:18]` with `history_test`. |
| [growth.npz](growth.npz) | 191,598 | 5,046 | Optional 2021 recall study. Append `extra` to expanded X. `calibrate` and `tune` are disjoint subsets of validation. Use `extra_validation` in that subset’s original order. |
| [december.npz](december.npz) | 4,768 | 2,167 | December 2026, 11 markets. First 1, 20, 41 or all 61 columns for age, feed, chart or context. The last model matched 1,789 labels. `X_selection`, `y_selection` and `selection_*` reproduce the earlier selection window. |
| [launches.npz](launches.npz) | 3,108 | 1,024 | Show HN. The first two hours produce eight features. Target is the reply count in the next 22 hours. Fit the forest to `log1p(y)`. 189 boundary stories are held out of both sets. |

Hyperparameters, sample weighting and thresholds are in [verify.py](verify.py) and [the release files](../live/models). The [December study](../docs/DECEMBER.md) explains the time windows, selection and limitations. Accuracy on historical charts does not establish live performance.

## Hindi and Hinglish

[Original source features](sentiment_source.npz) cover **44,000** records in the shipped model’s 24,000-column hashed vocabulary. `group` values 0, 1, 2 and 3 correspond to Hindi train, SentiMix train, Hindi test and SentiMix development. Labels 0, 1 and 2 mean neutral, positive and negative. `kept` records the current trainer’s cross-split duplicate check.

[Current training features](sentiment.npz) contain 37,661 training rows, 2,987 Hindi test rows and 2,880 Hinglish development rows. The vocabulary comes from the retained training examples. Both files use unit-valued CSR entries with `indices`, `indptr` and the ordered feature hashes in `columns`. Apply TF-IDF on the training fold. The browser also uses dictionary rules on short text.

**Historical limitation.** The [deployed classifier](../live/models/indic.json) reports 37,872 training rows, 2,983 test and 2,995 development rows. Its original row selection was not preserved. All source examples are represented, but the exact historical split cannot be recovered from the weights. The two matrices use distinct vocabularies. Keep the deployed weights and current candidate results separate. The [trainer](../live/tools/train_indic.py) pins both source revisions and supports an evaluation-only run.

## Temporal graphs

Each graph stores ordered time buckets, features, edges, topic counts and engagement. The graph code creates the target windows and chronological splits. The graphs already present under [results](../results) are included in the integrity checks.

| Input | Time buckets | Type |
| --- | ---: | --- |
| [Campus](campus.npz) | 336 | Synthetic demonstration |
| [Reddit](../results/reddit.npz) | 124 | Aggregate JODIE community activity |
| [Wikipedia](../results/wikipedia.npz) | 56 | Aggregate JODIE editing activity |
| [YouTube](../results/charts.npz) | 83 | Historical category activity |
| [December](../results/december.npz) | 21 | Eleven-market chart activity |

## Source data and rebuild

The numerical pack omits original text, story and video IDs, handles and private device information. Hashed text features retain statistical information. Follow the source terms and avoid attempting to identify individuals. Pretrained language and vision models are used for inference. Their original pretraining corpora are external to TrendLens. Live subscriptions and per-device selections are never training inputs in this pack.

- YouTube chart archives from [DataSnaek](https://www.kaggle.com/datasets/datasnaek/youtube-new) and [Rishav](https://www.kaggle.com/datasets/rsrishav/youtube-trending-video-dataset).
- [Hindi-Sentiment-30K](https://huggingface.co/datasets/satyapal2240/Hindi-Sentiment-30K) and [SentiMix](https://huggingface.co/datasets/RTT1/SentiMix).
- [Show HN via Algolia](https://hn.algolia.com/api), [JODIE](https://snap.stanford.edu/jodie/) and the [campus simulator](../trendlens/data.py).

The following optional rebuild needs Node.js 22+, Python dependencies as above, several gigabytes of temporary space and network access. Run it from the project root. The build reads the original source archives, uses the project’s own feature functions and checks the recorded source fingerprints. Upstream revisions can change or become unavailable. The committed model inputs and offline verification remain usable in that case. Graph construction is documented separately in [methods](../docs/METHODS.md).

```bash
python live/tools/current_data.py data/current --download
mkdir -p data/launches
(cd data/launches && python ../../live/tools/collect_launches.py)
python training/build.py --old data/legacy --recent data/current --indic data/indic \
    --hn data/launches --out runs/rebuilt
```
