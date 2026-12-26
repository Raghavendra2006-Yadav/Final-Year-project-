"""Build the model matrices, excluding original titles, posts and account identifiers."""
# ruff: noqa: E402
# The original trainers import their siblings by name and run without installation.

import argparse
import base64
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "live/tools")]
import train_breakout as b
import train_current as c
import train_expanded as e
import train_global as g
import train_indic as indic
from challenge import design_context
from evaluate_launches import dataset, epoch

from trendlens import data, graph


def model(name):
    return json.loads((ROOT / "live/models" / (name + ".json")).read_text())


def write(name, **arrays):
    dest = OUT / (name + ".npz")
    for key, a in arrays.items():
        assert not np.asarray(a).dtype.hasobject, key
    np.savez_compressed(dest, **arrays)
    print(name, dest.stat().st_size, flush=True)


def masks(rows, split):
    return dict(
        train=np.asarray(rows.target_day < split), test=np.asarray(rows.day >= split)
    )


def charts(old, recent):
    frames = {k: g.raw_market(old, k) for k in g.RELEASE["sourceHashes"]}
    home = pd.concat([frames[k] for k in b.MARKETS], ignore_index=True)
    foreign = pd.concat(
        [v for k, v in frames.items() if k not in b.MARKETS], ignore_index=True
    )
    basic = b.prepare(
        pd.concat([b.read_market(old, k)[0] for k in b.MARKETS], ignore_index=True)
    )
    write(
        "baseline",
        X=b.features(basic),
        y=basic.event.to_numpy(),
        columns=model("breakout")["features"],
        **masks(basic, b.CUTOFF),
    )

    def combine(fn):
        main, other = fn(home), fn(foreign)
        return pd.concat(
            [main, other[~other.video_id.isin(main.video_id)]], ignore_index=True
        )

    rows = combine(b.prepare)
    train = rows[rows.target_day < b.CUTOFF]
    dev = train[train.target_day < g.VALID]
    val = train[(train.day >= g.VALID) & train.market.isin(b.MARKETS)]
    prior, _ = g.prior_features(train, rows)
    frozen, _ = g.prior_features(dev, pd.concat([dev, val]))
    write(
        "global",
        X=g.inputs(rows, prior),
        y=rows.event.to_numpy(),
        columns=g.RELEASE["features"],
        market=rows.market.to_numpy(str),
        dev=rows.index.isin(dev.index),
        validation=rows.index.isin(val.index),
        X_validation=g.inputs(val, frozen),
        **masks(rows, b.CUTOFF),
    )
    historic = combine(e.daily_pairs)
    expanded = model("expanded")
    end = pd.Timestamp(expanded["testEndExclusive"], tz="UTC")
    frames = []
    for market in b.MARKETS:
        chunk, desc = e.new_market(recent / (market + ".csv"), market, end)
        assert desc == expanded["additional"][market], (market, desc)
        frames.append(chunk)
    more = e.daily_pairs(pd.concat(frames, ignore_index=True))
    more = more[~more.video_id.isin(historic.video_id)]
    rows = (
        pd.concat([historic, more], ignore_index=True)
        .sort_values(["day", "market", "video_id"])
        .reset_index(drop=True)
    )
    first = ~rows.duplicated("video_id")
    home = rows.market.isin(b.MARKETS)
    recent = rows.day >= pd.Timestamp("2020-01-01", tz="UTC")
    for name, d, v, t, stop in [
        (
            "expanded",
            rows,
            expanded["validStart"],
            expanded["testStart"],
            expanded["testEndExclusive"],
        ),
        ("legacy", rows[~recent], g.VALID, b.CUTOFF, "2018-07-01"),
    ]:
        dev = d.target_day < pd.to_datetime(v, utc=True)
        tr = d.target_day < pd.to_datetime(t, utc=True)
        is_first = first.loc[d.index]
        va = is_first & tr & (d.day >= pd.to_datetime(v, utc=True)) & home.loc[d.index]
        te = (
            is_first
            & (d.day >= pd.to_datetime(t, utc=True))
            & (d.target_day < pd.to_datetime(stop, utc=True))
            & home.loc[d.index]
        )
        X, _ = e.design(d, d[tr & is_first])
        Xv, _ = e.design(d[va], d[dev & is_first])
        if name == "legacy":
            # Same historical observations as the prefix, with distinct validation priors.
            write(
                name,
                rows=len(d),
                train=tr,
                test=te,
                dev=dev,
                validation=va,
                X_validation=Xv,
                history_test=X[te, 11:18],
            )
            continue
        assert (
            tr.sum() == expanded["train"]
            and te.sum() == expanded["tests"]["IN + US"]["expanded"]["count"]
        )
        write(
            name,
            X=X,
            y=d.event.to_numpy(),
            columns=e.NAMES,
            train=tr,
            test=te,
            dev=dev,
            validation=va,
            first=first,
            recent=recent,
            market=d.market.to_numpy(str),
            X_validation=Xv,
        )


