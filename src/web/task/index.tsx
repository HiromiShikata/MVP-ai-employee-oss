import { useState } from "react";

import { Button } from "@/components/ui/button";

import { ConsultationAnswerPanel } from "../consultation/ConsultationAnswerPanel";
import type { EmployeeOverview } from "../employee/domain/types";
import { AppLink } from "../shared/adapter/presentation/AppLink";
import { DataState } from "../shared/adapter/presentation/DataState";
import { FormStatus } from "../shared/adapter/presentation/FormStatus";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import type {
  Actor,
  RevisionDraft,
  TaskListItem,
} from "../shared/domain/types";
import { TaskContextView } from "./adapter/presentation/TaskContextView";
import { TaskDetailView } from "./adapter/presentation/TaskDetailView";
import { TaskList } from "./adapter/presentation/TaskList";
import { TaskProgressView } from "./adapter/presentation/TaskProgressView";
import {
  TaskRequestForm,
  type TaskRequestInput,
} from "./adapter/presentation/TaskRequestForm";
import { TaskResultView } from "./adapter/presentation/TaskResultView";
import { TaskSearchBox } from "./adapter/presentation/TaskSearchBox";
import { TaskSearchResultList } from "./adapter/presentation/TaskSearchResultList";
import { useTaskContext } from "./adapter/repository/useTaskContext";
import { useTaskProgress } from "./adapter/repository/useTaskProgress";
import {
  TASK_SEARCH_PAGE_SIZE,
  useTaskSearch,
} from "./adapter/repository/useTaskSearch";
import { taskRevisionEnabled } from "./taskRevisionFeature";

function actorCanRequest(actor: Actor): boolean {
  return actor.isOwner || actor.permissions.includes("task_request");
}

function taskActionPath(
  task: TaskListItem,
  action: "front" | "cancel" | "accept",
) {
  return `/api/tasks/${task.id}/${action}`;
}

export function TaskPage({ actor }: { actor: Actor }) {
  const canRequest = actorCanRequest(actor);
  const tasks = useResource<{ items: TaskListItem[]; total: number }>(
    "/api/tasks?limit=50&offset=0",
  );
  const employees = useResource<EmployeeOverview>(
    canRequest ? "/api/employees" : null,
  );
  const [requesting, setRequesting] = useState(false);
  const request = useMutation<TaskRequestInput>(async (input) => {
    await apiRequest("POST", "/api/tasks", input);
    setRequesting(false);
    await tasks.reload();
    return null;
  });
  const act = useMutation<{
    task: TaskListItem;
    action: "front" | "cancel" | "accept";
  }>(async ({ task, action }) => {
    if (
      action === "cancel" &&
      !window.confirm(`${task.title} を取り消しますか`)
    ) {
      return null;
    }
    await apiRequest("POST", taskActionPath(task, action));
    await tasks.reload();
    return null;
  });
  const search = useTaskSearch();
  return (
    <>
      <PageHeading title="仕事">
        {canRequest ? (
          <Button
            variant={requesting ? "outline" : "default"}
            className="h-11 px-5 text-base font-bold"
            aria-expanded={requesting}
            onClick={() => setRequesting((value) => !value)}
          >
            {requesting ? "閉じる" : "頼む"}
          </Button>
        ) : null}
      </PageHeading>
      {requesting && canRequest ? (
        <TaskRequestForm
          employees={
            employees.data?.items
              .filter((employee) => employee.state !== "retired")
              .map(({ id, name, departments }) => ({
                id,
                name,
                departments,
              })) ?? []
          }
          pending={request.pending}
          failure={request.failure}
          onSubmit={request.submit}
        />
      ) : null}
      <TaskSearchBox query={search.query} onChange={search.changeQuery} />
      <FormStatus failure={act.failure} />
      {search.searching ? (
        <>
          <DataState
            loading={!search.data}
            error={search.error}
            empty={search.data?.total === 0}
            emptyText="見つかりません"
          />
          {search.data && search.data.total > 0 ? (
            <TaskSearchResultList
              hits={search.data.items}
              total={search.data.total}
              offset={search.offset}
              pageSize={TASK_SEARCH_PAGE_SIZE}
              onOffsetChange={search.changeOffset}
            />
          ) : null}
        </>
      ) : null}
      <DataState
        loading={!tasks.data}
        error={tasks.error}
        empty={!search.searching && tasks.data?.items.length === 0}
        emptyText="仕事はありません"
      />
      {!search.searching && tasks.data && tasks.data.items.length > 0 ? (
        <TaskList
          tasks={tasks.data.items}
          canRequest={canRequest}
          pending={act.pending}
          onFront={(task) => void act.submit({ task, action: "front" })}
          onCancel={(task) => void act.submit({ task, action: "cancel" })}
          onAccept={(task) => void act.submit({ task, action: "accept" })}
        />
      ) : null}
    </>
  );
}

