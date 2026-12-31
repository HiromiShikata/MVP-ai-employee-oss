import { cn } from "@/lib/utils";

import { formatClock } from "../../domain/format";
import type { TimelineSegment } from "../../domain/types";

const KINDS: Record<
  TimelineSegment["kind"],
  { label: string; bar: string; text: string }
> = {
  done: { label: "勤務", bar: "bg-primary/65", text: "text-primary/80" },
  working: {
    label: "いま",
    bar: "bg-state-success",
    text: "text-state-success",
  },
  consulting: {
    label: "相談",
    bar: "bg-state-caution/80",
    text: "text-state-caution",
  },
  idle: { label: "待機", bar: "bg-border", text: "text-secondary" },
};

const TICK_COUNT = 4;

function Ticks({ end }: { end: string }) {
  const last = Date.parse(end);
  const instants = Array.from({ length: TICK_COUNT + 1 }, (_, index) =>
    new Date(
      last - ((TICK_COUNT - index) / TICK_COUNT) * 24 * 60 * 60 * 1000,
    ).toISOString(),
  );
  return (
    <div className="flex justify-between text-xs text-secondary">
      {instants.map((instant, index) => (
        <span key={instant}>
          {index === 0 ? "昨日 " : index === TICK_COUNT ? "いま " : ""}
          {formatClock(instant)}
        </span>
      ))}
    </div>
  );
}

export function EmployeeTimeline({
  rows,
}: {
  rows: {
    employeeId: string;
    name: string | null;
    segments: TimelineSegment[];
  }[];
}) {
  const end = rows[0]?.segments.at(-1)?.endedAt;
  if (!end) return null;
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4 md:p-6">
      <h2 className="text-xl font-bold">24時間の仕事</h2>
      <Ticks end={end} />
      {rows.map((row) => (
        <div key={row.employeeId} className="grid gap-1">
          {row.name ? <h3 className="text-sm font-bold">{row.name}</h3> : null}
          <div
            className="flex h-7 gap-px overflow-hidden rounded"
            role="img"
            aria-label={`${row.name ?? ""} 24時間の仕事`}
          >
            {row.segments.map((segment) => (
              <span
                key={segment.startedAt}
                title={`${KINDS[segment.kind].label} ${formatClock(segment.startedAt)}–${formatClock(segment.endedAt)}`}
                className={cn("block h-full min-w-px", KINDS[segment.kind].bar)}
                style={{ flexGrow: segment.minutes, flexBasis: 0 }}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-4 text-sm">
        {Object.values(KINDS).map((kind) => (
          <span key={kind.label} className="flex items-center gap-1">
            <span className={cn("size-3", kind.bar)} />
            <span className={kind.text}>{kind.label}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
