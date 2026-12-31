import { describe, expect, it } from "vitest";

import { employeeContractChargeYen } from "./employeeContract";
import {
  BENEFIT_DEFICIT_NOTIFY_YEN,
  BENEFIT_MONTHLY_CAP_YEN,
  BENEFIT_SERVER_COST_YEN_PER_MONTH,
  BENEFIT_TENANT_LIMIT,
  benefitBilledFeeYen,
  benefitDeficitTotalYen,
  benefitEndMonth,
  benefitTermOf,
  elapsedBenefitMonths,
  isTenantBenefitActive,
  shouldNotifyBenefitDeficit,
  tenantAiBudgetStateOf,
} from "./tenantAiBudget";

describe("tenantAiBudgetStateOf", () => {
  it("reports the cap as reached from the usage at the cap onward", () => {
    const cases = [
      { usedYen: 71999, expected: false },
      { usedYen: 72000, expected: true },
      { usedYen: 70000, expected: false },
    ];
    expect(
      cases.map((testCase) => ({
        usedYen: testCase.usedYen,
        capReached: tenantAiBudgetStateOf({
          monthlyCapYen: 72000,
          usedYen: testCase.usedYen,
        }).capReached,
      })),
    ).toEqual(
      cases.map((testCase) => ({
        usedYen: testCase.usedYen,
        capReached: testCase.expected,
      })),
    );
  });
});

describe("benefit billing", () => {
  const target = { employeeId: "target", monthlySalaryYen: 140000 };
  const other = { employeeId: "other", monthlySalaryYen: 280000 };

  it.each([
    {
      name: "target in a benefit month",
      contract: target,
      month: "2027-03",
      expected: 70000,
    },
    {
      name: "target after the benefit months",
      contract: target,
      month: "2027-04",
      expected: 140000,
    },
    {
      name: "other employee in a benefit month",
      contract: other,
      month: "2027-01",
      expected: 280000,
    },
    {
      name: "odd salary rounds the half down",
      contract: { employeeId: "target", monthlySalaryYen: 100001 },
      month: "2027-01",
      expected: 50000,
    },
  ])("charges $name", ({ contract, month, expected }) => {
    expect(
      employeeContractChargeYen({
        contract,
        month,
        benefit: {
          employeeId: "target",
          startMonth: "2027-01",
          endMonth: "2027-03",
        },
      }),
    ).toBe(expected);
  });

  it("charges the full salary when no benefit applies", () => {
    expect(
      employeeContractChargeYen({
        contract: target,
        month: "2027-01",
        benefit: null,
      }),
    ).toBe(140000);
  });

  it.each([
    {
      name: "stored target",
      benefitEmployeeId: "other",
      contracts: [
        { employeeId: "target", startedAt: "2026-11-01T00:00:00.000Z" },
        { employeeId: "other", startedAt: "2026-12-01T00:00:00.000Z" },
      ],
      expected: "other",
    },
    {
      name: "first hired when none is stored",
      benefitEmployeeId: null,
      contracts: [
        { employeeId: "later", startedAt: "2026-12-01T00:00:00.000Z" },
        { employeeId: "first", startedAt: "2026-11-01T00:00:00.000Z" },
      ],
      expected: "first",
    },
    {
      name: "no contract and nothing stored",
      benefitEmployeeId: null,
      contracts: [],
      expected: null,
    },
  ])(
    "resolves the target from $name",
    ({ benefitEmployeeId, contracts, expected }) => {
      expect(
        benefitTermOf(
          { startMonth: "2027-01", endMonth: "2027-03", benefitEmployeeId },
          contracts,
        )?.employeeId ?? null,
      ).toBe(expected);
    },
  );

  it("sums each contract's billed months inside the benefit period only", () => {
    const fee = benefitBilledFeeYen({
      contracts: [
        {
          employeeId: "target",
          monthlySalaryYen: 140000,
          startedAt: "2026-12-20T00:00:00.000Z",
          endedAt: null,
        },
        {
          employeeId: "other",
          monthlySalaryYen: 280000,
          startedAt: "2026-12-20T00:00:00.000Z",
          endedAt: null,
        },
      ],
      now: new Date("2027-02-05T00:00:00.000Z"),
      period: { startMonth: "2027-01", endMonth: "2027-03" },
      benefit: {
        employeeId: "target",
        startMonth: "2027-01",
        endMonth: "2027-03",
      },
    });
    expect(fee).toBe(700000);
  });
});

