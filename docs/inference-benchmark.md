# Measuring condition search

Run `node scripts/bench-inference.mjs ../baseline` with Node 24. Point `../baseline` at a checkout of `5567c60` with its dependencies installed. Without that argument the script checks the current implementation alone.

The fixture has 1,024 transitions for the same action. Four Boolean inputs determine the outcome. Seven peer records add 28 fields including high-cardinality integer offsets. The script interleaves both versions, discards two warmups and measures seven calls per version. It checks every result against all 576 passes and 448 failures outside the timed section.

On arm64 with Node 24.24.0, the median fell from 34.40 ms (33.02–34.99) to 18.66 ms (18.42–19.43). Both versions classified every transition correctly. The baseline was the head of #27, which has the same tree as the merge commit.

## Browser spot check

In Chrome, the production builds loaded a saved session with the first 1,008 rows of the fixture. A choice from the root leads to each input, then a payment action leads to one of two outcomes. This keeps the session within the state and edge limits. Each run opened **Avoid this failure** from the first failing path and returned to the violation. Both versions matched all 567 passes and excluded all 441 failures.

| Interval                        | #27 median (range), ms | New median (range), ms |
| ------------------------------- | ---------------------: | ---------------------: |
| Synchronous click handler       |       35.3 (34.3–35.9) |          2.3 (2.2–2.7) |
| Click through expression layout |       36.2 (35.1–36.8) |       34.4 (34.2–39.1) |

The browser check used seven alternating trials per build after two warmups. The handler returns earlier, leaving the main thread available during inference. Worker startup and copying data take time. The layout ranges overlap, so this sample does not establish faster display. These results cover standard search on one synthetic model. They do not predict wider-search latency or accuracy on other models.
