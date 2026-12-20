"""Compare a larger rolling training set without changing the next-day target.

A row at t can only use channel outcomes with target day strictly before t.
Validation and test use one forecast per new video, including across market borders.
"""

import argparse
import csv
import hashlib
import json
import math
from collections import defaultdict, deque
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.special import expit
from sklearn.metrics import f1_score, precision_score, recall_score
from train_global import (
    CUTOFF,
    MARKETS,
    RELEASE,
    VALID,
    inputs,
    metrics,
    pack,
    prior_features,
    raw_market,
)
from xgboost import DMatrix, XGBClassifier

NAMES = RELEASE["features"] + [
    "Typical age gap",
    "Channel rating gap",
    "Relative log views",
    "Recent channel rate",
    "Title capitals",
    "Short video tag",
    "Upload weekend",
]
PUBLIC = set(RELEASE["channelStats"]) | {
    "fireship",
    "google for developers",
    "android developers",
    "goldmines bollywood",
}


def daily_pairs(raw):
    x = raw.dropna().copy()
    x = x[x.video_id.str.fullmatch("[A-Za-z0-9_-]{11}") & (x.views > 0)]
    x = x.sort_values(["video_id", "market", "day", "views"]).drop_duplicates(
        ["video_id", "market", "day"]
    )
    follow = x.groupby(["video_id", "market"])[["day", "views"]].shift(-1)
    x["hours"] = (
        x.day + pd.Timedelta(hours=12) - x.published
    ).dt.total_seconds() / 3600
    x["event"] = follow.views >= 1.5 * x.views
    x["target_day"] = follow.day
    good = (
        (follow.day - x.day == pd.Timedelta(days=1))
        & (follow.views >= x.views)
        & x.hours.between(1, 336)
    )
    # Keep just the first qualifying market for each video. All later windows from
    # that same video are subject to the same time split and have reduced weight.
    x = x[good].sort_values(["day", "market", "video_id"])
    return x[x.market == x.groupby("video_id").market.transform("first")].copy()


def legacy(cache):
    tables = {m: raw_market(cache, m) for m in RELEASE["sourceHashes"]}
    home = daily_pairs(pd.concat([tables[m] for m in MARKETS], ignore_index=True))
    other = daily_pairs(
        pd.concat([t for m, t in tables.items() if m not in MARKETS], ignore_index=True)
    )
    return pd.concat(
        [home, other[~other.video_id.isin(home.video_id)]], ignore_index=True
    )


def new_market(path, market, until):
    # Read complete dated records in file order. Ignore all fields outside the contract.
    fields = [
        "video_id",
        "title",
        "publishedAt",
        "channelTitle",
        "trending_date",
        "view_count",
        "likes",
    ]
    rows = []
    cutoff = until.date().isoformat()
    csv.field_size_limit(4 * 1024 * 1024)
    reached = False
    with path.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if r["trending_date"][:10] >= cutoff:
                reached = True
                break
            rows.append([r[k] for k in fields])
    if not reached:
        raise ValueError("Missing rows through " + cutoff + " in " + market)
    data = pd.DataFrame(
        rows,
        columns=[
            "video_id",
            "title",
            "published",
            "channel_title",
            "day",
            "views",
            "likes",
        ],
    )
    data["market"] = market
    data["day"] = pd.to_datetime(data.day.str[:10], utc=True, errors="coerce")
    data["published"] = pd.to_datetime(data.published, utc=True, errors="coerce")
    data["views"] = pd.to_numeric(data.views, errors="coerce")
    data["likes"] = pd.to_numeric(data.likes, errors="coerce").fillna(0)
    data["title"] = (
        data.title.fillna("")
        .str.replace(r"[\x00-\x1f\x7f]", " ", regex=True)
        .str.strip()
    )
    data["channel_title"] = data.channel_title.fillna("").str.lower().str.strip()
    key = hashlib.sha256(
        pd.util.hash_pandas_object(data, index=False).values.tobytes()
    ).hexdigest()
    return data, dict(rows=len(data), days=int(data.day.nunique()), sha256=key)


