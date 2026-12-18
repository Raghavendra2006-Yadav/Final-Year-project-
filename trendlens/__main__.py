"""Run `python -m trendlens --help` from the repository root."""

import argparse
import json
from pathlib import Path

import pandas as pd
import torch

from .data import demo, load_csv, reddit
from .graph import benchmark, build
from .model import restore, seed_all
from .pipeline import forecast, run, save_clean, save_json


def main():
    parser = argparse.ArgumentParser(
        description="TrendLens • forecast the next complete interval"
    )
    parser.add_argument("source", choices=("demo", "reddit", "csv", "benchmark"))
    parser.add_argument(
        "--input", type=Path, help="Local CSV, or cache path for JODIE Reddit"
    )
    parser.add_argument(
        "--end",
        help="UTC observation end, exclusive. CSV defaults to dropping the last partial bin.",
    )
    parser.add_argument("--hours", type=int, default=6)
    parser.add_argument("--history", type=int, default=8)
    parser.add_argument(
        "--limit",
        type=int,
        default=48,
        help="Max nodes per output type in the frozen cohort",
    )
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--epochs", type=int, default=70)
    parser.add_argument(
        "--out", type=Path, help="Local directory (default runs/<source>)"
    )
    parser.add_argument(
        "--checkpoint",
        type=Path,
        help="Inference only, reusing a compatible trained model",
    )
    parser.add_argument(
        "--skip-tables", action="store_true", help="Skip observation and edge exports"
    )
    opts = parser.parse_args()
    out = opts.out or Path("runs") / opts.source
    bundled = opts.source == "benchmark"
    if bundled:
        if (
            opts.input
            or opts.end
            or (opts.hours, opts.history, opts.limit) != (6, 8, 48)
        ):
            parser.error(
                "The benchmark has fixed windows and nodes. Use reddit to rebuild."
            )
        g = benchmark()
    elif opts.source == "csv":
        if not opts.input:
            parser.error("csv requires --input")
        frame, audit = load_csv(opts.input)
        end = None
    elif opts.source == "reddit":
        frame, audit, end = reddit(opts.input or Path("data/reddit.csv"))
    else:
        frame, audit, end = demo()
    if opts.checkpoint:
        seed_all(opts.seed)
        state = torch.load(opts.checkpoint, map_location="cpu", weights_only=True)
        if not bundled:
            g = build(
                frame,
                audit,
                opts.end or end,
                state["hours"],
                state["config"]["history"],
                fixed=(state["topics"], state["events"]),
            )
        if g.cutoff < pd.Timestamp(state["cutoff"]):
            parser.error("Inference cannot predate the original observation end.")
        result = forecast(g, restore(g, state))
        out.mkdir(parents=True, exist_ok=True)
        save_json(result, out / "inference.json")
        print("Wrote", out / "inference.json")
        return
    if not bundled:
        g = build(frame, audit, opts.end or end, opts.hours, opts.history, opts.limit)
    print(json.dumps(g.audit, indent=2), flush=True)
    if not opts.skip_tables and not bundled:
        save_clean(out, frame, g)
    report = run(g, opts.epochs, opts.seed, out, lambda s: print(s, flush=True))
    print(
        pd.DataFrame(report["scores"]["test"])
        .T[["macro_f1", "mae", "rmse", "spearman"]]
        .to_string()
    )
    print("Saved", out / "summary.json")


if __name__ == "__main__":
    main()
