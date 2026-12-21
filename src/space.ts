import type { State } from "./trace";

export type Space = {
  vars: string[];
  check?: { name: string; violations: number[] };
  nodes: {
    state: State;
    depth: number;
    limit?: "depth" | "states" | "choices" | "transitions";
  }[];
  edges: { from: number; to: number; label: string }[];
  roots: number[];
  initialLimited: boolean;
};
