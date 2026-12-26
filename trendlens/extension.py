"""Independent, chronological graph benchmarks built from public interactions."""

import argparse
import csv
import hashlib
import re
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from .data import ORIGIN
from .graph import benchmark as load_graph
from .graph import build
from .pipeline import run, save_json

CATEGORIES = {
    "1": "Film",
    "2": "Vehicles",
    "10": "Music",
    "15": "Animals",
    "17": "Sports",
    "19": "Travel",
    "20": "Gaming",
    "22": "People",
    "23": "Comedy",
    "24": "Entertainment",
    "25": "News",
    "26": "How-to",
    "27": "Education",
    "28": "Technology",
    "29": "Nonprofits",
}
IGNORE = set(
    "the this for and from with that full official video new episode latest movie songs song live trailer hindi youtube music news you your tamil shorts how part telugu are what featuring reaction best day first promo update".split()
)


def terms(title):
    return list(
        dict.fromkeys(
            k for k in re.findall(r"[a-z]{3,}", title.lower()) if k not in IGNORE
        )
    )[:8]


def charts(folder, until):
    """Count each video's first observed day-over-day view increment only once."""
    csv.field_size_limit(4 * 1024 * 1024)
    rows = []
    for market in ("IN", "US"):
        with (folder / (market + ".csv")).open(encoding="utf-8-sig", newline="") as f:
            complete = False
            for r in csv.DictReader(f):
                day = r["trending_date"][:10]
                if day >= until:
                    complete = True
                    break
                if (
                    not re.fullmatch(r"[A-Za-z0-9_-]{11}", r["video_id"])
                    or not r["view_count"].isdigit()
                ):
                    continue
                rows.append(
                    (
                        day,
                        market,
                        r["video_id"],
                        r["channelId"],
                        r["title"],
                        r["categoryId"],
                        int(r["view_count"]),
                    )
                )
            if not complete:
                raise ValueError(f"Partial {market} data")
    d = pd.DataFrame(
        rows, columns="time market video author title category views".split()
    )
    d["time"] = pd.to_datetime(d.time, utc=True)
    # No imputation across outages. Use the longest unbroken run with both charts.
    dates = d.groupby("time").market.nunique()
    ticks = dates[dates == 2].index.to_series()
    spans = ticks.groupby(ticks.diff().ne(pd.Timedelta(days=1)).cumsum())
    span = max((v for _, v in spans), key=len)
    d = (
        d[d.time.isin(span)]
        .sort_values(["time", "market", "video", "views"])
        .drop_duplicates(["time", "video", "market"])
    )
    prior = d.groupby(["market", "video"])[["time", "views"]].shift(1)
    d["engagement"] = d.views - prior.views
    d = (
        d[((d.time - prior.time) == pd.Timedelta(days=1)) & (d.engagement >= 0)]
        .drop_duplicates("video")
        .copy()
    )
    keys = d.title.map(terms)
    d["topics"] = keys.map(lambda a: "|".join(a) or "other-script")
    d["tags"] = keys.map(lambda a: max(len(a), 1))
    d["event"] = d.category.map(CATEGORIES).fillna("Other category")
    d["words"] = d.title.str.split().str.len()
    d["author"] = pd.factorize(d.author)[0]
    d["post"] = np.arange(len(d))
    d["engagement"] /= 1000
    result = build(
        d,
        dict(
            source="YouTube daily view increments",
            rows=len(rows),
            earliest=str(span.min().date()),
            latest=str(span.max().date()),
        ),
        end=span.max() + pd.Timedelta(days=1),
        hours=24,
        history=8,
        limit=24,
    )
    return result


