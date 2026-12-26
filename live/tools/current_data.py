"""Frozen post-change chart window. Only persist normalized input digests."""

import argparse
import hashlib
from pathlib import Path
from urllib.request import urlopen

import pandas as pd

MARKETS = "IN US BR CA DE FR GB JP KR MX RU".split()
START, END = "2026-12-05", "2026-12-26"
FIELDS = "video_id title publishedAt channelId channelTitle categoryId trending_date view_count likes comment_count".split()
SOURCE = "https://api.kaggle.com/v1/datasets/download/rsrishav/youtube-trending-video-dataset/"


def market(path, code):
    blocks = []
    for chunk in pd.read_csv(
        path, usecols=FIELDS, dtype=str, keep_default_na=False, chunksize=20000
    ):
        dates = chunk.trending_date.str[:10]
        blocks.append(chunk.loc[dates.between(START, END), FIELDS])
    data = pd.concat(blocks, ignore_index=True)
    data["market"] = code
    data["day"] = pd.to_datetime(data.trending_date.str[:10], utc=True)
    expected = pd.date_range(START, END, tz="UTC")
    if (
        not data.groupby("day")
        .size()
        .reindex(expected, fill_value=0)
        .between(100, 220)
        .all()
    ):
        raise ValueError("Missing or unexpected chart size for " + code)
    data["position"] = data.groupby("day").cumcount() + 1
    return data


def read(folder):
    df = pd.concat(
        [market(folder / (m + ".csv"), m) for m in MARKETS], ignore_index=True
    )
    df.to_parquet(folder / "window.parquet", index=False)
    return df


def normalize(df):
    if not set(df.market) == set(MARKETS):
        raise ValueError("Incomplete markets")
    hashes = {
        m: hashlib.sha256(
            g[FIELDS].to_csv(index=False, lineterminator="\n").encode()
        ).hexdigest()
        for m, g in df.groupby("market")
    }
    data = df.rename(
        columns={"view_count": "views", "channelTitle": "channel_title"}
    ).copy()
    for col in ["views", "likes", "comment_count"]:
        data[col] = pd.to_numeric(data[col], errors="coerce")
    data["published"] = pd.to_datetime(data.publishedAt, utc=True, errors="coerce")
    data["channel_title"] = data.channel_title.str.strip().str.lower()
    data["title"] = data.title.str.replace(
        r"[\x00-\x1f\x7f]", " ", regex=True
    ).str.strip()
    data = data.dropna().query("views > 0 and likes >= 0 and comment_count >= 0")
    data = data[data.video_id.str.fullmatch("[A-Za-z0-9_-]{11}")]
    data = data.sort_values(["day", "market", "video_id", "views"]).drop_duplicates(
        ["day", "market", "video_id"]
    )
    data["reach"] = data.groupby(["day", "video_id"]).market.transform("size")
    data["best"] = data.groupby(["day", "video_id"]).position.transform("min")
    return data, dict(
        rows=len(df),
        valid=len(data),
        days=int(data.day.nunique()),
        start=START,
        end=END,
        hashes=hashes,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("--download", action="store_true")
    args = p.parse_args()
    args.folder.mkdir(exist_ok=True, parents=True)
    if args.download:
        for m in MARKETS:
            path = args.folder / (m + ".csv")
            if not path.exists():
                import shutil
                import zipfile

                tmp = path.with_suffix(".part")
                name = m + "_youtube_trending_data.csv"
                with urlopen(SOURCE + name, timeout=180) as res, tmp.open("wb") as f:
                    shutil.copyfileobj(res, f)
                if zipfile.is_zipfile(tmp):
                    with (
                        zipfile.ZipFile(tmp) as z,
                        z.open(name) as src,
                        path.open("wb") as f,
                    ):
                        shutil.copyfileobj(src, f)
                    tmp.unlink()
                else:
                    tmp.replace(path)
    print(normalize(read(args.folder))[1])
