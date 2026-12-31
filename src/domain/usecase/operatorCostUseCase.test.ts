import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import {
  benefitDeficitTotalFind,
  raiseBenefitDeficitNoticeIfReached,
} from "@/domain/usecase/benefitDeficitNoticeUseCase";
import type { Dependencies } from "@/domain/usecase/dependencies";
import {
  operatorCostReport,
  operatorEmployeeMonthlySalaryUpdate,
} from "@/domain/usecase/operatorCostUseCase";

const admin: Actor = {
  id: "operator",
  name: "高橋健一",
  email: "operator@example.test",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};
function memoryDependencies() {
  const taskRunnerRepository = {
    findTenantBudget: async (tenantId: string) =>
      tenantId === "tenant"
        ? {
            tenantId,
            monthlyCapYen: 72000,
            benefitProgram: "venueHalfMonthly" as const,
            startMonth: "2026-12",
            endMonth: "2027-02",
          }
        : null,
    listBenefitTenantCosts: async () => [
      {
        tenantId: "tenant",
        startMonth: "2026-12",
        endMonth: "2027-02",
        benefitEmployeeId: null,
        contracts: [
          {
            employeeId: "employee",
            monthlySalaryYen: 110000,
            startedAt: "2026-12-01T00:00:00.000Z",
            endedAt: null,
          },
        ],
        costYen: 1846000,
        elapsedMonths: 1,
      },
    ],
    findOperatorNotice: async () => ({
      id: "notice-1",
      kind: "benefitDeficitReached" as const,
      body: "特典の赤字の合計が基準に達しました",
      createdAt: "2026-12-30T02:00:00.000Z",
    }),
  };
  const taskRunner = {
    repository: taskRunnerRepository,
    tasks: {
      openQueue: async () => undefined,
      saveSchedules: async () => undefined,
      taskTypeStandardMinutes: async () => 60,
    },
    tenantBenefits: taskRunnerRepository,
    auditLogs: { append: async () => undefined },
    now: () => new Date("2026-12-30T02:00:00.000Z"),
    newId: () => "notice-2",
    operatorNoticeMailer: { sendOperatorNotice: async () => undefined },
    operatorEmail: null,
  };
  const dependencies = {
    now: () => new Date("2026-12-30T02:00:00.000Z"),
    operatorCosts: {
      listActiveContracts: async () => [
        {
          employeeId: "employee",
          employeeName: "高橋健一",
          tenantId: "tenant",
          tenantName: "星川工房株式会社",
          occupationName: "経理",
          monthlySalaryYen: 110000,
        },
      ],
      listAiUsages: async () => [
        {
          employeeId: "employee",
          tenantId: "tenant",
          taskId: "task-1",
          taskTypeName: "請求書確認",
          taskTitle: "請求書を確認",
          consulted: true,
          costYen: 80000,
        },
        {
          employeeId: "employee",
          tenantId: "tenant",
          taskId: "task-2",
          taskTypeName: "資料整理",
          taskTitle: "見せてはいけない仕事",
          consulted: false,
          costYen: 10000,
        },
      ],
      updateActiveContractSalary: async () => true,
    },
    taskRunner,
    tenants: {
      findById: async (id: string) =>
        id === "tenant"
          ? {
              id,
              name: "星川工房株式会社",
              status: "active",
              createdAt: "2026-12-01T00:00:00.000Z",
            }
          : null,
    },
  } as unknown as Dependencies;
  return { dependencies };
}

