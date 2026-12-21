import type { Provenance } from "./provenance";
import type { Route } from "./routes";

export function valueOrigin(
  data: Provenance,
  route: Route,
  key: string,
  step: number,
) {
  while (step > 0) {
    const edge = route.edges[step - 1];
    const branches = data.byEdge[edge];
    if (branches.length !== 1) return { step };
    const assignment = data.assignments?.[edge]?.find((a) => a.target === key);
    if (!assignment?.copy) return { step, assignment, branch: branches[0] };
    step--;
  }
  return { step };
}
