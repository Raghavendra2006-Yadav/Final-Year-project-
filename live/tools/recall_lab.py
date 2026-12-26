"""Offline TrendLens breakout experiments. No writes to the live model registry."""

import argparse
import hashlib
import json
import math
import platform
from collections import defaultdict, deque
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
import xgboost
from scipy.special import logit
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from train_expanded import (
    CUTOFF,
    MARKETS,
    RELEASE,
    daily_pairs,
    design,
    inputs,
    new_market,
    prior_features,
    raw_market,
    score,
)
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parents[1]
MODEL = json.loads((ROOT / "models/expanded.json").read_text())
EXTRA = [
    "channel_log_growth",
    "last8_log_growth",
    "log_growth_sd",
    "growth_shift",
    "last_log_growth",
    "days_since_label_log",
    "log_daily_gain",
    "gain_vs_current_size",
    "recent_2x_rate",
]
KEY = ["video_id", "market", "day"]
WEIGHTS = (1.0, 1.5, 2.0, 3.0)
THRESHOLDS = np.arange(5, 96) / 100


def utc(s):
    return pd.Timestamp(s, tz="UTC")


def pairs(raw):
    # The follow-up value is an OUTCOME. It can only enter features via the
    # strictly delayed channel state below. Reuse the release's pair selection.
    p = daily_pairs(raw)
    after = raw.dropna()
    after = after[after.views > 0].groupby(KEY, sort=False).views.min()
    idx = pd.MultiIndex.from_frame(p[["video_id", "market", "target_day"]])
    p["next_views"] = after.reindex(idx).to_numpy()
    if not (
        (p.next_views >= p.views).all()
        and (p.event == (p.next_views >= 1.5 * p.views)).all()
    ):
        raise ValueError("Inconsistent follow-up values")
    return p


def load_data(cache, recent, end):
    raw = {m: raw_market(cache, m) for m in RELEASE["sourceHashes"]}

    def group(ms):
        return pairs(pd.concat([raw[m] for m in ms], ignore_index=True))

    home = group(MARKETS)
    other = group([m for m in raw if m not in MARKETS])
    raw.clear()
    old = pd.concat(
        [home, other[~other.video_id.isin(home.video_id)]], ignore_index=True
    )
    tables, sources = [], {}
    for m in MARKETS:
        path = recent / (m + ".csv")
        table, meta = new_market(path, m, end)
        if not table.day.is_monotonic_increasing:
            raise ValueError("Expected sorted complete daily charts")
        prefix = table.loc[table.day < utc("2021-08-01")].reset_index(drop=True)
        fingerprint = hashlib.sha256(
            pd.util.hash_pandas_object(prefix, index=False).values.tobytes()
        ).hexdigest()
        if fingerprint != MODEL["additional"][m]["sha256"]:
            raise ValueError("2021 release mismatch: " + m)
        gap = table.day.diff().idxmax()
        sources[m] = dict(
            **meta,
            prefix_sha256=fingerprint,
            largest_gap_between=[str(table.day.iloc[i].date()) for i in (gap - 1, gap)],
        )
        tables.append(table)
    fresh = pairs(pd.concat(tables, ignore_index=True))
    data = pd.concat(
        [old, fresh[~fresh.video_id.isin(old.video_id)]], ignore_index=True
    )
    data = data.sort_values(["day", "market", "video_id"]).reset_index(drop=True)
    return data, sources


def growth(rows, known):
    """One first label per training video. Frozen at evaluation boundaries."""
    if known.video_id.duplicated().any() or not rows.day.is_monotonic_increasing:
        raise ValueError("Require first labels and time-ordered queries")
    events = iter(known.sort_values(["target_day", "video_id"]).itertuples())
    e = next(events, None)
    history = defaultdict(lambda: [0, 0.0, 0.0, 0.0, None, deque(maxlen=8)])
    out = np.zeros((len(rows), len(EXTRA)), dtype=np.float32)
    for i, r in enumerate(rows.itertuples()):
        while e is not None and e.target_day < r.day:
            s = history[e.channel_title]
            v = math.log(e.next_views / e.views)
            s[0] += 1
            s[1] += v
            s[2] += v * v
            s[3] += math.log1p(e.next_views - e.views)
            s[4] = e.target_day
            s[5].append(v)
            e = next(events, None)
        n, total, sq, gain, last, q = history[r.channel_title]
        if n:
            avg = total / n
            short = sum(q) / len(q)
            out[i] = (
                avg,
                short,
                math.sqrt(max(0, sq / n - avg**2)),
                short - avg,
                q[-1],
                math.log1p((r.day - last).days),
                gain / n,
                gain / n - math.log1p(r.views),
                (1 + sum(v >= math.log(2.0) for v in q)) / (2 + len(q)),
            )
    return out