def growth(old, recent):
    import recall_lab as r

    rows, _ = r.load_data(old, recent, r.utc("2021-08-01"))
    first, dev, cal, tune, tr = r.masks(rows, r.utc("2021-06-01"))
    te = (
        first
        & (rows.day >= r.utc("2021-06-01"))
        & (rows.target_day < r.utc("2021-08-01"))
        & rows.market.isin(b.MARKETS)
    )
    with np.load(OUT / "expanded.npz", allow_pickle=False) as packed:
        for key, mask in [
            ("first", first),
            ("train", tr),
            ("test", te),
            ("dev", dev),
            ("y", rows.event),
        ]:
            np.testing.assert_array_equal(mask, packed[key])
        base, _ = e.design(rows[cal | tune], rows[dev & first])
        np.testing.assert_array_equal(
            base, packed["X_validation"][np.array((cal | tune)[packed["validation"]])]
        )
    write(
        "growth",
        columns=r.EXTRA,
        calibrate=cal,
        tune=tune,
        extra=r.growth(rows, rows[tr & first]),
        extra_validation=r.growth(rows[cal | tune], rows[dev & first]),
    )


def current(path):
    _, meta = c.normalize(pd.read_parquet(path))
    assert meta["hashes"] == model("current")["source"]["hashes"]
    rows, tr, te, y, variants = design_context(path, c.TEST)
    dev, val, _, _ = c.partitions(rows)
    _, d, v, yv, early = design_context(path, c.VALID)
    write(
        "december",
        X=variants["relative"],
        columns=model("context")["features"],
        y=y.astype("u1"),
        train=tr,
        test=te,
        dev=dev,
        validation=val,
        market=rows.market.to_numpy(str),
        X_selection=early["relative"],
        y_selection=yv.astype("u1"),
        selection_train=d,
        selection_validation=v,
    )


def sentiment(cache):
    sources = [
        indic.hindi(cache, "train"),
        indic.mixed(cache, "train_14k"),
        indic.hindi(cache, "test"),
        indic.mixed(cache, "dev_3k"),
    ]
    seen = set()
    # Record the current trainer's cross-split deduplication mask, keeping
    # rows in their original order. An older release used a different mask.
    keep = np.array(
        [bool(indic.clean([row], seen)) for group in sources for row in group]
    )
    group = np.repeat(np.arange(4, dtype="u1"), list(map(len, sources)))
    rows = sum(sources, [])
    words = indic.browser(
        "console.log(JSON.stringify(data.map(indicFeatures)))",
        [" ".join(indic.unicodedata.normalize("NFC", s).split()) for s, _ in rows],
    )
    y = np.array([y for _, y in rows], dtype="u1")

    def encode(name, docs, cols, **meta):
        mapping = {w: i for i, w in enumerate(cols)}
        ptr = [0]
        ix = []
        for doc in docs:
            ix.extend(mapping[w] for w in doc if w in mapping)
            ptr.append(len(ix))
        write(
            name,
            indices=np.array(ix, dtype="<u2"),
            indptr=np.array(ptr, dtype="<i4"),
            columns=np.array(cols, dtype="<u4"),
            **meta,
        )

    keys = np.frombuffer(base64.b64decode(model("indic")["weights"]), "<u4")[::2]
    encode("sentiment_source", words, keys, y=y, group=group, kept=keep)
    counts = Counter(w for doc, ok in zip(words, keep & (group < 2)) if ok for w in doc)
    keys = [w for w, _ in counts.most_common(24000)]
    encode(
        "sentiment",
        [doc for doc, ok in zip(words, keep) if ok],
        keys,
        y=y[keep],
        group=group[keep],
        train=group[keep] < 2,
        test=group[keep] == 2,
        validation=group[keep] == 3,
    )


def launches(folder):
    d, _ = dataset(folder)
    assert (
        hashlib.sha256(d.astype("<i8").tobytes()).hexdigest()
        == model("launches")["sha256"]
    )
    cutoff = epoch("2026-12-19")
    write(
        "launches",
        X=d[:, 1:-1].astype("<i4"),
        y=d[:, -1].astype("<i4"),
        columns=[
            "early_replies",
            "direct",
            "second_hour",
            "last_30min",
            "parents",
            "last_second",
            "hour",
            "weekday",
        ],
        train=d[:, 0] + 86400 <= cutoff,
        test=d[:, 0] >= cutoff,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ("old", "recent", "indic", "hn", "out"):
        p.add_argument("--" + name, type=Path, required=True)
    args = p.parse_args()
    OUT = args.out
    OUT.mkdir(parents=True, exist_ok=True)
    launches(args.hn)
    graph.build(*data.demo()).save(OUT)
    (OUT / "graph.npz").replace(OUT / "campus.npz")
    current(args.recent / "window.parquet")
    sentiment(args.indic)
    charts(args.old, args.recent)
    growth(args.old, args.recent)
