# Design and evaluation

## Research question

Can shared audiences and post membership improve a forecast beyond recent activity? We test this for two outputs on the same timeline, then remove message passing or recurrence to see how each affects the results.

## From interactions to forecasts

```mermaid
flowchart TD
    A[Timestamped interaction] --> B[User authors post]
    B --> C[Post mentions topics]
    B --> D[Post belongs to event]
    C --> E[Snapshot projection]
    D --> E
    E --> F[Relational graph convolution]
    F --> G[Shared GRU]
    G --> H[Topic direction]
    G --> I[Event engagement]
```

For every six-hour snapshot, retain author–post, post–topic and post–event relations. A post with multiple tags contributes once to each distinct topic and once to its event. The full typed edge list is generated locally from raw observations. To fit on a laptop, the neural network operates on a projection over topic and event nodes. This removes the need to learn a parameter for every anonymous author.

For each interval construct two binary incidence matrices, one connecting forecast nodes to active authors and one connecting them to posts. For each incidence matrix B, compute B times its transpose, remove the diagonal and normalize each row by its sum. A node without neighbours receives no messages. Shared posts capture co-occurring topics and event membership. A shared author counts once per pair per interval, including when the author posted more than once.

Each node has 15 inputs, including log counts of posts, engagement and authors, engagement per post, word and tag counts, two projected degrees, repeat-author fraction, two activity changes, time idle, cyclic hour encoding and node type. Missing text on Reddit gives a constant word count. No raw text or pretrained text vector enters that experiment.

The graph convolution adds a local linear transformation to separate learned transformations of the two neighbourhood means, then applies GELU. Each node's ordered sequence of eight graph embeddings enters a shared 32-dimensional GRU. A three-way softmax classifies topic nodes. For event nodes a linear head predicts the change in log engagement relative to the last observation. Inverting the log transform gives a non-negative estimate.

## Targets and time controls

For a topic with counts c in consecutive windows, growth is the difference between log(1 + next count) and log(1 + observed count). The lower and upper cutoffs are the 1/3 and 2/3 quantiles of training growth, with a minimum stable band of −0.01 to +0.01. Values on either boundary are stable. On the bundled Reddit graph the learned cutoffs are −0.252895 and +0.231802. The term emerging means short-term growth in an observed topic. It does not imply that a topic appeared for the first time.

Event popularity is the sum of time-local engagement increments in the next window. The model minimizes mean topic cross-entropy plus a Smooth L1 loss on event log engagement with beta 0.5. We use AdamW with learning rate 0.012, weight decay 0.001, gradient norm cap 2, up to 70 epochs and validation patience 12. Checkpoints use the lowest validation loss with an improvement tolerance of 0.00001. Seed 42 selects the displayed run.

| Purpose | Relative period, end excluded | Windows |
| --- | --- | ---: |
| Warm-up and cohort selection | D01 00h to D03 00h | 8 |
| Training targets | D03 00h to D23 06h | 81 |
| Validation targets | D23 06h to D27 12h | 17 |
| Test targets | D27 12h to D32 00h | 18 |
| Future estimate with no ground truth | D32 00h to D32 06h | 1 |

Sort by observation time, freeze the initial cohort, and split target intervals 70/15/15 after rounding down the two split indices. Only training inputs determine the feature means and scales. Validation is used for stopping. The final comparison is a rolling one-step test. A later forecast may use an earlier test interval after it has been observed. No new weights are fitted on the test period. The post-dataset estimate is excluded from all metrics. A test changes future observations and checks that earlier outputs stay invariant.

## Baselines

| Method | What changes |
| --- | --- |
| Moving average | Predict the mean of the last four observations, or fewer if history is shorter. Apply the same training-derived thresholds to the implied growth. |
| Random Forest | Separate classifier and log-count regressor, each using 80 trees and all flattened lag features. |
| Static GNN | Use only the latest graph convolution and no recurrent encoder. Some features, such as activity change, still carry history. |
| GRU only | Keep the same engineered features, including degrees, and disable learned graph messages. |
| Temporal GNN | Use both relation channels and recurrence with joint supervision. |

