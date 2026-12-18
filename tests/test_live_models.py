"""Exercise the data boundaries behind the public dashboard without external I/O."""

import json
from pathlib import Path

import numpy as np
import pandas as pd

from live.tools.explain_graph import explain
from live.tools.train_breakout import prepare

ROOT = Path(__file__).resolve().parents[1]


def test_only_earliest_consecutive_same_market_pair_per_video():
    start = pd.Timestamp("2018-03-01", tz="UTC")
    rows = []

    def add(video, days, views, market="IN"):
        for day, count in zip(days, views, strict=True):
            rows.append(
                {
                    "video_id": video,
                    "day": start + pd.Timedelta(days=day),
                    "market": market,
                    "views": count,
                    "published": start,
                }
            )

    accepted = "12345678901"
    add(accepted, [0, 0, 1, 2], [1000, 1000, 1500, 1600])
    add(accepted, [1, 2], [1500, 1600], "US")
    add("22222222222", [0, 2], [100, 200])
    add("33333333333", [0, 1], [100, 50])
    add("44444444444", [0], [100])
    add("44444444444", [1], [300], "US")
    add("55555555555", [17, 18], [100, 300])
    add("short", [0, 1], [100, 200])
    result = prepare(pd.DataFrame(rows))
    assert result.video_id.tolist() == [accepted]
    assert result.iloc[0].market == "IN"
    assert result.iloc[0].hours == 12
    assert result.iloc[0].event
    assert result.iloc[0].target_day == start + pd.Timedelta(days=1)


def test_graph_explanations_come_from_committed_checkpoint():
    saved = json.loads((ROOT / "live/models/graph-attribution.json").read_text())
    measured = explain()
    assert set(measured) == {"Shared authors", "Shared posts"}
    for relation in measured:
        for key in ("forecastDelta", "emergingDelta"):
            row = measured[relation][key]
            assert len(row) == 48
            np.testing.assert_allclose(row, saved[relation][key], atol=0.002)
