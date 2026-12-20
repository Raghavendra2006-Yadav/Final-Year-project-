"""Regression tests for the training contract, run with the ML dependencies."""

import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from train_expanded import daily_pairs, design, new_market  # noqa: E402


def sample():
    day = pd.Timestamp("2021-04-01", tz="UTC")
    rows = [
        dict(
            day=day + pd.Timedelta(days=d),
            video_id="abcdefghijk",
            views=views,
            published=day,
            market=market,
            channel_title="testing",
            likes=1,
            title="A #Short!",
        )
        for market in ("IN", "US")
        for d, views in [(0, 100), (0, 102), (1, 150), (2, 180), (4, 201), (5, 190)]
    ]
    return daily_pairs(pd.DataFrame(rows))


def test_duplicate_market_and_dates_do_not_multiply_pairs():
    rows = sample()
    assert rows.market.tolist() == ["IN", "IN"]
    assert rows.event.tolist() == [True, False]
    assert rows.views.tolist() == [100, 150]


def test_prior_cannot_learn_from_same_day_outcome():
    rows = sample()
    x, _ = design(rows, rows.iloc[:1])
    assert x.shape == (2, 21)
    assert not x[:, 12].any()
    next_day = rows.iloc[-1:].copy()
    next_day["day"] += pd.Timedelta(days=1)
    x, _ = design(next_day, rows.iloc[:1])
    assert x[0, 12] == 1
    assert x[0, 11] == pytest.approx(0.6)


def test_truncated_csv_cannot_enter_training(tmp_path):
    path = tmp_path / "US.csv"
    path.write_text(
        "video_id,title,publishedAt,channelTitle,trending_date,view_count,likes\n"
    )
    with pytest.raises(ValueError, match="Missing rows"):
        new_market(path, "US", pd.Timestamp("2021-08-01", tz="UTC"))
