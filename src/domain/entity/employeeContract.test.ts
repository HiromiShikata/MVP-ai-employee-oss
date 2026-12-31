import { describe, expect, it } from "vitest";
import {
  EMPLOYEE_RETRIEVAL_DAYS,
  type EmployeeContract,
  employeeContractAcceptsWork,
  employeeContractEndOfMonth,
  employeeContractInvoiceMonths,
  employeeContractState,
} from "./employeeContract";

const contract = (
  overrides: Partial<EmployeeContract> = {},
): EmployeeContract => ({
  id: "contract-1",
  tenantId: "tenant-a",
  employeeId: "employee-1",
  monthlySalaryYen: 120000,
  startedAt: "2026-10-15T00:00:00.000Z",
  endedAt: null,
  ...overrides,
});

describe("employee contract rules", () => {
  it("ends at 00:00 JST on the first day of the following month", () => {
    expect(
      employeeContractEndOfMonth(new Date("2026-12-30T10:00:00.000Z")),
    ).toBe("2026-12-31T15:00:00.000Z");
    expect(
      employeeContractEndOfMonth(new Date("2026-01-31T23:59:59.000Z")),
    ).toBe("2026-02-28T15:00:00.000Z");
  });

  it("classifies active, ending, retrievable and expired contracts and accepts work only before end", () => {
    const endedAt = "2026-12-31T15:00:00.000Z";
    const ended = contract({ endedAt });
    expect(
      employeeContractState(contract(), new Date("2026-12-31T14:59:59.000Z")),
    ).toBe("active");
    expect(
      employeeContractState(ended, new Date("2026-12-31T14:59:59.000Z")),
    ).toBe("ending");
    expect(
      employeeContractAcceptsWork(ended, new Date("2026-12-31T14:59:59.000Z")),
    ).toBe(true);
    expect(employeeContractState(ended, new Date(endedAt))).toBe("retrievable");
    expect(employeeContractAcceptsWork(ended, new Date(endedAt))).toBe(false);
    expect(
      employeeContractState(ended, new Date("2027-01-30T15:00:00.000Z")),
    ).toBe("expired");
  });

  it("keeps invoice months in JST from the start through now and never beyond the contract", () => {
    expect(
      employeeContractInvoiceMonths(
        contract(),
        new Date("2026-12-01T00:00:00.000Z"),
      ),
    ).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(
      employeeContractInvoiceMonths(
        contract({ endedAt: "2026-11-30T15:00:00.000Z" }),
        new Date("2027-01-10T00:00:00.000Z"),
      ),
    ).toEqual(["2026-10", "2026-11"]);
  });

  it("uses exactly the 30-day retrieval window", () => {
    expect(EMPLOYEE_RETRIEVAL_DAYS).toBe(30);
    const endedAt = "2026-12-31T15:00:00.000Z";
    expect(
      employeeContractState(
        contract({ endedAt }),
        new Date("2027-01-30T14:59:59.999Z"),
      ),
    ).toBe("retrievable");
    expect(
      employeeContractState(
        contract({ endedAt }),
        new Date("2027-01-30T15:00:00.000Z"),
      ),
    ).toBe("expired");
    expect(
      employeeContractState(
        contract({ endedAt }),
        new Date("2027-01-30T15:00:00.001Z"),
      ),
    ).toBe("expired");
  });
});
