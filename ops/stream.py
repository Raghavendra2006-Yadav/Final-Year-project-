"""Bounded Kafka replay with Spark aggregation. Counts refer to observed feed rows."""

import json
import os

from .service import TOPIC


def consume(servers, limit=5000):
    from kafka import KafkaConsumer

    consumer = KafkaConsumer(
        TOPIC,
        bootstrap_servers=servers.split(","),
        group_id=None,
        security_protocol=os.getenv("KAFKA_PROTOCOL", "PLAINTEXT"),
        auto_offset_reset="earliest",
        enable_auto_commit=False,
        consumer_timeout_ms=6000,
    )
    try:
        rows = []
        for msg in consumer:
            data = json.loads(msg.value)
            rows.append((data["feed"], int(data["slot"]), int(data["items"])))
            if len(rows) >= limit:
                break
        return rows
    finally:
        consumer.close()


def aggregate(rows):
    if not rows:
        return []
    from pyspark.sql import SparkSession
    from pyspark.sql import functions as F

    session = (
        SparkSession.builder.master(os.getenv("SPARK_MASTER", "local[2]"))
        .appName("TrendLens coverage")
        .config("spark.ui.enabled", "false")
        .getOrCreate()
    )
    try:
        frame = session.createDataFrame(rows, ["feed", "slot", "items"]).dropDuplicates(
            ["feed", "slot"]
        )
        return [
            r.asDict()
            for r in frame.groupBy("feed")
            .agg(
                F.count("*").alias("hours"),
                F.sum("items").alias("observations"),
                F.max("slot").alias("last_hour"),
            )
            .orderBy("feed")
            .collect()
        ]
    finally:
        session.stop()


if __name__ == "__main__":
    print(json.dumps(aggregate(consume(os.environ["KAFKA_SERVERS"]))))
