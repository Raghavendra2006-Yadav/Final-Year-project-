"""Read an existing tl_forecast JSON export locally. Emit aggregates only."""

import argparse
import json
from datetime import datetime
from pathlib import Path

from recall_lab import MODEL, RELEASE, metrics


def check(rows, now):
    def index(version):
        out = {}
        for r in rows:
            if r["version"] != version:
                continue
            key = tuple(r[k] for k in ["id", "captured", "views", "goal"])
            if key in out:
                raise ValueError("Duplicate forecast")
            out[key] = r
        return out

    a, b = index(RELEASE["version"]), index(MODEL["version"])
    keys = sorted(a.keys() & b.keys())

    def valid(r):
        return (
            r["actual"] is not None
            and r["observed"] is not None
            and r["actual"] >= r["views"]
            and r["due"] == r["captured"] + 86400000
            and r["due"] <= r["observed"] <= min(now, r["due"] + 4500000)
        )

    settled = [
        k
        for k in keys
        if valid(a[k])
        and valid(b[k])
        and a[k]["actual"] == b[k]["actual"]
        and a[k]["observed"] == b[k]["observed"]
    ]
    expired = sum(
        a[k]["actual"] is None
        and b[k]["actual"] is None
        and now > a[k]["due"] + 4500000
        for k in keys
    )
    pending = sum(
        a[k]["actual"] is None
        and b[k]["actual"] is None
        and now <= a[k]["due"] + 4500000
        for k in keys
    )

    def measure(idx, which):
        y = [int(idx[k]["actual"] >= idx[k]["goal"]) for k in which]
        return metrics(y, [idx[k]["score"] for k in which], 0.5) if which else None

    return dict(
        as_of_ms=now,
        primary=RELEASE["version"],
        candidate=MODEL["version"],
        primary_total=len(a),
        candidate_total=len(b),
        paired=len(keys),
        checked=len(settled),
        unknown=expired,
        pending=pending,
        inconsistent=len(keys) - len(settled) - expired - pending,
        disagreements=sum(
            (a[k]["score"] >= 0.5) != (b[k]["score"] >= 0.5) for k in keys
        ),
        primary_paired=measure(a, settled),
        candidate_paired=measure(b, settled),
        primary_all_verified=measure(a, [k for k in a if valid(a[k])]),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rows", type=Path)
    parser.add_argument("--as-of", required=True, help="ISO timestamp with timezone")
    args = parser.parse_args()
    instant = datetime.fromisoformat(args.as_of)
    if instant.tzinfo is None:
        parser.error("Include a timezone")
    print(
        json.dumps(
            check(json.loads(args.rows.read_text()), int(instant.timestamp() * 1000)),
            indent=2,
        )
    )