def features(rows, known):
    base, _ = design(rows, known)
    return np.column_stack([base, growth(rows, known)])


def masks(data, cut):
    valid = cut - pd.DateOffset(months=2)
    mid = cut - pd.DateOffset(months=1)
    first = ~data.video_id.duplicated()
    home = data.market.isin(MARKETS)
    dev = data.target_day < valid
    train = data.target_day < cut
    cal = first & home & (data.day >= valid) & (data.target_day < mid)
    tune = first & home & (data.day >= mid) & train
    for a, b in [(dev, cal), (cal, tune), (dev, tune)]:
        if not (
            a.any()
            and b.any()
            and data[a].target_day.max() < data[b].day.min()
            and not set(data[a].video_id).intersection(data[b].video_id)
        ):
            raise ValueError("Empty or overlapping time split")
    return first, dev, cal, tune, train


def fit(rows, x, first, w):
    y = rows.event.to_numpy(int)
    weights = (
        np.where(rows.market.isin(MARKETS), MODEL["weight"], 1.0)
        * np.where(first, 1.0, MODEL["repeat"])
        * np.where(rows.day >= utc("2020-01-01"), 3.0, 1.0)
        * np.where(y == 1, w, 1.0)
    )
    return XGBClassifier(
        n_estimators=MODEL["rounds"],
        max_depth=3,
        learning_rate=0.085,
        min_child_weight=15,
        reg_lambda=3,
        base_score=0.5,
        subsample=1,
        colsample_bytree=1,
        n_jobs=2,
        random_state=42,
        tree_method="hist",
    ).fit(x, y, sample_weight=weights)


def calibrators(y, p):
    def logits(a):
        return logit(np.clip(a.astype(float), 1e-6, 1 - 1e-6)).reshape(-1, 1)

    platt = LogisticRegression(C=1e4, max_iter=1000).fit(logits(p), y)
    iso = IsotonicRegression(out_of_bounds="clip").fit(p.astype(float), y)
    return {
        "raw": lambda z: z,
        "platt": lambda z: platt.predict_proba(logits(z))[:, 1],
        "isotonic": lambda z: iso.predict(z.astype(float)),
    }


def metrics(y, p, t):
    y = np.asarray(y, bool)
    p = np.asarray(p, float)
    if not len(y) or y.shape != p.shape or not np.all((p >= 0) & (p <= 1)):
        raise ValueError("Invalid evaluation inputs")
    call = p >= t
    tp, fp, fn, tn = [
        int(z.sum()) for z in (call & y, call & ~y, ~call & y, ~call & ~y)
    ]
    both = y.any() and not y.all()
    return dict(
        n=len(y),
        tp=tp,
        fp=fp,
        fn=fn,
        tn=tn,
        accuracy=(tp + tn) / len(y),
        precision=tp / max(tp + fp, 1),
        recall=tp / max(tp + fn, 1),
        f1=2 * tp / max(2 * tp + fp + fn, 1),
        majority=float(max(y.mean(), 1 - y.mean())),
        brier=float(np.mean((p - y) ** 2)),
        ap=float(average_precision_score(y, p)) if both else None,
        auc=float(roc_auc_score(y, p)) if both else None,
    )


def choose_threshold(y, p):
    # Maximize positive F1. Resolve ties by accuracy, then higher threshold.
    call = np.asarray(p)[:, None] >= THRESHOLDS
    y = np.asarray(y, bool)[:, None]
    tp = (call & y).sum(0)
    f1 = 2 * tp / np.maximum(call.sum(0) + y.sum(), 1)
    return float(max(zip(f1, (call == y).mean(0), THRESHOLDS))[2])


def rank(r):
    return (r["f1"], r["accuracy"], -r["brier"], -r["weight"], -r["dim"])


