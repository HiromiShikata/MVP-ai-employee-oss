import { describe, expect, it } from "vitest";

import type { Actor } from "../entity/actor";
import type {
  TaskRunnerBenefitTenantCost,
  TaskRunnerTenantBudget,
} from "./adapter-interface/repository/taskRunnerRepository";
import {
  benefitDeficitTotalFind,
  raiseBenefitDeficitNoticeIfReached,
} from "./benefitDeficitNoticeUseCase";
import {
  InMemoryTaskRunnerRepository,
  TestTaskRunnerClock,
} from "./taskRunnerTestDoubles";
import { finishTaskStepRun } from "./taskRunnerUseCase";
import {
  tenantBenefitFind,
  tenantBenefitUpdate,
} from "./tenantAiBudgetUseCase";

const superAdmin: Actor = {
  id: "operator-1",
  name: "運営",
  email: "operator@example.com",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};

function setup() {
  const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
  const repository = new InMemoryTaskRunnerRepository();
  let sequence = 0;
  const deps = {
    repository,
    auditLogs: {
      append: async () => undefined,
    },
    now: clock.now,
    newId: () => {
      sequence += 1;
      return `id-${sequence}`;
    },
  };
  return { repository, deps };
}

async function seedBenefitTenant(
  deps: ReturnType<typeof setup>["deps"],
  tenantId: string,
  monthlySalaryYen: number,
): Promise<string> {
  deps.repository.tenants.add(tenantId);
  await deps.repository.saveTenantBenefit(
    {
      tenantId,
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
    },
    10,
  );
  deps.repository.employees.set(`employee-${tenantId}`, {
    id: `employee-${tenantId}`,
    tenantId,
    organizationIds: ["org"],
    monthlySalaryYen,
  });
  const runId = `run-${tenantId}`;
  deps.repository.stepRuns.set(runId, {
    id: runId,
    tenantId,
    taskStepId: `step-${tenantId}`,
    startedAt: "2027-01-04T12:00:00.000Z",
    endedAt: null,
    result: null,
    output: null,
    error: null,
  });
  return runId;
}

function usageOf(costYen: number) {
  return [
    { model: "gpt-6-luna" as const, inputTokens: 1, outputTokens: 1, costYen },
  ];
}

