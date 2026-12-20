"""Audit the shipped model on the original IN + US cohort with no channel history."""

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.special import expit
from train_global import CUTOFF, MARKETS, RELEASE, inputs, metrics, prepare, raw_market


def leaf(node, x):
    while len(node) > 2:
        node = node[3] if x[node[0]] < np.float32(node[1]) else node[4]
    return node[0]


def audit(cache):
    rows = prepare(
        pd.concat([raw_market(cache, m) for m in MARKETS], ignore_index=True)
    )
    test = rows[rows.day >= CUTOFF]
    train = rows[rows.target_day < CUTOFF]
    assert not set(train.video_id) & set(test.video_id)
    xx = inputs(test, {v: [0.5, 0, 0] for v in test.video_id})
    probs = expit([sum(leaf(tree, x) for tree in RELEASE["trees"]) for x in xx])
    report = metrics(test.event, probs)
    print(report)
    for key, metric in report.items():
        assert abs(metric - RELEASE["coldStart"][key]) < 1e-5, key


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path("data/youtube"))
    audit(parser.parse_args().cache)
