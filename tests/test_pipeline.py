import gzip
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import torch

from trendlens.data import clean, demo, load_csv
from trendlens.evaluate import classify, split_time
from trendlens.graph import build, write_edges
from trendlens.model import TemporalGNN, fit, inputs, restore
from trendlens.pipeline import forecast, run


def test_cleaning_and_privacy(tmp_path):
    df = pd.DataFrame(
        [
            (
                "2026-05-01T10:00:00+05:30",
                "a",
                "alice",
                " #AI|ai | #Code",
                "Launch",
                3,
                "private",
            ),
            ("2026-05-01T10:00:00+05:30", "a", "alice", "ai", "Launch", 75, "copy"),
            ("bad", "b", "b", "x", "x", 1, ""),
            ("2026-05-01", "c", "", "", "Launch", "", "#AI #AI"),
            ("2026-05-01", "d", "", "ai", "Launch", 0, ""),
            ("2026-05-01", "e", "u", "ai", "Launch", -9, ""),
        ],
        columns="timestamp post_id user_id topics event engagement text".split(),
    )
    x, a = clean(df)
    assert len(x) == 3 and a["duplicates"] == 1 and a["invalid"] == 2
    assert x.iloc[-1].time.hour == 4 and x.iloc[-1].topics == "ai|code"
    assert x.iloc[0].topics == "ai" and x.iloc[0].engagement == 0
    assert x.author.nunique() == 3 and "private" not in x.to_csv()
    out = tmp_path / "edges.csv.gz"
    write_edges(x, out)
    with gzip.open(out, "rt") as f:
        data = f.read()
    assert "alice" not in data and ",contains,t:code" in data
    assert data.count(",authors,") == len(x) and data.count(",belongs_to,") == len(x)


def test_schema():
    with pytest.raises(ValueError, match="Missing columns"):
        clean(pd.DataFrame())
    with pytest.raises(ValueError, match="complete windows"):
        x, a, end = demo(days=3)
        build(x, a, end)


def test_projection_and_totals():
    x, a, end = demo(days=8)
    g = build(x, a, end)
    assert np.allclose(g.edges, g.edges.transpose(0, 1, 3, 2))
    assert np.all(np.diagonal(g.edges, axis1=2, axis2=3) == 0)
    assert g.engagement.sum() == x.engagement.sum()
    assert g.counts.sum() == x.tags.sum()
    assert g.edges[0, 0].sum() > 0 and g.edges[0, 1].sum() > 0
    assert g.audit["edge_rows"] == 2 * len(x) + x.tags.sum()


def test_split_targets_and_boundaries():
    x, a, end = demo(days=10)
    g = build(x, a, end)
    s = split_time(g)
    train, val, test = s.parts.values()
    assert train.start == 0 and train.stop == val.start and val.stop == test.start
    assert test.stop + g.history == len(g.times)
    assert classify(np.array([-0.4, -0.2, 0.2, 0.4]), (-0.2, 0.2)).tolist() == [
        0,
        1,
        1,
        2,
    ]
    expected = np.diff(np.log1p(g.counts), axis=0)[g.history - 1 :]
    np.testing.assert_array_equal(s.labels, classify(expected, s.thresholds))


def test_future_cannot_change_training_or_previous_predictions():
    x, a, end = demo(days=12)
    g = build(x, a, end)
    s = split_time(g)
    cut = s.parts["test"].start + g.history
    future = x.time >= g.times[cut]
    x.loc[future, "engagement"] += 800
    x.loc[future, "topics"] = "later"
    h = build(x, a, end)
    t = split_time(h)
    assert h.topics == g.topics and "later" not in h.topics
    np.testing.assert_equal(g.features[:cut], h.features[:cut])
    np.testing.assert_equal(g.edges[:cut], h.edges[:cut])
    np.testing.assert_equal(s.mean, t.mean)
    np.testing.assert_equal(s.std, t.std)
    assert s.thresholds == t.thresholds
    p, _, _ = fit(g, s, 3, 7)
    q, _, _ = fit(h, t, 3, 7)
    for u, v in zip(p, q):
        np.testing.assert_allclose(
            u[: cut - g.history + 1], v[: cut - g.history + 1], atol=1e-6
        )


def test_graph_changes_both_outputs():
    g = build(*demo(days=7))
    s = split_time(g)
    x, a, e = inputs(g, s.mean, s.std)
    torch.manual_seed(3)
    model = TemporalGNN(x.shape[-1], 12, len(g.topics), g.history)
    for u, v in zip(model(x, a, e), model(x, torch.zeros_like(a), e)):
        assert not torch.allclose(u, v)


def test_csv_training_and_roundtrip(tmp_path):
    x, a = load_csv(Path("examples/campus.csv"))
    g = build(x, a)
    assert g.cutoff == x.time.max().floor("6h")
    d = run(g, epochs=2, directory=tmp_path)
    assert len(d["scores"]["test"]) == 5
    assert d["splits"]["test"]["end"] == d["cutoff"]
    assert all(
        abs(sum(t[name] for name in ("emerging", "stable", "declining")) - 1) < 2e-6
        for t in d["topics"]
    )
    state = torch.load(tmp_path / "model.pt", weights_only=True)
    f = forecast(g, restore(g, state))
    assert f == json.loads((tmp_path / "forecast.json").read_text())
    assert all(e["prediction"] >= 0 for e in f["events"])
    backtest = pd.read_csv(tmp_path / "backtest.csv.gz")
    assert f["cutoff"] not in set(backtest.target_start)
    assert set(backtest.split) == {"test", "validation"}


def test_bundled_reddit_checkpoint():
    from trendlens.evaluate import metrics
    from trendlens.graph import benchmark
    from trendlens.model import seed_all

    seed_all(42)
    g = benchmark()
    assert g.audit["covered"] == g.counts.sum() == 422774
    assert g.counts.shape == (124, 48)
    assert np.array_equal(g.engagement, g.counts)
    state = torch.load("results/reddit.pt", map_location="cpu", weights_only=True)
    pred = restore(g, state)
    s = split_time(g)
    result = metrics(g, s, pred, s.parts["test"])
    expected = json.loads(Path("results/reddit.json").read_text(encoding="utf-8"))
    for metric in ["mae", "rmse", "macro_f1", "spearman"]:
        assert result[metric] == pytest.approx(
            expected["scores"]["test"]["Temporal GNN"][metric], abs=1e-4
        )


@pytest.mark.parametrize("dataset", ["campus", "reddit"])
def test_replay_agrees_with_test_scores(dataset):
    result = json.loads(Path(f"results/{dataset}.json").read_text(encoding="utf8"))
    data = result["replay"]
    assert data["intervals"][-1] == result["times"][-1]
    assert result["cutoff"] not in data["intervals"]
    for name, est in data["estimates"].items():
        true = np.asarray(data["trends"])
        pred = np.asarray(est["trends"])
        cm = np.zeros((3, 3), dtype=int)
        np.add.at(cm, (true, pred), 1)
        metrics = result["scores"]["test"][name]
        assert cm.tolist() == metrics["confusion"]
        error = np.asarray(data["totals"]) - np.asarray(est["totals"])
        assert np.abs(error).mean() == pytest.approx(metrics["mae"], abs=0.001)
