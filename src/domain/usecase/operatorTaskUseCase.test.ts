import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import type { Dependencies } from "@/domain/usecase/dependencies";
import { operatorTaskGet } from "@/domain/usecase/operatorTaskUseCase";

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

const taskRow = {
  taskId: "task-1",
  tenantName: "星川工房株式会社",
  employeeName: "AI 花子",
  taskTypeName: "請求書確認",
  taskTitle: "請求書を確認する",
  consulted: true,
  createdAt: "2027-01-02T09:30:00.000Z",
  costYen: 12345,
};

function dependenciesWithTask(task: typeof taskRow | null) {
  return {
    operatorCosts: { findAiUsageTask: vi.fn(async () => task) },
  } as unknown as Dependencies;
}

describe("operatorTaskGet", () => {
  it("refuses a non-SuperAdmin actor", async () => {
    await expect(
      operatorTaskGet(
        dependenciesWithTask(taskRow),
        { ...admin, isSuperAdmin: false },
        "task-1",
      ),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("returns the usual not-found error for an unknown task", async () => {
    await expect(
      operatorTaskGet(dependenciesWithTask(null), admin, "missing"),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it.each([
    {
      description: "an unconsulted task without a task type",
      row: {
        ...taskRow,
        taskTypeName: null,
        taskTitle: "hidden content",
        consulted: false,
      },
      expected: {
        taskId: "task-1",
        tenantName: "星川工房株式会社",
        employeeName: "AI 花子",
        taskTypeName: null,
        title: null,
        createdAt: "2027-01-02T09:30:00.000Z",
        costYen: 12345,
        consulted: false,
      },
    },
    {
      description: "a consulted task with its title",
      row: taskRow,
      expected: {
        taskId: "task-1",
        tenantName: "星川工房株式会社",
        employeeName: "AI 花子",
        taskTypeName: "請求書確認",
        title: "請求書を確認する",
        createdAt: "2027-01-02T09:30:00.000Z",
        costYen: 12345,
        consulted: true,
      },
    },
    {
      description: "a task without a task type or title",
      row: { ...taskRow, taskTypeName: null, taskTitle: null },
      expected: {
        taskId: "task-1",
        tenantName: "星川工房株式会社",
        employeeName: "AI 花子",
        taskTypeName: null,
        title: null,
        createdAt: "2027-01-02T09:30:00.000Z",
        costYen: 12345,
        consulted: true,
      },
    },
  ])("returns facts for $description", async ({ row, expected }) => {
    await expect(
      operatorTaskGet(dependenciesWithTask(row), admin, "task-1"),
    ).resolves.toEqual(expected);
  });
});
