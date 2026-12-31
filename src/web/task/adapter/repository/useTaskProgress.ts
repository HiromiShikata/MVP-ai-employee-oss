import { useState } from "react";

import {
  queryParameterRead,
  queryParameterReplace,
} from "../../../shared/adapter/repository/queryParameter";
import { useResource } from "../../../shared/adapter/repository/useResource";
import type { TaskProgress } from "../../../shared/domain/types";

export function useTaskProgress(taskId: string) {
  const [asOf, setAsOf] = useState(() => queryParameterRead("at"));
  const at = asOf ? new Date(asOf) : null;
  const query =
    at && !Number.isNaN(at.getTime()) ? `?asOf=${at.toISOString()}` : "";
  const progress = useResource<TaskProgress>(
    `/api/tasks/${taskId}/progress${query}`,
  );
  return {
    ...progress,
    asOf,
    selectAsOf: (value: string) => {
      setAsOf(value);
      queryParameterReplace("at", value);
    },
  };
}
