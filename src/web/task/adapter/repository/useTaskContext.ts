import { useResource } from "../../../shared/adapter/repository/useResource";
import type { TaskContext } from "../../../shared/domain/types";

export function useTaskContext(taskId: string) {
  return useResource<TaskContext>(`/api/tasks/${taskId}/context`);
}
