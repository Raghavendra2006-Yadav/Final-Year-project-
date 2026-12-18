"""Train a portable next-day classifier using consecutive YouTube chart snapshots."""

import argparse
import hashlib
import json
import zipfile
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.preprocessing import StandardScaler

HERE = Path(__file__).resolve().parents[1]
SOURCE = "https://www.kaggle.com/api/v1/datasets/download/datasnaek/youtube-new/"
CUTOFF = pd.Timestamp("2018-05-01", tz="UTC")
MARKETS = ("IN", "US")


def read_market(directory, market):
    file = market + "videos.csv"
    path = directory / (file + ".kag")
    if not path.exists():
        directory.mkdir(exist_ok=True, parents=True)
        with urlopen(SOURCE + file, timeout=120) as response:
            content = response.read(50_000_000)
            if not content.startswith(b"PK"):
                raise ValueError("Expected a Kaggle ZIP for " + file)
            path.write_bytes(content)
    with zipfile.ZipFile(path) as archive, archive.open(file) as stream:
        df = pd.read_csv(
            stream,
            usecols=["video_id", "trending_date", "publish_time", "views"],
            encoding_errors="replace",
        )
    df["market"] = market
    df["day"] = pd.to_datetime(
        df.trending_date, format="%y.%d.%m", utc=True, errors="coerce"
    )
    df["published"] = pd.to_datetime(df.publish_time, utc=True, errors="coerce")
    df["views"] = pd.to_numeric(df.views, errors="coerce")
    return df, hashlib.sha256(path.read_bytes()).hexdigest()


def prepare(raw):
    # Chart files have calendar dates but no capture hour. Use noon UTC consistently.
    x = raw.dropna().copy()
    x = x[x.video_id.str.fullmatch("[A-Za-z0-9_-]{11}") & (x.views > 0)]
    x = x.sort_values(["video_id", "market", "day", "views"]).drop_duplicates(
        ["video_id", "market", "day"]
    )
    follow = x.groupby(["video_id", "market"])[["day", "views"]].shift(-1)
    x["hours"] = (
        x.day + pd.Timedelta(hours=12) - x.published
    ).dt.total_seconds() / 3600
    x["event"] = follow.views >= 1.5 * x.views
    x["target_day"] = follow.day
    ok = (
        (follow.day - x.day == pd.Timedelta(days=1))
        & (follow.views >= x.views)
        & x.hours.between(1, 14 * 24)
    )
    # One pair per distinct video, including cross-listed videos.
    return x[ok].sort_values(["day", "market", "video_id"]).drop_duplicates("video_id")


def features(x):
    return np.column_stack(
        [np.log1p(x.hours), np.log1p(x.views), np.log1p(x.views / x.hours)]
    )


def train(directory):
    pairs = [read_market(directory, m) for m in MARKETS]
    raw = pd.concat([p[0] for p in pairs], ignore_index=True)
    data = prepare(raw)
    tr = data[data.target_day < CUTOFF]
    test = data[data.day >= CUTOFF]
    assert not set(tr.video_id) & set(test.video_id)
    assert tr.target_day.max() < test.day.min()
    sc = StandardScaler().fit(features(tr))
    clf = LogisticRegression(C=1, max_iter=1000).fit(
        sc.transform(features(tr)), tr.event
    )
    prob = clf.predict_proba(sc.transform(features(test)))[:, 1]
    actual = test.event
    # Limit live scoring to the central training range of each input.
    limits = np.quantile(features(tr), [0.01, 0.99], axis=0)
    covered = ((features(test) >= limits[0]) & (features(test) <= limits[1])).all(
        axis=1
    )
    support = dict(
        low=np.expm1(limits[0]).tolist(),
        high=np.expm1(limits[1]).tolist(),
        count=int(covered.sum()),
        auc=float(roc_auc_score(actual[covered], prob[covered])),
        brier=float(brier_score_loss(actual[covered], prob[covered])),
    )
    return dict(
        support=support,
        features=["Age", "View count", "Views per hour"],
        mean=sc.mean_.tolist(),
        scale=sc.scale_.tolist(),
        coefficients=clf.coef_[0].tolist(),
        intercept=float(clf.intercept_[0]),
        growth=0.5,
        cutoff=str(CUTOFF.date()),
        files=dict(zip(MARKETS, [p[1] for p in pairs])),
        inputRows=len(raw),
        eligible=len(data),
        train=len(tr),
        test=len(test),
        trainMarkets=tr.market.value_counts().to_dict(),
        testMarkets=test.market.value_counts().to_dict(),
        rocAuc=float(roc_auc_score(actual, prob)),
        averagePrecision=float(average_precision_score(actual, prob)),
        testRate=float(actual.mean()),
        brier=float(brier_score_loss(actual, prob)),
        precision=float(precision_score(actual, prob >= 0.5, zero_division=0)),
        recall=float(recall_score(actual, prob >= 0.5, zero_division=0)),
        example=dict(
            hours=24,
            views=100000,
            score=float(
                clf.predict_proba(
                    sc.transform(
                        [[np.log1p(24), np.log1p(100000), np.log1p(100000 / 24)]]
                    )
                )[0, 1]
            ),
        ),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=Path("data/youtube"))
    args = parser.parse_args()
    result = train(args.cache)
    print(json.dumps(result, indent=2))
    (HERE / "models/breakout.json").write_text(json.dumps(result, indent=2) + "\n")
