"""Input adapters. A row is a time-local observation, never a lifetime total."""

from __future__ import annotations

import hashlib
import os
import re
import unicodedata
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

JODIE_URL = "https://snap.stanford.edu/jodie/reddit.csv"
JODIE_SIZE = 2368348656
JODIE_HASH = "6b86be2f57c826b36ad2393eb482dc155fb4c1bf62d1074371e6a9e95b42314c"
DAY = pd.Timedelta(days=1)
ORIGIN = pd.Timestamp(0, tz="UTC")  # Relative time only for JODIE.


def sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def download_reddit(path: Path):
    """Resume the official download. Verify the complete file before using it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        part = path.with_suffix(".partial")
        size = part.stat().st_size if part.exists() else 0
        if size < JODIE_SIZE:
            request = urllib.request.Request(
                JODIE_URL, headers={"Range": f"bytes={size}-"}
            )
            with urllib.request.urlopen(request, timeout=120) as response:
                mode = "ab" if response.status == 206 else "wb"
                with part.open(mode) as out:
                    while chunk := response.read(2**20):
                        out.write(chunk)
        if part.stat().st_size != JODIE_SIZE or sha256(part) != JODIE_HASH:
            raise ValueError(
                "Incomplete or changed Reddit file. Check the partial file before retrying."
            )
        os.replace(part, path)
    elif path.stat().st_size != JODIE_SIZE or sha256(path) != JODIE_HASH:
        raise ValueError(
            "Reddit checksum mismatch. Keep your data and supply a fresh --input path."
        )


def reddit(path: Path):
    download_reddit(path)
    # The fourth field is a future state label. Explicitly discard it and
    # upstream text features whose training period we cannot control.
    raw = pd.read_csv(
        path,
        header=None,
        skiprows=1,
        usecols=[0, 1, 2],
        names=["user", "community", "seconds"],
    )
    if (
        len(raw) != 672447
        or raw.isna().any().any()
        or raw.duplicated().any()
        or not raw.seconds.is_monotonic_increasing
    ):
        raise ValueError("Unexpected JODIE Reddit file.")
    community = raw.community.astype(str).str.zfill(3)
    frame = pd.DataFrame(
        dict(
            time=ORIGIN + pd.to_timedelta(raw.seconds, unit="s"),
            author=raw.user.astype("int64"),
            post=np.arange(len(raw)),
            topics="community-" + community,
            event="discussion-" + community,
            engagement=1.0,
            words=0,
            tags=1,
        )
    )
    return (
        frame,
        {
            "source": "JODIE Reddit",
            "rows": len(frame),
            "invalid": 0,
            "duplicates": 0,
            "missing_author": 0,
            "recovered_topics": 0,
            "missing_engagement": 0,
            "sha256": JODIE_HASH,
        },
        ORIGIN + 31 * DAY,
    )


def normalize(s: str) -> str:
    """Canonical, display-safe topic or event key. Keep Unicode letters."""
    s = unicodedata.normalize("NFKC", s).casefold().strip().lstrip("#")
    return re.sub(r"[^\w]+", "-", s).strip("-_")[:60]


def clean(raw: pd.DataFrame, source="Custom CSV"):
    required = {"timestamp", "post_id", "user_id", "topics", "event", "engagement"}
    if missing := required.difference(raw.columns):
        raise ValueError("Missing columns: " + ", ".join(sorted(missing)))
    x = raw.copy().fillna("").astype(str)
    x["text"] = x["text"] if "text" in x else ""
    for c in ["post_id", "user_id", "topics", "event", "engagement"]:
        x[c] = x[c].str.strip()
    x["time"] = pd.to_datetime(x.timestamp, utc=True, errors="coerce", format="mixed")
    x["event"] = x.event.map(normalize)
    blank = x.topics.eq("")
    x.loc[blank, "topics"] = x.loc[blank, "text"].str.findall(r"#(\w+)").str.join("|")
    x["topics"] = x.topics.map(
        lambda s: "|".join(
            dict.fromkeys(key for part in s.split("|") if (key := normalize(part)))
        )
    )
    x["words"] = x.text.str.count(r"\w+").clip(upper=10000)
    x["tags"] = x.topics.str.count(r"\|") + 1
    absent = x.engagement.eq("")
    x["engagement"] = pd.to_numeric(x.engagement.mask(absent, "0"), errors="coerce")
    valid = (
        x.time.notna()
        & x.post_id.ne("")
        & x.topics.ne("")
        & x.event.ne("")
        & x.engagement.between(0, 1e12)
        & (x.tags <= 20)
    )
    audit = dict(
        source=source,
        rows=len(x),
        invalid=int((~valid).sum()),
        recovered_topics=int((blank & valid).sum()),
        missing_engagement=int(absent.sum()),
    )
    x = x.loc[valid].sort_values("time", kind="stable")
    audit["duplicates"] = int(x.post_id.duplicated().sum())
    x = x.drop_duplicates("post_id").reset_index(drop=True)
    if x.empty:
        raise ValueError("No valid observations after cleaning.")
    # File-local codes. Missing authors receive distinct codes, never a common hub.
    x["post"] = np.arange(len(x))
    x["author"] = pd.factorize(x.user_id, sort=False)[0]
    unknown = x.user_id.eq("")
    x.loc[unknown, "author"] = -1 - x.loc[unknown, "post"]
    audit["missing_author"] = int(unknown.sum())
    return x[
        ["time", "post", "author", "topics", "event", "engagement", "words", "tags"]
    ], audit


def load_csv(path):
    return clean(
        pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    )


def demo(seed=17, days=84):
    """A reproducible campus simulation with shared audiences and delayed bursts."""
    rng = np.random.default_rng(seed)
    groups = {
        "tech-fest": ["robotics", "coding", "open-source"],
        "campus-cup": ["football", "cricket", "esports"],
        "culture-night": ["music", "dance", "theatre"],
        "innovation-fair": ["ai", "startups", "design"],
        "green-week": ["climate", "cycling", "recycling"],
    }
    rows = []
    start = pd.Timestamp("2026-08-01", tz="UTC")
    steps = 4 * days
    for g, (event, tags) in enumerate(groups.items()):
        peaks = rng.integers(0, steps + 6, size=max(2, days // 5))
        for k, topic in enumerate(tags):
            for i in range(steps):
                t = i - 2 * k
                pulse = np.exp(-(((peaks - t) / 3.8) ** 2)).sum()
                activity = (5 + g + 13 * pulse) * (0.45, 0.9, 1.2, 1.05)[i % 4]
                for _ in range(rng.poisson(activity)):
                    time = start + pd.Timedelta(
                        seconds=21600 * i + int(rng.integers(0, 21600))
                    )
                    author = int(rng.integers(0, 100)) + 76 * g
                    tag = "#" + topic
                    if rng.random() < 0.16:
                        tag += "|#" + tags[(k + 1) % 3]
                    if rng.random() < 0.06:
                        tag += "|#" + list(groups.values())[(g + 1) % len(groups)][k]
                    rows.append(
                        (
                            time.isoformat(),
                            len(rows),
                            author,
                            tag,
                            event,
                            int(rng.poisson(2 + 0.9 * pulse)),
                            (topic + " ") * int(rng.integers(1, 7)),
                        )
                    )
    raw = pd.DataFrame(
        rows, columns="timestamp post_id user_id topics event engagement text".split()
    )
    raw = pd.concat([raw, raw.iloc[:20]], ignore_index=True)
    raw.loc[10:12, "timestamp"] = "malformed"
    raw.loc[25:40, "user_id"] = np.nan
    frame, audit = clean(raw, source="Campus simulation")
    return frame, audit, start + days * DAY
