# Fukan 俯瞰

Run a Quint model or open a recorded trace in your browser. Select a step to see what changed, then attach a [Tenkei](https://github.com/bokuweb/tenkei) report to find where an implementation diverged. Files stay in the browser.

![Fukan showing a successful payment retry](docs/viewer.png)

## Try it

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The example starts on a payment retry. Click any card, use the arrow keys, drag the timeline or press **Play**. Use **Changes** to hide unchanged variables. The speed menu ranges from 0.5× to 2×. The graph follows the selected step and respects your reduced motion setting.

Choose **Attach Tenkei report** and select [examples/order.tenkei.json](examples/order.tenkei.json). Step 4 turns red. The model marks the order as shipped while the simulated implementation reports false. The example report comes from Tenkei's Rust `conformance::check` with that single observation changed.

## Run a Quint model

1. Choose **Run Quint**. Edit the example or choose **Open .qnt** to load a local file.
2. Set **Max steps** between 1 and 100. The initial state counts as step 0.
3. Choose **Run** or press Cmd+Enter or Ctrl+Enter in the editor.
4. Select a card to inspect its variables.
5. Choose **Save ITF** beside the state count to download the trace.

Try setting the limit to 2 on the order example. The trace ends at **Paid** after the failed payment and retry. Run it again with a limit of 5 to reach **Delivered**.

Use a standalone module with `init` and `step` actions. Each run samples one execution in a browser worker with a 30-second timeout. Other branches may exist. Fukan does not check invariants or load imports from disk. A successful run replaces the trace and clears the attached report. If a run fails, you can correct the source or cancel to return to the previous trace.

## Open your own trace

Choose **Open ITF** and select a JSON file with a nonempty array of state objects under `states`. To regenerate the included trace with the Quint CLI, run

```sh
npx quint run examples/order.qnt --backend=typescript --max-samples=1 --max-steps=5 --out-itf=examples/order.itf.json
```

Each card represents one recorded step. Repeated states appear separately. Edges use the destination state's `command` or `action` when available. Fukan does not infer unvisited branches. The inspector compares adjacent model states.

The optional Tenkei overlay accepts a single-history report with one divergence. It checks the step, command and expected value at the mismatch path against the loaded trace. These checks cannot establish full trace identity. Use a report from the same run with JSON-compatible commands and observations.

## Development

```sh
npm test
npm run build
npx playwright install chromium
npm run e2e
```

To use an existing Chrome installation, run `CHROME_CHANNEL=chrome npm run e2e` instead of installing Chromium.