def select(dev_x, dev_rows, first, cal_x, cal_y, tune_x, tune_y):
    grid, maps = [], {}
    for dim in [21, 21 + len(EXTRA)]:
        for w in WEIGHTS:
            est = fit(dev_rows, dev_x[:, :dim], first, w)
            pc = est.predict_proba(cal_x[:, :dim])[:, 1]
            pv = est.predict_proba(tune_x[:, :dim])[:, 1]
            maps[dim, w] = calibrators(cal_y, pc)
            for name, transform in maps[dim, w].items():
                p = transform(pv)
                for policy, t in [("fixed", 0.5), ("f1", choose_threshold(tune_y, p))]:
                    grid.append(
                        dict(
                            dim=dim,
                            weight=w,
                            calibration=name,
                            policy=policy,
                            threshold=t,
                            **metrics(tune_y, p, t),
                        )
                    )

    def best(**kwargs):
        return max(
            (r for r in grid if all(r[k] == v for k, v in kwargs.items())), key=rank
        )

    chosen = {
        "expanded": best(dim=21, weight=1.0, calibration="raw", policy="fixed"),
        "threshold": best(dim=21, weight=1.0, calibration="raw", policy="f1"),
        "weighted": max(
            (
                r
                for r in grid
                if r["dim"] == 21
                and r["weight"] > 1
                and r["calibration"] == "raw"
                and r["policy"] == "fixed"
            ),
            key=rank,
        ),
        "platt": best(dim=21, weight=1.0, calibration="platt", policy="fixed"),
        "isotonic": best(dim=21, weight=1.0, calibration="isotonic", policy="fixed"),
        "growth": best(dim=30, weight=1.0, calibration="raw", policy="fixed"),
        "growth_tuned": best(dim=30, weight=1.0, calibration="raw", policy="f1"),
        "combined": max(
            (
                r
                for r in grid
                if r["dim"] == 30
                and r["weight"] > 1
                and r["calibration"] != "raw"
                and r["policy"] == "f1"
            ),
            key=rank,
        ),
        "selected": best(),
    }
    # Precision-conscious alternative: preserve at least 60% validation precision.
    feasible = [r for r in grid if r["precision"] >= 0.6]
    if feasible:
        chosen["precision_floor"] = max(feasible, key=rank)
    return grid, chosen, maps


