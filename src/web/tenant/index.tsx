import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

import { AppLink } from "../shared/adapter/presentation/AppLink";
import { DataState } from "../shared/adapter/presentation/DataState";
import { FormStatus } from "../shared/adapter/presentation/FormStatus";
import { navigate } from "../shared/adapter/presentation/navigation";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { ApiError, apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import type { TenantSummary } from "../shared/domain/types";
import { TenantBenefitControl } from "./adapter/presentation/TenantBenefitControl";
import {
  TenantCreateForm,
  type TenantCreateInput,
} from "./adapter/presentation/TenantCreateForm";
import { TenantList } from "./adapter/presentation/TenantList";

export function TenantListPage() {
  const tenants = useResource<{ items: TenantSummary[] }>("/api/admin/tenants");
  const update = useMutation<TenantSummary>(async (tenant) => {
    await apiRequest("PUT", `/api/admin/tenants/${tenant.id}/status`, {
      status: tenant.status === "active" ? "suspended" : "active",
    });
    await tenants.reload();
    return null;
  });
  return (
    <>
      <PageHeading title="会社">
        <Button asChild className="h-11 text-base">
          <AppLink href="/operator/tenants/new">会社を登録</AppLink>
        </Button>
      </PageHeading>
      <FormStatus failure={update.failure} />
      <DataState
        loading={!tenants.data}
        error={tenants.error}
        empty={tenants.data?.items.length === 0}
        emptyText="会社はありません"
      />
      {tenants.data && tenants.data.items.length > 0 ? (
        <TenantList
          tenants={tenants.data.items}
          onStatusChange={(tenant) => {
            const action = tenant.status === "active" ? "停止" : "再開";
            if (window.confirm(`${tenant.name} を${action}しますか`)) {
              void update.submit(tenant);
            }
          }}
          benefitControlOf={(tenant) => (
            <TenantBenefitControlContainer
              key={`${tenant.id}-benefit`}
              tenantId={tenant.id}
              tenantName={tenant.name}
            />
          )}
        />
      ) : null}
    </>
  );
}

export function TenantCreatePage() {
  const create = useMutation<TenantCreateInput>(async (input) => {
    await apiRequest("POST", "/api/admin/tenants", input);
    navigate("/operator/tenants");
    return null;
  });
  return (
    <>
      <PageHeading title="会社の登録" />
      <TenantCreateForm
        pending={create.pending}
        failure={create.failure}
        onSubmit={create.submit}
      />
    </>
  );
}

function TenantBenefitControlContainer({
  tenantId,
  tenantName,
}: {
  tenantId: string;
  tenantName: string;
}) {
  const benefit = useResource<{
    benefit: {
      startMonth: string;
      endMonth: string;
      monthlyCapYen: number;
      benefitEmployeeId: string | null;
    } | null;
    employees: { id: string; name: string }[];
  }>(`/api/operator/tenants/${tenantId}/benefit`);
  const employees = benefit.data?.employees ?? [];
  const [startMonth, setStartMonth] = useState(
    benefit.data?.benefit?.startMonth ?? "",
  );
  const [employeeId, setEmployeeId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (benefit.data?.benefit) setStartMonth(benefit.data.benefit.startMonth);
    if (benefit.data)
      setEmployeeId(
        benefit.data.benefit?.benefitEmployeeId ??
          benefit.data.employees?.[0]?.id ??
          "",
      );
  }, [benefit.data]);
  return (
    <TenantBenefitControl
      tenantName={tenantName}
      startMonth={startMonth}
      onStartMonthChange={setStartMonth}
      employees={employees}
      employeeId={employeeId}
      onEmployeeIdChange={setEmployeeId}
      onApply={() => {
        setMessage(null);
        void apiRequest<{
          benefit: {
            startMonth: string;
            endMonth: string;
            monthlyCapYen: number;
          } | null;
        }>("PUT", `/api/operator/tenants/${tenantId}/benefit`, {
          startMonth,
          employeeId: employeeId || null,
        })
          .then(() => benefit.reload())
          .catch((error: unknown) => {
            if (error instanceof ApiError && error.status === 409) {
              setMessage("特典を付けられる会社は 10 社までです");
              return;
            }
            setMessage(
              error instanceof Error ? error.message : "特典を付けられません",
            );
          });
      }}
      appliedStartMonth={benefit.data?.benefit?.startMonth}
      appliedEndMonth={benefit.data?.benefit?.endMonth}
      message={message}
    />
  );
}
