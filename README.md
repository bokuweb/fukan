# Fukan 俯瞰

Explore a Quint state space, run a single simulation or open a recorded trace in your browser. Select a step to see what changed, then attach a [Tenkei](https://github.com/bokuweb/tenkei) report to find where an implementation diverged. Files stay in the browser.

![A payment retry with the paid flag shown on all six states](docs/explorer.png)

## Try it

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The example starts on a payment retry. Click any card, use the arrow keys, drag the timeline or press **Play**. Use **Changes** to hide unchanged variables. The speed menu ranges from 0.5× to 2×. The graph follows the selected step and respects your reduced motion setting.

Choose **Attach Tenkei report** and select [examples/order.tenkei.json](examples/order.tenkei.json). Step 4 turns red. The model marks the order as shipped while the simulated implementation reports false. The example report comes from Tenkei's Rust `conformance::check` with that single observation changed.

Open **Examples** to choose a scenario. Append `?workspace` to the local URL to start at **Paid** after a decline and retry. The cards show where `observation.paid` changed and what a refund would do to it.

![Interactive examples](docs/gallery.png)

## Read a specification without running it

Open a `.qnt` file with **Open file**, drop it onto Fukan or choose **Structure** in the Quint editor. Append `?structure` to the local URL to inspect [checkout.qnt](examples/checkout.qnt). The parser resolves names without simulating the model or requiring `init` and `step`.

![Checkout action alternatives with a pay call selected](docs/structure.png)

Select an action to see its body. **any** groups alternatives and **all** groups requirements and updates without imposing an order. The diagram also shows conditional branches and nondeterministic bindings. Unsupported expressions retain their source text.

Select a call to highlight its exact location. The arrow opens the called action. Select an expression in the source pane to focus the matching node. For example, the two calls to `move("pay", ...)` appear on different lines and have different guards.

Opening **Structure** after exploration adds the guard results at the selected state and marks branches on the path to it. Editing the source switches back to the static view until it matches the run again. Press **Esc** to return to the editor.

### Trace dependencies

Append `?dependencies` to the local URL to open [warehouse.qnt](examples/warehouse.qnt). Hover or focus a card to trace its connections. Select it to highlight the expression and related declarations. Select it again to clear the highlight.

- **Variables** follows the selected action. Select `revenue′` in `step`. The new revenue depends on the current revenue and on stock and orders through `batch`. The guard reads `paused`, so it appears on the left without a line to an assignment. Switch to `init` to see writes with no state inputs.
- **Invariants** shows the state variables each invariant reads through expressions and helpers. Select `balanced` to locate the check and its two inputs. Quint values such as `batch` have a separate **Named value** label.
- **Modules** shows imports, instances and exports. Choose a target to locate the import, then **Definition** to open its declaration. The module picker sets the context for Actions, Variables and Invariants.
- **References** lists the actions, values and invariants that use a state variable. Search by file, module, name or kind of use. Each row shows a representative read or an assignment.

These are static references across alternatives. The diagram does not establish which branches can run or whether an invariant holds. Instances can share a source declaration. Fukan uses the full instance path to distinguish their values and references.

![Inputs to the next revenue value and the corresponding Quint assignment](docs/dependencies.png)

![The balanced invariant reads stock and revenue](docs/invariants.png)

### Follow references across files

Append `?project` to open the [four-file example](examples/project). For a local project, choose **Run Quint → Folder**, select the common parent of the Quint files and click **Structure**. For files in one directory, you can also select several `.qnt` files with **Open file** or drop them together. Press **Esc** to switch files in the editor and reopen **Structure** after editing. Edits stay in memory.

1. In **Modules**, select **Used by** and choose `Stock`. Both `Audit` and `Orders` import it. Select a connection's destination to inspect the corresponding import.
2. In **Invariants**, choose `Audit` and select `Stock::reserved`. Its declaration opens in `lib/stock.qnt`. Two invariants use it indirectly.
3. Choose **References** in the source header and select `validOrder`. Follow the buttons for `withinBudget` and `cost` to see how the check reaches the stock variable through `orders.qnt`. **Indirect** jumps straight to the read.

![The modules that import Stock](docs/project.png)

![Following an invariant through two definitions to Stock::reserved](docs/references.png)

Fukan resolves relative imports only within the selected files. Folder selection preserves subdirectories. Module names must be unique across the project. Missing targets and cycles appear in the module map. In a multi-file project, modules independent of those issues remain available. **Run** and **Explore** start at the selected entry file and follow its imports.

## Run and explore a project

Choose **Examples → Trace a stock check** or append `?flow` to try [the three-file fulfillment model](examples/fulfillment). The demo starts after reserving one of two units.

1. In **Flow**, select **express**. The map previews the transition without changing your path. Express shipping would take both units, leaving one reservation unfilled.
2. Select the **stockSafe** card. The diagram shows `onHand` falling from 2 to 0 while `reserved` stays at 1. Choose a variable to open its declaration in `lib/inventory.qnt`.
3. Press **Esc** and preview **ship**. It fulfills the reservation and leaves the check passing. Choose **Take ship** to commit the transition.

![Preview of the express shipment and the failing stock check](docs/flow.png)

![Values read by the stock invariant during the preview](docs/flow-check.png)

To run the example yourself, choose **Run Quint → Folder** and select `examples/fulfillment`. Set **Entry file** to `main.qnt`. Switching editor files leaves this choice intact. **Run** samples one path. **Explore** enumerates reachable states within the configured bounds. Enter `stockSafe` to check it during exploration. Imported checks can use qualified names such as `Policy::safe` when the import uses that alias.

Both modes use the in-memory edits at execution time. Choose **Flow** and select a variable to see references from that snapshot. If two modules declare the same variable name, their state keys include the defining module. **Save session** and ITF downloads omit the source snapshot. Choose **Save with source** to include it.

### Compare two instances of one module

Choose **Examples → Compare two queues** or append `?nested` to open [the three-file model](examples/nested). East and West each instantiate a lane. Every lane imports `Counter(cap = limit).*` without an alias. East has a limit of 1 and West has a limit of 2.

1. The example starts after one **east**. Compare the next changes in **Flow**. A second **east** would raise the eastern count to 2 and fail the check. **west** would leave both counts at 1.
2. Preview **east** and select **bothSafe**. Follow **count → safe → withinLimit** to see where each definition reads the previous one. These paths show static dependencies. The result badge shows the check evaluated on the previewed state.
3. Select **West::Counter::count** and open **References**. **Definition** shows the shared variable. **Binding** opens West’s import in `main.qnt`. **Anonymous** opens the inner import in `lane.qnt`.
4. Close Structure and choose **Take west**. The exported path keeps both full keys, including `Queues::West::Counter::count`.

Run and Explore distinguish nested named and anonymous instances. Fukan uses the module name for an anonymous path segment. In Explore, choose a check visible from the entry module, such as `East::withinLimit`. The [two-file example](examples/instances) is still available at `?instances` with `East::safe` and `West::safe`.

![Two possible changes and the state that would fail the check](docs/nested.png)

![Preview of bothSafe with separate limits and values for East and West](docs/instances.png)

## Run to a decision

Choose **Examples** → **Guide a delivery** or append `?guide` to the local URL. The [dispatch model](examples/dispatch.qnt) advances through confirmation and packing. With reduced motion enabled, select **Run** to start.

![Guide compares shipping fees and arrival times at the packing step](docs/guide.png)

At **Packed**, hover or focus an option to preview the fee. Choose **express** with **1** or **standard** with **2**. The bars compare each nonnegative numeric field with the largest value for that field across the options. A full bar means the largest value, even when a smaller value is preferable.

Select **Run** to follow the only available transitions to **At door**. Choose **retry** and watch the fee increase by 3. Select **Packed** in the route history to try the other shipping option. The inspector shows up to five visits around the selected step. The path below the diagram keeps every visit.

- **Guide** works with any explored model. Choose a card or use keys **1** through **9**. **Outcomes** compares all changed fields.
- **Run** extends the path one step at a time. It stops at a fork, terminal state, incomplete expansion, known invariant violation or the first repeated state in that run. **Pause** keeps the completed steps.
- **Play** replays the recorded path. In Guide it pauses on arrival at a fork. **Back to fork** returns from a terminal state to the last decision.

## Explore branches

Choose **Examples** → **Explore the map** or append `?explore` to the local URL to open [checkout.qnt](examples/checkout.qnt). Try **decline** → **pay** → **ship**. Go back to **Paid** on the path and choose **refund**. **Save ITF** now exports the retry followed by the refund, with no shipping step.

- **Map** shows reachable states. Hover or focus a transition to preview its changes. Choose an outgoing edge or a transition in the inspector to take it. Repeated visits share a node when all model variables, including `command`, match. Use **Find state** (Cmd/Ctrl+K) to jump to a state by a shortest path.
- **Path** shows each visit separately. Select a step to inspect it or replay the route.
- **Values** aligns variable histories by step. Select a column to inspect that step in any view. Long traces use a sliding window of up to 128 steps and display up to 200 fields.

Use **Toggle overview** to see the full map and click a region to pan there. The overview opens automatically above ten states on wide maps. Click the zoom percentage to return to 100% or **Fit to view** to see all states. Press **F** to hide the inspector and navigation. **Esc** brings them back.

The theme selector in the header follows the system by default and remembers **Light** or **Dark** in this browser.

![Variable histories with the payment retry selected](docs/values.png)

## Expand part of a state space

Open **Examples → Expand one branch** or append `?frontier` to the local URL. The [binary tree](examples/frontier.qnt) starts with seven visible states. Select **Expand S4** to discover S7 and S8. The other three leaves stay on the frontier. Use **Frontier** to search those states or **Explore +1 step** to expand every eligible state once.

![The selected branch and its unexpanded siblings](docs/frontier.png)

For your own model, choose **Run Quint** and load the model files. **Start small** explores one step. **Explore** searches breadth first up to **Max steps**. Both start with at most 128 states and 256 transitions. Look for a plus sign on states you can expand. **Find a state** filters by frontier or known invariant violations and follows a shortest discovered path to your selection.

Manual expansion can grow the map to 1,048,576 states, 2,097,152 transitions or depth 100. Each request allows 8,192 evaluations and up to 128 attempts per alternative at each state. **Partial** means some branches may remain unexplored. A state at a cutoff may still have successors. Exploration does not prove invariants.

## Search by condition

Open **Examples → Find a target state** or append `?target` to the local URL. Choose **Search** to find `n = 42` in the binary tree. Fukan follows a shortest discovered path to the result. Use **Undo** to return to your previous path.

![Breadth and depth priority with the first three expansions numbered](docs/target.png)

Use **Target** on a live map to choose a field and value. Integers support all six comparisons. For other values, use equality or inequality with the displayed value. If you supplied an invariant, select its violation under **Field**. For a saved model, first choose **Re-run saved model**.

Search checks all known states first, including other branches and initial states. It then expands one state at a time. **Breadth first** picks the shallowest eligible state. **Depth first** picks the deepest. Ties go to the lowest state ID. The numbers illustrate the order on a fresh binary tree.

Set a budget of 1 to 1,048,576 expansions. **Continue** spends another budget on the remaining frontier. **Cancel** discards the current request. A budget stop or cutoff leaves some states unchecked. Save with source to replay the completed expansions in order.

### Search on disk

Open **Examples → Search on disk** or `?disk` and choose **Search**. The example visits 2,097,152 states and finds a path to `n = 2097152` at depth 21. Leave about 406 MiB of browser storage available for this example. Other models can use more. Move the step slider to inspect the path, or choose **Save ITF trace** to keep it.

![Disk search result with the matching state and path slider](docs/disk-search.png)

For your own model, choose **Target → Search on disk**. The worker starts a fresh breadth-first search from `init` and checks the same nested conditions. It stores discovered states, duplicate chains and parent offsets in a temporary file in the browser’s origin-private file system. Its index and two pages use 26 MiB plus space for records, the evaluator and the returned path. A hash match is always checked against the full state key.

This mode keeps the current map unchanged. It returns the first matching trace and does not build the full graph or support pause and resume. Depth 100 and the usual per-state choice and evaluation limits still apply. Reaching a limit can leave matches undiscovered. Disk searches allow up to 2,147,483,647 expansions, subject to storage availability.

Use a browser with synchronous file access in dedicated workers and Web Locks on HTTPS or localhost. Completion and cancellation remove the temporary log. Fukan also checks for interrupted searches on startup and skips files still in use by other tabs.

For a repeatable check, run `CHROME_CHANNEL=chrome node scripts/check-disk.mjs http://localhost:5173/` against a running preview. It requests a 96 MiB V8 old-space limit, checks all 22 exported states and verifies cleanup. The flag does not cap total browser memory.

### Pause and resume

Open `?target`, set **Value** to 400 and the budget to 256. Select **Pause after the first 16 expansions** and choose **Search**. Inspect the 39 states, or save this point before choosing **Resume**. The result is S399 after 197 expansions in total.

![Paused search showing its order and the remaining budget](docs/checkpoint.png)

Open **Examples → Search a million states** or `?million` and choose **Search**. The tree reaches S1048575 at depth 20. The live graph draws discovered transitions from left to right by depth. Dashed curves lead back to earlier positions. Blue highlights a path to the latest transition’s destination. Red marks invariant violations.

Each column shows up to 32 dots. When states share a dot, a line means at least one transition connects those groups. A red dot can include passing states too. **Pause** to inspect individual states on the map. **Cancel** returns to the previous map.

Select a dot by mouse, touch or arrow keys to follow its depth, state count and violations as the search continues. Use the wheel or **+** and **−** to zoom up to 8×. Drag to pan. Press **0** or select the zoom percentage to reset. Selection follows the same depth and ordinal position when groups merge.

While searching, the bars show the number of discovered states at each depth. Hover over a bar for its count. The chart rescales to the largest layer and moves states when a shorter path appears. Violation counts cover only the states discovered so far.

![Inspecting the root at 200% zoom during a mobile search](docs/live-search.png)

**Pause** keeps completed groups of 16 expansions at the next progress update. **Auto validate** pauses after a completed round of 32 states, retaining the next rule and the evidence collected so far. If the search finishes first, Fukan shows the result. **Finish here** keeps the map and clears the pending work. Starting a new expansion or search replaces the checkpoint. **Cancel** discards work since the last resume.

To resume after a reload, choose **Save with source** or select **Include Quint source** before saving a named snapshot. Open the file or restore the snapshot and choose **Resume**. Fukan replays the saved expansion order before continuing. Source-free copies keep the explored map and validation history only.

Open **Examples → Search 4,096 states** or `?large` and choose **Search** to reach S4095 at depth 12. The tree is still partial at that point. Older source sessions that stopped mid-expansion at the previous limits (1,024, 4,096, 16,384, 65,536, 131,072, 262,144 or 524,288 states with twice as many transitions) replay the capped batch at its original limit. Later expansions use the larger limits.

Open **Examples → Explore the full graph** or `?atlas`, then choose **Search → Full graph → Violation**. Select S65534 or S131070 to inspect the path to that violation. This example discovers 262,144 states and stops with branches still unexplored. For the larger tree open `?atlas-xl` and choose **Search**. It reaches S524287 at depth 19. Large models can still exceed your browser’s memory. The worker allows 120 seconds for continued exploration and replay, and 30 seconds for the initial run.

**Full graph** appears on maps and snapshot comparisons with more than 24 states or 48 transitions. It groups discovered states by depth and status. Larger dots represent more states and thicker curves represent more transitions. Select a dot to browse its members, filter by status or search by state ID or value. In a comparison, selecting a result centers the overlay without changing the active session.

Select a group and press **+** to split it into smaller groups. Faded dots show states one transition away. The totals and search now cover this view. Press **−** to return to the previous selection and filters, or **Reset zoom** to return to the initial state in the full graph.

![Second zoom level with adjacent states at depths 14 and 16](docs/full-graph.png)

After **Search**, choose **Fit to view** on the map. The blue path ends at the selected state. Click a red marker to open a violation at 100% zoom, or use the violation count to cycle through them. When multiple markers overlap, hover to see the count and click or tap to inspect the group. Red markers take priority over other states at the same position.

![Selected path and two violations on the 262,144-state map](docs/compact-map.png)

**Overlapping states** shows the selected states and their immediate neighbors. The nearest state is highlighted. Click a dot to browse a smaller group or search by ID or value. Press **Escape** to dismiss the preview without changing the path. Select a row to open its state and use **Undo** to return.

![Inspecting overlapping states and their direct neighbors](docs/overlapping-states.png)

Large maps draw cards near the viewport. Below 32% zoom, maps with at least 1,024 states or 4,096 transitions switch to a layout that gives each branch more space. WebGL 2 draws the compact map from a reusable vertex buffer. If WebGL is unavailable or loses its context, Fukan falls back to SVG.

Run `node --expose-gc scripts/benchmark-layout.mjs` on Node 24 to measure the retained layout of a 262,144-state binary tree in MiB. This counts the change in heap and array buffers after garbage collection. It excludes the input graph, browser rendering, detailed edge bounds and peak allocations.

To compare two production previews, run `node scripts/benchmark-map.mjs <baseline-url> <candidate-url>`. It measures the last expansion from 2,063 to 4,096 states and checks that S4095 can be selected. Append `16384` to measure the last expansion from 8,255 to 16,384 when both versions support it. Use `65536` for the step from 57,407 to 65,536, `131072` for 122,943 to 131,072, `262144` for 254,015 to 262,144, `524288` for 516,159 to 524,288 or `1048576` for 1,040,447 to 1,048,576.

### Combine conditions

Open `?compound` and choose **Search** to find a live release with fewer than two reviews that violates `safeRelease`. Expand the result to see which conditions matched.

![Searching for a release with three conditions](docs/compound.png)

Use **Add condition** for another field comparison or invariant violation. **All (AND)** requires every condition in the group to hold in the same state. **Any (OR)** accepts a state that matches at least one.

Open `?groups` for `phase = Live AND (reviews = 0 OR safeRelease fails)`. The initial draft has zero reviews, but the outer AND excludes it. Select **Search** to find the live release with one review. Expand the result to see which alternative matched.

![An OR group nested inside an AND search](docs/groups.png)

Use **+ Group** inside any group to nest another expression. Each new group starts with the opposite operator. **Edit** preserves the grouping. **Continue** resumes the same search after a budget stop.

## Choose a branch

Open `?workspace` and press **C** or select **Outcomes**. At **Paid**, compare the current values with **ship** and **refund**. Shipping changes `observation.shipped` to `true`. Refunding changes `observation.paid` to `false`. The table flags known invariant violations and marks transitions you have tried.

![Comparing shipment and refund before taking a branch](docs/outcomes.png)

Choose an action in the column header to take it. **Esc** closes the table without changing your route. The fork icons along the path mark visits with multiple outgoing transitions. Use **Shift + ←** or **Shift + →** to jump between these visits. Taking a different branch replaces the rest of the route.

## Find out why a branch is blocked

Choose **Examples → Why can’t I ship?** or append `?guards` to open [the dispatch model](examples/guards.qnt). In **Flow**, open **ship** under **Blocked at S0**. The order has one unit in stock and needs two. It also needs either approval or priority. The hold check already passes.

- Select a condition to see the exact expression in the source, including definitions in other files.
- Hover or focus **Preview restock** to trace a shortest recorded route to a state where **ship** is enabled. Preview leaves the current path and progress unchanged.
- Choose **Take restock**, then take **approve** or **expedite**. **ship** moves to the available transitions. Step back to inspect the missing condition again.

![Two recorded transitions that enable shipping, with the required stock and authorization checks](docs/guards.png)

The route starts at the current state and ends before the blocked action. It may cross a state that violates the selected invariant. If no route appears, the explored graph contains no such path from here. Deeper exploration can reveal additional routes.

## Trace a branch to Quint

Open `?source` or select **Source** in the inspector after exploring a Quint model. Preview **pay** from **Cart**, then choose **decline** and preview **pay** again. Each transition highlights its own range in the read-only source used for that exploration. Stepping back highlights the edge you crossed in reverse. Select a branch in the source or the guard list to locate matching edges on the map without taking a transition.

![The refund rule requires Paid while the selected state is Cart](docs/source.png)

The guard list describes the selected state. **Enabled** means exploration recorded a transition from this state. **Blocked** means a supported guard failed. Fukan follows named actions and helpers, groups conjunctions and alternatives, and handles negation, record fields, Boolean flags, scalar equality, integer comparisons, addition, subtraction and multiplication. A passing guard alone does not establish that the whole action succeeds. **Unknown** means the expression is unsupported or the analyzer reached its budget of 512 expression visits for that branch. **Unevaluated** means the explorer did not attempt that alternative.

The source panel uses the original run even if you edit the module. Simulations, imported ITF files and sessions without a verified source snapshot omit the panel.

## Find untried transitions

Append `?progress` to the local URL to see a checkout with four of six transitions tried. Select **cancel** to take the shortest path ending in that transition. Undo returns to the previous route and keeps the visit recorded.

Open the **tried** meter on **Map** to see the remaining transitions or choose **All**. Blue lines show the current path. Teal lines show transitions tried on other paths. Two different ways to reach the same state count separately. Previewing a choice leaves the counts unchanged. They cover only the graph discovered within the exploration limits.

![Exploration progress showing two remaining transitions](docs/progress.png)

## Resume an exploration

The drive icon in the toolbar opens **Browser sessions**. Choose **Restore exploration** to reopen the latest local copy. By default Fukan saves the explored states, selected path, step, pin, view and validation history in this browser. **Include Quint source** also saves the model files for future exploration. This setting applies to subsequent explorations. Switching back to **Exploration only** removes the source from the browser copy.

The recovery copy is shared across tabs on the same origin. Choose **Off** to stop automatic saves and **Forget copy** to remove the recovery copy. If storage is unavailable or full, the drive icon shows a warning and manual downloads still work.

To keep several explorations, enter a name and choose **Save snapshot**. Each snapshot keeps its own copy of the current path, map and validation rounds. Use **Restore**, **Rename** or **Delete** on an individual entry. Changing the autosave setting leaves existing snapshots intact, including any saved source. Delete those snapshots separately to remove their source. With autosave off, explicit snapshots omit source.

![Browser sessions on a narrow screen with a named release snapshot](docs/saved-sessions.png)

With at least two saved snapshots, choose **Compare snapshots**. Pick **Before** and **After** or choose **Swap** to reverse the comparison. Counts describe each map. Variable values come from the selected step in each snapshot. The comparison leaves your active map unchanged. An unchecked model shows N/A, and different invariant names suppress the violation delta.

### Overlay two maps

Try **Examples → Overlay saved maps** or `?snapshots`. Both checkouts contain six states and six transitions. Select **Changes only** to see which refund path was replaced and where a retry action changed. Swap the snapshots to reverse the added and removed markers. The example leaves your saved snapshots untouched.

![Two checkout maps with the refund and review paths highlighted](docs/state-overlay.png)

States match by their complete values. Reordering records or sets leaves the match intact. The same state can have different numbers in each session. An edge matches by its source, destination and action label. A missing edge can reflect unexplored branches. The overlay alone cannot establish that a transition is impossible.

Choose a state to inspect its values and follow an incoming or outgoing action. The arrows beside the state picker step through changed states. Above 24 states, 48 transitions or six connections at the selected state, the graph shows the selected neighborhood in groups of six transitions. Above 64 states, search by value or enter an exact ID such as `S4095`.

![Comparing a paused search with its result](docs/session-diff.png)

Choose **Save session** to download a `.fukan.json` file. Use **Open file** or drop the file onto Fukan to resume. Try the [saved checkout](examples/checkout.fukan.json) and switch to **Compare** to see the pinned shipment alongside the refund.

**Save with source** includes the Quint files supplied to Explore, the entry file, the initial depth and the ordered batches of expanded state IDs. This includes the contents of all selected model files, so review them before sharing. Opening the session only loads the recorded graph. Choose **Re-run saved model** to check it against the included files. Fukan restores Flow, Source and reference links if the recorded states, transitions and check results match. A mismatch leaves the saved exploration in place. Your editor stays separate.

Expansion keeps your current and pinned paths, history, zoom, watched value and progress. A shorter route can change a state's depth while its ID stays the same. After cancellation, the next request rebuilds the last successful exploration from the original files and expansion history. Your editor can contain different changes.

Sessions saved in Guide reopen there with playback stopped. Older viewers that predate Guide can read the session if you switch to Map before saving.

The file contains the discovered graph and its variable values, the current and pinned paths, selected step, view, watched variable and exploration progress. Saved invariant results are labeled **Saved**. Opening the file does not run Quint. The source editor, undo history and Tenkei report are excluded. Use **Save ITF** to export only the active path for replay.

## Follow a transition

Append `?motion` to the local URL to replay a declined payment, a successful retry and shipment. If your system prefers reduced motion, press **Play** to start.

- In **Map**, dashed arrows show untried choices from the selected state and solid blue arrows show the path taken. Hover or focus a branch, an outgoing edge or its destination to preview the changes. The watch shows the predicted value beside the current one. Previewing leaves the path and exploration counts unchanged.
- Step forward or back in **Map** or **Path** to follow the moving marker and its trail. When the marker arrives, a pulse highlights any change in the watched value. A jump to a distant step skips the animation. Playback speed controls the transition timing.
- Select a variable name in the inspector to show its value on each map and path card. Each labeled segment covers consecutive steps with the same value. A pointer marks your position within the active segment. Click a segment to go to its start or use **Previous change** and **Next change** to skip repeats. The watch follows branch changes and clears when you load another trace or exploration.
- Press **B** or use the bookmark button on an intermediate step to pause playback at that visit. Press **Play** to continue. Changing the route or loading another file clears these stops. Saved sessions omit them.

## Compare two paths

Append `?compare` to the local URL for a checkout that branches after a successful retry. To build your own comparison, select **Pin path**, return to an earlier step and choose another transition. Open **Compare** to see where the paths first differ and which final values changed. Click a shared or current step to inspect it.

![Shipping and refunding after the same retry](docs/compare.png)

**Restore pinned path** makes the pinned route current. Undo (Cmd/Ctrl+Z) and redo (Cmd/Ctrl+Shift+Z) restore both the path and the selected step. Fukan keeps up to 100 path changes in memory. A new exploration clears the pin and history. **Save ITF** always exports the current path in full.

## Check an invariant

Open `?check` to explore the checkout with `noRefund` enabled. The model allows refunds, so **Show path** takes you to a counterexample in two steps, **pay** → **refund**. The map marks violating states with a warning triangle.

![A shortest path to a state that violates noRefund](docs/check.png)

In **Run Quint**, enter the name of a Boolean `val` or `invariant` visible from the entry module in **Invariant** and choose **Explore**. Fukan evaluates it on each discovered state, including initial states and states at the depth limit. Use **Next violation** to cycle through failures. A clean result covers only the states checked. **Run** samples a trace without checking the invariant.

### Explain a violation

Open `?counterexample` or choose **Explain violation** on a failing path. In the release example, `publish` changes the phase to `Live` after just one review. The approval passes, but the release requires two reviews.

![The failing publish transition and a second review that keeps the invariant true](docs/counterexample.png)

Choose a failure on the current path and follow an input to the step that last changed it. **References** opens the source relationships. An initial violation has no incoming transition. When Fukan cannot evaluate an expression reliably, it marks the result **Unknown**. Quint determines whether the state violates the invariant.

Preview a passing transition from the same parent before choosing **Take branch**. The alternative passes at the next state. Later transitions can still fail. **Undo** restores the original path.

### Trace a value through earlier steps

Open `?lineage` or choose **Trace inputs** from a violation with source and known inputs. In the billing example, the charge of 21 exceeds the limit of 20. The same transition clears both the subtotal and fee. The timeline shows the values it read before the reset.

![Tracing the charge to the subtotal, quantity and initial cart](docs/history.png)

Select **subtotal** to follow the calculation back to two items at 9 each. Select **fee** to see the initial fee of 3 instead. Switching inputs keeps the path intact. Select a step to inspect its state or **Back to violation** to compare alternatives.

The history skips direct copies such as `x' = x` and keeps recalculations even when the result is unchanged. Select an input at the end of a long history to continue tracing it.

### Follow a conditional update and its guards

Open **Examples → Explain a decision** or append `?causes` to the local URL. The invoice total exceeds its limit of 20. Select any input to follow its history without leaving the counterexample.

![A charge selected by rush pricing and enabled by the approval and credit checks](docs/causes.png)

- **Then branch** shows that `rush` was true before the charge. The assignment used `rates.premium` (24). The other branch would have used `rates.standard` (16).
- **Guard passed** shows why the charge could proceed. Approval was true and credit was positive, so manual authorization was optional. Select `approved` to trace the earlier review.
- **Reads at step 1** lists the inputs that supplied the value. Select `invoice.limit` at the top to trace the unchanged field back to initialization.

Fukan follows individual fields through record literals and nested `.with` updates. It uses the state before each transition to resolve supported conditions. A guard can have several true alternatives. Their displayed values do not identify a unique cause. If the assignment is unsupported or several actions produced the same transition, the history stops there. A known branch decision or guard remains available even when the value inputs are unknown.

### Compare failures

Open `?failures` or choose **Compare failures** in a violation with another recorded failure path. The two carts have different subtotals (16 and 19). Both use the rush branch, add a fee of 6 and exceed the limit of 20.

![Two paths showing the same failed check and the inputs to the shared assignment](docs/failure-comparison.png)

Expand a row in **Shared evidence** for each path's values. Highlighted cells differ. **Add path** includes a retry that breaks the attempt limit instead. No failed clause is common to all three. Expand **Evidence that differs** to see which paths share each finding.

The choices include failures on the current and pinned paths, failing initial states and a shortest recorded prefix to each transition from a passing state into a failure. Repeated visits after recovery stay separate. The comparison uses two or three paths at a time. It traces up to 256 field and step pairs per path and flags incomplete results. Shared observations alone cannot establish a unique cause.

### Animate dependencies

Open `?graph` or choose **Dependency graph** from a violation with known inputs. **Graph** on a comparison card opens that path without replacing the current one. Select a node to highlight its connections and inspect the assignment. Use the step link to visit that state. **Open path** loads a compared route and **Undo** returns to your previous route.

![Input values, decisions and guards connected to a failed invoice check](docs/value-graph.png)

Solid arrows show value inputs, dashed arrows show branch decisions and dotted arrows show guard references. A guard can reference several alternatives. **Replay** animates the flow toward the failed check. Reduced motion keeps the diagram static. On small screens, scroll or use **Fit graph** for an overview. The graph marks partial results when it reaches 40 nodes or 80 connections.

### Find a passing path

Open `?avoid` or choose **Find passing path** in a violation reached by a transition. Publishing after one review fails. Another review makes `reviews >= 2` true, so the same publish action passes. Compare the two paths and their inputs before choosing **Use this path**. **Undo** restores the original path.

![The second review changes the condition that blocked a safe release](docs/avoidance.png)

**Suggested condition** compares inputs before the same action. Fukan tests equality and integer bounds (≤ and ≥), alone or in nested AND and OR groups that grow with the evidence. A suggestion must match the selected path and exclude every comparable failing transition. Fukan favors conditions that cover more passing transitions, then fewer terms. It breaks ties by minimizing the combined number of inequalities and nested groups.

Open `?infer` or choose **Infer a release rule** in Examples. A release needs a signature, a review or emergency approval, and a test or waiver. Select another path to see which checks satisfy each group. The rule covers all nine passing releases and excludes all 23 failures.

![Five checks grouped into a release rule with the selected inputs highlighted](docs/inference.png)

**Search wider** retries with more combinations. When there are more than 96 fields, it prioritizes fields that distinguish failing states from the selected pass before applying the cutoff. It also checks for mandatory comparisons before pruning short rules. The previous suggestion stays visible while the search runs. You can cancel or switch paths. Returning to a path in the same panel restores its completed result.

Fukan considers up to 96 scalar fields, starting with changed inputs. When a field has more than eight distinct passing values, Fukan also builds a single-field rule from all observed integer ranges and labels that exclude observed failures, up to 96 terms. The general search samples up to eight passing values per field. If some passes remain uncovered, Fukan groups rows by one to five fields with 2–48 distinct passing values each. Within each group it looks for ranges or labels on another field with more than eight distinct passing values overall. This can recover rules where a label is allowed only for a particular combination of flags. To choose grouping fields, Fukan samples up to 256 passing rows per target, retaining up to eight distinct guard patterns for each target value. It tracks up to 256 unresolved conflicts at a time. After choosing a field it replaces resolved pairs with later failures that share a sampled target value. It favors fields that separate the most unresolved pairs, then checks the resulting rules against all comparable rows. For each group width Fukan tries up to 12 field combinations (32 with **Search wider**). If coverage is incomplete, Fukan also tries the first twelve ranked fields (or all available when fewer) and extends the grouping to as many as 24 fields when unresolved conflicts remain. It skips combinations with more than 96 observed passing groups. Use ITF `#bigint` for exact integers outside the JavaScript safe range. Fukan skips unsafe JSON integers during inference.

For integer fields, it groups passing values into ranges separated by observed failures. It prioritizes the endpoints of ranges with the most passing examples when filling remaining slots. It tests pairs and builds longer expressions from a shortlist. The shortlist balances total mistakes against error rates for passes and failures. When candidates compete for space, Fukan reserves room for comparisons that cover previously missed passes or exclude previously missed failures, whichever outcome is rarer. The number of distinct comparison results sets the group budget. Standard search keeps up to 48 single comparisons and 64–160 groups per size. **Search wider** raises those limits to 96 and 160–384. Beyond twelve terms, each step adds one comparison or a pair and retains up to 48 groups in standard mode or 96 in wide mode. Search stops when two successive sizes fail to reduce classification errors or improve passing coverage of a separating rule, with a ceiling of 96 terms. When individual failures each force a specific check, Fukan can combine those checks directly if they cover every pass and exclude every failure. Both searches can miss useful rules. Unexplored states can contradict a suggestion.

**Inspect inputs** opens the proposed path one step before the action. Expand the middle of a long path to see each transition.

Fukan searches breadth first from each fork and ranks the known passing routes before showing the top three. With source evidence, the final action must match a single known branch. Without it, matching uses action labels alone. If no match is known, a suggested fork only passes the next check.

On a partial map with a runnable model, **Search deeper** expands up to 32 reachable passing states at a time. It stops at the first match or when it runs out of expandable states. The check covers the detour through the selected action. Earlier violations and later steps remain outside that claim.

### Validate a condition beyond the current map

Open `?audit` or choose **Validate a condition** in Examples. The nine entry checks explain every decision in the first two steps. Choose **Validate beyond map**. A badge can be revoked while its holder waits. The next `enter` still satisfies all nine checks and violates `authorized`.

![The original nine checks admit a revoked badge. The new suggestion adds revoked = false.](docs/validation.png)

**Open counterexample** follows the failing transition. **Undo** returns to the earlier failure. The expanded map suggests a tenth check, `revoked = false`. That suggestion already incorporates the new evidence.

On a runnable partial map, validation freezes the expression and expands up to 32 nonviolating states, shallowest first. Only new transitions for the same action from nonviolating states count. The panel separates passes and failures that satisfied the expression from those it excluded.

- **Original condition refuted** means at least one new failure satisfied the expression.
- **No counterexample found** means the expression matched new passes and no new failures. This is a bounded check.
- **No new matches** means there were no new transitions satisfying the expression. Check the counts to see whether any comparable transitions appeared.

When a failure satisfies the original condition, Fukan uses it to refine the suggestion. It keeps the original comparisons in consideration and prioritizes fields that differ between the selected pass and the counterexamples. This happens before the 96-field cutoff. If that search finds no rule, the worker retries the usual ordering. **New** marks comparisons absent from the original rule.

**Continue validation** keeps the original expression and accumulates evidence across batches. **Validate refined rule** starts a separate check when there are still states to expand. Only transitions discovered after refinement count toward that check. Cancel discards the pending batch.

### Automatically validate and refine

Open `?auto` or choose **Auto validate a release** in Examples. Choose **Auto validate**. The first 12 checks miss 11 releases with a revoked key. Adding `revoked = false` still lets seven releases through during a hold. Adding `hold = false` excludes all 14 failures in the final round and accepts six passes. Choose **Review rounds** to compare the rules or inspect a counterexample.

![Three automatic rounds expanding 91 states and refining the release rule](docs/auto-validation.png)

Each round expands up to 32 passing states, shallowest first. A clean round keeps the same rule and accumulates evidence until no eligible states remain. A counterexample triggers refinement against all known outcomes. The revised rule needs fresh evidence. If the last round refutes the rule, any new suggestion is still untested.

The report distinguishes a clean finish from missing matches, exploration limits and a search that cannot separate the inputs. The result applies only to the explored transitions. Cancel or a 120-second timeout discards the entire run and preserves the previous map and history.

### Review earlier validations

Close the report and choose **Validation history** in the inspector. Each completed round records the original rule, the selected and failing paths, the comparable transitions and the first counterexample path, if any. Later exploration can reveal a shorter route without changing the saved one.

![A saved validation with links to the condition and counterexample](docs/validation-history.png)

- **Review condition** reopens the recorded verdict alongside a suggestion computed on the current map.
- **Open counterexample** follows the recorded failure directly.
- **Save session** includes the latest 32,768 rounds in the `.fukan.json` file. Open it to review them without Quint source. **Save with source** also lets you continue exploration after reopening.

### Refine a rule against several counterexamples

Open `?rounds` or choose **Compare validation rounds** in Examples.

1. Choose **Validate beyond map**. The original ten checks allow dispatch after both damage and recall. Use the **Counterexample** menu to inspect each path and its changed inputs.
2. Fukan chooses a comparison that excludes the most remaining failing inputs while keeping the selected pass. It removes those inputs from consideration for the next choice and repeats. The resulting comparisons and the original checks get priority in the bounded search. The final rule must still exclude every known comparable failure.
3. Choose **Validate refined rule**. The two new checks, `damaged = false` and `recalled = false`, are now tested on transitions discovered after the first round.

![Two new checks after inspecting the dispatch failures](docs/dispatch-checks.png)

Close the report and open **Validation history → Compare latest two**. Use **From round** and **To round** to compare any pair. Expand the shared checks to inspect the unchanged terms. The comparison shows how many transition IDs overlap. In this example each round covers 24 transitions, with none shared. The second rule excludes all 16 failures in its round. That result only covers the observed transitions.

![Two rounds showing the changed comparisons and different evidence](docs/validation-comparison.png)

### Rank passing paths

Open `?rank` or choose **Rank passing paths** in Examples. The inferred condition is `badge = true AND (trained = true OR escort = true)`. Select a path to see which inputs match. All three allow entry, but only two allow the escort to leave without a violation.

![The staff path ranks above a partially explored handover and a visitor who loses their escort](docs/rank.png)

1. **No violation** comes first. The staff path has no reachable failure or unfinished branch.
2. **Incomplete** comes next. Select the team path and choose **Explore future** to check the handover.
3. **Violation in 1 step** shows the shortest known distance to a later failure. The visitor path fails when the escort leaves.

Among paths with a known failure, a longer distance ranks higher. Ties favor retaining more of the original path, then a shorter detour. Expanding a path updates the order. If your selection falls outside the top three, it stays visible as an extra option while it still qualifies.

### Check what happens next

Open `?future` or select **Check what happens next** in Examples. A balance of 1 or 8 passes `confirm`. Both match the suggested condition `balance ≥ 8 OR balance ≤ 2`. The check mark shows which term matches the selected path.

![The renewal fee changes the balance from 1 to 3 and breaks the invariant](docs/future.png)

Select **basic** to see a violation after `renew` and `addFee`. **Open later failure** follows the shortest known route from the proposed state to a violation. **Undo** restores the original path. Choose **premium** to see a balance that still passes after the fee.

Fukan checks all known states reachable from the selected action, including cycles. **Future checks incomplete** means at least one reachable state still has a limit. With a runnable model, **Explore future** expands up to 32 states from that path in breadth-first order. It stops on a violation or when no more states can expand. Cancel discards the current batch. Saved sessions keep completed expansions.

**No reachable violation found** covers the selected invariant and the modeled transitions reachable from that state. It makes no claim about other starting states or the implementation.

### Overlay failure graphs

Open `?overlay` or choose **Overlay graphs** when two or three compared failures have traceable inputs. Both carts use a fee of 6. Select the changed total to compare 22 with 25 and jump to the charge on either path. **Differences** dims shared dependencies and selects the first changed value. Use the previous and next buttons to visit changed values and then path-only inputs. With either button focused, use the left and right arrow keys to move through the list. **Replay** follows the flow from inputs to the failed check when motion is enabled.

![Overlaid dependency graphs with a shared fee, separate carts and different totals](docs/overlay.png)

A, B and C identify the selected paths. The overlay aligns writes by field, branch and assignment site, counting repeated writes backwards from each failure. Changed nodes have different values or explanations. Path-only nodes appear on a subset of paths. Unresolved writes stay separate. Each path contributes up to 40 nodes and 80 links.

## Run a Quint model

1. Choose **Run Quint**. Edit the example, choose **Open .qnt** for files in one directory or choose **Folder** for nested imports.
2. Set **Max steps** between 1 and 100. The initial state counts as step 0.
3. Choose **Run** or press Cmd+Enter or Ctrl+Enter in the editor.
4. Select a card to inspect its variables.
5. Choose **Save ITF** beside the state count to download the trace.

Try setting the limit to 2 on the order example. The trace ends at **Paid** after the failed payment and retry. Run it again with a limit of 5 to reach **Delivered**.

The last module of the entry file must define or import parameterless `init` and `step` actions. Each run samples one execution in a browser worker with a 30-second timeout. Other branches may exist. Fukan resolves imports only from files you selected. A successful run replaces the trace and clears the attached report. If a run fails, you can correct the source or cancel to return to the previous trace.

## Open your own trace

Choose **Open file** and select a JSON file with a nonempty array of state objects under `states`. To regenerate the included trace with the Quint CLI, run

```sh
npx quint run examples/order.qnt --backend=typescript --max-samples=1 --max-steps=5 --out-itf=examples/order.itf.json
```

![Inspecting a recorded payment retry](docs/viewer.png)

Each card represents one recorded step. Repeated states appear separately. Edges use the destination state's `command` or `action` when available. Fukan does not infer unvisited branches. The inspector compares adjacent model states.

### Open a Tenkei report from the terminal

Run `npm run build` once in the Fukan checkout. Then pass the trace and report from the same Tenkei run.

```sh
node bin/fukan.mjs open --trace tests/fixtures/stock.itf.json --report tests/fixtures/stock.tenkei.json
```

Your browser opens at step 2, where the implementation accepted a reservation for a sold-out item. Press **Ctrl+C** in the terminal to stop.

If the run used several traces, repeat `--trace` in the same order. Fukan starts on the first history that diverged. Use **Histories** in the inspector to switch. Omit `--report` to inspect the traces alone.

The server listens on 127.0.0.1 and reads the files once at startup. Pass `--no-browser` to print the address only, or `--port` to fix the port.

**Attach Tenkei report** accepts a single-history report with one divergence. Both routes check the step, command and expected value at the mismatch path against the loaded trace. Integers and tuples are compared in the form Tenkei reports them. These checks cannot establish full trace identity.

## Development

```sh
npm test
npm run build
npx playwright install chromium
npm run e2e
```

To use an existing Chrome installation, run `CHROME_CHANNEL=chrome npm run e2e` instead of installing Chromium.
