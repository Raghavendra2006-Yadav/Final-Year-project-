"""Offline checks of model inputs. Use --refit for the tabular and text models."""

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def load(name):
    with np.load(HERE / (name + ".npz"), allow_pickle=False) as a:
        return dict(a)


def release(name):
    return json.loads((ROOT / "live/models" / (name + ".json")).read_text())


def verify():
    manifest = json.loads((HERE / "manifest.json").read_text())
    for name, record in manifest.items():
        path = ROOT / name
        if hashlib.sha256(path.read_bytes()).hexdigest() != record["sha256"]:
            raise ValueError(f"Unexpected file contents in {name}")
        with np.load(path, allow_pickle=False) as packed:
            data = dict(packed)
        for k, arr in data.items():
            if arr.dtype.kind == "f" and not np.isfinite(arr).all():
                raise ValueError((path, k))
        if "train" in data:
            tr, te = data["train"], data["test"]
            assert not (tr & te).any() and tr.dtype == te.dtype == bool
            assert (
                tr.shape == te.shape
                and tr.sum() == record["train"]
                and te.sum() == record["test"]
            )
            assert "y" not in data or len(tr) == len(data["y"])
        if "X" in data:
            assert data["X"].shape == (len(data["y"]), len(data["columns"]))
        if "indices" in data:
            p = data["indptr"]
            assert (
                len(p) == len(data["y"]) + 1 and p[0] == 0 and np.all(np.diff(p) >= 0)
            )
            assert p[-1] == len(data["indices"]) and max(data["indices"]) < len(
                data["columns"]
            )
        if "edges" in data:
            assert len(data["features"]) == len(data["edges"]) == len(data["times"])
            assert (data["times"][1:] > data["times"][:-1]).all()
        print("Verified", name)
    source, clean = load("sentiment_source"), load("sentiment")
    for k in ["group", "y"]:
        np.testing.assert_array_equal(source[k][source["kept"]], clean[k])
    g, e = load("growth"), load("expanded")
    assert not (g["calibrate"] & g["tune"]).any()
    assert np.all((g["calibrate"] | g["tune"]) <= e["validation"])
    assert g["extra"].shape == (len(e["y"]), 9)


def refit():
    sys.path.insert(0, str(ROOT / "live/tools"))
    import pandas as pd
    import train_current as current
    import train_global as global_model
    from scipy.sparse import csr_matrix
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.feature_extraction.text import TfidfTransformer
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    from train_expanded import score
    from xgboost import XGBClassifier

    def compare(name, y, p, reference, t=0.5):
        hits = int(((p >= t) == y).sum())
        assert (len(y), hits) == (reference["count"], reference["hits"]), (
            name,
            len(y),
            hits,
        )
        np.testing.assert_allclose(
            np.mean((y.astype(float) - p) ** 2), reference["brier"], atol=2e-6
        )
        print(f"{name}: {hits} / {len(y)} correct")

    for name in ("baseline", "global", "expanded", "december", "launches"):
        d = load(name)
        x, y, tr, te = [d[k] for k in ("X", "y", "train", "test")]
        if name == "baseline":
            m = release("breakout")
            sc = StandardScaler().fit(x[tr])
            clf = LogisticRegression(C=1, max_iter=1000).fit(sc.transform(x[tr]), y[tr])
            np.testing.assert_allclose(clf.coef_[0], m["coefficients"], atol=1e-5)
            p = clf.predict_proba(sc.transform(x[te]))[:, 1]
            np.testing.assert_allclose(np.mean((y[te] - p) ** 2), m["brier"], atol=1e-6)
            print("Baseline coefficients and test Brier score match")
        elif name == "global":
            m = release(name)
            te = te & np.isin(d["market"], ["IN", "US"])
            rows = pd.DataFrame({"event": y[tr], "market": d["market"][tr]})
            model = global_model.fit(x[tr], rows, m["homeWeight"], m["rounds"])
            p = model.predict_proba(x[te])[:, 1]
            np.testing.assert_allclose(p, score(m["trees"], x[te]), atol=2e-6)
            compare(name, y[te], p, m["tests"]["IN + US"]["boosted"])
        elif name == "expanded":
            m = release(name)
            w = (
                np.where(np.isin(d["market"], ["IN", "US"]), m["weight"], 1.0)
                * np.where(d["first"], 1.0, m["repeat"])
                * np.where(d["recent"], 3.0, 1.0)
            )
            model = XGBClassifier(
                n_estimators=m["rounds"],
                max_depth=3,
                learning_rate=0.085,
                min_child_weight=15,
                reg_lambda=3,
                base_score=0.5,
                random_state=42,
                n_jobs=2,
                tree_method="hist",
            )
            model.fit(x[tr], y[tr].astype(int), sample_weight=w[tr])
            p = model.predict_proba(x[te])[:, 1]
            np.testing.assert_allclose(p, score(m["trees"], x[te]), atol=2e-6)
            compare(name, y[te], p, m["tests"]["IN + US"]["expanded"])
        elif name == "december":
            result = release("current")
            for variant, width in [
                ("age", 1),
                ("feed", 20),
                ("chart", 41),
                ("context", 61),
            ]:
                m = result["choices"][variant]
                z = x[:, :width]
                clf = current.fit(z, y.astype(int), tr, m["n"], m["depth"], m["weight"])
                p = clf.predict_proba(z[te])[:, 1]
                compare(
                    variant, y[te], p, result["groups"]["All"][variant], m["threshold"]
                )
        elif name == "launches":
            model = RandomForestRegressor(
                n_estimators=200,
                max_depth=7,
                min_samples_leaf=15,
                random_state=42,
                n_jobs=2,
            )
            model.fit(x[tr], np.log1p(y[tr]))
            error = abs(np.expm1(model.predict(x[te])) - y[te]).mean()
            np.testing.assert_allclose(
                error, release("launches")["models"]["Random Forest"]["mae"], atol=1e-9
            )
            print("Show HN mean absolute error matches")
    d = load("sentiment")
    x = csr_matrix(
        (np.ones(len(d["indices"])), d["indices"], d["indptr"]),
        shape=(len(d["y"]), len(d["columns"])),
    )
    tr = d["train"]
    tfidf = TfidfTransformer()
    clf = LogisticRegression(C=4, max_iter=350, random_state=42)
    clf.fit(tfidf.fit_transform(x[tr]), d["y"][tr])
    assert np.isfinite(clf.coef_).all() and clf.coef_.shape == (3, 24000)
    print(
        "Current sentiment trainer fitted",
        int(tr.sum()),
        "examples. Historical split unavailable.",
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--refit", action="store_true")
    options = ap.parse_args()
    verify()
    if options.refit:
        refit()