The neural ablations isolate architectural choices. Their parameter counts differ. The GRU comparison measures the value of explicit message passing beyond engineered features. It does not remove every structural signal.

## Reading the results

For the 864 Reddit test topic decisions the temporal model produced the following confusion matrix. Rows are observed classes and columns are predictions.

| Observed | Declining | Stable | Emerging |
| --- | ---: | ---: | ---: |
| Declining | 188 | 79 | 11 |
| Stable | 62 | 164 | 55 |
| Emerging | 12 | 59 | 234 |

Emerging precision was 0.780 and recall was 0.767. Stable had the lowest F1 at 0.563. At D30 12h, discussion 006 received 751 comments while the model estimated 436.7. This 314.3-comment error illustrates how a low average can hide poor forecasts for abrupt bursts. The replay tab lets you inspect this case.

Macro precision, recall and F1 give each of the three classes equal weight, with undefined class scores set to zero. Emerging AP uses the positive-class score. Moving-average AP uses a hard indicator. MAE and RMSE are measured in original engagement units. Spearman is computed across events in each interval and averaged over windows with defined rankings. A constant ranking has no correlation and is omitted.

## Research connections and limits

The numbering follows the Phase II bibliography. The provided research folder contained 14 papers. Item 5 was listed only in the synopsis.

| Sources | Design implication |
| --- | --- |
| [1. Yin et al.](https://doi.org/10.23940/ijpe.20.12.p12.19571964) and [6. Chen et al.](https://doi.org/10.1109/TKDE.2020.3048428) | Use shared content to connect topics, and group several hashtags under one event when available. |
| [2. Cao et al.](https://doi.org/10.1145/3336191.3371834), [14. Ji et al.](https://doi.org/10.1145/3580305.3599281) and [15. Xu & Qian](https://doi.org/10.3390/math11143059) | Capture audience overlap. A shared audience gives no proof of causal influence. No reply tree is inferred without parent identifiers. |
| [3. Rossi et al.](https://arxiv.org/abs/2006.10637), [4. Xu et al.](https://arxiv.org/abs/2002.07962), [9. Longa et al.](https://arxiv.org/abs/2302.01018) | Keep observation order and cutoff rules explicit. Continuous event memory and temporal attention are possible extensions. |
| [5. Min et al.](https://doi.org/10.1016/j.knosys.2021.106746), [7. Pareja et al.](https://doi.org/10.1609/aaai.v34i04.5984), [8. Sankar et al.](https://doi.org/10.1145/3336191.3371845) | Separate within-window neighbourhood learning from across-window sequence modelling. The implementation uses a GRU over embeddings. |
| [10. Jin et al.](https://doi.org/10.1007/s40747-024-01402-6) | Primary precedent for multiple relation types, snapshots and a Reddit popularity experiment. This prototype uses its own horizon, node cohort, architecture and labels. |
| [11. Xu et al., SMTPD](https://github.com/zhuwei321/SMTPD) | The YouTube benchmark is a possible independent popularity study. JODIE provides the actor–community interactions used for this graph. No SMTPD experiment is claimed. |
| [12. Steuber et al.](https://doi.org/10.1145/3625007.3627517) and [13. Lazebnik & Iny](https://doi.org/10.1007/s10489-024-05821-3) | Evaluate growth and popularity separately against alternative methods. The growth thresholds are operational labels and do not identify verified real-world incidents. |

The sample is historical and biased toward active accounts. Reddit community membership induces an especially simple content projection. The named-event example is synthetic. A second authorized dataset with real event labels and independently measured engagement would test the central assumption more directly. A future study could use several rolling origins, uncertainty intervals and an inductive model for entirely new topics. The current dense projections trade memory for simplicity and are suited to small cohorts.


See [December results](DECEMBER.md) for the five-seed YouTube comparison and an independent event study on real Show HN launches.
