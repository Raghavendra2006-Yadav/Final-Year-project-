"""Local Streamlit interface. Bundled snapshots work without a network connection."""

import base64
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from trendlens import CLASSES

ROOT = Path(__file__).resolve().parent
BLUE, MINT, INK, MUTED, AMBER = "#325BD5", "#008572", "#162941", "#62738A", "#D76A2B"
COLORS = {"Emerging": MINT, "Stable": "#4664A1", "Declining": "#C0543C"}
PROPOSED = "Temporal GNN"
st.set_page_config(
    page_title="TrendLens · Social forecasts", page_icon="📈", layout="wide"
)
st.html((ROOT / "style.html").read_text(encoding="utf-8"))


def label(value):
    return value.replace("-", " ").title()


def mark(title, sub):
    st.html(f'<div class="panel-title">{title}</div><div class="sub">{sub}</div>')


def icon(svg, width, height):
    image = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
    encoded = base64.b64encode(image.encode()).decode()
    return f'<img src="data:image/svg+xml;base64,{encoded}" width="{width}" height="{height}" alt="">'


def spark(series, color=BLUE):
    a = np.array(series, dtype=float)
    y = 28 - 24 * (a - a.min()) / max(float(np.ptp(a)), 0.0001)
    pts = " ".join(f"{x:.1f},{v:.1f}" for x, v in zip(np.linspace(2, 98, len(y)), y))
    return icon(
        f'<svg viewBox="0 0 100 32" width="88" height="32" aria-hidden="true"><polyline points="{pts}" stroke="{color}" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>',
        88,
        32,
    )


def plot(fig, height=320):
    fig.update_layout(
        height=height,
        margin=dict(l=36, r=18, t=18, b=8),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        font=dict(color=MUTED, size=12),
        hoverlabel=dict(bgcolor="white", font_size=13),
        legend=dict(orientation="h", y=-0.18, x=0),
        dragmode=False,
    )
    fig.update_yaxes(
        automargin=True, gridcolor="#E8EDF5", zeroline=False, fixedrange=True
    )
    fig.update_xaxes(automargin=True, showgrid=False, fixedrange=True)
    st.plotly_chart(
        fig,
        width="stretch",
        theme=None,
        config={"displayModeBar": False, "scrollZoom": False},
    )


def download(rows, name, title, key):
    st.download_button(
        title,
        pd.DataFrame(rows).to_csv(index=False).encode("utf-8"),
        file_name=name + ".csv",
        mime="text/csv",
        key=key,
    )


def import_data():
    try:
        from trendlens.data import load_csv
        from trendlens.graph import build
        from trendlens.pipeline import run
    except ModuleNotFoundError as exc:
        st.info(
            f"Training needs {exc.name}. Install the full dependencies and restart Streamlit."
        )
        st.code("python -m pip install -r requirements.txt")
        st.stop()
    with st.container(border=True):
        mark(
            "Run your own experiment",
            "Use approved, de-identified data. One row represents one post or interaction.",
        )
        st.caption(
            "Use UTC timestamps, distinct post IDs and | between topic names. The last incomplete interval is dropped. Engagement must be measured at the timestamp."
        )
        st.download_button(
            "Download a simulated example",
            (ROOT / "examples/campus.csv").read_bytes(),
            "campus.csv",
            "text/csv",
        )
        with st.form("data"):
            file = st.file_uploader("Interaction file", type="csv")
            a, b, c = st.columns(3)
            hours = a.selectbox("Window (hours)", [1, 3, 6, 12, 24], index=2)
            history = b.number_input("History windows", 2, 24, 8)
            epochs = c.number_input("Epoch limit", 1, 100, 40)
            go_train = st.form_submit_button(
                "Clean data & train models", type="primary"
            )
        if go_train:
            st.session_state.pop("custom", None)
            if file is None:
                st.warning("Choose a CSV first.")
            else:
                try:
                    with st.status("Checking the data…", expanded=True) as status:
                        frame, audit = load_csv(file)
                        g = build(frame, audit, hours=hours, history=history)
                        st.write(
                            f"{len(frame):,} valid records · {len(g.times)} windows"
                        )
                        if (
                            len(g.times) * (len(g.topics) + len(g.events)) * history
                            > 250000
                        ):
                            raise ValueError(
                                "Use wider windows or a shorter history in the dashboard."
                            )
                        st.session_state.custom = run(
                            g, epochs=epochs, progress=st.write
                        )
                        status.update(
                            label="Training complete", state="complete", expanded=False
                        )
                except (ValueError, TypeError, OverflowError, UnicodeError) as exc:
                    st.error(str(exc))
        if "custom" in st.session_state:
            st.download_button(
                "Save experiment summary",
                json.dumps(st.session_state.custom),
                "summary.json",
                "application/json",
            )
    if "custom" not in st.session_state:
        st.stop()
    return st.session_state.custom


