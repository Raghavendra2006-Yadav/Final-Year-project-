"""Rebuild a feed-compatible model and a richer chart-only comparator."""

import argparse
import hashlib
import json
import math
import re
from pathlib import Path

import numpy as np
import pandas as pd
from current_data import MARKETS, normalize
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score
from train_expanded import NAMES, daily_pairs, design, pack, score
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parents[1]
VALID = pd.Timestamp("2026-12-16", tz="UTC")
TEST = pd.Timestamp("2026-12-20", tz="UTC")
KEYS = [
    "Live title",
    "Music title",
    "Gaming title",
    "Topic channel",
    "Likes per hour",
    "Title dividers",
]
CHART = [
    "Chart position",
    "Best position",
    "Markets",
    "Comments per view",
    "Comments per like",
    "Comments per hour",
    "Gaming",
    "Music",
    "Entertainment",
    "Film",
] + MARKETS
PATTERNS = [
    "live|stream|🔴",
    "music|song|lyric|remix|audio|official video",
    "game|play|minecraft|roblox|fortnite|free fire|gta",
]
FEATURES = NAMES[:11] + NAMES[-3:] + KEYS


def cohort(frame):
    # Preserve the release's eligibility and 50% endpoint. Estimate a capture
    # time from the SAME chart date only. No next-day metadata enters features.
    latest = frame.groupby("day").published.max() + pd.Timedelta(hours=1)
    rows = daily_pairs(frame).drop_duplicates("video_id").reset_index(drop=True)
    rows["noon"] = rows.hours
    rows["hours"] = (
        (rows.day.map(latest) - rows.published)
        .dt.total_seconds()
        .div(3600)
        .clip(lower=1)
    )
    return rows


def partitions(rows):
    if rows.video_id.duplicated().any():
        raise ValueError("Repeated ID across the cohort")
    dev = rows.target_day < VALID
    tr = rows.target_day < TEST
    val = (rows.day >= VALID) & tr
    test = rows.day >= TEST
    for a, b in [(dev, val), (tr, test)]:
        if not a.any() or not b.any() or rows[a].target_day.max() >= rows[b].day.min():
            raise ValueError("Incomplete, noncausal partition")
    return [m.to_numpy() for m in (dev, val, tr, test)]


def matrix(d):
    x, _ = design(d, d.iloc[:0])
    extra = []
    for r in d.itertuples():
        title = r.title[:240].lower()
        extra.append(
            [int(bool(re.search(p, title))) for p in PATTERNS]
            + [
                int(r.channel_title.endswith(" - topic")),
                r.likes / r.hours,
                title.count("|"),
                r.position,
                r.best,
                r.reach,
                r.comment_count / r.views,
                r.comment_count / (r.likes + 1),
                r.comment_count / r.hours,
                *[int(r.categoryId == k) for k in ["20", "10", "24", "1"]],
                *[int(r.market == m) for m in MARKETS],
            ]
        )
    z = np.column_stack([x[:, :11], x[:, -3:], extra]).astype(np.float32)
    if not np.isfinite(z).all() or z.shape[1] != len(FEATURES + CHART):
        raise ValueError("Invalid features")
    return z


def assess(y, p, t=0.5):
    y, p = np.array(y, dtype=int), np.asarray(p)
    if not len(y):
        return None
    tn, fp, fn, tp = map(int, confusion_matrix(y, p >= t, labels=[0, 1]).ravel())
    n = len(y)
    return dict(
        count=n,
        hits=tn + tp,
        positive=tp + fn,
        tn=tn,
        fp=fp,
        fn=fn,
        tp=tp,
        accuracy=(tp + tn) / n,
        majority=max(tp + fn, tn + fp) / n,
        precision=tp / max(tp + fp, 1),
        recall=tp / max(tp + fn, 1),
        f1=2 * tp / max(2 * tp + fp + fn, 1),
        brier=float(np.mean((y - p) ** 2)),
        rocAuc=float(roc_auc_score(y, p)) if len(set(y)) > 1 else None,
        averagePrecision=float(average_precision_score(y, p)) if y.sum() else None,
    )


def fit(x, y, mask, n, depth, weight):
    clf = XGBClassifier(
        n_estimators=n,
        max_depth=depth,
        learning_rate=0.085,
        min_child_weight=8,
        reg_lambda=3,
        base_score=0.5,
        n_jobs=2,
        random_state=42,
        tree_method="hist",
        scale_pos_weight=weight,
    )
    return clf.fit(x[mask], y[mask])


def select(x, y, dev, val):
    candidates = []
    for depth in (2, 3, 5):
        for weight in (0.8, 1.0, 1.25):
            clf = fit(x, y, dev, 160, depth, weight)
            for n in (40, 80, 120, 160):
                prob = clf.predict_proba(x[val], iteration_range=(0, n))[:, 1].astype(
                    float
                )
                for t in (0.4, 0.45, 0.5, 0.55, 0.6):
                    m = assess(y[val], prob, t)
                    candidates.append(
                        dict(n=n, depth=depth, weight=weight, threshold=t, validation=m)
                    )
    return max(
        candidates,
        key=lambda c: (
            c["validation"]["accuracy"],
            -c["validation"]["brier"],
            c["validation"]["f1"],
            -c["n"],
        ),
    )


