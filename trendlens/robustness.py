"""Repeat the same temporal holdout with multiple initialization seeds."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from .graph import benchmark
from .pipeline import run


def repeat(seeds=(7, 17, 42, 73, 101)):
    graph = benchmark()
    rows = []
    for seed in seeds:
        print(f"Benchmark seed {seed}", flush=True)
        result = run(graph, seed=seed)
        for model, score in result["scores"]["test"].items():
            rows.append(
                {
                    "seed": seed,
                    "model": model,
                    **{k: score[k] for k in ("macro_f1", "mae", "rmse", "spearman")},
                }
            )
    return pd.DataFrame(rows)


if __name__ == "__main__":
    frame = repeat()
    directory = Path("runs/robustness")
    directory.mkdir(exist_ok=True, parents=True)
    frame.to_csv(directory / "seeds.csv", index=False)
    stats = frame.drop(columns="seed").groupby("model", sort=False).agg(["mean", "std"])
    print(stats.to_string())
    print("Std is sample variation across seeds on one fixed holdout.")
