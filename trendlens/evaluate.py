"""Identical forecast cutoffs, cohort and targets for every comparison."""

from dataclasses import dataclass

import numpy as np
from scipy.stats import spearmanr
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    precision_recall_fscore_support,
)

from . import CLASSES


@dataclass
class Split:
    parts: dict
    mean: np.ndarray
    std: np.ndarray
    thresholds: tuple
    labels: np.ndarray


def classify(growth, bounds):
    return np.where(growth < bounds[0], 0, np.where(growth > bounds[1], 2, 1))


def split_time(g):
    n = len(g.times) - g.history
    a, b = int(0.7 * n), int(0.85 * n)
    parts = dict(train=slice(0, a), validation=slice(a, b), test=slice(b, n))
    # The last training input ends before its target at index history+a-1.
    x = g.features[: g.history + a - 1]
    growth = np.diff(np.log1p(g.counts), axis=0)[g.history - 1 :]
    q1, q2 = np.quantile(growth[:a], [1 / 3, 2 / 3])
    # Protect zero-inflated data against two identical quantiles at zero.
    thresholds = min(float(q1), -0.01), max(float(q2), 0.01)
    return Split(
        parts,
        x.mean((0, 1)),
        x.std((0, 1)).clip(min=1e-5),
        thresholds,
        classify(growth, thresholds),
    )


def moving_average(g, split):
    w = min(4, g.history)

    def avg(x):
        return np.lib.stride_tricks.sliding_window_view(x, w, axis=0)[
            g.history - w :
        ].mean(-1)

    delta = np.log1p(avg(g.counts)) - np.log1p(g.counts[g.history - 1 :])
    return np.eye(3)[classify(delta, split.thresholds)], avg(g.engagement)


def forest(g, split, seed):
    x = np.lib.stride_tricks.sliding_window_view(g.features, g.history, axis=0)
    tr = split.parts["train"]
    t = len(g.topics)

    def design(arr):
        return arr.reshape(*arr.shape[:2], -1)

    topic, event = design(x[:, :t]), design(x[:, t:])

    def flat(z):
        return z.reshape(-1, z.shape[-1])

    params = dict(
        n_estimators=80,
        min_samples_leaf=3,
        random_state=seed,
        n_jobs=2,
        max_features=0.6,
    )
    clf = RandomForestClassifier(**params).fit(
        flat(topic[tr]), split.labels[tr].flatten()
    )
    prob = np.zeros((*topic.shape[:2], 3))
    prob[:, :, clf.classes_] = clf.predict_proba(flat(topic)).reshape(
        *topic.shape[:2], -1
    )
    reg = RandomForestRegressor(**params).fit(
        flat(event[tr]), np.log1p(g.engagement[g.history :][tr]).flatten()
    )
    return prob, np.expm1(reg.predict(flat(event))).reshape(event.shape[:2])


def metrics(g, split, pred, part):
    prob, est = (v[part] for v in pred)
    truth = split.labels[part].flatten()
    labels = prob.argmax(-1).flatten()
    precision, recall, f1, support = precision_recall_fscore_support(
        truth, labels, labels=[0, 1, 2], zero_division=0
    )
    actual = g.engagement[g.history :][part]
    error = est - actual
    rho = [
        float(spearmanr(y, p).statistic)
        for y, p in zip(actual, est)
        if np.ptp(y) > 0 and np.ptp(p) > 0
    ]
    return dict(
        precision=float(precision.mean()),
        recall=float(recall.mean()),
        macro_f1=float(f1.mean()),
        emerging_ap=float(average_precision_score(truth == 2, prob[:, :, 2].flatten()))
        if (truth == 2).any()
        else None,
        mae=float(np.abs(error).mean()),
        rmse=float(np.sqrt((error**2).mean())),
        spearman=float(np.mean(rho)) if rho else None,
        ranked_windows=len(rho),
        confusion=confusion_matrix(truth, labels, labels=[0, 1, 2]).tolist(),
        classes={
            name: dict(precision=float(p), recall=float(r), f1=float(f), n=int(n))
            for name, p, r, f, n in zip(CLASSES, precision, recall, f1, support)
        },
    )
