import { Card } from "@/components/ui/card";

import { DataState } from "../../../shared/adapter/presentation/DataState";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import { PageHeading } from "../../../shared/adapter/presentation/PageHeading";
import type { FormFailure } from "../../../shared/domain/types";
import { type OperatorCostView, yenText } from "../../domain/cost";
import { OperatorEmployeeCostList } from "./OperatorEmployeeCostList";
import { OperatorTenantCostList } from "./OperatorTenantCostList";

export function OperatorCostScreen({
  report,
  error,
  pending,
  failure,
  onSalaryUpdate,
  onAiModelUpdate,
}: {
  report: OperatorCostView | null;
  error: string | null;
  pending: boolean;
  failure: FormFailure | null;
  onSalaryUpdate: (employeeId: string, monthlySalaryYen: number) => void;
  onAiModelUpdate: (employeeId: string, aiModel: string | null) => void;
}) {
  return (
    <>
      <PageHeading title="費用">
        {report ? <strong className="text-xl">{report.month}</strong> : null}
      </PageHeading>
      <DataState loading={!report} error={error} empty={false} emptyText="" />
      <FormStatus failure={failure} />
      {report ? (
        <>
          {report.notices.length > 0 ? (
            <Card className="mb-4 p-4">
              <h2 className="mb-2 flex items-center gap-2 font-bold">
                <span aria-hidden="true">🔔</span>
                知らせ
              </h2>
              <ul className="space-y-1">
                {report.notices.map((notice) => (
                  <li key={notice.id}>{notice.body}</li>
                ))}
              </ul>
            </Card>
          ) : null}
          {report.employees.length > 0 ? (
            <OperatorEmployeeCostList
              employees={report.employees}
              pending={pending}
              onSalaryUpdate={onSalaryUpdate}
              onAiModelUpdate={onAiModelUpdate}
            />
          ) : null}
          {report.tenants.length > 0 ? (
            <OperatorTenantCostList tenants={report.tenants} />
          ) : null}
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <h2 className="font-bold">特典の赤字の合計</h2>
            <p className="text-xl font-bold">
              {yenText(report.benefitDeficitTotalYen)}
            </p>
          </Card>
        </>
      ) : null}
    </>
  );
}
