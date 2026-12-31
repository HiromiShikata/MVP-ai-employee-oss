import {
  type BenefitTerm,
  type EmployeeContract,
  employeeContractBilledYen,
  employeeContractInvoiceMonths,
} from "./employeeContract";
import type { EmployeeContractInvoice } from "./employeeContractInvoice";

export type BillableContract = Pick<
  EmployeeContract,
  "employeeId" | "monthlySalaryYen" | "startedAt" | "endedAt"
>;

export type BillableInvoice = Pick<
  EmployeeContractInvoice,
  "employeeId" | "month" | "amountYen"
>;

export const BENEFIT_DEFICIT_NOTIFY_YEN = 1800000;
export const BENEFIT_MONTH_COUNT = 3;
export const BENEFIT_MONTHLY_CAP_YEN = 72000;
export const BENEFIT_TENANT_LIMIT = 10;
export const BENEFIT_SERVER_COST_YEN_PER_MONTH = 9000;

export type TenantAiBudgetState = {
  monthlyCapYen: number;
  usedYen: number;
  capReached: boolean;
};

export function benefitEndMonth(startMonth: string): string {
  const [year = 0, month = 1] = startMonth.split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1 + BENEFIT_MONTH_COUNT - 1, 1));
  return `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function elapsedBenefitMonths(startMonth: string, now: Date): number {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const [year = 0, month = 1] = startMonth.split("-").map(Number);
  const elapsed =
    (jst.getUTCFullYear() - year) * 12 + jst.getUTCMonth() - (month - 1) + 1;
  return Math.max(0, Math.min(BENEFIT_MONTH_COUNT, elapsed));
}

export function isTenantBenefitActive(
  budget: {
    benefitProgram: "none" | "venueHalfMonthly";
    startMonth: string | null;
    endMonth: string | null;
  },
  now: Date,
): boolean {
  if (
    budget.benefitProgram !== "venueHalfMonthly" ||
    !budget.startMonth ||
    !budget.endMonth
  )
    return false;
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const month = `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, "0")}`;
  return month >= budget.startMonth && month <= budget.endMonth;
}

export function tenantAiBudgetStateOf(input: {
  monthlyCapYen: number;
  usedYen: number;
}): TenantAiBudgetState {
  return {
    monthlyCapYen: input.monthlyCapYen,
    usedYen: input.usedYen,
    capReached: input.usedYen >= input.monthlyCapYen,
  };
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function jstMonthRangeIso(now: Date): {
  fromIso: string;
  toIso: string;
} {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  const month = jst.getUTCMonth();
  return {
    fromIso: new Date(Date.UTC(year, month, 1) - JST_OFFSET_MS).toISOString(),
    toIso: new Date(Date.UTC(year, month + 1, 1) - JST_OFFSET_MS).toISOString(),
  };
}

export function jstMonthsRangeIso(
  now: Date,
  monthCount: number,
): { fromIso: string; toIso: string } {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  const month = jst.getUTCMonth();
  return {
    fromIso: new Date(
      Date.UTC(year, month - (monthCount - 1), 1) - JST_OFFSET_MS,
    ).toISOString(),
    toIso: new Date(Date.UTC(year, month + 1, 1) - JST_OFFSET_MS).toISOString(),
  };
}

export function benefitTermOf(
  period: {
    startMonth: string;
    endMonth: string;
    benefitEmployeeId: string | null;
  },
  contracts: readonly Pick<EmployeeContract, "employeeId" | "startedAt">[],
): BenefitTerm | null {
  const firstHired = [...contracts].sort(
    (left, right) =>
      left.startedAt.localeCompare(right.startedAt) ||
      left.employeeId.localeCompare(right.employeeId),
  )[0];
  const employeeId = period.benefitEmployeeId ?? firstHired?.employeeId ?? null;
  if (employeeId === null) return null;
  return {
    employeeId,
    startMonth: period.startMonth,
    endMonth: period.endMonth,
  };
}

export function benefitBilledFeeYen(input: {
  contracts: readonly BillableContract[];
  invoices?: readonly BillableInvoice[];
  now: Date;
  period: { startMonth: string; endMonth: string };
  benefit: BenefitTerm | null;
}): number {
  const invoices = input.invoices ?? [];
  return input.contracts.reduce(
    (total, contract) =>
      total +
      employeeContractInvoiceMonths(contract, input.now)
        .filter(
          (month) =>
            month >= input.period.startMonth && month <= input.period.endMonth,
        )
        .reduce(
          (sum, month) =>
            sum +
            employeeContractBilledYen({
              contract,
              month,
              benefit: input.benefit,
              invoices,
            }),
          0,
        ),
    0,
  );
}

export function benefitDeficitTotalYen(
  rows: readonly {
    aiCostYen: number;
    serverCostYen: number;
    chargedFeeYen: number;
  }[],
): number {
  return rows.reduce(
    (total, row) =>
      total + row.aiCostYen + row.serverCostYen - row.chargedFeeYen,
    0,
  );
}

export function shouldNotifyBenefitDeficit(totalYen: number): boolean {
  return totalYen >= BENEFIT_DEFICIT_NOTIFY_YEN;
}
