"""Re-fit a portable, ten-market YouTube breakout model and record MLflow metrics.

The release file also serves as the manifest for the original source archives.
Keep the candidate separate until its performance has been checked.
"""

import argparse
import hashlib
import json
import math
import zipfile
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import pandas as pd
from scipy.special import expit
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    roc_auc_score,
)
from train_breakout import CUTOFF, HERE, MARKETS, SOURCE, features, prepare
from xgboost import DMatrix, XGBClassifier

RELEASE = json.loads((HERE / "models/global.json").read_text())
VALID = pd.Timestamp("2018-04-01", tz="UTC")


def raw_market(cache, market):
    name = market + "videos.csv"
    path = cache / (name + ".kag")
    if not path.exists():
        cache.mkdir(exist_ok=True, parents=True)
        for prefix in [
            SOURCE,
            "https://api.kaggle.com/v1/datasets/download/datasnaek/youtube-new/",
        ]:
            try:
                with urlopen(prefix + name, timeout=180) as r:
                    body = r.read(50000000)
                if hashlib.sha256(body).hexdigest() == RELEASE["sourceHashes"][market]:
                    path.write_bytes(body)
                    break
            except OSError:
                continue
    if (
        not path.exists()
        or hashlib.sha256(path.read_bytes()).hexdigest()
        != RELEASE["sourceHashes"][market]
    ):
        raise ValueError("Missing or changed Kaggle archive: " + str(path))
    with zipfile.ZipFile(path) as archive, archive.open(name) as stream:
        data = pd.read_csv(
            stream,
            usecols=[
                "video_id",
                "trending_date",
                "publish_time",
                "views",
                "likes",
                "title",
                "channel_title",
            ],
            encoding_errors="replace",
        )
    if len(data) != RELEASE["byMarket"][market]:
        raise ValueError("Unexpected market size")
    data["market"] = market
    data["day"] = pd.to_datetime(
        data.trending_date, format="%y.%d.%m", utc=True, errors="coerce"
    )
    data["published"] = pd.to_datetime(data.publish_time, utc=True, errors="coerce")
    data["views"] = pd.to_numeric(data.views, errors="coerce")
    data["likes"] = pd.to_numeric(data.likes, errors="coerce").fillna(0)
    data["title"] = data.title.fillna("").str.strip()
    data["channel_title"] = data.channel_title.fillna("").str.lower().str.strip()
    return data


def prior_features(train, rows):
    # A label only becomes visible *after* its target chart day.
    history = defaultdict(lambda: [0, 0, 0.0])

    def stats(k):
        hits, n, s = history[k]
        return [(hits + 2) / (n + 4), n, s / max(n, 1)]

    events = iter(train.sort_values(["target_day", "video_id"]).itertuples())
    event = next(events, None)

    def advance(day):
        nonlocal event
        while event is not None and event.target_day < day:
            x = history[event.channel_title]
            x[0] += int(event.event)
            x[1] += 1
            x[2] += math.log1p(event.views / event.hours)
            event = next(events, None)

    result = {}
    for row in rows.sort_values("day").itertuples():
        advance(row.day)
        prob, count, mean = stats(row.channel_title)
        result[row.video_id] = [
            prob,
            count,
            math.log1p(row.views / row.hours) - mean if count else 0,
        ]
    advance(CUTOFF)
    return result, {k: stats(k) for k in history}


def inputs(rows, prior):
    values = []
    for r in rows.itertuples():
        t = r.title[:240]
        values.append(
            [
                r.hours,
                r.views,
                r.views / r.hours,
                r.published.hour,
                r.published.weekday(),
                len(t),
                sum(c in "?!|#" for c in t),
                sum(ord(c) > 127 for c in t) / max(len(t), 1),
                sum(c in "0123456789" for c in t),
                t.count(" "),
                r.likes / r.views,
                *prior[r.video_id],
            ]
        )
    return np.asarray(values, dtype=np.float32)


def metrics(y, p):
    return dict(
        rocAuc=float(roc_auc_score(y, p)),
        averagePrecision=float(average_precision_score(y, p)),
        brier=float(brier_score_loss(y, p)),
        accuracy=float(accuracy_score(y, p >= 0.5)),
        count=len(y),
        hits=int(((p >= 0.5) == y).sum()),
    )


def pack(tree):
    if "leaf" in tree:
        return [tree["leaf"], tree["cover"]]
    left, right = tree["children"]
    assert left["nodeid"] == tree["yes"]
    return [
        int(tree["split"][1:]),
        tree["split_condition"],
        tree["cover"],
        pack(left),
        pack(right),
    ]


def fit(x, rows, weight, rounds):
    model = XGBClassifier(
        n_estimators=rounds,
        max_depth=3,
        learning_rate=0.09,
        min_child_weight=16,
        reg_lambda=3,
        subsample=1,
        colsample_bytree=1,
        objective="binary:logistic",
        base_score=0.5,
        random_state=42,
        n_jobs=3,
        tree_method="hist",
    )
    return model.fit(
        x,
        rows.event.astype(int),
        sample_weight=np.where(rows.market.isin(MARKETS), weight, 1),
    )


