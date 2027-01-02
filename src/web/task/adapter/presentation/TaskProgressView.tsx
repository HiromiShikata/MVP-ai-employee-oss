import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import {
  StatusChip,
  type StatusChipTone,
} from "../../../shared/adapter/presentation/StatusChip";
import { durationLabel } from "../../../shared/domain/durationLabel";
import type { TaskProgress, TaskStepState } from "../../../shared/domain/types";

const STEP_STATE: Record<
  TaskStepState,
  { label: string; tone: StatusChipTone }
> = {
  done: { label: "済んだ", tone: "neutral" },
  current: { label: "今", tone: "working" },
  waiting: { label: "まだ", tone: "neutral" },
};

export function TaskProgressView({
  progress,
  asOf,
  onAsOfChange,
  version,
  onVersionChange,
}: {
  progress: TaskProgress | null;
  asOf: string;
  onAsOfChange: (value: string) => void;
  version: number | null;
  onVersionChange: (value: number | null) => void;
}) {
  const asOfInputId = useId();
  return (
    <Card className="grid min-w-0 content-start gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">工程</h2>
        {progress && progress.remainingMinutes !== null ? (
          <span className="font-bold">
            {`残り ${durationLabel(progress.remainingMinutes)}`}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {progress && (progress.resultVersions ?? []).length > 1 ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            版
            <select
              className="h-11 rounded-lg border border-border bg-surface px-3 text-base"
              value={version ?? progress.resultVersions?.at(-1)?.version}
              onChange={(event) => onVersionChange(Number(event.target.value))}
            >
              {(progress.resultVersions ?? []).map((item) => (
                <option key={item.id} value={item.version}>
                  {item.version}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex min-w-0 items-center gap-2">
          <label
            htmlFor={asOfInputId}
            className="text-sm text-muted-foreground"
          >
            日時
          </label>
          <Input
            id={asOfInputId}
            type="datetime-local"
            className="h-11 w-auto min-w-0 bg-surface text-base text-foreground"
            value={asOf}
            onChange={(event) => onAsOfChange(event.target.value)}
          />
        </div>
        {asOf ? (
          <Button
            variant="outline"
            className="h-11 bg-surface"
            onClick={() => onAsOfChange("")}
          >
            今に戻す
          </Button>
        ) : null}
        {asOf && progress ? (
          <span className="text-sm font-bold">
            {progress.result ? `成果 版${progress.result.version}` : "成果なし"}
          </span>
        ) : null}
      </div>
      {progress && progress.steps.length > 0 ? (
        <div className="grid gap-3">
          {[...new Set(progress.steps.map((step) => step.round ?? 0))].map(
            (round, _index, rounds) => (
              <section key={round} className="grid gap-1">
                {rounds.length > 1 ? (
                  <h3 className="text-sm font-bold">
                    {round === 0 ? "初回" : `直し ${round}`}
                  </h3>
                ) : null}
                <ol className="grid">
                  {progress.steps
                    .filter((step) => (step.round ?? 0) === round)
                    .map((step) => (
                      <li
                        key={step.id}
                        className={`grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 border-l-4 py-2 pl-3 ${
                          step.state === "current"
                            ? "border-working bg-state-success-tint"
                            : step.state === "done"
                              ? "border-state-neutral"
                              : "border-border"
                        }`}
                      >
                        <span className="justify-self-start">
                          <StatusChip {...STEP_STATE[step.state]} />
                        </span>
                        <span
                          data-state={step.state}
                          className={`wrap-anywhere ${
                            step.state === "waiting"
                              ? "text-muted-foreground"
                              : ""
                          } ${step.state === "current" ? "font-bold" : ""}`}
                        >
                          {step.instruction}
                        </span>
                      </li>
                    ))}
                </ol>
              </section>
            ),
          )}
        </div>
      ) : progress ? (
        <p className="text-sm text-muted-foreground">工程はまだありません</p>
      ) : null}
      {progress && (progress.resolvedRevisionRequests ?? []).length > 0 ? (
        <section className="grid gap-2">
          <h3 className="font-bold">直し</h3>
          <ul className="grid gap-2">
            {(progress.resolvedRevisionRequests ?? []).map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border p-3"
              >
                <span className="text-sm font-bold">
                  版{request.requestedVersion} → 版{progress.result?.version}
                </span>
                <span className="text-sm text-muted-foreground">
                  {request.requesterName}
                </span>
                <span className="wrap-anywhere">{request.body}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Card>
  );
}
