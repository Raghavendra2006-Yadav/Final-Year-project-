"""Optional collector, forecast API and explicit opt-in notifications for TrendLens."""

import argparse
import hashlib
import json
import os
import smtplib
import ssl
import time
from email.message import EmailMessage

import httpx
import psycopg
from fastapi import FastAPI
from psycopg.types.json import Jsonb

SITE = os.getenv(
    "TREND_SITE", "https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site"
).rstrip("/")
TOPIC = "trendlens.captures"
app = FastAPI(title="TrendLens history", version="1.0")
HOUR = 3600000


def connect():
    return psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=7)


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS capture(
        feed text, slot bigint, captured bigint NOT NULL, packet jsonb NOT NULL,
        published boolean NOT NULL DEFAULT FALSE, PRIMARY KEY(feed,slot))""")
    db.execute("""CREATE TABLE IF NOT EXISTS prediction(
        video text, version text, captured bigint NOT NULL, record jsonb NOT NULL,
        PRIMARY KEY(video,version))""")
    db.execute(
        "CREATE TABLE IF NOT EXISTS delivery (id text PRIMARY KEY, sent timestamptz DEFAULT now())"
    )


def ingest(db, stream):
    init(db)
    added = 0
    for p in stream["packets"]:
        if p["source"] != "live" or not p["rows"]:
            continue
        added += db.execute(
            """INSERT INTO capture(feed,slot,captured,packet) VALUES(%s,%s,%s,%s)
            ON CONFLICT DO NOTHING""",
            (p["key"], p["at"] // HOUR, p["at"], Jsonb(p)),
        ).rowcount
    for r in stream.get("ledger", {}).get("records", []):
        if r["actual"] is not None and not (
            r["due"] <= r["observed"] <= r["due"] + 4500000
            and r["actual"] >= r["views"]
        ):
            continue
        db.execute(
            """INSERT INTO prediction VALUES(%s,%s,%s,%s)
            ON CONFLICT(video,version) DO UPDATE SET record=excluded.record
            WHERE prediction.record->>'actual' IS NULL AND excluded.record->>'actual' IS NOT NULL
            AND prediction.captured=excluded.captured""",
            (r["id"], r["version"], r["captured"], Jsonb(r)),
        )
    db.execute(
        "DELETE FROM capture WHERE captured < extract(epoch from now())*1000 - 90*86400000::bigint"
    )
    db.execute("DELETE FROM delivery WHERE sent<now()-interval '180 days'")
    return added


def pump(db, servers):
    """At-least-once. Consumers deduplicate by feed and slot."""
    from kafka import KafkaProducer

    producer = KafkaProducer(
        bootstrap_servers=servers.split(","),
        acks="all",
        retries=3,
        security_protocol=os.getenv("KAFKA_PROTOCOL", "PLAINTEXT"),
        max_block_ms=20000,
    )
    try:
        pending = db.execute("""SELECT feed,slot,packet FROM capture WHERE NOT published
              ORDER BY slot LIMIT 500 FOR UPDATE SKIP LOCKED""").fetchall()
        for feed, slot, packet in pending:
            value = {
                "feed": feed,
                "slot": slot,
                "items": len(packet["rows"]),
                "at": packet["at"],
            }
            producer.send(
                TOPIC, key=f"{feed}/{slot}".encode(), value=json.dumps(value).encode()
            ).get(timeout=20)
            db.execute(
                "UPDATE capture SET published=true WHERE feed=%s AND slot=%s",
                (feed, slot),
            )
        return len(pending)
    finally:
        producer.close(timeout=5)


def notify(kind, body):
    if kind == "email":
        message = EmailMessage()
        message["Subject"] = "TrendLens watchlist"
        message["From"] = os.environ["MAIL_FROM"]
        message["To"] = os.environ["MAIL_TO"]
        message.set_content(body)
        with smtplib.SMTP_SSL(
            os.environ["SMTP_HOST"],
            int(os.getenv("SMTP_PORT", "465")),
            timeout=15,
            context=ssl.create_default_context(),
        ) as client:
            client.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            client.send_message(message)
    elif kind == "telegram":
        try:
            reply = httpx.post(
                "https://api.telegram.org/bot"
                + os.environ["TELEGRAM_TOKEN"]
                + "/sendMessage",
                json={
                    "chat_id": os.environ["TELEGRAM_CHAT"],
                    "text": body,
                    "disable_web_page_preview": True,
                },
                timeout=15,
            )
            if not reply.is_success or not reply.json().get("ok"):
                raise ValueError()
        except Exception:
            raise RuntimeError("Telegram delivery failed") from None
    else:
        raise ValueError("Unknown delivery method")


def alerts(db, stream):
    keyword = os.getenv("WATCH_TERM", "").strip().casefold()
    transports = set(os.getenv("WATCH_SEND", "").split(",")) & {"email", "telegram"}
    now = int(time.time() * 1000)
    if not keyword or not transports:
        return 0
    delivered = 0
    for kind in sorted(transports):
        dest = os.environ["MAIL_TO" if kind == "email" else "TELEGRAM_CHAT"]
        lines = []
        for p in stream["packets"]:
            if p["source"] != "live" or not 0 <= now - p["at"] < 600000:
                continue
            for item in p["rows"]:
                title = item.get("title", item.get("name", ""))
                if keyword not in title.casefold() or len(lines) >= 10:
                    continue
                key = json.dumps([kind, dest, keyword, p["key"], item.get("id", title)])
                if db.execute(
                    "INSERT INTO delivery(id) VALUES(%s) ON CONFLICT DO NOTHING",
                    (hashlib.sha256(key.encode()).hexdigest(),),
                ).rowcount:
                    lines.append(p["key"] + " · " + " ".join(title.split())[:180])
        if lines:
            notify(kind, "\n".join(lines + [SITE + "/#alerts"]))
            delivered += len(lines)
            db.commit()
    return delivered


def collect():
    r = httpx.get(SITE + "/api/stream", timeout=40)
    r.raise_for_status()
    stream = r.json()
    if not stream.get("packets"):
        raise RuntimeError("No live packets")
    with connect() as db:
        result = {"new": ingest(db, stream)}
        db.commit()
        if os.getenv("KAFKA_SERVERS"):
            result["published"] = pump(db, os.environ["KAFKA_SERVERS"])
            db.commit()
        result["alerts"] = alerts(db, stream)
        return result


@app.get("/health")
def health():
    with connect() as db:
        init(db)
        n, last = db.execute("SELECT count(*),max(captured) FROM capture").fetchone()
        return {"snapshots": n, "last": last}


@app.get("/forecasts")
def forecasts(limit: int = 100):
    with connect() as db:
        init(db)
        rows = db.execute(
            "SELECT record FROM prediction ORDER BY captured DESC LIMIT %s",
            (max(1, min(limit, 1000)),),
        )
        return [r for (r,) in rows]


def recent(db):
    return [
        p
        for (p,) in db.execute("""SELECT DISTINCT ON(feed) packet FROM capture
              WHERE captured>extract(epoch from now())*1000-7200000
              ORDER BY feed,captured DESC""")
    ]


@app.get("/graph")
def graph():
    from .analytics import topic_graph

    with connect() as db:
        init(db)
        return topic_graph(recent(db))


@app.get("/drift")
def drift():
    from .analytics import monitor

    with connect() as db:
        init(db)
        return monitor(
            [
                r
                for (r,) in db.execute(
                    "SELECT record FROM prediction ORDER BY captured DESC LIMIT 2000"
                )
            ]
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--loop", action="store_true")
    args = parser.parse_args()
    while True:
        try:
            print(collect(), flush=True)
        except Exception as error:
            print("Collector failed", type(error).__name__, flush=True)
            if not args.loop:
                raise SystemExit(1) from None
        if not args.loop:
            break
        time.sleep(3600)
