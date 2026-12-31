import { useState } from "react";

import {
  queryParameterRead,
  queryParameterReplace,
  queryValueEncode,
} from "../../../shared/adapter/repository/queryParameter";
import { useResource } from "../../../shared/adapter/repository/useResource";
import type { TaskSearchHit } from "../../../shared/domain/types";

export const TASK_SEARCH_PAGE_SIZE = 20;

export function useTaskSearch() {
  const [state, setState] = useState(() => ({
    query: queryParameterRead("q"),
    offset: 0,
  }));
  const term = state.query.trim();
  const result = useResource<{ items: TaskSearchHit[]; total: number }>(
    term
      ? `/api/task-search?query=${queryValueEncode(term)}&limit=${TASK_SEARCH_PAGE_SIZE}&offset=${state.offset}`
      : null,
  );
  return {
    ...result,
    query: state.query,
    offset: state.offset,
    searching: term !== "",
    changeQuery: (query: string) => {
      setState({ query, offset: 0 });
      queryParameterReplace("q", query);
    },
    changeOffset: (offset: number) =>
      setState((current) => ({ ...current, offset })),
  };
}
