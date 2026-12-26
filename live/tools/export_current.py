"""Merge the retrospective challenger with an existing run after parity checks."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from challenge import design_context
from recall_lab import EXTRA
from train_current import CHART, FEATURES, TEST, assess, pack, score
from train_expanded import NAMES
from xgboost import Booster, DMatrix


def export(data, folder):
    def read(f):
        return json.loads((folder / f).read_text())

    def dump(k, x):
        (folder / (k + ".json")).write_text(
            json.dumps(x, separators=(",", ":"), allow_nan=False) + "\n"
        )

    study = read("current.json")
    experiment = read("challengers.json")
    cfg = experiment["relative"]["configuration"]
    if experiment["audit"]["selected"] != "relative":
        raise ValueError(
            "New sources changed validation winner. Review before release."
        )
    rows, tr, te, y, variants = design_context(data, TEST)
    x = variants["relative"][te].astype("float32")
    y = y[te]
    table = rows[te].reset_index(drop=True)
    model = Booster()
    model.load_model(folder / "context.ubj")
    trees = [
        pack(json.loads(t)) for t in model.get_dump(dump_format="json", with_stats=True)
    ]
    p = score(trees, x)
    np.testing.assert_allclose(p, model.predict(DMatrix(x)), atol=2e-6)
    names = (
        FEATURES
        + CHART
        + NAMES[11:18]
        + EXTRA
        + ["View spread", "Relative views", "Upload percentile", "Like rate percentile"]
    )
    assert len(names) == x.shape[1] == 61
    bundle = dict(
        features=names,
        trees=trees,
        threshold=cfg["threshold"],
        check=dict(values=x[0].tolist(), score=float(p[0])),
    )
    bundle["version"] = (
        "context-"
        + hashlib.sha256(json.dumps(bundle, sort_keys=True).encode()).hexdigest()[:12]
    )
    study["context"] = bundle["version"]
    study["choices"]["context"] = cfg
    for k, stats in study["groups"].items():
        mask = {
            "All": np.ones(len(p), bool),
            "Latest day": table.day == table.day.max(),
            "New channels": ~table.channelId.isin(rows[tr].channelId),
            "IN + US": table.market.isin(["IN", "US"]),
        }.get(k, table.market == k)
        stats["context"] = assess(y[mask], p[mask], cfg["threshold"])
        assert stats["context"]["count"] == stats["chart"]["count"]
    cut = experiment["audit"]["cut"]
    study["contextCut"] = cut
    subset = (p >= cut) | (p <= 1 - cut)
    study["confidence"]["context"] = assess(y[subset], p[subset])
    for key in ("full", "selective"):
        a = experiment["audit"][key]
        b = (
            study["groups"]["All"]["context"]
            if key == "full"
            else study["confidence"]["context"]
        )
        assert (a["hits"], a["count"]) == (b["hits"], b["count"])
    predictions = {k: score(read(k + ".json")["trees"], x) for k in ["chart", "feed"]}
    for example in study["examples"]:
        day = example["day"]
        mask = table.day.dt.strftime("%Y-%m-%d") == day
        study["daily"][day]["context"] = assess(y[mask], p[mask], cfg["threshold"])
        # One deterministic record per day, independent of its score and label.
        i = table.loc[mask].sort_values("video_id").index[0]
        example.update(
            market=table.market.iloc[i],
            values=x[i].tolist(),
            context=float(p[i]),
            label=int(y[i]),
            feed=float(predictions["feed"][i]),
            chart=float(predictions["chart"][i]),
        )
    dump("context", bundle)
    dump("current", study)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("data", type=Path)
    p.add_argument("folder", type=Path)
    a = p.parse_args()
    export(a.data, a.folder)