def header():
    left, right = st.columns([1.45, 1], vertical_alignment="center")
    with left:
        logo = icon(
            """<svg width="38" height="38" viewBox="0 0 40 40">
        <rect width="40" height="40" rx="11" fill="#254BC7"/>
        <path d="M9 26L17 16L24 22L31 11M9 26L24 22" stroke="white" stroke-width="1.9" fill="none"/>
        <g fill="white"><circle cx="9" cy="26" r="3"/><circle cx="17" cy="16" r="3"/>
        <circle cx="24" cy="22" r="3"/><circle cx="31" cy="11" r="3" fill="#75F0CF"/></g></svg>""",
            38,
            38,
        )
        st.html(
            f'<div class="brand">{logo}TrendLens <span>Social network analysis</span></div>'
        )
    with right:
        options = ["Reddit", "Campus demo", "Import CSV"]
        src = (
            st.segmented_control(
                "Dataset",
                options,
                default=options[0],
                label_visibility="collapsed",
                selection_mode="single",
                width="stretch",
            )
            or options[0]
        )
    st.caption(
        "[Open the public TrendLens dashboard](https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site)"
        " · YouTube watchlist, hashtag activity and sentiment analysis"
    )
    st.html('<div class="rule"></div>')
    if src == "Import CSV":
        return import_data()
    path = ROOT / "results" / ("reddit.json" if src == "Reddit" else "campus.json")
    return json.loads(path.read_text(encoding="utf-8"))


def kpis(d):
    topics, events = d["topics"], d["events"]
    emerging = sum(t["trend"] == "Emerging" for t in topics)
    stable = sum(t["trend"] == "Stable" for t in topics)
    pred = sum(e["prediction"] for e in events)
    actual = sum(e["observed"] for e in events)
    delta = (
        f"{(pred / actual - 1):+.1%} vs last interval"
        if actual
        else "Last interval was zero"
    )
    cards = [
        (
            "Topics tracked",
            str(len(topics)),
            f"{d['audit']['covered']:,} interactions in cohort",
            BLUE,
        ),
        (
            "Emerging",
            str(emerging),
            f"{stable} stable · {len(topics) - stable - emerging} declining",
            MINT,
        ),
        ("Forecast total", f"{pred:,.0f}", delta, BLUE),
        (
            "Test macro F1",
            f"{d['scores']['test'][PROPOSED]['macro_f1']:.3f}",
            f"{d['splits']['test']['n']} held-out windows",
            INK,
        ),
    ]
    st.html(
        '<div class="stats">'
        + "".join(
            f'<div class="stat"><div class="eyebrow">{title}</div><div class="number" style="color:{color}">{value}</div><div class="hint">{info}</div></div>'
            for title, value, info, color in cards
        )
        + "</div>"
    )


