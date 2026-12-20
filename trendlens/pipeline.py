"""Training, evaluation and portable dashboard summaries."""

from __future__ import annotations

import json
import platform
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
import torch

from . import CLASSES
from .evaluate import forest, metrics, moving_average, split_time
from .graph import write_edges
from .model import fit

PROPOSED = "Temporal GNN"


def stamp(g, i):
    if g.audit["source"] in ("JODIE Reddit", "JODIE Wikipedia"):
        day, hour = divmod(i * g.hours, 24)
        return f"D{day + 1:02} {hour:02}h"
    return (g.times[0] + pd.Timedelta(hours=i * g.hours)).strftime("%Y-%m-%d %H:%M")


def forecast(g, pred):
    """Return only the next, as-yet unobserved bucket."""
    prob, est = pred
    return dict(
        cutoff=stamp(g, len(g.times)),
        end=stamp(g, len(g.times) + 1),
        topics=[
            dict(
                topic=name,
                posts=int(g.counts[-1, j]),
                trend=CLASSES[int(p.argmax())],
                **{c.lower(): round(float(v), 6) for c, v in zip(CLASSES, p)},
            )
            for j, (name, p) in enumerate(zip(g.topics, prob[-1]))
        ],
        events=[
            dict(
                event=name,
                observed=float(g.engagement[-1, j]),
                prediction=round(float(p), 4),
            )
            for j, (name, p) in enumerate(zip(g.events, est[-1]))
        ],
    )


def compact(g, split, pred):
    s = split.parts["test"]
    t = len(g.times)
    n = len(g.topics)
    m = min(t, 28)
    k = min(m, s.stop - s.start)
    overlap = g.edges[-g.history :].sum(0)
    return dict(
        **forecast(g, pred),
        times=[stamp(g, i) for i in range(t - m, t)],
        counts=g.counts[-m:].T.astype(int).tolist(),
        engagement=g.engagement[-m:].T.tolist(),
        backtest=pred[1][-k - 1 : -1].T.astype(float).round(2).tolist(),
        audience=overlap[0, :n, :n].astype(int).tolist(),
        content=overlap[1, :n, n:].astype(int).tolist(),
    )


def replay(g, split, preds):
    """Compact, aligned target/prediction pairs for interactive error analysis."""
    test = split.parts["test"]
    s = slice(max(test.start, test.stop - 64), test.stop)
    return {
        "intervals": [stamp(g, i + g.history) for i in range(s.start, s.stop)],
        "trends": split.labels[s].tolist(),
        "totals": g.engagement[g.history :][s].tolist(),
        "estimates": {
            name: {
                "trends": probs[s].argmax(-1).tolist(),
                "totals": values[s].astype(float).round(3).tolist(),
            }
            for name, (probs, values) in preds.items()
        },
    }


def save_backtest(directory, g, split, preds):
    rows = []
    for name, (probs, estimates) in preds.items():
        for part in ("validation", "test"):
            s = split.parts[part]
            for i in range(s.start, s.stop):
                stamp_i = stamp(g, i + g.history)
                for j, tag in enumerate(g.topics):
                    p = probs[i, j]
                    rows.append(
                        [
                            name,
                            part,
                            stamp_i,
                            "topic",
                            tag,
                            CLASSES[split.labels[i, j]],
                            CLASSES[int(p.argmax())],
                            float(p[2]),
                        ]
                    )
                for j, event in enumerate(g.events):
                    rows.append(
                        [
                            name,
                            part,
                            stamp_i,
                            "event",
                            event,
                            float(g.engagement[g.history + i, j]),
                            float(estimates[i, j]),
                            None,
                        ]
                    )
    pd.DataFrame(
        rows,
        columns="model split target_start type node observed predicted p_emerging".split(),
    ).to_csv(directory / "backtest.csv.gz", index=False)


def save_json(obj, path):
    Path(path).write_text(
        json.dumps(obj, allow_nan=False, ensure_ascii=False, separators=(",", ":"))
        + "\n",
        encoding="utf-8",
    )


def run(g, epochs=70, seed=42, directory=None, progress=lambda message: None):
    if not 1 <= epochs <= 500:
        raise ValueError("Choose between 1 and 500 epochs.")
    split = split_time(g)
    progress("Fitting the moving average and random forests")
    preds = {
        "Moving average": moving_average(g, split),
        "Random Forest": forest(g, split, seed),
    }
    trained = {}
    for name, graph, temporal in [
        ("Static GNN", True, False),
        ("GRU only", False, True),
        (PROPOSED, True, True),
    ]:
        progress("Training " + name)
        pred, state, trace = fit(g, split, epochs, seed, graph, temporal)
        preds[name] = pred
        trained[name] = dict(best_epoch=state["epoch"], loss=trace)
    details = dict(
        audit=g.audit,
        seed=seed,
        epochs=epochs,
        versions=dict(
            python=platform.python_version(),
            numpy=np.__version__,
            torch=torch.__version__,
            sklearn=sklearn.__version__,
            pandas=pd.__version__,
        ),
        thresholds=split.thresholds,
        training=trained,
        splits={
            name: dict(
                start=stamp(g, s.start + g.history),
                end=stamp(g, s.stop + g.history),
                n=s.stop - s.start,
            )
            for name, s in split.parts.items()
        },
        scores={
            name: {key: metrics(g, split, pred, s) for key, pred in preds.items()}
            for name, s in split.parts.items()
            if name != "train"
        },
        replay=replay(g, split, preds),
        **compact(g, split, preds[PROPOSED]),
    )
    if directory is not None:
        directory.mkdir(parents=True, exist_ok=True)
        g.save(directory)
        torch.save(state, directory / "model.pt")
        save_backtest(directory, g, split, preds)
        save_json(details, directory / "summary.json")
        save_json(forecast(g, preds[PROPOSED]), directory / "forecast.json")
    return details


def save_clean(directory, frame, g):
    directory.mkdir(parents=True, exist_ok=True)
    raw = frame.loc[frame.time < g.cutoff]
    raw.to_csv(directory / "observations.csv.gz", index=False)
    write_edges(raw, directory / "edges.csv.gz")
