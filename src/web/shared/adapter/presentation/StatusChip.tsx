export type StatusChipTone =
  "working" | "consulting" | "stopped" | "delivered" | "neutral";

const toneClassNames: Record<StatusChipTone, string> = {
  working: "bg-state-success-tint text-state-success",
  consulting: "bg-state-caution-tint text-state-caution",
  stopped: "bg-state-warning-tint text-state-warning",
  delivered: "bg-state-info-tint text-state-info",
  neutral: "bg-state-neutral-tint text-state-neutral",
};

export function StatusChip({
  tone,
  label,
}: {
  tone: StatusChipTone;
  label: string;
}) {
  return (
    <span
      data-tone={tone}
      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ${toneClassNames[tone]}`}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {label}
    </span>
  );
}
