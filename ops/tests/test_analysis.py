"""Small fixtures exercise optional analytics without using live accounts."""

import unittest

from ops.analytics import monitor, topic_graph
from ops.stream import aggregate


class TestAnalysis(unittest.TestCase):
    def test_no_empty_spark_job(self):
        self.assertEqual(aggregate([]), [])

    def test_drift_stays_pending(self):
        self.assertEqual(monitor([])["status"], "collecting")
        rows = [
            dict(version="A", captured=i, views=1000 + i, base=0.4) for i in range(101)
        ]
        rows[-1]["version"] = "B"
        self.assertEqual(monitor(rows), {"status": "collecting", "count": 1})

    def test_words_connect_distinct_platforms(self):
        packets = [
            dict(key=k, source="live", at=10, rows=[dict(title=t)])
            for k, t in [
                ("nasa", "Lunar orbit"),
                ("ted", "Lunar exploration"),
                ("hn", "Lunar missions"),
            ]
        ]
        g = topic_graph(packets)
        self.assertEqual(g["topics"], [dict(topic="lunar", platforms=2, mentions=3)])
        self.assertEqual(len(g["edges"]), 2)

    def test_evidently(self):
        rows = [
            dict(version="A", captured=i, views=1000 + i, base=(i + 1) / 150)
            for i in range(120)
        ]
        result = monitor(rows)
        self.assertEqual(result["status"], "measured")
        self.assertTrue(result["drift"])
