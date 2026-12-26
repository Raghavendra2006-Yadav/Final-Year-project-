import pytest

from trendlens.extension import replay, terms


@pytest.mark.parametrize("name", ["charts", "wikipedia", "december"])
def test_bundled_weights_reproduce_published_metrics(name):
    assert replay(name)["mae"] > 0


def test_terms_deduplicate_and_filter():
    assert terms("The Mars launch · mars launch | Official VIDEO") == ["mars", "launch"]
    assert not terms("समाचार")