def history(d):
    events = d["events"]
    unit = "comments" if d["audit"]["source"] == "JODIE Reddit" else "engagement"
    mark(
        "Popularity forecast",
        f"Observed {unit} and one-step estimates by interval start",
    )
    by_name = {r["event"]: i for i, r in enumerate(events)}
    order = sorted(by_name, key=lambda k: -events[by_name[k]]["prediction"])
    name = st.selectbox(
        "Select an event or stream",
        order,
        format_func=label,
        label_visibility="collapsed",
    )
    j = by_name[name]
    y = d["engagement"][j]
    pred = events[j]["prediction"]
    past = d["backtest"][j]
    x = d["times"] + [d["cutoff"]]
    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=x[:-1],
            y=y,
            name="Observed",
            mode="lines+markers",
            line=dict(color=BLUE, width=2.5),
            marker_size=4,
            fill="tozeroy",
            fillcolor="rgba(50,91,213,.06)",
            hovertemplate="%{y:,.1f}<extra>Observed</extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=x[-1 - len(past) : -1],
            y=past,
            name="Test estimate",
            mode="lines",
            line=dict(color=MINT, dash="dot", width=2.2),
            hovertemplate="%{y:,.1f}<extra>Test</extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=x[-2:],
            y=[y[-1], pred],
            name="Next interval",
            mode="lines+markers",
            line=dict(color=AMBER, dash="dash", width=2.8),
            marker=dict(size=[0, 10], symbol="diamond"),
            hoverinfo="skip",
        )
    )
    fig.add_annotation(
        x=x[-1],
        y=pred,
        text=f"<b>{pred:,.1f}</b>",
        showarrow=False,
        xanchor="right",
        yshift=18,
        bgcolor="#FFF2E9",
        borderpad=3,
        font_color="#A74414",
    )
    fig.update_layout(hovermode="x unified")
    fig.update_xaxes(
        type="category",
        tickmode="array",
        tickvals=x[::6],
        ticktext=[(s[5:] if len(s) > 12 else s).replace(" ", "<br>") for s in x[::6]],
    )
    fig.update_yaxes(rangemode="tozero", nticks=6)
    plot(fig, 300)
    st.caption(
        f"Latest observation {y[-1]:,.1f}  ·  Next {d['audit']['hours']}h forecast {pred:,.1f} {unit}"
    )


def ranking(d):
    mark("Topic signals", "Ranked by estimated probability of emerging")
    status = st.selectbox(
        "Filter by trend",
        ["All trends", "Emerging", "Stable", "Declining"],
        label_visibility="collapsed",
    )
    rows = sorted(enumerate(d["topics"]), key=lambda p: -p[1]["emerging"])
    if status != "All trends":
        rows = [(i, r) for i, r in rows if r["trend"] == status]
    body = '<div class="signal headerline"><span>Topic</span><span>Recent</span><span>Trend</span><span>P(rise)</span></div>'
    for i, r in rows[:6]:
        c = COLORS[r["trend"]]
        body += f"""<div class="signal"><b>{label(r["topic"])}</b>
        {spark(d["counts"][i][-14:], c)}
        <span class="pill" style="color:{c};background:{c}12">{r["trend"]}</span>
        <strong>{r["emerging"]:.0%}</strong></div>"""
    st.html(body)
    if not rows:
        st.info("No topics have this predicted trend in the selected window.")
    st.caption(f"Showing {min(6, len(rows))} of {len(rows)} · Scores are uncalibrated.")


def overview(d):
    left, right = st.columns([1.4, 1], gap="medium")
    with left.container(border=True):
        history(d)
    with right.container(border=True):
        ranking(d)
    with st.container(border=True):
        mark(
            "Forecast details",
            "Compare the next interval with the most recent observation.",
        )
        view = st.radio(
            "Forecast type",
            ["Events", "Topics"],
            horizontal=True,
            label_visibility="collapsed",
        )
        rows = d[view.lower()]
        table = pd.DataFrame(rows)
        if view == "Events":
            table["change"] = table.prediction - table.observed
            table = table.sort_values("prediction", ascending=False)
        else:
            table = table.sort_values("emerging", ascending=False)
        st.dataframe(table.round(3), width="stretch", hide_index=True, height="auto")
        download(
            table, "forecasts-" + view.lower(), "Download forecasts", "download-" + view
        )


