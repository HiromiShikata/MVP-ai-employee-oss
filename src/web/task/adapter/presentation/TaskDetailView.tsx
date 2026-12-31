import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { EmployeeFigure } from "../../../shared/adapter/presentation/EmployeeFigure";
import { EmployeeSummary } from "../../../shared/adapter/presentation/EmployeeSummary";
import { PageHeading } from "../../../shared/adapter/presentation/PageHeading";
import { StatusChip } from "../../../shared/adapter/presentation/StatusChip";
import { taskEmployeePhotoUrl } from "../../../shared/domain/employeePhoto";
import { taskTimeLabel } from "../../../shared/domain/taskTimeLabel";
import type { TaskListItem } from "../../../shared/domain/types";
import { taskStatusLabelOf } from "../../domain/taskStatusLabel";
import { taskStatusTone } from "../../domain/taskStatusTone";

export function TaskDetailView({
  task,
  actions,
  consultation,
}: {
  task: TaskListItem;
  actions?: ReactNode;
  consultation?: ReactNode;
}) {
  return (
    <div className="grid gap-4">
      <PageHeading title={task.title}>
        <StatusChip
          tone={taskStatusTone(task.status, task.heldReason)}
          label={taskStatusLabelOf(task)}
        />
      </PageHeading>
      <div className="flex items-center gap-3">
        <EmployeeFigure
          occupationName={task.occupationName}
          name={task.employeeName}
          photoUrl={taskEmployeePhotoUrl(task)}
          className="size-20"
        />
        <div className="grid min-w-0 gap-1">
          <EmployeeSummary
            employeeName={task.employeeName}
            organizationName={task.organizationName}
          />
          {task.estimatedFinishAt ? (
            <span className="text-sm text-muted-foreground">
              完了見込み {taskTimeLabel(task.estimatedFinishAt, new Date())}
            </span>
          ) : null}
        </div>
      </div>
      <div
        className={
          consultation ? "grid gap-4 lg:grid-cols-2 lg:gap-5" : "grid gap-4"
        }
      >
        <Card className="grid min-w-0 content-start gap-4 p-4 md:p-6">
          <h2 className="text-xl font-bold">仕事の内容</h2>
          <p className="whitespace-pre-wrap break-words">{task.body}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">頼んだ日時</dt>
            <dd>{taskTimeLabel(task.createdAt, new Date())}</dd>
            {task.startedAt ? (
              <>
                <dt className="text-muted-foreground">開始</dt>
                <dd>{taskTimeLabel(task.startedAt, new Date())}</dd>
              </>
            ) : null}
            {task.status === "waiting" ? (
              <>
                <dt className="text-muted-foreground">順番</dt>
                <dd>{task.waitingOrder}</dd>
              </>
            ) : null}
          </dl>
          {actions}
        </Card>
        {consultation}
      </div>
    </div>
  );
}
