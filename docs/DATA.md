# Data contract and provenance

## Reddit benchmark

[Stanford SNAP / JODIE](https://snap.stanford.edu/jodie/) distributes the [Reddit interaction file](https://snap.stanford.edu/jodie/reddit.csv). The download adapter verifies 2,368,348,656 bytes and SHA-256 `6b86be2f57c826b36ad2393eb482dc155fb4c1bf62d1074371e6a9e95b42314c`. It checks the row count, order, missing fields and duplicate user–community–time triples. Cached files with a different digest are rejected. If the source changes, verify the new version independently before changing these checks.

The adapter reads the anonymized author, community and elapsed seconds only. It drops the future state indicator and precomputed text vectors to keep upstream feature fitting outside the experiment. Each row becomes a separate interaction node with one community and one corresponding stream. The two targets therefore use the same underlying counts for this particular benchmark. A discussion stream is a proxy for a grouped event, and the mapping is one-to-one here.

- The first interaction anchors D01 00h. The source spans approximately 31 days. The final timestamp is about 10 seconds before the end of day 31. The day labels describe elapsed time. An internal Unix-epoch anchor supports date arithmetic.
- All 672,447 observations and 10,000 author codes pass validation. The full typed edge export contains 2,017,341 rows. The projected graph restricts the cohort using the first eight windows. This leaves 48 communities, 48 corresponding streams, 124 snapshots and 422,774 covered records.
- The public aggregate file stores window features, overlap matrices, topic counts, engagement and node labels. It has no per-user histories. The bundled model and reports use these aggregates. Rebuild the local raw tables with `python -m trendlens reddit`. For an existing verified download, pass `--input data/reddit.csv`.

## Custom CSV

Use a UTF-8 file with the following header. Each row describes one distinct observed interaction. [A simulated example](../examples/campus.csv) is included.

```csv
timestamp,post_id,user_id,topics,event,engagement,text
2026-08-01T08:10:00Z,p1,u7,#ai|robotics,tech-fest,1,Robotics demo
2026-08-01T08:25:00Z,p2,u9,ai,tech-fest,1,New team
```

| Column | Interpretation |
| --- | --- |
| timestamp | Time the interaction or increment became observable. Use ISO 8601 with an offset or Z. Naive times are treated as UTC. |
| post_id | Unique observation ID. Give replies, shares and increments their own IDs. Earliest valid observation wins on repeats. |
| user_id | Pseudonymous actor key. A missing value creates a distinct unknown actor for that row. |
| topics | One or more labels separated by a vertical bar. Blank entries fall back to hashtags in text. |
| event | Stable event or discussion group known by observation time. Several topics can belong to one event. |
| engagement | Non-negative increment visible at the timestamp. Use 1 per interaction for a volume forecast. Missing values default to zero and are counted. |
| text | Optional. Used for word counts and missing hashtag recovery, then dropped. |

Do not attach cumulative views or a post's final like count to an earlier timestamp. Use differences measured at observation time. If the event group was chosen using future popularity, the experiment will leak information regardless of the chronological split.

The cleaner normalizes Unicode, capitalization and separators, removes repeated topic labels inside a post, keeps labels up to 60 characters and ignores invalid timestamps, empty post/event/topic keys, scores outside 0 to 10¹² and posts with more than 20 distinct topics. Check for meaningful labels that normalize to the same key. Repeated external identifiers are converted to file-local codes. Missing-value counters refer to the input stage and can overlap with removals.

## Window boundaries

Each interval includes its left endpoint and excludes its right endpoint. CSV processing rounds the start down to an aligned UTC boundary. Supply data starting at a complete boundary whenever possible. By default, the last interval is excluded because it may be partial. If you know collection was complete, supply the next aligned boundary, for example `--end 2026-08-13T00:00:00Z`. Empty windows inside the range count as zero activity. Check collection gaps before interpreting them.

The default requires 20 complete windows, including 8 warm-up windows and at least 12 target windows. Use more data for a meaningful evaluation. The default cohort includes at most 48 topics and 48 events from warm-up. A topic first observed later will not appear in that run. Forecasting new identities requires reselecting the cohort and retraining. For inference use the same data conventions, full history and an end at or after the original cutoff.

## Simulation and privacy

The built-in campus simulation uses a fixed generator seed of 17, 84 days, five events and fifteen topics. It injects timestamp errors, duplicate IDs and missing authors. Cleaning removes three invalid and seventeen duplicate records from 50,651 input rows. The compact example is a subsample of a shorter simulation, so it will produce different scores.

Keep sensitive inputs in `data/` and local outputs in `runs/`. The dashboard trains on the machine hosting Streamlit and holds custom results in session state. It does not send uploads to a model API. A shared server receives files uploaded to that server. Use a local instance with de-identified data. Topic and event labels remain visible in outputs.