def network(d):
    with st.container(border=True):
        mark(
            "Topic neighbourhood",
            f"Shared authors and event links over the last {d['audit']['history']} windows",
        )
        names = [r["topic"] for r in d["topics"]]
        focus = st.selectbox("Focus topic", names, format_func=label)
        i = names.index(focus)
        links = [
            (label(names[k]), v, "Audience")
            for k, v in enumerate(d["audience"][i])
            if v
        ]
        links = sorted(links, key=lambda r: -r[1])[:9]
        linked = [
            (label(d["events"][j]["event"]), v, "Event")
            for j, v in enumerate(d["content"][i])
            if v
        ]
        links += sorted(linked, key=lambda r: -r[1])[:3]
        if not links:
            st.info("No shared authors or event links in this history window.")
            return
        left, right = st.columns([1.65, 1], vertical_alignment="center")
        with left:
            fig = go.Figure()
            for j, (name, value, kind) in enumerate(links):
                theta = 2 * math.pi * j / len(links)
                x, y = 1.25 * math.cos(theta), math.sin(theta)
                color = MINT if kind == "Event" else BLUE
                fig.add_trace(
                    go.Scatter(
                        x=[0, x],
                        y=[0, y],
                        mode="lines",
                        line=dict(color="#D3DFEE", width=1 + math.log1p(value) * 0.65),
                        hoverinfo="skip",
                    )
                )
                fig.add_trace(
                    go.Scatter(
                        x=[x],
                        y=[y],
                        mode="markers+text",
                        text=[name[:22]],
                        textposition="top center" if y >= 0 else "bottom center",
                        marker=dict(color=color, size=11 + math.log1p(value) * 2),
                        hovertemplate=f"{name} · {value} {kind.lower()} links<extra></extra>",
                    )
                )
            fig.add_trace(
                go.Scatter(
                    x=[0],
                    y=[0],
                    text=[label(focus)],
                    mode="markers+text",
                    textposition="bottom center",
                    marker=dict(color=INK, size=32),
                    hoverinfo="skip",
                )
            )
            fig.update_layout(showlegend=False)
            fig.update_xaxes(visible=False, range=[-1.95, 1.95])
            fig.update_yaxes(visible=False, range=[-1.38, 1.38])
            plot(fig, 400)
        with right:
            st.dataframe(
                pd.DataFrame(links, columns=["Neighbour", "Weight", "Link"]),
                hide_index=True,
                width="stretch",
            )
        st.caption(
            "Blue links sum shared authors per window. Green links count posts connecting the topic and event. At most nine topics and three events are shown. Overlap does not establish influence."
        )


def comparison(d):
    with st.container(border=True):
        mark(
            "Model comparison",
            "Higher F1 and rank correlation are better. Smaller MAE and RMSE are better.",
        )
        part = st.radio(
            "Period",
            ["Test", "Validation"],
            horizontal=True,
            label_visibility="collapsed",
        ).lower()
        scores = d["scores"][part]
        cols = dict(
            macro_f1="Macro F1",
            precision="Precision",
            recall="Recall",
            emerging_ap="Emerging AP",
            mae="MAE",
            rmse="RMSE",
            spearman="Spearman",
        )
        table = pd.DataFrame(scores).T[list(cols)].rename(columns=cols).astype(float)
        st.dataframe(table.round(4), width="stretch")
        st.caption(
            "Precision and recall are macro averages. AP is average precision for emerging topics. Spearman is averaged over windows with non-constant rankings."
        )
        download(
            table.reset_index(names="Model"),
            part + "-metrics",
            "Download metrics",
            "metrics",
        )
    with st.container(border=True):
        model = st.selectbox(
            "Inspect model", list(scores), index=list(scores).index(PROPOSED)
        )
        a, b = st.columns(2)
        with a:
            mark(
                "Confusion matrix", "Rows are observed labels. Columns are predictions."
            )
            fig = go.Figure(
                go.Heatmap(
                    z=scores[model]["confusion"],
                    x=CLASSES,
                    y=CLASSES,
                    colorscale=[[0, "#F3F6FA"], [1, BLUE]],
                    showscale=False,
                    texttemplate="%{z}",
                    hovertemplate="Observed %{y} · Predicted %{x} · %{z}<extra></extra>",
                )
            )
            fig.update_yaxes(autorange="reversed")
            plot(fig, 240)
        with b:
            mark("By trend", "Class-specific classification metrics and support")
            st.dataframe(
                pd.DataFrame(scores[model]["classes"]).T.round(3), width="stretch"
            )
            if model in d["training"]:
                tr = d["training"][model]
                st.caption(
                    f"Best checkpoint at epoch {tr['best_epoch']} of {len(tr['loss'])}."
                )
        if model in d["training"]:
            loss = pd.DataFrame(tr["loss"], columns=["Epoch", "Train", "Validation"])
            with st.expander("Learning curves"):
                st.line_chart(loss, x="Epoch", y=["Train", "Validation"])

    if d["audit"]["source"] == "JODIE Reddit":
        with st.expander("How stable are the results across five training seeds?"):
            frame = pd.read_csv(ROOT / "results/seeds.csv")
            stats = (
                frame.drop(columns="seed")
                .groupby("model", sort=False)
                .agg(["mean", "std"])
            )
            values = pd.DataFrame(index=stats.index)
            for col, title in [
                ("macro_f1", "Macro F1"),
                ("mae", "MAE"),
                ("rmse", "RMSE"),
                ("spearman", "Spearman"),
            ]:
                values[title] = [
                    f"{v:.3f} ± {sd:.3f}"
                    for v, sd in zip(stats[col]["mean"], stats[col]["std"])
                ]
            st.dataframe(values, width="stretch")
            st.caption(
                "Test means ± sample standard deviations across seeds 7, 17, 42, 73 and 101 on the same split. GRU only had the highest mean macro F1 and lowest mean MAE. Random Forest ranked events best."
            )
            download(frame, "reddit-seeds", "Download all 25 measurements", "seeds")