def history_vector(s):
    hits, n, speed, age, rate, views, last = s
    return [
        (hits + 2) / (n + 4),
        n,
        speed / max(n, 1),
        age / max(n, 1),
        rate / max(n, 1),
        views / max(n, 1),
        (sum(last) + 2) / (len(last) + 4),
    ]


def design(rows, known):
    # Channel summaries update once per training video, after its first label.
    state = defaultdict(lambda: [0, 0, 0.0, 0.0, 0.0, 0.0, deque(maxlen=8)])
    events = iter(known.sort_values(["target_day", "video_id"]).itertuples())
    e = next(events, None)

    def advance(t):
        nonlocal e
        while e is not None and e.target_day < t:
            s = state[e.channel_title]
            s[0] += int(e.event)
            s[1] += 1
            s[2] += math.log1p(e.views / e.hours)
            s[3] += math.log1p(e.hours)
            s[4] += math.log1p(1000 * e.likes / e.views)
            s[5] += math.log1p(e.views)
            s[6].append(int(e.event))
            e = next(events, None)

    values = []
    for r in rows.itertuples():
        advance(r.day)
        prob, n, speed, age, rate, views, last = history_vector(state[r.channel_title])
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
                prob,
                n,
                math.log1p(r.views / r.hours) - speed if n else 0,
                math.log1p(r.hours) - age if n else 0,
                math.log1p(1000 * r.likes / r.views) - rate if n else 0,
                math.log1p(r.views) - views if n else 0,
                last,
                sum("A" <= c <= "Z" for c in t) / max(len(t), 1),
                int("#short" in t.lower()),
                int(r.published.weekday() >= 5),
            ]
        )
    advance(pd.Timestamp("2100-01-01", tz="UTC"))
    return np.asarray(values, dtype=np.float32), {
        k: history_vector(state[k]) for k in sorted(PUBLIC) if k in state
    }


def score(trees, x):
    def traverse(node, idx):
        if len(node) == 2:
            out[idx] += node[0]
            return
        mask = x[idx, node[0]] < np.float32(node[1])
        traverse(node[3], idx[mask])
        traverse(node[4], idx[~mask])

    out = np.zeros(len(x))
    for tree in trees:
        traverse(tree, np.arange(len(x)))
    return expit(out)


def assess(y, p):
    y = np.asarray(y, dtype=bool)
    pred = p >= 0.5
    return metrics(y, p) | dict(
        positive=int(y.sum()),
        precision=float(precision_score(y, pred, zero_division=0)),
        recall=float(recall_score(y, pred, zero_division=0)),
        f1=float(f1_score(y, pred, zero_division=0)),
        majority=float(max(y.mean(), 1 - y.mean())),
    )