describe("benefitDeficitTotalYen", () => {
  it("sums AI cost and server cost minus the charged fee over every company and month", () => {
    expect(BENEFIT_SERVER_COST_YEN_PER_MONTH).toBe(9000);
    expect(
      benefitDeficitTotalYen([
        { aiCostYen: 99444, serverCostYen: 9000, chargedFeeYen: 70000 },
        { aiCostYen: 10000, serverCostYen: 18000, chargedFeeYen: 70000 },
      ]),
    ).toBe(-3556);
  });
});

describe("shouldNotifyBenefitDeficit", () => {
  it("notifies the operator from 1,500,000 yen of deficit onward", () => {
    expect(BENEFIT_DEFICIT_NOTIFY_YEN).toBe(1800000);
    const cases = [
      { totalYen: 1799999, expected: false },
      { totalYen: 1800000, expected: true },
    ];
    expect(
      cases.map((testCase) => ({
        totalYen: testCase.totalYen,
        notify: shouldNotifyBenefitDeficit(testCase.totalYen),
      })),
    ).toEqual(
      cases.map((testCase) => ({
        totalYen: testCase.totalYen,
        notify: testCase.expected,
      })),
    );
  });
});

describe("tenant benefit calendar", () => {
  it("defines the capped benefit and inclusive three-month end", () => {
    expect(BENEFIT_MONTHLY_CAP_YEN).toBe(72000);
    expect(BENEFIT_TENANT_LIMIT).toBe(10);
    expect(benefitEndMonth("2027-01")).toBe("2027-03");
    expect(benefitEndMonth("2027-11")).toBe("2028-01");
  });

  it("counts elapsed benefit months in JST and never exceeds three", () => {
    const cases = [
      { now: "2026-12-31T14:59:59.999Z", expected: 0 },
      { now: "2026-12-31T15:00:00.000Z", expected: 1 },
      { now: "2027-01-31T15:00:00.000Z", expected: 2 },
      { now: "2027-03-31T15:00:00.000Z", expected: 3 },
      { now: "2027-04-01T00:00:00.000Z", expected: 3 },
    ];
    expect(
      cases.map(({ now }) => elapsedBenefitMonths("2027-01", new Date(now))),
    ).toEqual(cases.map(({ expected }) => expected));
  });

  it.each([
    {
      benefitProgram: "none" as const,
      startMonth: "2027-01",
      endMonth: "2027-03",
      expected: false,
    },
    {
      benefitProgram: "venueHalfMonthly" as const,
      startMonth: null,
      endMonth: null,
      expected: false,
    },
    {
      benefitProgram: "venueHalfMonthly" as const,
      startMonth: "2027-01",
      endMonth: "2027-03",
      expected: false,
      now: "2026-12-31T14:59:59.999Z",
    },
    {
      benefitProgram: "venueHalfMonthly" as const,
      startMonth: "2027-01",
      endMonth: "2027-03",
      expected: true,
      now: "2026-12-31T15:00:00.000Z",
    },
    {
      benefitProgram: "venueHalfMonthly" as const,
      startMonth: "2027-01",
      endMonth: "2027-03",
      expected: true,
      now: "2027-02-01T00:00:00.000Z",
    },
    {
      benefitProgram: "venueHalfMonthly" as const,
      startMonth: "2027-01",
      endMonth: "2027-03",
      expected: false,
      now: "2027-04-01T00:00:00.000Z",
    },
  ])(
    "reports whether the benefit is active in the JST month",
    ({ now, expected, ...budget }) => {
      expect(
        isTenantBenefitActive(
          budget,
          new Date(now ?? "2027-01-01T00:00:00.000Z"),
        ),
      ).toBe(expected);
    },
  );
});
