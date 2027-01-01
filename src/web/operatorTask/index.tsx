import { DataState } from "../shared/adapter/presentation/DataState";
import { useResource } from "../shared/adapter/repository/useResource";
import { OperatorTaskDetailView } from "./adapter/presentation/OperatorTaskDetailView";
import type { OperatorTaskScreenView } from "./domain/task";

export function OperatorTaskPage({ taskId }: { taskId: string }) {
  const task = useResource<OperatorTaskScreenView>(
    `/api/operator/tasks/${taskId}`,
  );
  return (
    <>
      <DataState
        loading={!task.data}
        error={task.error}
        empty={false}
        emptyText=""
      />
      {task.data ? <OperatorTaskDetailView task={task.data} /> : null}
    </>
  );
}