describe("operator cost use cases", () => {
  it("reports the runner deficit including server cost with the same notice value", async () => {
    const memory = memoryDependencies();
    const taskRunner = memory.dependencies.taskRunner;
    if (!taskRunner) throw new Error("taskRunner is required");
    const runnerDeficit = await benefitDeficitTotalFind(taskRunner);
    const runnerNotice = await raiseBenefitDeficitNoticeIfReached(taskRunner, {
      tenantId: "tenant",
    });
    const report = await operatorCostReport(memory.dependencies, admin);
    expect(report).toMatchObject({
      month: "2026-12",
      benefitDeficitTotalYen: 1800000,
      notices: [
        {
          kind: "benefitDeficitReached",
          body: "特典の赤字の合計が基準に達しました",
        },
      ],
      employees: [
        {
          costYen: 90000,
          monthlySalaryYen: 110000,
          ratio: 90000 / 110000,
          overThreshold: true,
          causeTasks: [
            { taskId: "task-1", title: "請求書を確認", costYen: 80000 },
            { taskId: "task-2", title: null, costYen: 10000 },
          ],
        },
      ],
      tenants: [{ tenantId: "tenant", costYen: 90000, monthlyCapYen: 72000 }],
    });
    expect(report.benefitDeficitTotalYen).toBe(runnerDeficit);
    expect(runnerDeficit).toBe(1846000 + 9000 - 55000);
    expect(report.notices).toEqual(runnerNotice ? [runnerNotice] : []);
    expect(JSON.stringify(report)).not.toContain("見せてはいけない仕事");
  });

  it("does not assign a monthly cap to a tenant without the benefit", async () => {
    const memory = memoryDependencies();
    memory.dependencies.operatorCosts.listActiveContracts = async () => [
      {
        employeeId: "employee",
        employeeName: "高橋健一",
        tenantId: "tenant",
        tenantName: "星川工房株式会社",
        occupationName: "経理",
        monthlySalaryYen: 110000,
      },
      {
        employeeId: "employee-regular",
        employeeName: "高橋健一",
        tenantId: "regular-tenant",
        tenantName: "通常会社",
        occupationName: "経理",
        monthlySalaryYen: 110000,
      },
    ];
    memory.dependencies.operatorCosts.listAiUsages = async () => [
      {
        employeeId: "employee-regular",
        tenantId: "regular-tenant",
        taskId: "task-regular",
        taskTypeName: "資料整理",
        taskTitle: "資料整理",
        consulted: true,
        costYen: 1000,
      },
    ];

    const report = await operatorCostReport(memory.dependencies, admin);

    expect(report.tenants).toEqual([
      expect.objectContaining({
        tenantId: "tenant",
        monthlyCapYen: 72000,
      }),
      expect.objectContaining({
        tenantId: "regular-tenant",
        monthlyCapYen: null,
      }),
    ]);
  });

  it("updates the active contract salary only for SuperAdmin", async () => {
    const updateActiveContractSalary = vi.fn(async () => true);
    const memory = memoryDependencies();
    memory.dependencies.operatorCosts.updateActiveContractSalary =
      updateActiveContractSalary;

    await expect(
      operatorEmployeeMonthlySalaryUpdate(
        memory.dependencies,
        admin,
        "employee",
        140000,
      ),
    ).resolves.toBeUndefined();
    expect(updateActiveContractSalary).toHaveBeenCalledWith(
      "employee",
      140000,
      "2026-12-30T02:00:00.000Z",
    );

    await expect(
      operatorEmployeeMonthlySalaryUpdate(
        memory.dependencies,
        admin,
        "employee",
        0,
      ),
    ).rejects.toMatchObject({ kind: "invalid" });
    await expect(
      operatorEmployeeMonthlySalaryUpdate(
        memory.dependencies,
        admin,
        "employee",
        140000.5,
      ),
    ).rejects.toMatchObject({ kind: "invalid" });
    await expect(
      operatorEmployeeMonthlySalaryUpdate(
        memory.dependencies,
        { ...admin, isSuperAdmin: false },
        "employee",
        140000,
      ),
    ).rejects.toMatchObject({ kind: "forbidden" });

    memory.dependencies.operatorCosts.updateActiveContractSalary = vi.fn(
      async () => false,
    );
    await expect(
      operatorEmployeeMonthlySalaryUpdate(
        memory.dependencies,
        admin,
        "employee",
        140000,
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it("reports and updates the operator-selected AI model", async () => {
    const memory = memoryDependencies();
    const updateEmployeeAiModel = vi.fn(async () => true);
    memory.dependencies.operatorCosts.updateEmployeeAiModel =
      updateEmployeeAiModel;
    memory.dependencies.operatorCosts.listActiveContracts = async () => [
      {
        employeeId: "employee",
        employeeName: "高橋健一",
        tenantId: "tenant",
        tenantName: "星川工房株式会社",
        occupationName: "経理",
        monthlySalaryYen: 110000,
        aiModel: "gpt-6.1-terra",
      },
    ];

    const report = await operatorCostReport(memory.dependencies, admin);
    expect(report.employees[0]?.aiModel).toBe("gpt-6.1-terra");

    const { operatorEmployeeAiModelUpdate } = await import(
      "@/domain/usecase/operatorCostUseCase"
    );
    await expect(
      operatorEmployeeAiModelUpdate(
        memory.dependencies,
        admin,
        "employee",
        "claude-sonnet-5.6",
      ),
    ).resolves.toBeUndefined();
    expect(updateEmployeeAiModel).toHaveBeenCalledWith(
      "employee",
      "claude-sonnet-5.6",
    );
    await expect(
      operatorEmployeeAiModelUpdate(
        memory.dependencies,
        { ...admin, isSuperAdmin: false },
        "employee",
        "gpt-6-luna",
      ),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(
      operatorEmployeeAiModelUpdate(
        memory.dependencies,
        admin,
        "employee",
        "invalid",
      ),
    ).rejects.toMatchObject({ kind: "invalid" });
    updateEmployeeAiModel.mockResolvedValueOnce(false);
    await expect(
      operatorEmployeeAiModelUpdate(
        memory.dependencies,
        admin,
        "unknown",
        null,
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
  });
});
