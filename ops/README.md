# Optional service deployment

The public site already uses its own Worker, database and hourly schedule. Use this separate stack to retain a PostgreSQL history, provide FastAPI access or process larger collections. Keep the API on an internal network. No account secrets, raw private messages or individual watchlists are copied from the site.

## Run on one machine

From the Git root, set an environment variable named `POSTGRES_PASSWORD` to a new random URL-safe value. Run `docker compose up --build`. This builds the web server and Python image and launches PostgreSQL, a collector and the API. Visit [the dashboard](http://localhost:5173) and [API docs](http://localhost:8000/docs). Data lives in named volumes. A single web replica owns the SQLite file. Avoid scaling that replica across independent disks.

Alternatively install Python 3.12, CPU PyTorch 2.8, Java 17 and the packages from [requirements.txt](requirements.txt). Set `DATABASE_URL` to a PostgreSQL DSN. Set `TREND_SITE` to the desired deployment URL, or keep the public demo as source. The upstream API returns the newest 300 predictions, so start polling before the period you want to analyse.

```bash
python -m ops.service
uvicorn ops.service:app --host 127.0.0.1 --port 8000
```

Use `python -m ops.service --loop` for hourly collection. The first capture per feed and UTC hour is stored. A prediction settles once. Historical snapshots expire after 90 days. Run one collector per database. Configure backups and a prediction retention policy for long-term use.

| GET endpoint | Result |
| --- | --- |
| /health | Number of persisted feed snapshots and most recent capture timestamp |
| /forecasts?limit=100 | Original forecast records including any verified view count |
| /graph | PyTorch Geometric graph of shared headline words and platforms in the last two hours. The graph aggregates mentions and does not infer user relationships. |
| /drift | Evidently drift report for views and uncalibrated probabilities once two non-overlapping time windows have 50 examples each from the latest model |

## Optional delivery

Delivery is off by default. For a single opt-in recipient, set `WATCH_TERM` and `WATCH_SEND` to `email`, `telegram` or `email,telegram` in the collector environment only. Email needs `SMTP_HOST`, `SMTP_PORT` (implicit TLS, 465 by default), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` and `MAIL_TO`. Telegram needs `TELEGRAM_TOKEN` and `TELEGRAM_CHAT`. Use a secret manager. Only configure a destination that agreed to receive alerts. One digest per transport contains at most ten fresh matches each run. Deduplication uses a destination-specific digest key. A crash between sending and committing can still duplicate a message. Browser rules remain on the device.

## Streaming and Kubernetes

Provision a Kafka topic named `trendlens.captures`. Set `KAFKA_SERVERS` to broker addresses and `KAFKA_PROTOCOL` to `SSL` for a TLS broker with a trusted certificate. The default PLAINTEXT mode is for an isolated local development broker. Each collector run drains up to 500 unpublished events, with at-least-once delivery. Only per-feed counts and times go to Kafka. Run `python -m ops.stream` with the same settings and optionally `SPARK_MASTER` for an external Spark cluster. This is a bounded replay of up to the first 5,000 retained events. Spark deduplicates by feed and hour before reporting coverage. A rolling production consumer would need durable offsets and a sink.

The [Kubernetes manifest](kubernetes.yaml) runs two internal API replicas and a non-overlapping hourly collector against the public site by default. Load `trendlens-ops:3` on the nodes or replace both image references with your own registry digest. Create a Secret named `trendlens-db` containing `DATABASE_URL` for the external database. Give the API no delivery credentials. Use a separate collector-only Secret for optional transports. Validate the rendered configuration with `kubectl apply --dry-run=server -f ops/kubernetes.yaml` before rollout. The manifest does not provision infrastructure.

## Tests

With the Python dependencies, install `pgserver==0.1.4` for a disposable PostgreSQL instance. Run `python -m unittest discover -s ops/tests -v`. Email and Telegram transports are mocked. No real messages are sent.
