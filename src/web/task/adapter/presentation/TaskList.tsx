import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { EmployeeFigure } from "../../../shared/adapter/presentation/EmployeeFigure";
import { EmployeeSummary } from "../../../shared/adapter/presentation/EmployeeSummary";
import { StatusChip } from "../../../shared/adapter/presentation/StatusChip";
import { taskEmployeePhotoUrl } from "../../../shared/domain/employeePhoto";
import { taskTimeLabel } from "../../../shared/domain/taskTimeLabel";
import type { TaskListItem } from "../../../shared/domain/types";
import { taskStatusLabelOf } from "../../domain/taskStatusLabel";
import { taskStatusTone } from "../../domain/taskStatusTone";

type TaskActions = {
  canRequest: boolean;
  pending: boolean;
  onFront: (task: TaskListItem) => void;
  onCancel: (task: TaskListItem) => void;
  onAccept: (task: TaskListItem) => void;
};

function TaskActionButtons({
  task,
  canRequest,
  pending,
  onFront,
  onCancel,
  onAccept,
}: TaskActions & { task: TaskListItem }) {
  if (!canRequest) return null;
  return (
    <span className="flex flex-wrap gap-2">
      {task.status === "waiting" ? (
        <Button
          variant="outline"
          className="h-11 bg-surface"
          disabled={pending}
          aria-label={`${task.title} を先頭へ`}
          onClick={() => onFront(task)}
        >
          先頭へ
        </Button>
      ) : null}
      {task.status === "delivered" ? (
        <Button
          variant="outline"
          className="h-11 border-primary bg-surface font-bold text-primary"
          disabled={pending}
          aria-label={`${task.title} を受け取る`}
          onClick={() => onAccept(task)}
        >
          受け取る
        </Button>
      ) : null}
      {["waiting", "working", "held"].includes(task.status) ? (
        <Button
          variant="ghost"
          className="h-11 text-muted-foreground"
          disabled={pending}
          aria-label={`${task.title} を取り消す`}
          onClick={() => onCancel(task)}
        >
          取り消す
        </Button>
      ) : null}
    </span>
  );
}

function TaskFinishTime({ task }: { task: TaskListItem }) {
  if (
    !task.estimatedFinishAt ||
    !["waiting", "working", "held"].includes(task.status)
  ) {
    return null;
  }
  return (
    <span className="whitespace-nowrap text-sm text-muted-foreground">
      完了見込み {taskTimeLabel(task.estimatedFinishAt, new Date())}
    </span>
  );
}

function TaskStatusChip({ task }: { task: TaskListItem }) {
  return (
    <StatusChip
      tone={taskStatusTone(task.status, task.heldReason)}
      label={taskStatusLabelOf(task)}
    />
  );
}

function TaskTitleLink({
  task,
  className,
}: {
  task: TaskListItem;
  className: string;
}) {
  return (
    <AppLink
      href={`/tasks/${task.id}`}
      className={`flex min-h-11 items-center break-words underline-offset-4 wrap-anywhere hover:underline ${className}`}
    >
      {task.title}
    </AppLink>
  );
}

function CurrentTaskCard({
  task,
  ...actions
}: TaskActions & { task: TaskListItem }) {
  return (
    <Card className="border-l-4 border-l-state-success p-4 md:p-6">
      <div className="flex gap-4 md:gap-6">
        <EmployeeFigure
          occupationName={task.occupationName}
          name={task.employeeName}
          photoUrl={taskEmployeePhotoUrl(task)}
          className="size-20 self-start md:size-28"
        />
        <div className="grid min-w-0 flex-1 content-start gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <EmployeeSummary
              employeeName={task.employeeName}
              organizationName={task.organizationName}
            />
            <TaskStatusChip task={task} />
          </div>
          <TaskTitleLink task={task} className="text-xl font-bold" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap gap-x-4">
              {task.startedAt ? (
                <span className="whitespace-nowrap text-sm text-muted-foreground">
                  開始 {taskTimeLabel(task.startedAt, new Date())}
                </span>
              ) : null}
              <TaskFinishTime task={task} />
            </span>
            <TaskActionButtons task={task} {...actions} />
          </div>
        </div>
      </div>
    </Card>
  );
}

function TaskRow({
  task,
  order,
  ...actions
}: TaskActions & { task: TaskListItem; order: number | null }) {
  return (
    <li className="grid gap-2 border-b border-border py-3 last:border-b-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {order === null ? null : (
          <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border text-sm">
            {order}
          </span>
        )}
        <EmployeeFigure
          occupationName={task.occupationName}
          name={task.employeeName}
          photoUrl={taskEmployeePhotoUrl(task)}
          className="size-12"
        />
        <div className="grid min-w-0">
          <TaskTitleLink task={task} className="font-bold" />
          <div className="flex flex-wrap items-center gap-x-4">
            <EmployeeSummary
              employeeName={task.employeeName}
              organizationName={task.organizationName}
            />
            <TaskFinishTime task={task} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
        <TaskStatusChip task={task} />
        <TaskActionButtons task={task} {...actions} />
      </div>
    </li>
  );
}

function TaskSection({
  heading,
  count,
  children,
}: {
  heading: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <Card className="p-4 md:p-6">
      <h2 className="text-xl font-bold">
        {heading}
        <span className="ml-3">{count}件</span>
      </h2>
      <ul className="mt-2">{children}</ul>
    </Card>
  );
}

function queueOrderOf(waiting: TaskListItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  return new Map(
    waiting.map((task) => {
      const order = (counts.get(task.employeeId) ?? 0) + 1;
      counts.set(task.employeeId, order);
      return [task.id, order];
    }),
  );
}

export function TaskList({
  tasks,
  ...actions
}: TaskActions & { tasks: TaskListItem[] }) {
  const working = tasks.filter((task) => task.status === "working");
  const waiting = tasks
    .filter((task) => task.status === "waiting")
    .sort((first, second) => first.position - second.position);
  const queueOrder = queueOrderOf(waiting);
  const sections = [
    { heading: "次の仕事", items: waiting },
    {
      heading: "相談中・停止中",
      items: tasks.filter((task) => task.status === "held"),
    },
    {
      heading: "受け取り待ち",
      items: tasks.filter((task) => task.status === "delivered"),
    },
    {
      heading: "終わった仕事",
      items: tasks.filter((task) =>
        ["completed", "canceled"].includes(task.status),
      ),
    },
  ].filter((section) => section.items.length > 0);
  return (
    <div className="grid gap-6">
      {working.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="text-xl font-bold">いまの仕事</h2>
          {working.map((task) => (
            <CurrentTaskCard key={task.id} task={task} {...actions} />
          ))}
        </section>
      ) : null}
      {sections.map((section) => (
        <TaskSection
          key={section.heading}
          heading={section.heading}
          count={section.items.length}
        >
          {section.items.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              order={queueOrder.get(task.id) ?? null}
              {...actions}
            />
          ))}
        </TaskSection>
      ))}
    </div>
  );
}