def error_analysis(d):
    data = d["replay"]
    with st.container(border=True):
        mark(
            "Forecast replay",
            "Inspect predictions made before each held-out interval. The forecast beyond the dataset has no outcome yet.",
        )
        left, right = st.columns([1, 1.6])
        choices = list(data["estimates"])
        model = left.selectbox("Method", choices, index=choices.index(PROPOSED))
        selected = data["estimates"][model]
        target = np.array(data["totals"])
        forecasts = np.array(selected["totals"])
        errors = np.abs(forecasts - target)
        worst = int(errors.mean(1).argmax())
        times = data["intervals"]
        when = right.select_slider("Target interval", options=times, value=times[worst])
        index = times.index(when)
        truth = np.array(data["trends"][index])
        predicted = np.array(selected["trends"][index])
        correct = (truth == predicted).sum()
        a, b, c = st.columns(3)
        a.metric("Trends correct", f"{correct} / {len(truth)}")
        b.metric("Mean absolute error", f"{errors[index].mean():,.2f}")
        c.metric("Largest miss", f"{errors[index].max():,.2f}")
        if len(times) < d["splits"]["test"]["n"]:
            st.caption(
                "Showing the final 64 test intervals. Full results are available in the CLI backtest export."
            )
    with st.container(border=True):
        mark(
            "Largest popularity errors",
            "Events ordered by absolute error for the selected interval",
        )
        labels = [label(e["event"]) for e in d["events"]]
        frame = pd.DataFrame(
            {
                "Event": labels,
                "Observed": target[index],
                "Predicted": forecasts[index],
                "Absolute error": errors[index],
            }
        ).sort_values("Absolute error", ascending=False)
        worst_row = frame.iloc[0]
        direction = (
            "below" if worst_row["Predicted"] < worst_row["Observed"] else "above"
        )
        if worst_row["Absolute error"] > 0:
            st.write(
                f"**{worst_row['Event']}** was the largest miss. The forecast was {worst_row['Predicted']:,.1f}, which was {worst_row['Absolute error']:,.1f} {direction} the observed {worst_row['Observed']:,.1f}."
            )
        top = frame.head(8).iloc[::-1]
        fig = go.Figure()
        for column, color in [("Observed", BLUE), ("Predicted", MINT)]:
            fig.add_trace(
                go.Bar(
                    x=top[column],
                    y=top.Event,
                    name=column,
                    orientation="h",
                    marker_color=color,
                    hovertemplate="%{y} · %{x:,.1f}",
                )
            )
        fig.update_layout(barmode="group", bargap=0.25)
        fig.update_xaxes(rangemode="tozero")
        plot(fig, max(245, len(top) * 43 + 65))
        download(frame.round(3), "event-errors", "Download this interval", "errors")
    with st.container(border=True):
        mark("Trend mistakes", "Check which topics the selected method missed")
        results = pd.DataFrame(
            {
                "Topic": [label(r["topic"]) for r in d["topics"]],
                "Predicted": [CLASSES[j] for j in predicted],
                "Observed": [CLASSES[j] for j in truth],
            }
        )
        mask = st.radio(
            "Show",
            ["All errors", "Missed emerging", "False emerging", "All topics"],
            horizontal=True,
            label_visibility="collapsed",
        )
        match = {
            "All errors": truth != predicted,
            "Missed emerging": (truth == 2) & (predicted != 2),
            "False emerging": (truth != 2) & (predicted == 2),
            "All topics": np.ones_like(truth, dtype=bool),
        }[mask]
        if match.any():
            st.dataframe(results.loc[match], hide_index=True, width="stretch")
        else:
            st.info("No topics match this filter for the selected window.")


