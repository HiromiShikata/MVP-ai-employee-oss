import { Card } from "@/components/ui/card";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { taskTimeLabel } from "../../../shared/domain/taskTimeLabel";
import type { TaskContext, TaskNeighbor } from "../../../shared/domain/types";

function NeighborLink({
  label,
  task,
}: {
  label: string;
  task: TaskNeighbor | null;
}) {
  if (!task) return null;
  return (
    <AppLink
      href={`/tasks/${task.id}`}
      className="flex min-h-11 min-w-0 flex-col justify-center rounded-lg border border-border bg-surface px-4 py-2"
    >
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="font-bold wrap-anywhere">{task.title}</span>
    </AppLink>
  );
}

export function TaskContextView({ context }: { context: TaskContext }) {
  return (
    <div className="grid gap-4">
      {context.messages.length > 0 ? (
        <Card className="grid min-w-0 gap-3 p-4 md:p-6">
          <h2 className="text-xl font-bold">依頼の前後の会話</h2>
          <ul className="grid gap-2">
            {context.messages.map((message) => (
              <li key={message.id} className="rounded-lg bg-background p-3">
                <span className="flex flex-wrap gap-x-3 text-sm">
                  <span className="font-bold">{message.authorName}</span>
                  <span className="text-muted-foreground">
                    {taskTimeLabel(message.createdAt, new Date())}
                  </span>
                </span>
                <span className="whitespace-pre-wrap wrap-anywhere">
                  {message.body}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {context.previous || context.next ? (
        <nav aria-label="前後の仕事" className="grid gap-3 md:grid-cols-2">
          <div className="grid min-w-0">
            <NeighborLink label="前の仕事" task={context.previous} />
          </div>
          <div className="grid min-w-0">
            <NeighborLink label="次の仕事" task={context.next} />
          </div>
        </nav>
      ) : null}
    </div>
  );
}
