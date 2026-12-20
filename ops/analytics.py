"""Explore links in public topics. Nodes represent feeds and words, never users."""

import re
from collections import Counter, defaultdict


def topic_graph(packets):
    import torch
    from torch_geometric.data import Data
    from torch_geometric.utils import scatter

    links = defaultdict(Counter)
    latest = 0
    for p in packets:
        if p["source"] != "live":
            continue
        latest = max(latest, p["at"])
        source = p["key"] if p["key"] in {"hn", "bluesky", "mastodon"} else "youtube"
        for r in p["rows"]:
            title = r.get("title", r.get("name", "")).casefold()
            for word in set(re.findall(r"[^\W\d_]{3,}", title)):
                if word not in {
                    "the",
                    "for",
                    "this",
                    "from",
                    "into",
                    "and",
                    "are",
                    "with",
                    "what",
                    "you",
                    "new",
                    "that",
                    "how",
                    "why",
                    "can",
                    "your",
                    "has",
                    "news",
                    "live",
                    "today",
                }:
                    links[word][source] += 1
    shared = sorted(k for k, v in links.items() if len(v) > 1)
    sources = sorted({s for word in shared for s in links[word]})
    if not shared:
        return {"at": latest, "edges": [], "topics": []}
    edges = [
        (sources.index(s), i + len(sources), n)
        for i, k in enumerate(shared)
        for s, n in links[k].items()
    ]
    a, b, weights = torch.tensor(edges, dtype=torch.long).T
    graph = Data(
        edge_index=torch.stack([a, b]),
        edge_weight=weights,
        num_nodes=len(sources) + len(shared),
    )
    counts = scatter(
        graph.edge_weight, graph.edge_index[1], dim_size=graph.num_nodes, reduce="sum"
    )
    names = sources + shared
    topics = [
        {
            "topic": k,
            "platforms": len(links[k]),
            "mentions": int(counts[i + len(sources)]),
        }
        for i, k in enumerate(shared)
    ]
    return {
        "at": latest,
        "edges": [[names[a], names[b], n] for a, b, n in edges],
        "topics": sorted(topics, key=lambda r: -r["mentions"]),
    }


def monitor(records):
    import pandas as pd

    if len(records) < 100:
        return {"status": "collecting", "count": len(records)}
    data = pd.DataFrame(records).sort_values("captured")
    data = data[data.version == data.version.iloc[-1]]
    split = data.captured.iloc[len(data) // 2]
    cols = ["views", "base"]
    ref = data[data.captured < split][cols]
    cur = data[data.captured >= split][cols]
    if min(len(ref), len(cur)) < 50:
        return {"status": "collecting", "count": len(data)}
    from evidently.metric_preset import DataDriftPreset
    from evidently.report import Report

    report = Report(metrics=[DataDriftPreset()])
    report.run(reference_data=ref, current_data=cur)
    metric = report.as_dict()["metrics"][0]["result"]
    return {
        "status": "measured",
        "reference": len(ref),
        "current": len(cur),
        "drift": bool(metric["dataset_drift"]),
        "share": float(metric["share_of_drifted_columns"]),
    }
