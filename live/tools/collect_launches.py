"""Collect launch and comment timestamps in a private working directory."""

import datetime as dt
import json
import os
import time
from pathlib import Path

import requests


def epoch(d):
    return int(dt.datetime.fromisoformat(d + "T00:00:00+00:00").timestamp())


base = "https://hn.algolia.com/api/v1/search_by_date"


def query(tags, start, end, file, fields):
    p = Path(file)
    if p.exists():
        return json.loads(p.read_text())
    cfg = dict(
        tags=tags,
        numericFilters=f"created_at_i>={epoch(start)},created_at_i<{epoch(end)}",
        attributesToRetrieve=fields,
        attributesToHighlight="",
        hitsPerPage=1000,
    )
    for i in range(4):
        try:
            r = requests.get(
                base, params=cfg, timeout=35, verify=os.getenv("SSL_CERT_FILE", True)
            )
            r.raise_for_status()
            b = r.json()
            if len(b["hits"]) != b["nbHits"]:
                raise ValueError(f"Partial {len(b['hits'])} vs {b['nbHits']}")
            rows = [
                {k: h.get(k) for k in ["objectID"] + fields.split(",")}
                for h in b["hits"]
            ]
            p.write_text(json.dumps(rows))
            print(file, len(rows), flush=True)
            return rows
        except requests.RequestException as e:
            print(str(e)[:125], flush=True)
            time.sleep(3 * (i + 1))
    raise RuntimeError(file)


if __name__ == "__main__":
    for d in range(1, 25, 3):
        query(
            "show_hn",
            f"2026-12-{d:02}",
            f"2026-12-{d + 3:02}",
            f"stories{d}.json",
            "created_at_i",
        )
    from concurrent.futures import ThreadPoolExecutor

    stories = sorted(
        s["objectID"]
        for d in range(1, 25, 3)
        for s in json.loads(Path(f"stories{d}.json").read_text())
    )

    def batch(ids):
        try:
            return query(
                "comment,(" + ",".join("story_" + s for s in ids) + ")",
                "2026-12-01",
                "2026-12-26",
                f"comments{ids[0]}_{ids[-1]}.json",
                "created_at_i,story_id,parent_id",
            )
        except ValueError:
            if len(ids) == 1:
                raise
            return batch(ids[: len(ids) // 2]) + batch(ids[len(ids) // 2 :])

    with ThreadPoolExecutor(3) as pool:
        records = [
            r
            for block in pool.map(
                batch, [stories[i : i + 75] for i in range(0, len(stories), 75)]
            )
            for r in block
        ]
    Path("comments.json").write_text(json.dumps(records))
    print("done", len(stories), len(records))
