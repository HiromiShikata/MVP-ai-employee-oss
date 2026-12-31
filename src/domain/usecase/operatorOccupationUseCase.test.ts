import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import type { Dependencies } from "@/domain/usecase/dependencies";
import {
  operatorOccupationCreate,
  operatorOccupationList,
  operatorOccupationUpdate,
  operatorTaskTypeCreate,
  operatorTaskTypeUpdate,
} from "@/domain/usecase/operatorOccupationUseCase";

const admin: Actor = {
  id: "operator",
  name: "山田花子",
  email: "operator@example.test",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};
const tenantUser: Actor = {
  ...admin,
  tenantId: "tenant",
  tenantName: "海野制作株式会社",
  isSuperAdmin: false,
  isOwner: true,
};

function memoryDependencies() {
  const occupations = new Map<
    string,
    {
      id: string;
      name: string;
      monthlySalaryYen: number;
      taskTypes: { id: string; name: string; checks: string[] }[];
    }
  >();
  const dependencies = {
    operatorOccupations: {
      list: async () => [...occupations.values()],
      create: async (input: {
        id: string;
        name: string;
        monthlySalaryYen: number;
      }) => occupations.set(input.id, { ...input, taskTypes: [] }),
      update: async (
        id: string,
        input: { name: string; monthlySalaryYen: number },
      ) => {
        const occupation = occupations.get(id);
        if (!occupation) return false;
        Object.assign(occupation, input);
        return true;
      },
      createTaskType: async (input: {
        id: string;
        occupationId: string;
        name: string;
        checks: string[];
      }) => {
        const occupation = occupations.get(input.occupationId);
        if (!occupation) return false;
        occupation.taskTypes.push({
          id: input.id,
          name: input.name,
          checks: input.checks,
        });
        return true;
      },
      updateTaskType: async (
        id: string,
        input: { name: string; checks: string[] },
      ) => {
        for (const occupation of occupations.values()) {
          const taskType = occupation.taskTypes.find((item) => item.id === id);
          if (taskType) {
            Object.assign(taskType, input);
            return true;
          }
        }
        return false;
      },
    },
  } as unknown as Dependencies;
  return { dependencies, occupations };
}

describe("operator occupation use cases", () => {
  it("supports listing and creating occupations and task types", async () => {
    const memory = memoryDependencies();
    const created = await operatorOccupationCreate(memory.dependencies, admin, {
      name: "経理",
      monthlySalaryYen: 300000,
    });
    const taskType = await operatorTaskTypeCreate(
      memory.dependencies,
      admin,
      created.id,
      { name: "請求書確認", checks: ["金額"] },
    );
    expect(
      (await operatorOccupationList(memory.dependencies, admin))[0],
    ).toMatchObject({
      name: "経理",
      monthlySalaryYen: 300000,
      taskTypes: [{ id: taskType.id, checks: ["金額"] }],
    });
    await operatorOccupationUpdate(memory.dependencies, admin, created.id, {
      name: "経理",
      monthlySalaryYen: 350000,
    });
    await operatorTaskTypeUpdate(memory.dependencies, admin, taskType.id, {
      name: "請求書確認",
      checks: ["金額", "日付"],
    });
    expect(memory.occupations.get(created.id)?.monthlySalaryYen).toBe(350000);
  });

  it.each([
    [{ name: "", monthlySalaryYen: 300000 }],
    [{ name: "経理", monthlySalaryYen: 0 }],
    [{ name: "経理", monthlySalaryYen: 1.5 }],
  ])("rejects invalid occupation input", async (input) => {
    await expect(
      operatorOccupationCreate(memoryDependencies().dependencies, admin, input),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects blank checks and unknown ids", async () => {
    const memory = memoryDependencies();
    await expect(
      operatorTaskTypeCreate(memory.dependencies, admin, "missing", {
        name: "請求書確認",
        checks: [" "],
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
    await expect(
      operatorOccupationUpdate(memory.dependencies, admin, "missing", {
        name: "経理",
        monthlySalaryYen: 300000,
      }),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      operatorTaskTypeUpdate(memory.dependencies, admin, "missing", {
        name: "請求書確認",
        checks: ["金額"],
      }),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it("requires SuperAdmin for every operation", async () => {
    const memory = memoryDependencies();
    await expect(
      operatorOccupationList(memory.dependencies, tenantUser),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(
      operatorOccupationCreate(memory.dependencies, tenantUser, {
        name: "経理",
        monthlySalaryYen: 300000,
      }),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });
});
