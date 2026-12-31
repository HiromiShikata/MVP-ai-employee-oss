import { useEffect } from "react";

import { useResource } from "../../../shared/adapter/repository/useResource";

export function useConsultationOpenCount(
  enabled: boolean,
  pathname: string,
): { count: number; reload: () => Promise<void> } {
  const { data, reload } = useResource<{ count: number }>(
    enabled ? "/api/consultations/open-count" : null,
  );
  useEffect(() => {
    if (pathname) void reload();
  }, [pathname, reload]);
  return { count: data?.count ?? 0, reload };
}
