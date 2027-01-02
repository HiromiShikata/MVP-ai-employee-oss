import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import {
  StatusChip,
  type StatusChipTone,
} from "../../../shared/adapter/presentation/StatusChip";
import { durationLabel } from "../../../shared/domain/durationLabel";
import type { TaskProgress, TaskStepState } from "../../../shared/domain/types";
import {
  formatDateTimeLocalAsJapanese,
  parseJapaneseDateTime,
} from "../../domain/asOfInput";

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
}: {
  progress: TaskProgress | null;
  asOf: string;
  onAsOfChange: (value: string) => void;
}) {
  const asOfInputId = useId();
  const [draft, setDraft] = useState(() => formatDateTimeLocalAsJapanese(asOf));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setDraft(formatDateTimeLocalAsJapanese(asOf));
    setInvalid(false);
  }, [asOf]);
  const commitDraft = () => {
    const result = parseJapaneseDateTime(draft);
    if (result.kind === "invalid") {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onAsOfChange(result.kind === "cleared" ? "" : result.value);
  };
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
        <div className="flex min-w-0 items-center gap-2">
          <label
            htmlFor={asOfInputId}
            className="text-sm text-muted-foreground"
          >
            日時
          </label>
          <Input
            id={asOfInputId}
            type="text"
            placeholder="yyyy/mm/dd hh:mm"
            className="h-11 w-auto min-w-0 bg-surface text-base text-foreground"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setInvalid(false);
            }}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitDraft();
              }
            }}
            aria-invalid={invalid}
            title={invalid ? "日時の形式" : undefined}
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
        {invalid ? (
          <span className="text-sm font-bold text-state-warning">
            日時の形式
          </span>
        ) : null}
        {asOf && progress ? (
          <span className="text-sm font-bold">
            {progress.result ? `成果 版${progress.result.version}` : "成果なし"}
          </span>
        ) : null}
      </div>
      {progress && progress.steps.length > 0 ? (
        <ol className="grid">
          {progress.steps.map((step) => (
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
                  step.state === "waiting" ? "text-muted-foreground" : ""
                } ${step.state === "current" ? "font-bold" : ""}`}
              >
                {step.instruction}
              </span>
            </li>
          ))}
        </ol>
      ) : progress ? (
        <p className="text-sm text-muted-foreground">工程はまだありません</p>
      ) : null}
    </Card>
  );
}