def evaluate(data, valid, cutoff, end, mode):
    data = data.sort_values(["day", "market", "video_id"]).reset_index(drop=True)
    first = ~data.duplicated("video_id")
    dev = data.target_day < valid
    train = data.target_day < cutoff
    val = first & (data.day >= valid) & train & data.market.isin(MARKETS)
    test = (
        first
        & (data.day >= cutoff)
        & (data.target_day < end)
        & data.market.isin(MARKETS)
    )
    if mode == "old":
        assert test.sum() == 2028 and (train & first).sum() == 45011
    for a, b in [(dev, val), (train, test)]:
        assert data[a].target_day.max() < data[b].day.min()
        assert not set(data[a].video_id) & set(data[b].video_id)
    # Use a single feature pass. Replace validation/test rows with frozen prior features.
    x, lookup = design(data, data[train & first])
    xv, _ = design(data[val], data[dev & first])
    y = data.event.to_numpy(dtype=int)
    home = data.market.isin(MARKETS).to_numpy()
    new = (data.day >= pd.Timestamp("2020-01-01", tz="UTC")).to_numpy()

    def fit(mask, weight, repeat, trees):
        weights = (
            np.where(home, weight, 1.0)
            * np.where(first, 1.0, repeat)
            * np.where(new, 3.0, 1.0)
        )
        est = XGBClassifier(
            n_estimators=trees,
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
        )
        return est.fit(x[mask], y[mask], sample_weight=weights[mask])

    grid = []
    for weight in (3, 10):
        for repeat in (0.08, 0.35):
            est = fit(dev, weight, repeat, 130)
            for n in (45, 85, 130):
                prob = est.predict_proba(xv, iteration_range=(0, n))[:, 1]
                q = assess(y[val], prob)
                grid.append((q["accuracy"], -q["brier"], -n, weight, repeat))
    acc, _, neg_n, weight, repeat = max(grid)
    print("Chosen on validation", mode, len(xv), max(grid), flush=True)
    est = fit(train, weight, repeat, -neg_n)
    trees = [
        pack(json.loads(t))
        for t in est.get_booster().get_dump(dump_format="json", with_stats=True)
    ]
    xt = x[test]
    pred = score(trees, xt)
    assert np.allclose(pred, est.predict_proba(xt)[:, 1], atol=2e-6)
    # Legacy baseline is frozen on 2018 training only, even in the later test.
    original = data[first & (data.target_day < CUTOFF)]
    priors, _ = prior_features(original, data[test])
    legacy_p = score(RELEASE["trees"], inputs(data[test], priors))
    metrics_by_market = {}
    for key in ["IN + US", "IN", "US"]:
        m = (
            (data.loc[test, "market"] == key).to_numpy()
            if key in MARKETS
            else np.ones(len(pred), bool)
        )
        metrics_by_market[key] = {
            "previous": assess(y[test][m], legacy_p[m]),
            "expanded": assess(y[test][m], pred[m]),
        }
    cold = xt.copy()
    cold[:, 11:18] = [0.5, 0, 0, 0, 0, 0, 0.5]
    check = np.array(
        [
            [
                24,
                100000,
                100000 / 24,
                12,
                3,
                20,
                2,
                0.05,
                2,
                4,
                0.04,
                0.5,
                0,
                0,
                0,
                0,
                0,
                0.5,
                0.1,
                0,
                0,
            ]
        ],
        np.float32,
    )
    phi = est.get_booster().predict(DMatrix(check), pred_contribs=True)[0]
    print(mode, metrics_by_market["IN + US"], flush=True)
    return dict(
        version="expanded-"
        + hashlib.sha256(json.dumps(trees).encode()).hexdigest()[:10],
        features=NAMES,
        trees=trees,
        channelStats=lookup,
        support=RELEASE["support"],
        train=int(train.sum()),
        unique=int((train & first).sum()),
        validation=int(val.sum()),
        validationAccuracy=float(acc),
        weight=weight,
        repeat=repeat,
        rounds=-neg_n,
        validStart=str(valid.date()),
        testStart=str(cutoff.date()),
        testEndExclusive=str(end.date()),
        tests=metrics_by_market,
        coldStart=assess(y[test], score(trees, cold)),
        check=dict(
            values=check[0].tolist(),
            score=float(est.predict_proba(check)[0, 1]),
            base=float(phi[-1]),
            effects=phi[:-1].tolist(),
        ),
    )


def save(obj, path):
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path("data/youtube"))
    parser.add_argument("--recent", type=Path)
    parser.add_argument("--out", type=Path, default=Path("runs/expanded"))
    parser.add_argument("--until", default="2021-08-01")
    args = parser.parse_args()
    historic = legacy(args.cache)
    print("Historic pairs", len(historic), flush=True)
    old = evaluate(historic, VALID, CUTOFF, pd.Timestamp("2018-07-01", tz="UTC"), "old")
    save(old, args.out / "old.json")
    if args.recent:
        end = pd.Timestamp(args.until, tz="UTC")
        sources = {}
        chunks = []
        for market in MARKETS:
            table, sources[market] = new_market(
                args.recent / (market + ".csv"), market, end
            )
            chunks.append(table)
        more = daily_pairs(pd.concat(chunks, ignore_index=True))
        more = more[~more.video_id.isin(historic.video_id)]
        mixed = pd.concat([historic, more], ignore_index=True)
        result = evaluate(
            mixed,
            end - pd.DateOffset(months=4),
            end - pd.DateOffset(months=2),
            end,
            "later",
        )
        result["additional"] = sources
        result["rawRows"] = RELEASE["rawRows"] + sum(
            r["rows"] for r in sources.values()
        )
        result["earlier"] = {
            k: v
            for k, v in old.items()
            if k not in ("trees", "check", "channelStats", "features", "support")
        }
        save(result, args.out / "expanded.json")
