import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { StatusChip } from "../../../shared/adapter/presentation/StatusChip";
import { taskTimeLabel } from "../../../shared/domain/taskTimeLabel";
import type {
  TaskSearchHit,
  TaskSearchMatchedField,
} from "../../../shared/domain/types";
import { taskStatusLabelOf } from "../../domain/taskStatusLabel";
import { taskStatusTone } from "../../domain/taskStatusTone";

const MATCHED_FIELD_LABELS: Record<TaskSearchMatchedField, string> = {
  title: "題名",
  body: "内容",
  result: "成果",
  message: "会話",
};

export function TaskSearchResultList({
  hits,
  total,
  offset,
  pageSize,
  onOffsetChange,
}: {
  hits: TaskSearchHit[];
  total: number;
  offset: number;
  pageSize: number;
  onOffsetChange: (offset: number) => void;
}) {
  return (
    <Card className="p-4 md:p-6">
      <h2 className="text-xl font-bold">{total}件</h2>
      <ul className="mt-2">
        {hits.map((hit) => (
          <li
            key={hit.taskId}
            className="border-b border-border py-3 last:border-b-0"
          >
            <AppLink
              href={`/tasks/${hit.taskId}`}
              className="flex min-h-11 items-center font-bold underline-offset-4 wrap-anywhere hover:underline"
            >
              {hit.title}
            </AppLink>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <StatusChip
                tone={taskStatusTone(hit.status, null)}
                label={taskStatusLabelOf({
                  status: hit.status,
                  heldReason: null,
                })}
              />
              <span className="font-bold">{hit.employeeName}</span>
              <span>{taskTimeLabel(hit.createdAt, new Date())}</span>
            </div>
            <p className="mt-1 flex items-start gap-2 text-sm">
              <span className="shrink-0 rounded-md bg-state-neutral-tint px-2 text-muted-foreground">
                {MATCHED_FIELD_LABELS[hit.matchedIn]}
              </span>
              <span className="min-w-0 wrap-anywhere">{hit.snippet}</span>
            </p>
          </li>
        ))}
      </ul>
      {total > pageSize ? (
        <div className="mt-3 flex gap-2">
          <Button
            variant="outline"
            className="h-11 bg-surface"
            disabled={offset === 0}
            onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
          >
            前へ
          </Button>
          <Button
            variant="outline"
            className="h-11 bg-surface"
            disabled={offset + pageSize >= total}
            onClick={() => onOffsetChange(offset + pageSize)}
          >
            次へ
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
