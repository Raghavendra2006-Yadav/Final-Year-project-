"""Small deterministic tests for the offline experiment and read-only live audit."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import recall_lab as lab  # noqa: E402
from audit_paired import check  # noqa: E402


def sample():
    day = lab.utc("2021-01-01")
    return pd.DataFrame(
        [
            dict(
                video_id="abcdefghijk",
                market="IN",
                day=day + pd.Timedelta(days=i),
                published=day,
                views=v,
                likes=1,
                channel_title="test",
                title="Video",
            )
            for i, v in [(0, 100), (1, 152), (1, 150), (2, 170)]
        ]
    )


def test_observed_growth_separated_from_predictors():
    p = lab.pairs(sample())
    assert p.next_views.tolist() == [150, 170]
    q = p.iloc[[0]].copy()
    q["day"] += pd.Timedelta(days=2)
    rows = pd.concat([p, q])
    x = lab.growth(rows, p.iloc[:1])
    assert not x[:2].any()
    assert x[2, 0] == pytest.approx(np.log(1.5))
    changed = rows.assign(next_views=999999, event=False)
    np.testing.assert_array_equal(
        lab.features(rows, p.iloc[:1]), lab.features(changed, p.iloc[:1])
    )


def test_no_duplicate_training_labels():
    p = lab.pairs(sample())
    with pytest.raises(ValueError):
        lab.growth(p, p)


def test_strict_calibration_gap_and_first_only():
    x = pd.DataFrame(
        {
            "day": pd.to_datetime(
                [
                    "2021-03-01",
                    "2021-04-01",
                    "2021-04-30",
                    "2021-05-01",
                    "2021-05-04",
                    "2021-05-31",
                    "2021-06-01",
                ],
                utc=True,
            ),
            "market": "IN",
            "video_id": list("abcdbef"),
        }
    )
    x["target_day"] = x.day + pd.Timedelta(days=1)
    first, dev, cal, tune, train = lab.masks(x, lab.utc("2021-06-01"))
    assert x[cal].video_id.tolist() == ["b"]
    assert x[tune].video_id.tolist() == ["d"]
    assert not first.iloc[4] and train.sum() == 5 and dev.sum() == 1


def test_fixed_validation_threshold():
    assert lab.choose_threshold([0, 1, 1], np.array([0.1, 0.3, 0.8])) == 0.3
    r = lab.metrics([0, 1, 1], [0.1, 0.3, 0.8], 0.3)
    assert r["f1"] == 1 and r["tp"] == 2 and r["majority"] == 2 / 3
    assert lab.metrics([0, 0, 1], [0, 0, 0], 0.5)["f1"] == 0


def test_calibration_extrapolation():
    for f in lab.calibrators([0, 0, 1, 1], np.array([0.1, 0.4, 0.5, 0.7])).values():
        p = f(np.array([0.0, 0.25, 1.0]))
        assert np.all((p >= 0) & (p <= 1)) and np.all(np.diff(p) >= 0)


def test_channel_bootstrap_same_calls():
    x = lab.pairs(sample())
    p = np.array([False, True])
    d = lab.paired_delta(x, p, p)
    assert d["delta_ci95"]["recall"] == [0, 0]


def test_selection_does_not_require_test_predictions():
    rng = np.random.default_rng(42)
    x = rng.normal(size=(360, 30)).astype(np.float32)
    y = (x[:, 0] > 0).astype(int)
    train = pd.DataFrame(dict(event=y[:240], day=lab.utc("2020-01-01"), market="US"))
    grid, chosen, _ = lab.select(
        x[:240], train, np.ones(240, bool), x[240:300], y[240:300], x[300:], y[300:]
    )
    assert len(grid) == 48 and chosen["selected"]["f1"] == max(r["f1"] for r in grid)


def test_pairs_ignore_expired_and_mismatched():
    now = 100000000
    items = []
    for v in [lab.RELEASE["version"], lab.MODEL["version"]]:
        for i in range(4):
            items.append(
                dict(
                    version=v,
                    id=i,
                    views=10,
                    goal=15,
                    captured=0,
                    due=86400000,
                    observed=86400001,
                    actual=15,
                    score=0.7,
                )
            )
    items[1]["actual"] = items[5]["actual"] = None
    items[2]["observed"] = 92000000
    items[3]["goal"] = 16
    r = check(items, now)
    assert (r["paired"], r["checked"], r["unknown"], r["inconsistent"]) == (3, 1, 1, 1)
    assert r["candidate_paired"]["tp"] == 1


def test_no_settled_pairs_no_metrics():
    assert check([], 1000)["candidate_paired"] is None
