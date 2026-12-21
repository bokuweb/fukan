import { siteKey, bindingPath } from "./instances";
import {
  createElement,
  Variable,
  ShieldCheck,
  Workflow,
  FunctionSquare,
  ArrowUpRight,
} from "lucide";
import type { Project } from "./structure";
import type { Ref } from "./dependencies";
import "./impact.css";

type Usage = {
  owner: Ref;
  site: Ref;
  kind: "Read" | "Write" | "Invariant" | "Value";
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function impact(
  project: Project,
  jump: (ref: Ref) => void,
  initial?: string,
) {
  const bar = document.getElementById("actions")!;
  const tree = document.getElementById("body-tree")!;
  const picker = element("select");
  picker.ariaLabel = "State variable";
  const variables = new Map<string, Ref>();
  for (const { name, data } of project.views) {
    for (const variable of data.variables) {
      if (variable.name.includes("::")) continue;
      const qualified = name + "::" + variable.name;
      variables.set(siteKey(variable), { ...variable, name: qualified });
      picker.add(new Option(qualified, siteKey(variable)));
    }
  }
  if (!variables.size) {
    tree.replaceChildren(
      element("p", "No state variables in the resolved modules."),
    );
    return;
  }
  if (initial !== undefined && variables.has(initial))
    picker.value = String(initial);
  const search = element("input");
  search.type = "search";
  search.placeholder = search.ariaLabel = "Filter references";
  const controls = element("div");
  controls.className = "impact-controls";
  controls.append(picker, search);
  bar.replaceChildren(controls);

  function locate(button: HTMLButtonElement, ref: Ref) {
    if (!button.closest(".impact-chain"))
      tree.querySelector(".impact-chain")?.remove();
    tree
      .querySelector("[aria-pressed=true]")
      ?.setAttribute("aria-pressed", "false");
    button.ariaPressed = "true";
    jump(ref);
  }

  function showVariable() {
    const variable = variables.get(picker.value)!;
    const results = element("div");
    results.className = "impact";
    const definition = element("button");
    definition.className = "impact-definition";
    definition.append(
      createElement(Variable),
      element("code", variable.name),
      element("small", "Definition"),
      createElement(ArrowUpRight),
    );
    definition.onclick = () => locate(definition, variable);
    const groups = element("div");
    results.append(definition, groups);
    const path = bindingPath(project.graph, variable.instance);
    for (const binding of path) {
      const instance = element("button");
      instance.className = "instance-link";
      instance.append(
        createElement(ArrowUpRight),
        element(
          "code",
          (path.length > 1 && binding.alias ? binding.alias : binding.name) +
            " · " +
            binding.parameters,
        ),
        element("small", binding.alias ? "Binding" : "Anonymous"),
      );
      instance.onclick = () => locate(instance, binding);
      results.insertBefore(instance, groups);
    }
    tree.replaceChildren(results);
    tree.scrollTop = 0;
    locate(definition, variable);
    const references = project.views.flatMap(
      ({ name, template, data, actions }) => {
        const local = data.variables.find(
          (v) => siteKey(v) === siteKey(variable),
        );
        if (!local) return [];
        const usages: Usage[] = [];
        for (const action of data.actions) {
          const body = actions.find((a) => a.start === action.start)
            ?.children[0];
          const owner = { ...action, end: body?.end ?? action.end };
          for (const site of action.reads)
            if (site.name === local.name && site.instance === local.instance)
              usages.push({ owner, site, kind: "Read" });
          for (const site of action.writes)
            if (site.name === local.name && site.instance === local.instance)
              usages.push({ owner, site, kind: "Write" });
        }
        for (const check of data.checks) {
          for (const site of check.reads)
            if (site.name === local.name && site.instance === local.instance)
              usages.push({
                owner: check,
                site,
                kind: check.kind === "val" ? "Value" : "Invariant",
              });
        }
        const path = project.graph.find((m) => m.name === template)!.path;
        return [{ name, path, usages }];
      },
    );
    function filter() {
      groups.replaceChildren();
      const query = search.value.trim().toLowerCase();
      for (const { name, path, usages } of references) {
        const matches = usages.filter((u) =>
          [name, path, u.kind, u.owner.name]
            .join(" ")
            .toLowerCase()
            .includes(query),
        );
        if (!matches.length) continue;
        const title = element("h3", name);
        title.append(element("span", path));
        const list = element("div");
        list.className = "impact-list";
        groups.append(title, list);
        for (const { owner, site, kind } of matches) {
          const indirect = site.start < owner.start || site.end > owner.end;
          const row = element("div");
          const button = element("button");
          const icon =
            kind === "Invariant"
              ? ShieldCheck
              : kind === "Value"
                ? FunctionSquare
                : Workflow;
          button.append(
            createElement(icon),
            element("code", owner.name),
            element("small", kind),
          );
          button.onclick = () => {
            locate(button, indirect ? owner : site);
            if (indirect && site.via?.length) {
              const chain = element("div");
              chain.className = "impact-chain";
              for (const step of [...site.via, site]) {
                const link = element("button", step.name);
                link.title = project.files.find(
                  (f) => f.start <= step.start && step.start < f.end,
                )!.path;
                link.onclick = () => locate(link, step);
                chain.append(element("span", "→"), link);
              }
              row.append(chain);
              chain.scrollIntoView({ block: "nearest" });
            }
          };
          row.append(button);
          if (indirect) {
            const via = element("button", "Indirect");
            via.title = "Go to the underlying reference";
            via.append(createElement(ArrowUpRight));
            via.onclick = () => locate(via, site);
            row.append(via);
          }
          list.append(row);
        }
      }
      if (!groups.childElementCount)
        groups.append(
          element(
            "p",
            query
              ? "No matching references."
              : "No actions, values or invariants reference this variable.",
          ),
        );
      tree.scrollTop = 0;
    }
    search.oninput = filter;
    filter();
  }
  picker.onchange = showVariable;
  showVariable();
}