def frozen(d, model):
    # Replay only deployed public channel statistics. No fitting on test labels.
    x, _ = design(d.assign(hours=d.noon), d.iloc[:0])
    for i, r in enumerate(d.itertuples()):
        s = model["channelStats"].get(r.channel_title)
        if s:
            x[i, 11:14] = [s[0], s[1], math.log1p(r.views / r.noon) - s[2]]
            if len(s) == 7:
                x[i, 14:18] = [
                    math.log1p(r.noon) - s[3],
                    math.log1p(1000 * r.likes / r.views) - s[4],
                    math.log1p(r.views) - s[5],
                    s[6],
                ]
    return score(model["trees"], x)


def train(data, out):
    frame, source = normalize(pd.read_parquet(data))
    rows = cohort(frame)
    dev, val, tr, test = partitions(rows)
    y = rows.event.to_numpy(int)
    x = matrix(rows)
    variants = {"age": x[:, :1], "feed": x[:, : len(FEATURES)], "chart": x}
    choices = {key: select(v, y, dev, val) for key, v in variants.items()}
    out.mkdir(exist_ok=True, parents=True)
    print("Validation choices", choices, flush=True)
    study = dict(
        source=source,
        development=int(dev.sum()),
        validation=int(val.sum()),
        train=int(tr.sum()),
        eligible=len(rows),
        purged=int((~(tr | test)).sum()),
        choices=choices,
    )
    test_rows = rows[test].reset_index(drop=True)
    probabilities = {
        name: frozen(test_rows, json.loads((ROOT / f"models/{name}.json").read_text()))
        for name in ("global", "expanded")
    }
    for k, v in variants.items():
        cfg = choices[k]
        clf = fit(v, y, tr, cfg["n"], cfg["depth"], cfg["weight"])
        trees = [
            pack(json.loads(t))
            for t in clf.get_booster().get_dump(dump_format="json", with_stats=True)
        ]
        p = score(trees, v[test])
        np.testing.assert_allclose(p, clf.predict_proba(v[test])[:, 1], atol=2e-6)
        probabilities[k] = p
        if k == "age":
            continue
        bundle = dict(
            trees=trees,
            features=FEATURES + (CHART if k == "chart" else []),
            threshold=cfg["threshold"],
            support=dict(
                low=v[tr, :3].min(axis=0).tolist(), high=v[tr, :3].max(axis=0).tolist()
            ),
            check=dict(values=v[test][0].tolist(), score=float(p[0])),
        )
        bundle["version"] = (
            k
            + "-"
            + hashlib.sha256(json.dumps(bundle, sort_keys=True).encode()).hexdigest()[
                :12
            ]
        )
        (out / f"{k}.json").write_text(json.dumps(bundle, separators=(",", ":")) + "\n")
        study[k] = bundle["version"]
    groups = {
        "All": np.ones(test.sum(), bool),
        "IN + US": test_rows.market.isin(["IN", "US"]).to_numpy(),
        "Latest day": (test_rows.day == test_rows.day.max()).to_numpy(),
        "New channels": ~test_rows.channelId.isin(rows[tr].channelId).to_numpy(),
    }
    groups.update({m: (test_rows.market == m).to_numpy() for m in MARKETS})

    def measure(mask):
        return {
            key: assess(
                y[test][mask], v[mask], choices.get(key, {}).get("threshold", 0.5)
            )
            for key, v in probabilities.items()
        }

    study["groups"] = {key: measure(mask) for key, mask in groups.items()}
    study["daily"] = {
        str(day.date()): measure((test_rows.day == day).to_numpy())
        for day in test_rows.day.unique()
    }
    # Deterministic case study, chosen without using the label or the score.
    study["examples"] = []
    for day, group in test_rows.groupby("day"):
        i = group.index[0]
        study["examples"].append(
            dict(
                day=str(day.date()),
                market=group.market.iloc[0],
                values=x[test][i].tolist(),
                label=int(y[test][i]),
                chart=float(probabilities["chart"][i]),
                feed=float(probabilities["feed"][i]),
            )
        )
    study["confidence"] = {}
    for k in ("feed", "chart"):
        p = probabilities[k]
        mask = (p >= 0.9) | (p <= 0.1)
        study["confidence"][k] = assess(y[test][mask], p[mask])
    # Compare like-for-like classifications by channel cluster, preserving paired errors.
    rng = np.random.default_rng(42)
    idx = pd.factorize(test_rows.channelId)[0]
    baseline = (probabilities["global"] >= 0.5) == y[test]
    study["intervals"] = {}
    for k in ("feed", "chart"):
        hits = (probabilities[k] >= choices[k]["threshold"]) == y[test]
        a = np.bincount(idx, weights=hits.astype(int) - baseline.astype(int))
        n = np.bincount(idx)
        samples = rng.integers(len(a), size=(2000, len(a)))
        study["intervals"][k] = np.quantile(
            a[samples].sum(1) / n[samples].sum(1), [0.025, 0.975]
        ).tolist()
    print(study["groups"]["All"], study["confidence"], flush=True)
    (out / "current.json").write_text(
        json.dumps(study, separators=(",", ":"), allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    parser.add_argument("--out", type=Path, default=Path("runs/current"))
    args = parser.parse_args()
    train(args.data, args.out)
