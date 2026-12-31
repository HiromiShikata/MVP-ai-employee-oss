import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import { OperatorCostScreen } from "./adapter/presentation/OperatorCostScreen";
import type { OperatorCostView } from "./domain/cost";

export function OperatorCostPage() {
  const report = useResource<OperatorCostView>("/api/operator/costs");
  const update = useMutation<{ path: string; body: unknown }>(
    async ({ path, body }) => {
      await apiRequest("PUT", path, body);
      await report.reload();
      return null;
    },
  );
  return (
    <OperatorCostScreen
      report={report.data}
      error={report.error}
      pending={update.pending}
      failure={update.failure}
      onSalaryUpdate={(employeeId, monthlySalaryYen) =>
        void update.submit({
          path: `/api/operator/employees/${employeeId}/monthly-salary`,
          body: { monthlySalaryYen },
        })
      }
      onAiModelUpdate={(employeeId, aiModel) =>
        void update.submit({
          path: `/api/operator/employees/${employeeId}/ai-model`,
          body: { aiModel },
        })
      }
    />
  );
}