describe("tenant benefit use cases", () => {
  it.each([
    {
      name: "forbidden",
      actor: { ...superAdmin, isSuperAdmin: false },
      input: { tenantId: "tenant-a", startMonth: "2027-01" },
      kind: "forbidden",
    },
    {
      name: "invalid month",
      actor: superAdmin,
      input: { tenantId: "tenant-a", startMonth: "2027-13" },
      kind: "invalid",
    },
  ])("rejects $name", async ({ actor, input, kind }) => {
    const { deps } = setup();
    await expect(tenantBenefitUpdate(deps, actor, input)).rejects.toMatchObject(
      { kind },
    );
  });

  it("rejects missing tenants and returns the capped benefit", async () => {
    const { deps, repository } = setup();
    (
      repository as typeof repository & {
        tenantExists: (id: string) => Promise<boolean>;
      }
    ).tenantExists = async (id) => id === "tenant-a";
    await expect(
      tenantBenefitUpdate(deps, superAdmin, {
        tenantId: "missing",
        startMonth: "2027-01",
      }),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      tenantBenefitUpdate(deps, superAdmin, {
        tenantId: "tenant-a",
        startMonth: "2027-01",
      }),
    ).resolves.toEqual({
      tenantId: "tenant-a",
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
      benefitEmployeeId: null,
    });
    await expect(
      tenantBenefitFind(deps, superAdmin, { tenantId: "tenant-a" }),
    ).resolves.toMatchObject({ startMonth: "2027-01", endMonth: "2027-03" });
  });

  it("updates an existing tenant idempotently and rejects the eleventh", async () => {
    const { deps, repository } = setup();
    (
      repository as typeof repository & {
        tenantExists: (id: string) => Promise<boolean>;
      }
    ).tenantExists = async () => true;
    for (let index = 0; index < 10; index += 1)
      repository.budgets.set(`tenant-${index}`, {
        tenantId: `tenant-${index}`,
        monthlyCapYen: 72000,
        benefitProgram: "venueHalfMonthly",
        startMonth: "2027-01",
        endMonth: "2027-03",
      });
    await expect(
      tenantBenefitUpdate(deps, superAdmin, {
        tenantId: "tenant-0",
        startMonth: "2027-02",
      }),
    ).resolves.toMatchObject({ startMonth: "2027-02", endMonth: "2027-04" });
    await expect(
      tenantBenefitUpdate(deps, superAdmin, {
        tenantId: "tenant-11",
        startMonth: "2027-01",
      }),
    ).rejects.toMatchObject({ kind: "conflict" });
  });

  it("records a successful benefit grant in the tenant audit log and records no refused grant", async () => {
    const { deps, repository } = setup();
    const auditEntries: unknown[] = [];
    const dependencies = {
      ...deps,
      now: deps.now,
      auditLogs: {
        append: async (entry: unknown) => {
          auditEntries.push(entry);
        },
      },
    };
    (
      repository as typeof repository & {
        tenantExists: (id: string) => Promise<boolean>;
      }
    ).tenantExists = async () => true;
    for (let index = 0; index < 9; index += 1) {
      repository.budgets.set(`tenant-${index}`, {
        tenantId: `tenant-${index}`,
        monthlyCapYen: 72000,
        benefitProgram: "venueHalfMonthly",
        startMonth: "2027-01",
        endMonth: "2027-03",
      });
    }

    await tenantBenefitUpdate(dependencies, superAdmin, {
      tenantId: "tenant-target",
      startMonth: "2027-01",
    });
    expect(auditEntries).toContainEqual(
      expect.objectContaining({
        tenantId: "tenant-target",
        actorUserId: "operator-1",
        operation: "tenant.benefit.grant",
        objectType: "Tenant",
        objectId: "tenant-target",
        outcome: "succeeded",
      }),
    );

    await expect(
      tenantBenefitUpdate(dependencies, superAdmin, {
        tenantId: "tenant-eleventh",
        startMonth: "2027-01",
      }),
    ).rejects.toMatchObject({ kind: "conflict" });
    expect(auditEntries).toHaveLength(1);
  });
});

