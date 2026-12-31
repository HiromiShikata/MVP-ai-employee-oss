import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import { OperatorOccupationScreen } from "./adapter/presentation/OperatorOccupationScreen";
import type { OperatorOccupation } from "./domain/occupation";

type OccupationOperation = {
  method: "POST" | "PUT";
  path: string;
  body: unknown;
  onCreated: ((id: string) => void) | null;
};

export function OperatorOccupationPage() {
  const occupations = useResource<{ items: OperatorOccupation[] }>(
    "/api/operator/occupations",
  );
  const operation = useMutation<OccupationOperation>(async (input) => {
    const created = await apiRequest<{ id: string } | null>(
      input.method,
      input.path,
      input.body,
    );
    await occupations.reload();
    if (created) input.onCreated?.(created.id);
    return null;
  });
  return (
    <OperatorOccupationScreen
      occupations={occupations.data?.items ?? null}
      error={occupations.error}
      pending={operation.pending}
      failure={operation.failure}
      onOccupationCreate={(body, onCreated) =>
        void operation.submit({
          method: "POST",
          path: "/api/operator/occupations",
          body,
          onCreated,
        })
      }
      onOccupationUpdate={(id, body) =>
        void operation.submit({
          method: "PUT",
          path: `/api/operator/occupations/${id}`,
          body,
          onCreated: null,
        })
      }
      onTaskTypeCreate={(occupationId, body, onCreated) =>
        void operation.submit({
          method: "POST",
          path: `/api/operator/occupations/${occupationId}/task-types`,
          body,
          onCreated,
        })
      }
      onTaskTypeUpdate={(id, body) =>
        void operation.submit({
          method: "PUT",
          path: `/api/operator/task-types/${id}`,
          body,
          onCreated: null,
        })
      }
    />
  );
}
