import { cn } from "@/lib/utils";

import type { EmployeeState } from "../../domain/types";

const STATES: Record<EmployeeState, { label: string; className: string }> = {
  working: {
    label: "仕事中",
    className: "bg-state-success-tint text-state-success",
  },
  consulting: {
    label: "相談中",
    className: "bg-state-caution-tint text-state-caution",
  },
  held: {
    label: "停止中",
    className: "bg-state-warning-tint text-state-warning",
  },
  idle: { label: "待機中", className: "bg-background text-secondary" },
  retired: { label: "契約終了", className: "bg-background text-secondary" },
};

export function EmployeeStateTag({ state }: { state: EmployeeState }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold before:size-2 before:rounded-full before:bg-current",
        STATES[state].className,
      )}
    >
      {STATES[state].label}
    </span>
  );
}
