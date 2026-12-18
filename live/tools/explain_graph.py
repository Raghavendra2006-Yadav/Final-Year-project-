"""Ablate each message type and measure changes in the saved TGNN outputs."""

import json
import sys
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


def explain():
    from trendlens.graph import benchmark
    from trendlens.model import TemporalGNN, inputs, predict, seed_all

    seed_all(42)
    graph = benchmark()
    state = torch.load(
        ROOT / "results/reddit.pt", map_location="cpu", weights_only=True
    )
    net = TemporalGNN(**state["config"])
    net.load_state_dict(state["weights"])
    x, a, e = inputs(graph, state["mean"].numpy(), state["std"].numpy())
    p0, y0 = predict(net, (x, a, e))
    result = {}
    for i, label in enumerate(["Shared authors", "Shared posts"]):
        mask = a.clone()
        mask[:, i] = 0
        p, y = predict(net, (x, mask, e))
        result[label] = {
            "emergingDelta": (p0[-1, :, 2] - p[-1, :, 2])
            .astype(float)
            .round(6)
            .tolist(),
            "forecastDelta": (y0[-1] - y[-1]).astype(float).round(4).tolist(),
        }
    return result


if __name__ == "__main__":
    (ROOT / "live/models/graph-attribution.json").write_text(
        json.dumps(explain(), indent=1) + "\n"
    )