def train(cache):
    tables = {m: raw_market(cache, m) for m in RELEASE["sourceHashes"]}
    old = json.loads((HERE / "models/breakout.json").read_text())
    original = prepare(pd.concat([tables[m] for m in MARKETS], ignore_index=True))
    more = prepare(
        pd.concat([t for k, t in tables.items() if k not in MARKETS], ignore_index=True)
    )
    more = more[~more.video_id.isin(original.video_id)]
    all_pairs = pd.concat([original, more], ignore_index=True)
    tr = all_pairs[all_pairs.target_day < CUTOFF].copy()
    test = original[original.day >= CUTOFF]
    external = more[more.day >= CUTOFF]
    assert len(test) == old["test"] and tr.video_id.is_unique
    assert not set(tr.video_id) & (set(test.video_id) | set(external.video_id))
    assert tr.target_day.max() < min(test.day.min(), external.day.min())
    dev = tr[tr.target_day < VALID]
    val = tr[(tr.day >= VALID) & tr.market.isin(MARKETS)]
    assert dev.target_day.max() < val.day.min()
    dprior, _ = prior_features(dev, pd.concat([dev, val]))
    xdev, xval = inputs(dev, dprior), inputs(val, dprior)
    choices = []
    for weight in (1, 4, 10):
        for rounds in (45, 90, 135):
            model = fit(xdev, dev, weight, rounds)
            p = model.predict_proba(xval)[:, 1]
            choices.append(
                (
                    accuracy_score(val.event, p >= 0.5),
                    -brier_score_loss(val.event, p),
                    weight,
                    rounds,
                )
            )
    acc, _, weight, rounds = max(choices)
    priors, lookup = prior_features(tr, all_pairs)
    x = inputs(tr, priors)
    est = fit(x, tr, weight, rounds)
    trees = [
        pack(json.loads(t))
        for t in est.get_booster().get_dump(dump_format="json", with_stats=True)
    ]

    def compare(rows):
        xx = inputs(rows, priors)
        prev = expit(
            ((features(rows) - old["mean"]) / old["scale"]) @ old["coefficients"]
            + old["intercept"]
        )
        prob = est.predict_proba(xx)[:, 1]
        return {
            "baseline": metrics(rows.event, prev),
            "boosted": metrics(rows.event, prob),
        }

    limits = old["support"]
    inputs_test = inputs(test, priors)
    covered = (
        (inputs_test[:, :3] >= limits["low"]) & (inputs_test[:, :3] <= limits["high"])
    ).all(axis=1)
    tests = {
        "IN + US": compare(test),
        "IN": compare(test[test.market == "IN"]),
        "US": compare(test[test.market == "US"]),
        "Other 8 markets": compare(external),
        "In range": compare(test[covered]),
    }
    inputs_test[:, -3:] = [0.5, 0, 0]
    sample = np.array([RELEASE["check"]["values"]], dtype=np.float32)
    phi = est.get_booster().predict(DMatrix(sample), pred_contribs=True)[0]
    check = {
        "values": sample[0].tolist(),
        "effects": phi[:-1].tolist(),
        "base": float(phi[-1]),
        "score": float(est.predict_proba(sample)[0, 1]),
    }
    bins = []
    for j in range(3):
        cuts = np.quantile(x[:, j], np.arange(0.1, 1, 0.1)).tolist()
        bins.append(
            {
                "cuts": cuts,
                "shares": (
                    np.histogram(x[:, j], bins=[-np.inf] + cuts + [np.inf])[0] / len(x)
                ).tolist(),
            }
        )
    return dict(
        version="xgb-" + hashlib.sha256(json.dumps(trees).encode()).hexdigest()[:10],
        sourceHashes=RELEASE["sourceHashes"],
        rawRows=sum(map(len, tables.values())),
        byMarket={k: len(t) for k, t in tables.items()},
        train=len(tr),
        trainMarkets=tr.market.value_counts().to_dict(),
        trainThrough="2018-04-30",
        validation=len(val),
        validationAccuracy=acc,
        homeWeight=weight,
        rounds=rounds,
        tests=tests,
        coldStart=metrics(test.event, est.predict_proba(inputs_test)[:, 1]),
        check=check,
        channelStats={k: lookup[k] for k in RELEASE["channelStats"] if k in lookup},
        features=RELEASE["features"],
        bins=bins,
        support=limits,
        trees=trees,
    )


def verify_release(candidate):
    for key in (
        "sourceHashes",
        "trainMarkets",
        "train",
        "rawRows",
        "version",
        "trees",
        "features",
    ):
        if candidate[key] != RELEASE[key]:
            raise ValueError(f"Release mismatch in {key}")
    for cohort, methods in RELEASE["tests"].items():
        for method, values in methods.items():
            for name, expected in values.items():
                value = candidate["tests"][cohort][method][name]
                if not math.isclose(value, expected, rel_tol=0, abs_tol=1e-6):
                    raise ValueError(f"Metric mismatch in {cohort} / {method} / {name}")
    print("Release trees, training counts and historical metrics reproduced")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path("data/youtube"))
    parser.add_argument("--out", type=Path, default=Path("runs/global.json"))
    parser.add_argument("--mlflow", action="store_true")
    parser.add_argument("--verify-release", action="store_true")
    args = parser.parse_args()
    report = train(args.cache)
    if args.verify_release:
        verify_release(report)
    args.out.parent.mkdir(exist_ok=True, parents=True)
    args.out.write_text(
        json.dumps(report, separators=(",", ":"), allow_nan=False) + "\n"
    )
    print(report["version"], report["train"], report["tests"])
    if args.mlflow:
        import mlflow

        mlflow.set_experiment("TrendLens-breakout")
        with mlflow.start_run(run_name=report["version"]):
            mlflow.log_params(
                {
                    k: report[k]
                    for k in [
                        "homeWeight",
                        "rounds",
                        "train",
                        "validation",
                        "trainThrough",
                    ]
                }
            )
            mlflow.log_metrics(report["tests"]["IN + US"]["boosted"])
            mlflow.log_artifact(str(args.out))
