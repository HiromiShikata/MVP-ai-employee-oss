import { DataState } from "../shared/adapter/presentation/DataState";
import { navigate } from "../shared/adapter/presentation/navigation";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import type { Actor } from "../shared/domain/types";
import { EmployeeCardList } from "./adapter/presentation/EmployeeCardList";
import { EmployeeDetailView } from "./adapter/presentation/EmployeeDetailView";
import { EmployeeHireView } from "./adapter/presentation/EmployeeHireView";
import { EmployeeInstructionForm } from "./adapter/presentation/EmployeeInstructionForm";
import { occupationFigureOf } from "./domain/occupationFigure";
import type {
  EmployeeDetail,
  EmployeeHireInput,
  EmployeeHireOffers,
  EmployeeInstructionView,
  EmployeeOverview,
} from "./domain/types";

const can = (actor: Actor, code: Actor["permissions"][number]) =>
  actor.isOwner || actor.permissions.includes(code);

export function EmployeePage({ actor }: { actor: Actor }) {
  const overview = useResource<EmployeeOverview>("/api/employees");
  if (!overview.data) {
    return (
      <DataState
        loading={!overview.error}
        error={overview.error}
        empty={false}
        emptyText=""
      />
    );
  }
  return (
    <div className="@container min-w-0">
      <EmployeeCardList
        overview={overview.data}
        canRequest={can(actor, "task_request")}
        canHire={can(actor, "employment_contract_management")}
      />
    </div>
  );
}

export function EmployeeDetailPage({
  actor,
  employeeId,
  chatEnabled = true,
}: {
  actor: Actor;
  employeeId: string;
  chatEnabled?: boolean;
}) {
  const detail = useResource<EmployeeDetail>(`/api/employees/${employeeId}`);
  if (!detail.data) {
    return (
      <DataState
        loading={!detail.error}
        error={detail.error}
        empty={false}
        emptyText=""
      />
    );
  }
  return (
    <EmployeeDetailView
      detail={detail.data}
      now={new Date()}
      canRequest={can(actor, "task_request")}
      canManage={can(actor, "employee_management")}
      chatEnabled={chatEnabled}
    />
  );
}

export function EmployeeHirePage() {
  const offers = useResource<EmployeeHireOffers>("/api/occupation-offers");
  const hire = useMutation<EmployeeHireInput>(async (input) => {
    await apiRequest("POST", "/api/employees", input);
    navigate("/employees");
    return null;
  });
  if (!offers.data) {
    return (
      <DataState
        loading={!offers.error}
        error={offers.error}
        empty={false}
        emptyText=""
      />
    );
  }
  return (
    <EmployeeHireView
      offers={offers.data}
      pending={hire.pending}
      failure={hire.failure}
      onHire={hire.submit}
    />
  );
}

export function EmployeeInstructionPage({
  employeeId,
}: {
  employeeId: string;
}) {
  const path = `/api/employees/${employeeId}`;
  const view = useResource<EmployeeInstructionView>(`${path}/instruction`);
  const detail = useResource<EmployeeDetail>(path);
  const save = useMutation<{ name: string; body: string }>(async (input) => {
    await apiRequest("PUT", `${path}/instruction`, input);
    await view.reload();
    return "保存しました";
  });
  const photo = useMutation<File>(async (file) => {
    const form = new FormData();
    form.set("file", file);
    await apiRequest("PUT", `${path}/photo`, form);
    await view.reload();
    return "保存しました";
  });
  if (!view.data) {
    return (
      <DataState
        loading={!view.error}
        error={view.error}
        empty={false}
        emptyText=""
      />
    );
  }
  return (
    <EmployeeInstructionForm
      key={view.data.versions[0]?.id ?? "none"}
      view={view.data}
      figure={occupationFigureOf(detail.data?.employee.occupationName ?? "")}
      pending={save.pending || photo.pending}
      failure={save.failure ?? photo.failure}
      message={save.message ?? photo.message}
      onSave={save.submit}
      onPhotoSelect={photo.submit}
    />
  );
}
