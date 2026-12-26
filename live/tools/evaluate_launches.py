"""Independent event study. Use the first 2 hours to forecast the next 22 hours."""

import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from collect_launches import epoch
from scipy.stats import spearmanr
from sklearn.ensemble import RandomForestRegressor


def features(story, published, comments):
    within = [
        (int(c["created_at_i"]) - published, str(c["parent_id"])) for c in comments
    ]
    early = [(t, p) for t, p in within if 0 <= t < 7200]
    target = sum(7200 <= t < 86400 for t, p in within)
    return [
        len(early),
        sum(p == story for t, p in early),
        sum(t >= 3600 for t, p in early),
        sum(t >= 5400 for t, p in early),
        len({p for t, p in early}),
        max([t for t, p in early], default=-1),
        published // 3600 % 24,
        (published // 86400 + 3) % 7,
    ], target


def dataset(folder):
    stories = [
        s
        for d in range(1, 25, 3)
        for s in json.loads((folder / f"stories{d}.json").read_text())
    ]
    comments = json.loads((folder / "comments.json").read_text())
    ids = {s["objectID"] for s in stories}
    if len(ids) != len(stories) or len({c["objectID"] for c in comments}) != len(
        comments
    ):
        raise ValueError("Duplicate release or comment")
    lookup = defaultdict(list)
    for c in comments:
        k = str(c["story_id"])
        if k not in ids:
            raise ValueError("Unknown parent story")
        lookup[k].append(c)
    rows = []
    for s in sorted(stories, key=lambda s: s["objectID"]):
        t = s["created_at_i"]
        if not epoch("2026-12-01") <= t < epoch("2026-12-25"):
            raise ValueError("Incomplete observation horizon")
        key = s["objectID"]
        x, y = features(key, t, lookup[key])
        rows.append([t] + x + [y])
    return np.asarray(rows), len(comments)


def evaluate(folder, out):
    d, total = dataset(folder)
    times, x, y = d[:, 0], d[:, 1:-1], d[:, -1]
    cutoff = epoch("2026-12-19")
    tr = times + 86400 <= cutoff
    te = times >= cutoff
    if not tr.any() or not te.any() or times[tr].max() + 86400 > times[te].min():
        raise ValueError("Invalid split")
    ytest = y[te]
    reg = RandomForestRegressor(
        n_estimators=200, max_depth=7, min_samples_leaf=15, random_state=42, n_jobs=2
    )
    reg.fit(x[tr], np.log1p(y[tr]))

    def compare(p):
        loss = p - ytest
        idx = np.argsort(-p, kind="stable")[:50]
        return dict(
            mae=float(abs(loss).mean()),
            rmse=float(np.sqrt(np.mean(loss**2))),
            spearman=float(spearmanr(ytest, p).statistic) if np.ptp(p) > 0 else None,
            top50Share=float(ytest[idx].sum() / max(1, ytest.sum()))
            if np.ptp(p) > 0
            else None,
        )

    report = dict(
        events=len(d),
        indexed=total,
        early=int(x[:, 0].sum()),
        later=int(y.sum()),
        train=int(tr.sum()),
        test=int(te.sum()),
        purged=int((~tr & ~te).sum()),
        testReplies=int(ytest.sum()),
        nonzero=int((ytest > 0).sum()),
        sha256=hashlib.sha256(d.astype("<i8").tobytes()).hexdigest(),
        models={
            "Median": compare(np.full(len(ytest), np.median(y[tr]))),
            "Early count": compare(x[te, 0]),
            "Random Forest": compare(np.expm1(reg.predict(x[te]))),
        },
    )
    print(report)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, allow_nan=False, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dir", type=Path)
    parser.add_argument("--out", type=Path, default=Path("runs/current/launches.json"))
    args = parser.parse_args()
    evaluate(args.dir, args.out)