def save(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")


def evaluate(data, cut, windows, out):
    first, dev, cal, tune, train = masks(data, cut)
    # Training features use only past outcomes, even for the pre-validation fit.
    train_x = features(data[train], data[train & first])
    val_x = features(data[cal | tune], data[dev & first])
    grid, chosen, maps = select(
        train_x[dev[train].to_numpy()],
        data[dev],
        first[dev],
        val_x[: cal.sum()],
        data[cal].event.to_numpy(int),
        val_x[cal.sum() :],
        data[tune].event.to_numpy(int),
    )
    counts = {
        k: int(v.sum())
        for k, v in dict(
            dev=dev, calibration=cal, tune=tune, train=train, train_unique=train & first
        ).items()
    }
    save(
        out / "selection.json", dict(cut=str(cut.date()), counts=counts, chosen=chosen)
    )
    pd.DataFrame(grid).to_csv(out / "validation.csv", index=False)
    print(cut, counts, chosen["selected"], flush=True)
    # No test outcomes passed into select. Refit each required configuration once.
    models = {}
    for dim, w in sorted({(r["dim"], r["weight"]) for r in grid}):
        models[dim, w] = fit(data[train], train_x[:, :dim], first[train], w)
    original = data[first & (data.target_day < CUTOFF)]
    all_metrics, detailed, diffs = [], [], []
    for label, (start, stop) in windows.items():
        hold = (
            first
            & (data.day >= utc(start))
            & (data.target_day < utc(stop))
            & data.market.isin(MARKETS)
        )
        rows = data[hold]
        if (
            not len(rows)
            or data[train].target_day.max() >= rows.day.min()
            or set(data[train].video_id) & set(rows.video_id)
        ):
            raise ValueError("Invalid test split")
        x = features(rows, data[train & first])
        prob = {
            k: est.predict_proba(x[:, : k[0]])[:, 1].astype(float)
            for k, est in models.items()
        }
        if cut == utc("2021-06-01"):
            ref = score(MODEL["trees"], x[:, :21])
            np.testing.assert_allclose(ref, prob[21, 1.0], atol=2e-6)
            prob[21, 1.0] = ref
        y = rows.event.to_numpy(int)
        if label == "2021":
            stats = metrics(y, prob[21, 1.0], 0.5)
            if (stats["n"], stats["tp"], stats["fp"], stats["fn"], stats["tn"]) != (
                5046,
                414,
                174,
                739,
                3719,
            ):
                raise ValueError("Published benchmark mismatch")
        legacy = score(
            RELEASE["trees"], inputs(rows, prior_features(original, rows)[0])
        )

        def predict(r):
            k = r["dim"], r["weight"]
            return maps[k][r["calibration"]](prob[k])

        for r in grid:
            detailed.append(
                dict(
                    period=label,
                    **{
                        k: r[k]
                        for k in ["dim", "weight", "calibration", "policy", "threshold"]
                    },
                    **metrics(y, predict(r), r["threshold"]),
                )
            )
        candidates = {
            "always_yes": (np.ones(len(y)), 0.5),
            "always_no": (np.zeros(len(y)), 0.5),
            "legacy": (legacy, 0.5),
        }
        candidates.update({k: (predict(r), r["threshold"]) for k, r in chosen.items()})
        for market in ["IN+US", *MARKETS]:
            ix = (
                (rows.market == market).to_numpy()
                if market in MARKETS
                else np.ones(len(y), bool)
            )
            for name, (p, t) in candidates.items():
                all_metrics.append(
                    dict(
                        period=label,
                        market=market,
                        name=name,
                        threshold=t,
                        **metrics(y[ix], p[ix], t),
                    )
                )
        for name in ["selected", "threshold", "precision_floor"]:
            if name not in candidates:
                continue
            p, t = candidates[name]
            diffs.append(
                dict(
                    period=label,
                    name=name,
                    **paired_delta(rows, prob[21, 1.0] >= 0.5, p >= t),
                )
            )
        print(label, len(rows), metrics(y, *candidates["selected"]), flush=True)
    pd.DataFrame(all_metrics).to_csv(out / "comparison.csv", index=False)
    pd.DataFrame(detailed).to_csv(out / "test_grid.csv", index=False)
    save(out / "paired_deltas.json", diffs)


def paired_delta(rows, a, b):
    # Resample whole channels, using the same draw for both classifiers.
    ids, names = pd.factorize(rows.channel_title)
    y = rows.event.to_numpy(bool)
    counts = np.array(
        [
            np.bincount(ids, weights=z)
            for call in (a, b)
            for z in (call & y, call & ~y, ~call & y, ~call & ~y)
        ]
    ).T
    rng = np.random.default_rng(42)
    results = []

    def measure(tp, fp, fn, tn):
        return np.array(
            [
                (tp + tn) / (tp + tn + fn + fp),
                tp / np.maximum(1, tp + fp),
                tp / np.maximum(1, tp + fn),
                2 * tp / np.maximum(1, 2 * tp + fp + fn),
            ]
        )

    for _ in range(20):
        c = counts[rng.integers(0, len(names), (100, len(names)))].sum(axis=1).T
        results.append(measure(*c[4:]) - measure(*c[:4]))
    bounds = np.quantile(np.hstack(results), [0.025, 0.975], axis=1)
    return dict(
        channels=len(names),
        gained=int((~a & b & y).sum()),
        lost=int((a & ~b & y).sum()),
        delta_ci95=dict(
            zip(["accuracy", "precision", "recall", "f1"], bounds.T.tolist())
        ),
    )


def run(data, sources, out, extended=True):
    out.mkdir(parents=True, exist_ok=False)
    windows = {"2021": ("2021-06-01", "2021-08-01")}
    if extended:
        windows.update(
            {"2024": ("2024-02-01", "2024-04-01"), "2026": ("2026-12-01", "2026-12-26")}
        )
    save(
        out / "run.json",
        dict(
            python=platform.python_version(),
            xgboost=xgboost.__version__,
            numpy=np.__version__,
            pandas=pd.__version__,
            sklearn=sklearn.__version__,
            sources=sources,
            windows=windows,
            legacy=RELEASE["version"],
            expanded=MODEL["version"],
            extra=EXTRA,
        ),
    )
    for date in ["2021-06-01", "2024-02-01"] if extended else ["2021-06-01"]:
        dest = out / date
        dest.mkdir()
        evaluate(
            data, utc(date), {k: v for k, v in windows.items() if v[0] >= date}, dest
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path("data/youtube"))
    parser.add_argument("--recent", type=Path, default=Path("data/recent"))
    parser.add_argument("--out", type=Path, default=Path("runs/recall_lab"))
    parser.add_argument(
        "--extended",
        action="store_true",
        help="Require both markets through 26 Dec 2026",
    )
    args = parser.parse_args()
    if args.out.resolve().is_relative_to((ROOT / "models").resolve()):
        parser.error("Choose a separate new research directory")
    dataset, meta = load_data(
        args.cache, args.recent, utc("2026-12-26" if args.extended else "2021-08-01")
    )
    run(dataset, meta, args.out, args.extended)