def audit(d):
    a = d["audit"]
    with st.container(border=True):
        mark(
            "From raw data to graph",
            "Cleaning counts refer to input records. The graph uses only observations before the cutoff.",
        )
        fields = {
            "rows": "Input rows",
            "invalid": "Invalid",
            "duplicates": "Duplicates",
            "clean": "Clean rows",
            "recovered_topics": "Tags recovered",
            "missing_author": "Anonymous singletons",
            "missing_engagement": "Missing scores",
            "users": "Author codes",
            "observed": "In observation period",
            "covered": "In cohort",
            "edge_rows": "Typed edges",
            "zero_windows": "Empty cohort windows",
        }
        st.html(
            '<div class="stats small">'
            + "".join(
                f'<div class="stat"><div class="hint">{v}</div><div class="number">{a[k]:,}</div></div>'
                for k, v in fields.items()
            )
            + "</div>"
        )
        st.write(
            f"The first {a['history']} windows define the tracked set of {a['topics']} topics and {a['events']} events. New identities outside this cohort require a new experiment."
        )
    with st.container(border=True):
        mark(
            "Chronological split",
            "Target intervals use a start-inclusive, end-exclusive convention.",
        )
        st.dataframe(pd.DataFrame(d["splits"]).T, width="stretch")
        lo, hi = d["thresholds"]
        st.write(
            f"The training set defines the log-growth thresholds. Values below {lo:.3f} are declining and those above {hi:.3f} are emerging. All other values are stable."
        )
        st.caption(
            f"Seed {d['seed']} · Epoch limit {d['epochs']} · PyTorch {d['versions']['torch']}"
        )
        if a["source"] == "JODIE Reddit":
            st.markdown(
                "Source · [Kumar, Zhang & Leskovec, JODIE (2019)](https://snap.stanford.edu/jodie/)"
            )
            st.caption(
                "Each discussion is a community's comment stream. Named events, vote histories and raw text are unavailable. This benchmark covers a historical sample of active users and communities."
            )


d = header()
a = d["audit"]
context = {
    "JODIE Reddit": "Historical Reddit sample · Day numbers relative to the first record · Popularity measured in comments",
    "Campus simulation": "Simulated campus data · UTC · For demonstration only",
    "Custom CSV": "Uploaded interactions · UTC · Engagement as supplied",
}[a["source"]]
st.html(f"""<div class="hero"><div><h1>Trend forecast</h1><div class="sub">{context}</div></div>
<div class="cut"><div class="eyebrow">Next {a["hours"]} hours</div>{d["cutoff"]} → {d["end"]}</div></div>""")
kpis(d)
for tab, render in zip(
    st.tabs(
        [
            "Overview",
            "Interaction graph",
            "Model comparison",
            "Forecast replay",
            "Data audit",
        ]
    ),
    (overview, network, comparison, error_analysis, audit),
):
    with tab:
        render(d)
st.caption(
    "TrendLens  /  Temporal graph neural network  ·  Estimates from a fixed historical cutoff"
)
