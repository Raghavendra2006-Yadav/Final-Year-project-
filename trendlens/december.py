"""YouTube graph with daily, deduplicated chart gains and repeated-seed controls."""

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from .extension import CATEGORIES, benchmark, terms
from .graph import build
from .pipeline import run, save_json


def chart_graph(path):
    raw = pd.read_parquet(path)
    d = raw.copy()
    d["views"] = pd.to_numeric(d.view_count, errors="coerce")
    d = d[d.views.gt(0) & d.video_id.str.fullmatch("[A-Za-z0-9_-]{11}")]
    d = d.sort_values(["day", "market", "video_id", "views"]).drop_duplicates(
        ["day", "market", "video_id"]
    )
    coverage = d.groupby("day").market.nunique()
    if (
        not (coverage == 11).all()
        or not coverage.index.to_series().diff().dropna().eq(pd.Timedelta(days=1)).all()
    ):
        raise ValueError("Graph requires contiguous days with all markets")
    previous = d.groupby(["market", "video_id"])[["day", "views"]].shift()
    d["engagement"] = (d.views - previous.views) / 1000
    d = (
        d[((d.day - previous.day) == pd.Timedelta(days=1)) & (d.engagement >= 0)]
        .drop_duplicates("video_id")
        .copy()
    )
    d["time"] = d.day
    words = d.title.map(terms)
    d["topics"] = words.map(lambda t: "|".join(t) or "other-script")
    d["tags"] = words.map(lambda t: max(1, len(t)))
    d["words"] = d.title.str.split().str.len()
    d["event"] = d.categoryId.map(CATEGORIES).fillna("Other category")
    d["post"] = np.arange(len(d))
    d["author"] = pd.factorize(d.channelId)[0]
    return build(
        d,
        dict(
            source="YouTube • 11 markets in December 2026",
            rows=len(raw),
            earliest=str(coverage.index.min().date()),
            latest=str(coverage.index.max().date()),
        ),
        end=coverage.index.max() + pd.Timedelta(days=1),
        hours=24,
        history=5,
        limit=24,
    )


def train(path, out):
    graph = chart_graph(path)
    file = out / "december.json"
    benchmark(graph, out, file)
    doc = json.loads(file.read_text())
    result = []
    for seed in (42, 7, 19, 73, 101):
        scores = (
            doc["scores"]["test"]
            if seed == 42
            else run(graph, epochs=70, seed=seed)["scores"]["test"]
        )
        result.append(
            dict(
                seed=seed,
                models={
                    k: dict(macro_f1=v["macro_f1"], mae=v["mae"])
                    for k, v in scores.items()
                },
            )
        )
    doc["replications"] = result
    save_json(doc, file)
    print(json.dumps(result))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("path", type=Path)
    p.add_argument("--out", type=Path, default=Path("runs/december"))
    args = p.parse_args()
    train(args.path, args.out)
