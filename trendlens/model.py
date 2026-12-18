"""A two-relation snapshot graph convolution followed by a shared recurrent encoder."""

from __future__ import annotations

import random

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn


def seed_all(seed):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.set_num_threads(2)
    torch.use_deterministic_algorithms(True)


def sequences(x, width):
    """Each sequence ends at its own cutoff, inclusive. Never pool across cutoffs."""
    return x.unfold(0, width, 1).permute(0, 1, 3, 2)


def inputs(g, mean, std):
    x = torch.tensor((g.features - mean) / std, dtype=torch.float32)
    a = torch.tensor(g.edges)
    a = a / a.sum(-1, keepdim=True).clamp_min(1)
    return x, a, torch.tensor(np.log1p(g.engagement))


class TemporalGNN(nn.Module):
    """Convolve typed relations, then encode each node's causal history."""

    def __init__(self, features, hidden, topics, history, graph=True, temporal=True):
        super().__init__()
        self.topics = topics
        self.history = history
        self.local = nn.Linear(features, hidden)
        self.messages = nn.ModuleList(
            nn.Linear(features, hidden, bias=False) for _ in range(2 if graph else 0)
        )
        self.encoder = nn.GRU(hidden, hidden, batch_first=True) if temporal else None
        self.trends = nn.Linear(hidden, 3)
        self.popularity = nn.Linear(hidden, 1)

    def forward(self, x, a, log_engagement):
        h = self.local(x)
        for r, layer in enumerate(self.messages):
            h = h + layer(a[:, r] @ x)
        h = F.gelu(h)
        if self.encoder is not None:
            seq = sequences(h, self.history)
            length, n, w, d = seq.shape
            _, last = self.encoder(seq.reshape(length * n, w, d))
            z = last[0].reshape(length, n, -1)
        else:
            z = h[self.history - 1 :]
        # The regression task learns a residual around last observed log activity.
        logits = self.trends(z[:, : self.topics])
        log_pred = log_engagement[self.history - 1 :] + self.popularity(
            z[:, self.topics :]
        ).squeeze(-1)
        return logits, log_pred


def predict(model, batch):
    model.eval()
    with torch.inference_mode():
        logits, log_eng = model(*batch)
        return logits.softmax(-1).numpy(), log_eng.clamp(0, 40).expm1().numpy()


def fit(g, split, epochs, seed, graph=True, temporal=True, hidden=32):
    seed_all(seed)
    config = dict(
        features=g.features.shape[-1],
        hidden=hidden,
        topics=len(g.topics),
        history=g.history,
        graph=graph,
        temporal=temporal,
    )
    model = TemporalGNN(**config)
    optim = torch.optim.AdamW(model.parameters(), lr=0.012, weight_decay=1e-3)
    x, a, eng = inputs(g, split.mean, split.std)
    labels = torch.tensor(split.labels, dtype=torch.long)
    actual = eng[g.history :]
    train, valid = split.parts["train"], split.parts["validation"]

    # Validation and test inputs are excluded even from the training forward pass.
    def loss(batch, part):
        logits, est = model(*batch)
        cls = F.cross_entropy(logits[part].reshape(-1, 3), labels[part].flatten())
        reg = F.smooth_l1_loss(est[part], actual[part], beta=0.5)
        return cls + reg

    def until(part):
        k = g.history - 1 + part.stop
        return x[:k], a[:k], eng[:k]

    best, trace, state = float("inf"), [], None
    for epoch in range(1, epochs + 1):
        model.train()
        optim.zero_grad()
        objective = loss(until(train), train)
        objective.backward()
        nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
        optim.step()
        model.eval()
        with torch.inference_mode():
            val = loss(until(valid), valid).item()
        trace.append([epoch, objective.item(), val])
        if val < best - 1e-5:
            best = val
            state = dict(
                epoch=epoch,
                config=config,
                weights={k: v.detach().clone() for k, v in model.state_dict().items()},
                mean=torch.tensor(split.mean),
                std=torch.tensor(split.std),
                topics=g.topics,
                events=g.events,
                hours=g.hours,
                thresholds=list(split.thresholds),
                cutoff=g.cutoff.isoformat(),
            )
        if state and epoch - state["epoch"] >= 12:
            break
    if not state:
        raise ValueError("Non-finite training loss. Inspect the data.")
    model.load_state_dict(state["weights"])
    return predict(model, (x, a, eng)), state, trace


def restore(g, state):
    if (g.topics, g.events, g.hours, g.history) != (
        state["topics"],
        state["events"],
        state["hours"],
        state["config"]["history"],
    ):
        raise ValueError("The graph does not match the checkpoint.")
    model = TemporalGNN(**state["config"])
    model.load_state_dict(state["weights"])
    return predict(model, inputs(g, state["mean"].numpy(), state["std"].numpy()))