export function TaskDetailPage({
  actor,
  taskId,
  onConsultationAnswered,
}: {
  actor: Actor;
  taskId: string;
  onConsultationAnswered: () => Promise<void>;
}) {
  const canRequest = actorCanRequest(actor);
  const task = useResource<TaskListItem>(`/api/tasks/${taskId}`);
  const progress = useTaskProgress(taskId);
  const context = useTaskContext(taskId);
  const act = useMutation<"front" | "cancel" | "accept">(async (action) => {
    if (!task.data) return null;
    if (
      action === "cancel" &&
      !window.confirm(`${task.data.title} を取り消しますか`)
    ) {
      return null;
    }
    await apiRequest("POST", taskActionPath(task.data, action));
    await task.reload();
    await progress.reload();
    return null;
  });
  const revision = useMutation<{
    taskResultId: string;
    requests: RevisionDraft[];
    onSent: (sent: boolean) => void;
  }>(async ({ taskResultId, requests, onSent }) => {
    try {
      await apiRequest("POST", `/api/tasks/${taskId}/revision-requests`, {
        taskId,
        taskResultId,
        requests,
      });
    } catch (failure) {
      onSent(false);
      throw failure;
    }
    onSent(true);
    await task.reload();
    await progress.reload();
    return null;
  });
  const current = task.data;
  const result = progress.data?.result ?? null;
  const live = progress.asOf === "";
  const latestVersion = progress.data?.resultVersions?.at(-1)?.version ?? null;
  const latestSelected =
    result !== null &&
    (progress.version === null || progress.version === latestVersion);
  const hasUnresolvedRevision =
    result?.revisionRequests.some(
      (request) => request.resolvedTaskResultId === null,
    ) ?? false;
  const accept =
    canRequest && live && current?.status === "delivered" && latestSelected ? (
      <Button
        className="h-11 px-5 text-base font-bold"
        disabled={act.pending}
        onClick={() => void act.submit("accept")}
      >
        受け取る
      </Button>
    ) : null;
  return (
    <>
      <AppLink
        href="/tasks"
        className="flex min-h-11 items-center justify-self-start text-sm underline"
      >
        仕事の一覧へ
      </AppLink>
      <DataState
        loading={!current}
        error={task.error}
        empty={false}
        emptyText=""
      />
      {current ? (
        <>
          <TaskDetailView
            task={current}
            consultation={
              canRequest && current.openCustomerConsultationId ? (
                <ConsultationAnswerPanel
                  consultationId={current.openCustomerConsultationId}
                  onAnswered={async () => {
                    await task.reload();
                    await progress.reload();
                    await onConsultationAnswered();
                  }}
                />
              ) : undefined
            }
            actions={
              canRequest ? (
                <div className="flex flex-wrap gap-2">
                  {current.status === "waiting" ? (
                    <Button
                      className="h-11 bg-surface"
                      variant="outline"
                      disabled={act.pending}
                      onClick={() => void act.submit("front")}
                    >
                      先頭へ
                    </Button>
                  ) : null}
                  {result ? null : accept}
                  {["waiting", "working", "held"].includes(current.status) ? (
                    <Button
                      className="h-11 text-muted-foreground"
                      variant="ghost"
                      disabled={act.pending}
                      onClick={() => void act.submit("cancel")}
                    >
                      取り消す
                    </Button>
                  ) : null}
                </div>
              ) : null
            }
          />
          <FormStatus failure={act.failure} />
          <DataState
            loading={false}
            error={progress.error}
            empty={false}
            emptyText=""
          />
          <TaskProgressView
            progress={progress.data}
            asOf={progress.asOf}
            onAsOfChange={progress.selectAsOf}
            version={progress.version}
            onVersionChange={progress.selectVersion}
          />
          {result ? (
            <TaskResultView
              key={result.id}
              result={result}
              actions={accept}
              revisable={
                taskRevisionEnabled() &&
                canRequest &&
                live &&
                latestSelected &&
                current.status !== "completed" &&
                current.status !== "canceled"
              }
              pending={revision.pending}
              failure={revision.failure}
              revising={
                latestSelected &&
                hasUnresolvedRevision &&
                (current.status === "waiting" || current.status === "working")
              }
              onRequestRevisions={(requests) =>
                new Promise<boolean>((onSent) => {
                  void revision.submit({
                    taskResultId: result.id,
                    requests,
                    onSent,
                  });
                })
              }
            />
          ) : null}
          {context.data ? <TaskContextView context={context.data} /> : null}
        </>
      ) : null}
    </>
  );
}
