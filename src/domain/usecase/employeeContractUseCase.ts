import { type Actor, actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import {
  EMPLOYEE_RETRIEVAL_DAYS,
  type EmployeeContractState,
  employeeContractBilledYen,
  employeeContractEndOfMonth,
  employeeContractInvoiceMonths,
  employeeContractRetrievableUntil,
  employeeContractState,
} from "../entity/employeeContract";
import type { EmployeeContractInvoiceStatus } from "../entity/employeeContractInvoice";
import { benefitTermOf } from "../entity/tenantAiBudget";
import type { TenantBenefitRepository } from "./adapter-interface/repository/tenantBenefitRepository";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";

export type EmployeeContractDependencies = EmployeeRosterDependencies & {
  tenantBenefits: Pick<TenantBenefitRepository, "findTenantBudget">;
};

export type EmployeeContractView = {
  contractId: string;
  employeeId: string;
  employeeName: string;
  occupationName: string;
  monthlySalaryYen: number;
  startedAt: string;
  endedAt: string | null;
  state: EmployeeContractState;
  retrievableUntil: string | null;
  invoices: {
    month: string;
    amountYen: number;
    status: EmployeeContractInvoiceStatus;
  }[];
};

export async function employeeContractList(
  dependencies: EmployeeContractDependencies,
  actor: Actor,
): Promise<{ items: EmployeeContractView[] }> {
  const { tenantId } = actorRequirePermission(
    actor,
    "employment_contract_management",
  );
  const now = dependencies.now();
  const [entries, occupations, invoices, budget] = await Promise.all([
    dependencies.employeeRoster.listEntries(tenantId),
    dependencies.employeeRoster.listOccupations(),
    dependencies.employeeRoster.listInvoices(tenantId),
    dependencies.tenantBenefits.findTenantBudget(tenantId),
  ]);
  const benefit =
    budget?.benefitProgram === "venueHalfMonthly" &&
    budget.startMonth !== null &&
    budget.endMonth !== null
      ? benefitTermOf(
          {
            startMonth: budget.startMonth,
            endMonth: budget.endMonth,
            benefitEmployeeId: budget.benefitEmployeeId ?? null,
          },
          entries.map((entry) => entry.contract),
        )
      : null;
  return {
    items: entries.map(({ employee, contract }) => ({
      contractId: contract.id,
      employeeId: employee.id,
      employeeName: employee.name,
      occupationName:
        occupations.find((o) => o.id === employee.occupationId)?.name ?? "",
      monthlySalaryYen: contract.monthlySalaryYen,
      startedAt: contract.startedAt,
      endedAt: contract.endedAt,
      state: employeeContractState(contract, now),
      retrievableUntil: employeeContractRetrievableUntil(contract),
      invoices: employeeContractInvoiceMonths(contract, now)
        .reverse()
        .map((month) => {
          const stored = invoices.find(
            (invoice) =>
              invoice.employeeId === employee.id && invoice.month === month,
          );
          return {
            month,
            amountYen: employeeContractBilledYen({
              contract,
              month,
              benefit,
              invoices,
            }),
            status: stored?.status ?? "unpaid",
          };
        }),
    })),
  };
}

export async function employeeContractEnd(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  contractId: string,
): Promise<void> {
  const { tenantId } = actorRequirePermission(
    actor,
    "employment_contract_management",
  );
  const entry = await dependencies.employeeRoster.findEntryByContractId(
    tenantId,
    contractId,
  );
  if (!entry) {
    throw new DomainError("not_found", "契約が見つかりません");
  }
  if (entry.contract.endedAt !== null) return;
  await dependencies.employeeRoster.endContract(
    tenantId,
    contractId,
    employeeContractEndOfMonth(dependencies.now()),
  );
}

export async function employeeWorkExpiredDelete(
  dependencies: Pick<EmployeeRosterDependencies, "employeeRoster" | "now">,
): Promise<void> {
  const threshold = new Date(
    dependencies.now().getTime() -
      EMPLOYEE_RETRIEVAL_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const contracts =
    await dependencies.employeeRoster.listContractsEndedBefore(threshold);
  const results = await Promise.allSettled(
    contracts.map((contract) =>
      dependencies.employeeRoster.deleteEmployeeWork(
        contract.tenantId,
        contract.employeeId,
      ),
    ),
  );
  const failures = results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );
  if (failures.length > 0) {
    throw new AggregateError(failures, "退職した社員の仕事を削除できません");
  }
}