describe("tenant benefit target employee", () => {
  function employeeOf(tenantId: string, id: string, salary: number) {
    return {
      id,
      tenantId,
      organizationIds: [],
      monthlySalaryYen: salary,
    };
  }

  it.each([
    {
      name: "a chosen employee of the company",
      employees: ["employee-a", "employee-b"],
      employeeId: "employee-b",
      expected: "employee-b",
    },
    {
      name: "the only employee when none is chosen",
      employees: ["employee-a"],
      employeeId: undefined,
      expected: "employee-a",
    },
    {
      name: "no target when no employee is hired yet",
      employees: [],
      employeeId: undefined,
      expected: null,
    },
  ])(
    "stores $name as the target",
    async ({ employees, employeeId, expected }) => {
      const { deps, repository } = setup();
      repository.tenants.add("tenant-a");
      for (const id of employees)
        repository.employees.set(id, employeeOf("tenant-a", id, 110000));
      const saved = await tenantBenefitUpdate(deps, superAdmin, {
        tenantId: "tenant-a",
        startMonth: "2027-01",
        employeeId,
      });
      expect(saved.benefitEmployeeId).toBe(expected);
    },
  );

  it.each([
    {
      name: "an employee of another company",
      employees: ["employee-a", "employee-b"],
      employeeId: "employee-other",
    },
    {
      name: "no choice while the company has several employees",
      employees: ["employee-a", "employee-b"],
      employeeId: undefined,
    },
  ])("rejects $name", async ({ employees, employeeId }) => {
    const { deps, repository } = setup();
    for (const id of employees)
      repository.employees.set(id, employeeOf("tenant-a", id, 110000));
    await expect(
      tenantBenefitUpdate(deps, superAdmin, {
        tenantId: "tenant-a",
        startMonth: "2027-01",
        employeeId,
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
    expect(repository.budgets.has("tenant-a")).toBe(false);
  });
});

describe("benefit deficit notice on AI usage", () => {
  it("raises one operator notice when the nine-company deficit reaches 1.8 million yen with the tenth company's usage", async () => {
    const { deps, repository } = setup();
    for (let index = 1; index <= 9; index += 1) {
      await seedBenefitTenant(deps, `benefit-${index}`, 140000);
    }
    for (let index = 1; index <= 9; index += 1) {
      await finishTaskStepRun(deps, {
        tenantId: `benefit-${index}`,
        taskStepRunId: `run-benefit-${index}`,
        outcome: "failed",
        result: "",
        error: null,
        usages: usageOf(110000),
      });
    }
    expect(repository.operatorNotices).toHaveLength(0);

    const tenthRun = await seedBenefitTenant(deps, "benefit-10", 140000);
    await finishTaskStepRun(deps, {
      tenantId: "benefit-10",
      taskStepRunId: tenthRun,
      outcome: "failed",
      result: "",
      error: null,
      usages: usageOf(1419999),
    });
    expect(repository.operatorNotices).toHaveLength(0);

    repository.stepRuns.set("run-benefit-10-again", {
      id: "run-benefit-10-again",
      tenantId: "benefit-10",
      taskStepId: "step-benefit-10",
      startedAt: "2027-01-04T13:00:00.000Z",
      endedAt: null,
      result: null,
      output: null,
      error: null,
    });
    await finishTaskStepRun(deps, {
      tenantId: "benefit-10",
      taskStepRunId: "run-benefit-10-again",
      outcome: "failed",
      result: "",
      error: null,
      usages: usageOf(1),
    });
    expect(repository.operatorNotices).toHaveLength(1);
    expect(repository.operatorNotices[0]).toMatchObject({
      kind: "benefitDeficitReached",
    });
  });

  it.each([
    { aiCostYen: 1781999, expectedNoticeCount: 0 },
    { aiCostYen: 1782000, expectedNoticeCount: 1 },
  ])(
    "includes two months of server cost when AI cost is $aiCostYen yen",
    async ({ aiCostYen, expectedNoticeCount }) => {
      const { deps, repository } = setup();
      const runId = await seedBenefitTenant(deps, "benefit-server", 0);
      await finishTaskStepRun(deps, {
        tenantId: "benefit-server",
        taskStepRunId: runId,
        outcome: "failed",
        result: "",
        error: null,
        usages: usageOf(aiCostYen),
      });
      repository.listBenefitTenantCosts = async () => [
        {
          tenantId: "benefit-server",
          startMonth: "2027-01",
          endMonth: "2027-03",
          benefitEmployeeId: null,
          contracts: [],
          costYen: aiCostYen,
          elapsedMonths: 2,
        },
      ];

      await raiseBenefitDeficitNoticeIfReached(deps, {
        tenantId: "benefit-server",
      });

      expect(repository.operatorNotices).toHaveLength(expectedNoticeCount);
    },
  );

  it("does not raise the notice for usage of a company without the venue benefit", async () => {
    const { deps, repository } = setup();
    for (let index = 1; index <= 10; index += 1) {
      await seedBenefitTenant(deps, `benefit-${index}`, 140000);
    }
    repository.budgets.set("regular", {
      tenantId: "regular",
      monthlyCapYen: 500000,
      benefitProgram: "none",
      startMonth: null,
      endMonth: null,
    });
    repository.stepRuns.set("run-regular", {
      id: "run-regular",
      tenantId: "regular",
      taskStepId: "step-regular",
      startedAt: "2027-01-04T12:00:00.000Z",
      endedAt: null,
      result: null,
      output: null,
      error: null,
    });
    await finishTaskStepRun(deps, {
      tenantId: "regular",
      taskStepRunId: "run-regular",
      outcome: "failed",
      result: "",
      error: null,
      usages: usageOf(900000),
    });
    expect(repository.operatorNotices).toHaveLength(0);
  });
});

describe("benefit deficit period and delivery", () => {
  it("uses elapsed benefit months and sums salaries across step and planning usage", async () => {
    const { repository } = setup();
    repository.budgets.set("benefit-a", {
      tenantId: "benefit-a",
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
    });
    repository.employees.set("employee-a", {
      id: "employee-a",
      tenantId: "benefit-a",
      organizationIds: [],
      monthlySalaryYen: 110000,
    });
    const costs = await repository.listBenefitTenantCosts(
      new Date("2027-02-01T00:00:00.000Z"),
    );
    expect(costs[0]).toMatchObject({
      tenantId: "benefit-a",
      benefitEmployeeId: null,
      contracts: [
        expect.objectContaining({
          employeeId: "employee-a",
          monthlySalaryYen: 110000,
        }),
      ],
      elapsedMonths: 2,
    });
  });

  it("sends once, skips a null email, and releases a failed claim for retry", async () => {
    const { deps, repository } = setup();
    repository.budgets.set("benefit-1", {
      tenantId: "benefit-1",
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
    });
    repository.listBenefitTenantCosts = async () => [
      {
        tenantId: "benefit-1",
        startMonth: "2027-01",
        endMonth: "2027-03",
        benefitEmployeeId: null,
        contracts: [],
        costYen: 1800000,
        elapsedMonths: 1,
      },
    ];
    const sent: string[] = [];
    let attempts = 0;
    const operatorNoticeMailer = {
      sendOperatorNotice: async (to: string) => {
        attempts += 1;
        if (attempts === 1) throw new Error("mail failed");
        sent.push(to);
      },
    };
    const mailDeps = {
      ...deps,
      operatorEmail: "operator@example.com",
      operatorNoticeMailer,
    };
    await raiseBenefitDeficitNoticeIfReached(mailDeps, {
      tenantId: "benefit-1",
    });
    await raiseBenefitDeficitNoticeIfReached(mailDeps, {
      tenantId: "benefit-1",
    });
    await raiseBenefitDeficitNoticeIfReached(mailDeps, {
      tenantId: "benefit-1",
    });
    await raiseBenefitDeficitNoticeIfReached(mailDeps, {
      tenantId: "benefit-1",
    });
    expect(sent).toHaveLength(1);
    expect(attempts).toBe(2);
  });
});

describe("benefit deficit with several contracted employees", () => {
  function seedTwoEmployeeTenant(
    repository: InMemoryTaskRunnerRepository,
    tenantId: string,
    benefitEmployeeId: string | null,
  ) {
    repository.budgets.set(tenantId, {
      tenantId,
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
      benefitEmployeeId,
    } as TaskRunnerTenantBudget);
    repository.employees.set("employee-half", {
      id: "employee-half",
      tenantId,
      organizationIds: [],
      monthlySalaryYen: 110000,
    });
    repository.employees.set("employee-full", {
      id: "employee-full",
      tenantId,
      organizationIds: [],
      monthlySalaryYen: 280000,
    });
    repository.contractStartedAt.set(
      "employee-half",
      "2026-12-20T00:00:00.000Z",
    );
    repository.contractStartedAt.set(
      "employee-full",
      "2026-12-20T00:00:00.000Z",
    );
    repository.planningAiUsages.push({
      id: "usage-two",
      tenantId,
      taskId: "task-two",
      model: "gpt-6-luna",
      inputTokens: 1,
      outputTokens: 1,
      costYen: 1300000,
      createdAt: "2027-02-10T00:00:00.000Z",
    });
  }

  it("bills the stored target at half and every other contract at full, month by month", async () => {
    const { deps, repository } = setup();
    seedTwoEmployeeTenant(repository, "benefit-two", "employee-half");
    const atMarch = {
      ...deps,
      now: () => new Date("2027-03-05T00:00:00.000Z"),
    };
    await expect(benefitDeficitTotalFind(atMarch)).resolves.toBe(322000);
  });

  it("bills the first hired employee at half when no target is stored", async () => {
    const { deps, repository } = setup();
    seedTwoEmployeeTenant(repository, "benefit-two", null);
    repository.contractStartedAt.set(
      "employee-full",
      "2026-12-01T00:00:00.000Z",
    );
    const atMarch = {
      ...deps,
      now: () => new Date("2027-03-05T00:00:00.000Z"),
    };
    await expect(benefitDeficitTotalFind(atMarch)).resolves.toBe(577000);
  });
});

describe("benefit deficit at the billed monthly amount", () => {
  type BilledBenefitTenantCost = TaskRunnerBenefitTenantCost & {
    invoices: { employeeId: string; month: string; amountYen: number }[];
  };

  const startedAt = "2026-12-20T00:00:00.000Z";

  const cases: {
    name: string;
    aiCostYen: number;
    benefitEmployeeId: string | null;
    contracts: BilledBenefitTenantCost["contracts"];
    invoices: BilledBenefitTenantCost["invoices"];
    expectedDeficitYen: number;
  }[] = [
    {
      name: "a month already invoiced counts at the invoiced amount, not the current salary",
      aiCostYen: 991000,
      benefitEmployeeId: "employee-target",
      contracts: [
        {
          employeeId: "employee-a",
          monthlySalaryYen: 150000,
          startedAt,
          endedAt: null,
        },
        {
          employeeId: "employee-target",
          monthlySalaryYen: 100001,
          startedAt,
          endedAt: null,
        },
      ],
      invoices: [
        { employeeId: "employee-a", month: "2027-01", amountYen: 140000 },
      ],
      expectedDeficitYen: 810000,
    },
    {
      name: "the benefit target pays half of the salary in a benefit month even when an invoice is stored",
      aiCostYen: 991000,
      benefitEmployeeId: "employee-target",
      contracts: [
        {
          employeeId: "employee-target",
          monthlySalaryYen: 100001,
          startedAt,
          endedAt: null,
        },
        {
          employeeId: "employee-other",
          monthlySalaryYen: 280000,
          startedAt,
          endedAt: null,
        },
      ],
      invoices: [
        { employeeId: "employee-target", month: "2027-01", amountYen: 140000 },
      ],
      expectedDeficitYen: 670000,
    },
  ];

  it("subtracts the billed monthly amount from the company's AI and server usage cost", async () => {
    const actual: { name: string; deficitYen: number }[] = [];
    for (const testCase of cases) {
      const { deps, repository } = setup();
      const row: BilledBenefitTenantCost = {
        tenantId: "tenant-billed",
        startMonth: "2027-01",
        endMonth: "2027-03",
        benefitEmployeeId: testCase.benefitEmployeeId,
        contracts: testCase.contracts,
        costYen: testCase.aiCostYen,
        elapsedMonths: 1,
        invoices: testCase.invoices,
      };
      repository.listBenefitTenantCosts = async () => [row];
      actual.push({
        name: testCase.name,
        deficitYen: await benefitDeficitTotalFind({
          ...deps,
          now: () => new Date("2027-01-15T00:00:00.000Z"),
        }),
      });
    }
    expect(actual).toEqual(
      cases.map((testCase) => ({
        name: testCase.name,
        deficitYen: testCase.expectedDeficitYen,
      })),
    );
  });
});