def wikipedia(path, days):
    """Ordered JODIE prefix. Ignore future state labels and precomputed embeddings."""
    cutoff = days * 86400
    key = hashlib.sha256()
    items = []
    with path.open("rb") as f:
        next(f)
        for line in f:
            a, b, sec, _ = line.split(b",", 3)
            t = int(float(sec))
            if t >= cutoff:
                break
            key.update(line)
            items.append((int(a), int(b), t))
        else:
            raise ValueError("Need a complete period and an observation beyond its end")
    d = pd.DataFrame(items, columns=["author", "item", "seconds"])
    assert d.seconds.is_monotonic_increasing
    d["time"] = ORIGIN + pd.to_timedelta(d.seconds, unit="s")
    d["topics"] = "page-" + d["item"].astype(str)
    d["event"] = "edits-" + d["item"].astype(str)
    d["engagement"] = 1.0
    d["post"] = np.arange(len(d))
    d["words"] = 0
    d["tags"] = 1
    return build(
        d,
        dict(source="JODIE Wikipedia", rows=len(d), prefix_sha256=key.hexdigest()),
        end=ORIGIN + pd.Timedelta(days=days),
        hours=3,
        history=8,
        limit=24,
    )


def benchmark(g, folder, path):
    report = run(
        g, epochs=70, seed=42, directory=folder, progress=lambda s: print(s, flush=True)
    )
    out = {
        k: report[k]
        for k in (
            "audit",
            "thresholds",
            "splits",
            "scores",
            "topics",
            "events",
            "times",
            "counts",
            "engagement",
            "backtest",
            "seed",
        )
    }
    for split in out["scores"].values():
        for scores in split.values():
            c = np.array(scores["confusion"])
            scores["accuracy"] = float(np.trace(c) / c.sum())
            del scores["classes"]
            del scores["confusion"]
    out["bestEpoch"] = report["training"]["Temporal GNN"]["best_epoch"]
    path.parent.mkdir(parents=True, exist_ok=True)
    save_json(out, path)
    print(g.audit, out["scores"]["test"]["Temporal GNN"], flush=True)


def replay(name):
    """Verify the released checkpoint against every held-out forecast and score."""
    import json

    import torch

    from .evaluate import metrics, split_time
    from .model import restore, seed_all

    seed_all(42)
    g = load_graph(name)
    root = Path(__file__).resolve().parents[1]
    report = json.loads(
        (root / "live" / "models" / f"{name}.json").read_text(encoding="utf-8")
    )
    state = torch.load(
        root / "results" / f"{name}.pt", map_location="cpu", weights_only=True
    )
    if state["cutoff"] != g.cutoff.isoformat():
        raise ValueError("Checkpoint cutoff mismatch")
    pred = restore(g, state)
    split = split_time(g)
    scores = metrics(g, split, pred, split.parts["test"])
    c = np.asarray(scores["confusion"])
    scores["accuracy"] = float(np.trace(c) / c.sum())
    for key, expected in report["scores"]["test"]["Temporal GNN"].items():
        np.testing.assert_allclose(scores[key], expected, atol=1e-5, rtol=1e-5)
    n = len(report["backtest"][0])
    # Published counts are rounded to 0.01. A float32 log-count near 10
    # can differ by two ULPs between CPU backends before expm1 (about 2 ppm).
    np.testing.assert_allclose(
        pred[1][-n - 1 : -1].T, report["backtest"], atol=0.0051, rtol=2e-6
    )
    return scores


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--charts", type=Path)
    parser.add_argument("--wikipedia", type=Path)
    parser.add_argument("--until", type=date.fromisoformat, default=date(2021, 8, 1))
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--out", type=Path, default=Path("runs/extension"))
    parser.add_argument("--replay", choices=["charts", "wikipedia", "december"])
    args = parser.parse_args()
    if args.replay:
        result = replay(args.replay)
        print(args.replay, "verified", result["macro_f1"], result["mae"])
    if args.charts:
        benchmark(
            charts(args.charts, str(args.until)),
            args.out / "charts",
            args.out / "charts.json",
        )
    if args.wikipedia:
        benchmark(
            wikipedia(args.wikipedia, args.days),
            args.out / "wikipedia",
            args.out / "wikipedia.json",
        )
