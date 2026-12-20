"""A temporary, isolated PostgreSQL database. External messages are mocked."""

import os
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from ops import service
from ops.tests.postgres import LocalPostgres


class TestStack(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = LocalPostgres()
        cls.env = patch.dict(
            os.environ, {"DATABASE_URL": cls.pg.get_uri(), "WATCH_SEND": ""}
        )
        cls.env.start()
        cls.api = TestClient(service.app)

    @classmethod
    def tearDownClass(cls):
        cls.env.stop()
        cls.pg.cleanup()

    def setUp(self):
        now = int(time.time() * 1000) - 2000
        self.row = dict(
            id="abcdefghijk",
            title="Lunar mission",
            captured=now - 86400000,
            version="test",
            due=now,
            actual=None,
            observed=None,
            views=100000,
        )
        self.stream = {
            "packets": [dict(key="nasa", source="live", at=now, rows=[self.row])],
            "ledger": {"records": [self.row]},
        }
        with service.connect() as db:
            service.init(db)
            db.execute("TRUNCATE prediction,capture,delivery")

    def test_persist_and_mature(self):
        with service.connect() as db:
            self.assertEqual(service.ingest(db, self.stream), 1)
            self.assertEqual(service.ingest(db, self.stream), 0)
            self.row.update(actual=180000, observed=self.row["due"] + 10)
            service.ingest(db, self.stream)
            self.row.update(actual=220000)
            service.ingest(db, self.stream)
        self.assertEqual(self.api.get("/health").json()["snapshots"], 1)
        self.assertEqual(self.api.get("/forecasts").json()[0]["actual"], 180000)

    def test_invalid_observation(self):
        self.row.update(actual=50000, observed=self.row["due"] + 1)
        with service.connect() as db:
            service.ingest(db, self.stream)
        self.assertEqual(self.api.get("/forecasts").json(), [])

    def test_alerts(self):
        env = {
            "WATCH_TERM": "Lunar",
            "MAIL_TO": "test@example.invalid",
            "TELEGRAM_CHAT": "example",
        }
        with (
            service.connect() as db,
            patch.dict(os.environ, env),
            patch.object(service, "notify") as send,
        ):
            self.assertEqual(service.alerts(db, self.stream), 0)
            os.environ["WATCH_SEND"] = "email,telegram"
            self.assertEqual(service.alerts(db, self.stream), 2)
            self.assertEqual(service.alerts(db, self.stream), 0)
            self.assertEqual(send.call_count, 2)

    def test_transports(self):
        env = {
            "MAIL_FROM": "from@example.invalid",
            "MAIL_TO": "test@example.invalid",
            "SMTP_HOST": "example.invalid",
            "SMTP_USER": "demo",
            "SMTP_PASSWORD": "demo",
            "TELEGRAM_CHAT": "mock",
            "TELEGRAM_TOKEN": "mock",
        }
        with (
            patch.dict(os.environ, env),
            patch("smtplib.SMTP_SSL") as smtp,
            patch("httpx.post") as post,
        ):
            post.return_value.json.return_value = {"ok": True}
            service.notify("email", "demo")
            service.notify("telegram", "demo")
            smtp.return_value.__enter__.return_value.send_message.assert_called_once()
            post.assert_called_once()
