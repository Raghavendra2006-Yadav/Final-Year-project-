"""Select additional context on validation before a retrospective comparison."""

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from recall_lab import growth
from train_current import TEST, VALID, assess, cohort, fit, matrix, normalize, select
from train_expanded import design


def design_context(data, boundary):
    raw = pd.read_parquet(data)
    if boundary == VALID:
        raw = raw[pd.to_datetime(raw.day, utc=True) < TEST].copy()
    frame, _ = normalize(raw)
    g = frame.groupby(["day", "video_id"])
    frame["spread"] = (
        g.views.transform("max") - g.views.transform("min")
    ) / frame.views
    frame["relative"] = frame.views / frame.groupby(
        ["market", "day", "categoryId"]
    ).views.transform("median")
    frame["ageRank"] = frame.groupby(["market", "day", "categoryId"]).published.rank(
        pct=True
    )
    frame["likeRank"] = (
        (frame.likes / frame.views)
        .groupby([frame.market, frame.day, frame.categoryId])
        .rank(pct=True)
    )
    rows = cohort(frame)
    follow = frame.set_index(["day", "market", "video_id"]).views
    rows["next_views"] = follow.reindex(
        pd.MultiIndex.from_frame(rows[["target_day", "market", "video_id"]])
    ).to_numpy()
    dev = (rows.target_day < boundary).to_numpy()
    val = (rows.day >= boundary).to_numpy()
    known = rows[dev]
    original = matrix(rows)
    priors, _ = design(rows, known)
    history = np.column_stack([original, priors[:, 11:18], growth(rows, known)])
    extra = np.column_stack(
        [history, rows[["spread", "relative", "ageRank", "likeRank"]]]
    )
    y = rows.event.to_numpy(int)
    return rows, dev, val, y, dict(chart=original, history=history, relative=extra)


def compare(data, out):
    rows, dev, val, y, variants = design_context(data, VALID)
    result = {}
    for name, x in variants.items():
        cfg = select(x, y, dev, val)
        clf = fit(x, y, dev, cfg["n"], cfg["depth"], cfg["weight"])
        p = clf.predict_proba(x[val])[:, 1]
        bands = []
        for cut in (0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95):
            mask = (p >= cut) | (p <= 1 - cut)
            bands.append(
                dict(
                    cut=cut,
                    coverage=float(mask.mean()),
                    quality=assess(y[val][mask], p[mask]),
                )
            )
        result[name] = dict(features=x.shape[1], configuration=cfg, bands=bands)
        print(name, cfg, flush=True)
    out.parent.mkdir(exist_ok=True, parents=True)
    chosen = max(
        result, key=lambda key: result[key]["configuration"]["validation"]["accuracy"]
    )
    cfg = result[chosen]["configuration"]
    accepted = [
        b
        for b in result[chosen]["bands"]
        if b["quality"] and b["quality"]["accuracy"] >= 0.93
    ]
    cut = max(accepted, key=lambda b: b["coverage"])["cut"] if accepted else None
    rows, train, test, y, variants = design_context(data, TEST)
    x = variants[chosen]
    model = fit(x, y, train, cfg["n"], cfg["depth"], cfg["weight"])
    model.get_booster().save_model(out.with_name("context.ubj"))
    p = model.predict_proba(x[test])[:, 1]
    result["audit"] = dict(
        selected=chosen, cut=cut, full=assess(y[test], p, cfg["threshold"])
    )
    if cut:
        mask = (p >= cut) | (p <= 1 - cut)
        result["audit"]["selective"] = assess(y[test][mask], p[mask])
        result["audit"]["coverage"] = float(mask.mean())
    print(result["audit"])
    out.write_text(json.dumps(result, allow_nan=False, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("data", type=Path)
    p.add_argument("--out", type=Path, default=Path("runs/challengers.json"))
    a = p.parse_args()
    compare(a.data, a.out)
