import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import {
  queryParameterRead,
  queryParameterReplace,
} from "../../../shared/adapter/repository/queryParameter";
import { useResource } from "../../../shared/adapter/repository/useResource";
import type { TaskProgress } from "../../../shared/domain/types";

export function useTaskProgress(taskId: string) {
  const [asOf, setAsOf] = useState(() => queryParameterRead("at"));
  const [versionParameter, setVersionParameter] = useState(() =>
    queryParameterRead("version"),
  );
  const version = /^\d+$/.test(versionParameter)
    ? Number(versionParameter)
    : null;
  useEffect(() => {
    const synchronize = () => {
      flushSync(() => {
        setAsOf(queryParameterRead("at"));
        setVersionParameter(queryParameterRead("version"));
      });
    };
    window.addEventListener("popstate", synchronize);
    return () => window.removeEventListener("popstate", synchronize);
  }, []);
  const at = asOf ? new Date(asOf) : null;
  const query = new URLSearchParams({
    ...(at && !Number.isNaN(at.getTime()) ? { asOf: at.toISOString() } : {}),
    ...(versionParameter ? { version: versionParameter } : {}),
  }).toString();
  const progress = useResource<TaskProgress>(
    `/api/tasks/${taskId}/progress${query ? `?${query}` : ""}`,
  );
  return {
    ...progress,
    asOf,
    selectAsOf: (value: string) => {
      setAsOf(value);
      queryParameterReplace("at", value);
    },
    version,
    selectVersion: (value: number | null) => {
      setVersionParameter(value === null ? "" : String(value));
      const url = new URL(window.location.href);
      if (value === null) url.searchParams.delete("version");
      else url.searchParams.set("version", String(value));
      window.history.pushState(null, "", url);
      queryParameterReplace("version", value === null ? "" : String(value));
    },
  };
}
