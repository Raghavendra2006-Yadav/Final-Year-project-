"""Build chronological typed graphs and project them onto forecast nodes."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix

FEATURES = (
    "log_posts",
    "log_engagement",
    "log_authors",
    "engagement_rate",
    "log_words",
    "tags_per_post",
    "audience_degree",
    "content_degree",
    "repeat_fraction",
    "delta_posts",
    "delta_engagement",
    "idle_windows",
    "hour_sin",
    "hour_cos",
    "is_event",
)


@dataclass
class Graph:
    topics: list[str]
    events: list[str]
    times: pd.DatetimeIndex
    hours: int
    history: int
    features: np.ndarray  # time, node, feature
    edges: np.ndarray  # time, relation, node, node
    counts: np.ndarray  # topic activity
    engagement: np.ndarray  # event engagement
    audit: dict

    @property
    def cutoff(self):
        return self.times[-1] + pd.Timedelta(hours=self.hours)

    def save(self, directory: Path):
        np.savez_compressed(
            directory / "graph.npz",
            topics=self.topics,
            events=self.events,
            times=self.times.astype(str).to_numpy(dtype=str),
            features=self.features,
            edges=self.edges,
            counts=self.counts,
            engagement=self.engagement,
            feature_names=FEATURES,
            relations=["shared_author", "shared_post"],
        )


def benchmark(name="reddit"):
    """Load the compact aggregate view; no raw posts or author IDs required."""
    if name not in ("reddit", "charts", "wikipedia", "december"):
        raise ValueError("Unknown benchmark")
    root = Path(__file__).resolve().parents[1]
    reports = root / "results" if name == "reddit" else root / "live" / "models"
    audit = json.loads((reports / f"{name}.json").read_text(encoding="utf-8"))["audit"]
    with np.load(root / "results" / f"{name}.npz", allow_pickle=False) as data:
        if tuple(data["feature_names"]) != FEATURES:
            raise ValueError("Benchmark feature version mismatch.")
        return Graph(
            data["topics"].tolist(),
            data["events"].tolist(),
            pd.to_datetime(data["times"].tolist(), utc=True),
            audit["hours"],
            audit["history"],
            data["features"],
            data["edges"],
            data["counts"],
            data["engagement"],
            audit,
        )


def write_edges(frame, path):
    """Stream a typed edge list without storing free text or external IDs."""
    import gzip

    with gzip.open(path, "wt", encoding="utf-8", newline="") as out:
        out.write("time,src,relation,dst\n")
        for r in frame.itertuples():
            t = r.time.isoformat()
            out.write(f"{t},u:{r.author},authors,p:{r.post}\n")
            out.write(f"{t},p:{r.post},belongs_to,e:{r.event}\n")
            for tag in r.topics.split("|"):
                out.write(f"{t},p:{r.post},contains,t:{tag}\n")


def incidence(node, member, n):
    """Count distinct shared members. Repeated activity is a feature, not an extra link."""
    unique, index = np.unique(member, return_inverse=True)
    matrix = csr_matrix(
        (np.ones(len(node), dtype=np.float32), (node, index)), shape=(n, len(unique))
    )
    matrix.data.fill(1)
    overlap = (matrix @ matrix.T).toarray()
    degree = overlap.diagonal().copy()
    np.fill_diagonal(overlap, 0)
    return degree, overlap


def cohort(series, limit):
    freq = series.value_counts(sort=False)
    return sorted(freq.index, key=lambda k: (-freq[k], k))[:limit]


def build(frame, audit, end=None, hours=6, history=8, limit=48, fixed=None):
    """Freeze a cohort at the first forecast. No future data chooses nodes."""
    if (
        hours not in (1, 3, 6, 12, 24)
        or not 2 <= history <= 96
        or not 1 <= limit <= 100
    ):
        raise ValueError(
            "Choose 1/3/6/12/24 hours, 2–96 history windows and 1–100 nodes per type."
        )
    width = pd.Timedelta(hours=hours)
    start = frame.time.min().floor(width)
    end = (
        pd.to_datetime(end, utc=True)
        if end is not None
        else frame.time.max().floor(width)
    )
    if (
        pd.isna(end)
        or end.floor(width) != end
        or end <= start
        or end > frame.time.max() + width
    ):
        raise ValueError(
            "Use a UTC-aligned end immediately after the final observation or an earlier cutoff."
        )
    steps = (end - start) // width
    if steps < history + (0 if fixed else 12):
        raise ValueError(
            f"Need at least {history + (0 if fixed else 12)} complete windows. Check timestamps or reduce window width."
        )
    if steps > 4096:
        raise ValueError(
            "More than 4096 windows. Increase the interval or trim the date range."
        )
    times = pd.date_range(start, periods=steps, freq=width)
    x = frame.loc[frame.time < end].copy()
    x["bucket"] = (x.time - start) // width
    early = x[x.bucket < history]
    if fixed is None:
        topics = cohort(early.topics.str.split("|").explode(), limit)
        events = cohort(early.event, limit)
    else:
        topics, events = fixed
    nt, ne = len(topics), len(events)
    n = nt + ne
    if not nt or not ne:
        raise ValueError("No topics or events in the initial observation period.")
    if steps * n * n > 24_000_000:
        raise ValueError("Large dense graph. Reduce --limit or use wider windows.")
    tmap = {v: i for i, v in enumerate(topics)}
    emap = {v: i + nt for i, v in enumerate(events)}
    edges = np.zeros((steps, 2, n, n), np.float32)
    raw = np.zeros((steps, n, 5), np.float32)
    used = 0
    for i, b in x.groupby("bucket", sort=False):
        tag = b.topics.str.split("|").explode().map(tmap)
        event = b.event.map(emap)
        nodes = pd.concat([tag, event]).dropna().astype(int)
        if nodes.empty:
            continue
        used += nodes.index.nunique()
        rows = b.loc[nodes.index]
        idx = nodes.to_numpy()
        authors, edges[i, 0] = incidence(idx, rows.author.to_numpy(), n)
        count, edges[i, 1] = incidence(idx, rows.post.to_numpy(), n)
        raw[i, :, 0], raw[i, :, 2] = count, authors
        for j, c in ((1, "engagement"), (3, "words"), (4, "tags")):
            raw[i, :, j] = np.bincount(idx, weights=rows[c], minlength=n)
    if not used:
        raise ValueError("No observations match the saved node cohort.")
    count, total, authors, words, tags = raw.transpose(2, 0, 1)
    posts, eng = np.log1p(count), np.log1p(total)
    rates = count.clip(min=1)
    last = np.arange(steps)[:, None]
    idle = last - np.maximum.accumulate(np.where(count > 0, last, -1), axis=0)
    phase = times.hour.to_numpy()[:, None] * 2 * np.pi / 24
    features = np.stack(
        np.broadcast_arrays(
            posts,
            eng,
            np.log1p(authors),
            np.log1p(total / rates),
            np.log1p(words / rates),
            tags / rates,
            np.log1p((edges[:, 0] > 0).sum(-1)),
            np.log1p((edges[:, 1] > 0).sum(-1)),
            (count - authors) / rates,
            np.diff(posts, axis=0, prepend=0),
            np.diff(eng, axis=0, prepend=0),
            np.log1p(idle),
            np.sin(phase),
            np.cos(phase),
            np.arange(n) >= nt,
        ),
        axis=-1,
    ).astype(np.float32)
    meta = dict(
        audit,
        clean=len(frame),
        observed=len(x),
        covered=used,
        users=int(x.author.nunique()),
        windows=steps,
        hours=hours,
        history=history,
        topics=nt,
        events=ne,
        zero_windows=int((count.sum(1) == 0).sum()),
        edge_rows=int(2 * len(x) + x.tags.sum()),
    )
    return Graph(
        topics,
        events,
        times,
        hours,
        history,
        features,
        edges,
        count[:, :nt],
        total[:, nt:],
        meta,
    )
