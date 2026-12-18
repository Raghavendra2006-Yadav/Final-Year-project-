"""Exercise the dashboard entry point without downloading data."""

from pathlib import Path

from streamlit.testing.v1 import AppTest


def test_dashboard():
    page = AppTest.from_file(
        Path(__file__).resolve().parents[1] / "app.py", default_timeout=30
    ).run()
    assert not page.exception
    assert len(page.tabs) == 5
    assert page.selectbox[0].value.startswith("discussion-")
    page.selectbox[1].select("Emerging").run()
    assert not page.exception
    page.selectbox[3].select("Random Forest").run()
    assert not page.exception
