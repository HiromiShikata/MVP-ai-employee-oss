import type { EmployeeContractInvoice } from "./employeeContractInvoice";

export type EmployeeContract = {
  id: string;
  tenantId: string;
  employeeId: string;
  monthlySalaryYen: number;
  startedAt: string;
  endedAt: string | null;
};

export const EMPLOYEE_RETRIEVAL_DAYS = 30;

export type EmployeeContractState =
  "active" | "ending" | "retrievable" | "expired";

const JAPAN_OFFSET_MILLISECONDS = 9 * 60 * 60 * 1000;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

function japanMonthIndex(instant: Date): number {
  const shifted = new Date(instant.getTime() + JAPAN_OFFSET_MILLISECONDS);
  return shifted.getUTCFullYear() * 12 + shifted.getUTCMonth();
}

function monthLabel(monthIndex: number): string {
  const month = String((monthIndex % 12) + 1).padStart(2, "0");
  return `${Math.floor(monthIndex / 12)}-${month}`;
}

export function employeeContractMonth(instant: Date): string {
  return monthLabel(japanMonthIndex(instant));
}

export function employeeContractEndOfMonth(now: Date): string {
  const next = japanMonthIndex(now) + 1;
  const japanMidnight = Date.UTC(Math.floor(next / 12), next % 12, 1);
  return new Date(japanMidnight - JAPAN_OFFSET_MILLISECONDS).toISOString();
}

export function employeeContractRetrievableUntil(
  contract: EmployeeContract,
): string | null {
  if (contract.endedAt === null) return null;
  return new Date(
    Date.parse(contract.endedAt) + EMPLOYEE_RETRIEVAL_DAYS * DAY_MILLISECONDS,
  ).toISOString();
}

export function employeeContractState(
  contract: EmployeeContract,
  now: Date,
): EmployeeContractState {
  const retrievableUntil = employeeContractRetrievableUntil(contract);
  if (contract.endedAt === null || retrievableUntil === null) return "active";
  if (now.getTime() < Date.parse(contract.endedAt)) return "ending";
  return now.getTime() < Date.parse(retrievableUntil)
    ? "retrievable"
    : "expired";
}

export function employeeContractAcceptsWork(
  contract: EmployeeContract,
  now: Date,
): boolean {
  const state = employeeContractState(contract, now);
  return state === "active" || state === "ending";
}

export type BenefitTerm = {
  employeeId: string;
  startMonth: string;
  endMonth: string;
};

export function employeeContractBenefitMonth(input: {
  contract: Pick<EmployeeContract, "employeeId">;
  month: string;
  benefit: BenefitTerm | null;
}): boolean {
  const benefit = input.benefit;
  return (
    benefit !== null &&
    benefit.employeeId === input.contract.employeeId &&
    input.month >= benefit.startMonth &&
    input.month <= benefit.endMonth
  );
}

export function employeeContractChargeYen(input: {
  contract: Pick<EmployeeContract, "employeeId" | "monthlySalaryYen">;
  month: string;
  benefit: BenefitTerm | null;
}): number {
  return employeeContractBenefitMonth(input)
    ? Math.floor(input.contract.monthlySalaryYen / 2)
    : input.contract.monthlySalaryYen;
}

export function employeeContractBilledYen(input: {
  contract: Pick<EmployeeContract, "employeeId" | "monthlySalaryYen">;
  month: string;
  benefit: BenefitTerm | null;
  invoices: readonly Pick<
    EmployeeContractInvoice,
    "employeeId" | "month" | "amountYen"
  >[];
}): number {
  if (employeeContractBenefitMonth(input)) {
    return employeeContractChargeYen(input);
  }
  const stored = input.invoices.find(
    (invoice) =>
      invoice.employeeId === input.contract.employeeId &&
      invoice.month === input.month,
  );
  return stored?.amountYen ?? input.contract.monthlySalaryYen;
}

export function employeeContractInvoiceMonths(
  contract: Pick<EmployeeContract, "startedAt" | "endedAt">,
  now: Date,
): string[] {
  const first = japanMonthIndex(new Date(contract.startedAt));
  const lastOfContract =
    contract.endedAt === null
      ? Number.POSITIVE_INFINITY
      : japanMonthIndex(new Date(Date.parse(contract.endedAt) - 1));
  const last = Math.min(japanMonthIndex(now), lastOfContract);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, offset) =>
    monthLabel(first + offset),
  );
}
