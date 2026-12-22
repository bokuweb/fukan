import {
  ArrowRight,
  CircleDashed,
  Search,
  ShieldAlert,
  X,
  createElement,
} from "lucide";
import type { Space } from "./space";
import type { Route } from "./routes";
import {
  maxValidations,
  validateCondition,
  type ValidationEntry,
} from "./validation";
import "./validation-history.css";

export function showValidationHistory(
  space: Space,
  entries: ValidationEntry[],
  review: (entry: ValidationEntry) => void,
  open: (route: Route) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#validation-log")!;
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }
  const icon = (shape: typeof X) =>
    createElement(shape, { width: 16, height: 16, "aria-hidden": "true" });
  const heading = el("div");
  const title = el("h2", "Validation history");
  title.id = "validation-title";
  const close = el("button");
  close.ariaLabel = "Close validation history";
  close.append(icon(X));
  close.onclick = () => dialog.close();
  heading.append(title, close);
  dialog.replaceChildren(
    heading,
    el(
      "p",
      "Newest first. Each result covers the transitions checked through that round. Sessions keep the last " +
        maxValidations +
        " rounds.",
    ),
  );
  const list = el("ol");
  for (const entry of entries.toReversed()) {
    const { matched, missed, rejected, violations, witness } =
      validateCondition(space, entry.failed, undefined, entry);
    const target = space.edges[entry.failed.edges.at(-1)!];
    const row = el("li");
    row.dataset.status = witness ? "risk" : matched ? "observed" : "empty";
    const status = el(
      "strong",
      witness ? "Refuted" : matched ? "No counterexample" : "No matches",
    );
    status.prepend(
      icon(witness ? ShieldAlert : matched ? Search : CircleDashed),
    );
    const summary = el("div");
    summary.append(
      el("code", target.label + " · S" + target.from + " → S" + target.to),
      status,
    );
    const meta = el(
      "small",
      "Map at " +
        entry.edgeEnd +
        " transitions · " +
        entry.eligible.length +
        " comparable",
    );
    const actions = el("div");
    const inspect = el("button", "Review condition");
    inspect.append(icon(ArrowRight));
    inspect.onclick = () => {
      dialog.close();
      review(entry);
    };
    actions.append(inspect);
    if (witness) {
      const show = el("button", "Open counterexample");
      show.onclick = () => {
        dialog.close();
        open(witness);
      };
      actions.append(show);
    }
    const counts = [];
    const passes = matched + missed;
    const failures = rejected + violations;
    if (passes)
      counts.push(
        matched + " of " + passes + (passes === 1 ? " pass" : " passes"),
      );
    if (failures)
      counts.push(
        violations +
          " of " +
          failures +
          (failures === 1 ? " failure" : " failures"),
      );
    row.append(
      summary,
      meta,
      el(
        "p",
        counts.length
          ? "Matched " + counts.join(" and ") + "."
          : "No comparable transitions in this round.",
      ),
      actions,
    );
    list.append(row);
  }
  dialog.append(list);
  dialog.showModal();
  dialog.scrollTop = 0;
}
