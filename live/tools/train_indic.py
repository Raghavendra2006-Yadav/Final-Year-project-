"""Retrain a compact, three-way classifier with exactly the browser features."""

import argparse
import base64
import csv
import json
import re
import struct
import subprocess
import unicodedata
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.feature_extraction.text import TfidfTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score

ROOT = Path(__file__).resolve().parents[1]
LABELS = ["Neutral", "Positive", "Negative"]
SOURCES = {
    "satyapal2240": "Hindi-Sentiment-30K/resolve/752e49617ffa307028b9c571214d89dd82583edd",
    "RTT1": "SentiMix/resolve/205f0391fc1f10320ec3c10708eaa27e88db04c7",
}


def file(cache, owner, name):
    dest = cache / owner / name
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(
            f"https://huggingface.co/datasets/{owner}/{SOURCES[owner]}/{name}",
            timeout=120,
        ) as r:
            dest.write_bytes(r.read(20_000_000))
    return dest


def hindi(cache, split):
    path = file(cache, "satyapal2240", f"hindi_sentiment_{split}.csv")
    with path.open(encoding="utf-8-sig") as f:
        return [(r["hindi_text"], int(r["label"])) for r in csv.DictReader(f)]


def mixed(cache, split):
    path = file(cache, "RTT1", split + "_split_conll.txt")
    rows = []
    words = []
    label = None
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        if line.startswith("meta\t"):
            if words:
                rows.append((" ".join(words), label))
            words = []
            label = LABELS.index(line.split()[-1].capitalize())
        elif line.strip():
            words.append(line.split("\t")[0])
    if words:
        rows.append((" ".join(words), label))
    return rows


def clean(rows, seen):
    result = []
    for s, y in rows:
        s = " ".join(unicodedata.normalize("NFC", s).split())
        key = re.sub(r"[^a-z\u0900-\u097f]+", "", s.lower())
        if not key or key in seen:
            continue
        seen.add(key)
        result.append((s, y))
    return result


def browser(script, values):
    cmd = [
        "node",
        "--input-type=module",
        "-e",
        "import fs from 'node:fs';import {indicFeatures,indicPredict} from './src/indic.mjs';const data=JSON.parse(fs.readFileSync(0,'utf8'));"
        + script,
    ]
    return json.loads(
        subprocess.check_output(
            cmd, cwd=ROOT, input=json.dumps(values, ensure_ascii=False).encode()
        )
    )


def fit(rows):
    words = browser(
        "console.log(JSON.stringify(data.map(indicFeatures)))", [s for s, _ in rows]
    )
    counts = Counter(v for doc in words for v in doc)
    keys = [w for w, _ in counts.most_common(24000)]
    idx = {w: i for i, w in enumerate(keys)}
    indices = []
    offsets = [0]
    for doc in words:
        indices.extend(idx[w] for w in doc if w in idx)
        offsets.append(len(indices))
    x = csr_matrix(
        (np.ones(len(indices)), indices, offsets), shape=(len(rows), len(keys))
    )
    tfidf = TfidfTransformer()
    clf = LogisticRegression(C=4, max_iter=350, random_state=42)
    clf.fit(tfidf.fit_transform(x), [y for _, y in rows])
    scale = float(abs(clf.coef_).max() / 127)
    idf_scale = float(tfidf.idf_.max() / 255)
    coef = np.rint(clf.coef_ / scale).astype(int)
    buf = b"".join(
        struct.pack("<IBbbb", word, round(tfidf.idf_[i] / idf_scale), *coef[:, i])
        for i, word in enumerate(keys)
    )
    return dict(
        labels=LABELS,
        scale=scale,
        idfScale=idf_scale,
        bias=clf.intercept_.tolist(),
        weights=base64.b64encode(buf).decode(),
    )


def score(model, rows):
    result = browser(
        "console.log(JSON.stringify(data.rows.map(s=>indicPredict(s,data.model).label)))",
        dict(rows=[s for s, _ in rows], model=model),
    )
    y = [LABELS[i] for _, i in rows]
    return dict(
        count=len(y),
        accuracy=round(accuracy_score(y, result), 6),
        macroF1=round(f1_score(y, result, average="macro"), 6),
        majorityRate=round(max(Counter(y).values()) / len(y), 6),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path("data/indic"))
    parser.add_argument("--out", type=Path, default=Path("runs/indic.json"))
    parser.add_argument("--evaluate-release", action="store_true")
    args = parser.parse_args()
    seen = set()
    a = clean(hindi(args.cache, "train"), seen)
    b = clean(mixed(args.cache, "train_14k"), seen)
    test = clean(hindi(args.cache, "test"), seen)
    dev = clean(mixed(args.cache, "dev_3k"), seen)
    model = (
        json.loads((ROOT / "models/indic.json").read_text())
        if args.evaluate_release
        else fit(a + b)
    )
    metrics = dict(hindiTest=score(model, test), hinglishDev=score(model, dev))
    print(len(a), len(b), metrics, flush=True)
    if not args.evaluate_release:
        model.update(training=[len(a), len(b)], evaluation=metrics)
        args.out.parent.mkdir(exist_ok=True, parents=True)
        args.out.write_text(json.dumps(model, separators=(",", ":")) + "\n")
