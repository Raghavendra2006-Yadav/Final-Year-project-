import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from evaluate_launches import features
from train_current import assess, cohort, matrix, partitions


def synthetic():
    d = pd.Timestamp("2026-12-12", tz="UTC")
    return pd.DataFrame(
        [
            dict(
                video_id="abcdefghijk",
                day=d + pd.Timedelta(days=i),
                published=d,
                channel_title="demo",
                title="LIVE | Game 4 🔴",
                market="IN",
                likes=1200,
                views=v,
                comment_count=10,
                categoryId="20",
                position=1,
                reach=1,
                best=1,
            )
            for i, v in enumerate((100000, 150000))
        ]
    )


def test_followup_does_not_change_features():
    d = synthetic()
    a = cohort(d)
    d.loc[1, ["views", "likes", "title", "comment_count"]] = [110000, 10, "Other", 1]
    b = cohort(d)
    assert a.event.iloc[0] and not b.event.iloc[0]
    np.testing.assert_array_equal(matrix(a), matrix(b))
    assert matrix(a).shape == (1, 41)


def test_boundary_days_and_unique_videos():
    dates = pd.to_datetime([f"2026-12-{i}" for i in (14, 15, 16, 18, 19, 20)], utc=True)
    rows = pd.DataFrame(
        dict(
            day=dates,
            target_day=dates + pd.Timedelta(days=1),
            video_id=range(len(dates)),
        )
    )
    dev, val, tr, te = partitions(rows)
    assert (dev.sum(), val.sum(), tr.sum(), te.sum()) == (1, 2, 4, 1)
    rows.loc[5, "video_id"] = 0
    with pytest.raises(ValueError):
        partitions(rows)


def test_event_windows_do_not_overlap():
    c = [dict(created_at_i=t, parent_id=42) for t in [-1, 0, 7199, 7200, 86399, 86400]]
    x, y = features("42", 0, c)
    assert (x[:2], y) == ([2, 2], 2)
    assert features("42", 0, [])[1] == 0


def test_threshold_and_no_positive_guard():
    assert assess([], []) is None
    s = assess([0, 0], [0.54, 0.55], 0.55)
    assert s["fp"] == 1 and s["tn"] == 1 and s["rocAuc"] is None


def test_context_features_ignore_changed_target(tmp_path):
    from challenge import design_context
    from current_data import MARKETS
    from train_current import TEST

    d = synthetic()
    frames = []
    for market in MARKETS:
        rows = d.assign(
            market=market,
            channelId="one",
            trending_date=d.day.astype(str),
            publishedAt=d.published.astype(str),
        )
        rows = rows.rename(
            columns=dict(views="view_count", channel_title="channelTitle")
        )
        frames.append(rows)
    raw = pd.concat(frames, ignore_index=True)
    path = tmp_path / "example.parquet"
    raw.to_parquet(path)
    *_, y, x = design_context(path, TEST)
    raw.loc[raw.day == raw.day.max(), "view_count"] = 100010
    raw.to_parquet(path)
    *_, z, w = design_context(path, TEST)
    assert y.tolist() == [1] and z.tolist() == [0]
    assert x["relative"].shape == (1, 61)
    np.testing.assert_array_equal(x["relative"], w["relative"])
