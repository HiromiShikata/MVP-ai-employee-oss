import { DataState } from "../shared/adapter/presentation/DataState";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import { EmployeeContractList } from "./adapter/presentation/EmployeeContractList";
import type { EmployeeContractView } from "./domain/types";

const japanMonthEnd = (now: Date) => {
  const japan = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(japan.getUTCFullYear(), japan.getUTCMonth() + 1, 1) -
      9 * 60 * 60 * 1000,
  ).toISOString();
};

export function ContractPage({
  canRetrieve = false,
}: {
  canRetrieve?: boolean;
}) {
  const contracts = useResource<{ items: EmployeeContractView[] }>(
    "/api/contracts",
  );
  const end = useMutation<string>(async (contractId) => {
    await apiRequest("PUT", `/api/contracts/${contractId}/end`);
    await contracts.reload();
    return null;
  });
  if (!contracts.data) {
    return (
      <DataState
        loading={!contracts.error}
        error={contracts.error}
        empty={false}
        emptyText=""
      />
    );
  }
  return (
    <EmployeeContractList
      contracts={contracts.data.items}
      monthEnd={japanMonthEnd(new Date())}
      pending={end.pending}
      failure={end.failure}
      onEnd={end.submit}
      canRetrieve={canRetrieve}
    />
  );
}
