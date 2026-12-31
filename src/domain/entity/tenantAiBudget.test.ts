import { describe, expect, it } from "vitest";

import {
  BENEFIT_DEFICIT_NOTIFY_YEN,
  BENEFIT_MONTHLY_CAP_YEN,
  BENEFIT_SERVER_COST_YEN_PER_MONTH,
  BENEFIT_TENANT_LIMIT,
  benefitChargedFeeYen,
  benefitDeficitTotalYen,
  benefitEndMonth,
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

describe("benefitChargedFeeYen", () => {
  it("charges half the monthly salary for the first three months and the full amount after", () => {
    const cases = [
      { monthIndex: 1, expected: 70000 },
      { monthIndex: 2, expected: 70000 },
      { monthIndex: 3, expected: 70000 },
      { monthIndex: 4, expected: 140000 },
    ];
    expect(
      cases.map((testCase) => ({
        monthIndex: testCase.monthIndex,
        fee: benefitChargedFeeYen({
          monthlySalaryYen: 140000,
          monthIndex: testCase.monthIndex,
        }),
      })),
    ).toEqual(
      cases.map((testCase) => ({
        monthIndex: testCase.monthIndex,
        fee: testCase.expected,
      })),
    );
  });
});

describe("benefitDeficitTotalYen", () => {
  it("sums AI cost and server cost minus the charged fee over every company and month", () => {
    expect(BENEFIT_SERVER_COST_YEN_PER_MONTH).toBe(9000);
    expect(
      benefitDeficitTotalYen([
        { aiCostYen: 99444, serverCostYen: 9000, chargedFeeYen: 60000 },
        { aiCostYen: 10000, serverCostYen: 18000, chargedFeeYen: 60000 },
      ]),
    ).toBe(16444);
  });
});

describe("shouldNotifyBenefitDeficit", () => {
  it("notifies the operator from 1,800,000 yen of deficit onward", () => {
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
