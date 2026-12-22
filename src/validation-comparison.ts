import { termsOf, type Group, type Term } from "./passing-condition.ts";
import type { ValidationEntry } from "./validation";

function ruleKey(rule: Group | Term): string {
  if ("field" in rule)
    return JSON.stringify([rule.field, rule.op ?? "=", rule.value]);
  return (
    (rule.join ?? "AND") + "(" + rule.terms.map(ruleKey).sort().join(",") + ")"
  );
}

export function compareValidations(from: ValidationEntry, to: ValidationEntry) {
  const remaining = termsOf(to.condition);
  const removed = new Set<Term>();
  for (const term of termsOf(from.condition)) {
    const index = remaining.findIndex(
      (other) => ruleKey(term) === ruleKey(other),
    );
    if (index < 0) removed.add(term);
    else remaining.splice(index, 1);
  }
  const seen = new Set(from.eligible);
  const shared = to.eligible.filter((id) => seen.has(id)).length;
  return {
    removed,
    added: new Set(remaining),
    sameRule: ruleKey(from.condition) === ruleKey(to.condition),
    sameEvidence:
      shared === from.eligible.length && shared === to.eligible.length,
    shared,
  };
}
