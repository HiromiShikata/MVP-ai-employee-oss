import { describe, expect, it } from "vitest";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
} from "./taskRunnerTestDoubles";
import { claimNextTask } from "./taskRunnerUseCase";

function setup(aiCostLimitYen: number | null, recordedCostYen: number) {
  const repository = new InMemoryTaskRunnerRepository();
  seedTaskRunnerWorld(repository, {
    tenantId: "tenant-a",
    employeeId: "employee-a",
    taskIds: ["task-a", "task-b"],
  });
  repository.sumRecordedAiCostYen = async () => recordedCostYen;
  repository.listCostLimitHeldTasks = async (
    tenantId: string,
    employeeId: string,
  ) =>
    [...repository.tasks.values()].filter(
      (task) =>
        task.tenantId === tenantId &&
        task.employeeId === employeeId &&
        task.costLimitHeld === true,
    );
  const deps = {
    repository,
    tasks: repository,
    aiCostLimitYen,
    now: () => new Date("2027-01-05T00:00:00.000Z"),
    newId: () => "id-1",
  };
  return { deps, repository };
}

describe("claimNextTask with an AI cost limit", () => {
  it("holds the working task, keeps its steps, and takes no new task at the limit", async () => {
    const { deps, repository } = setup(1000, 1000);
    const task = await repository.findTask("tenant-a", "task-a");
    if (!task) throw new Error("task was not seeded");
    repository.steps.set("step-a", {
      id: "step-a",
      tenantId: "tenant-a",
      taskId: "task-a",
      position: 1,
      kind: "work",
      status: "done",
      instruction: "finished step",
    });
    const stepsBefore = await repository.listSteps("tenant-a", "task-a");
    await repository.saveTask({
      ...task,
      status: "working",
      costLimitHeld: true,
    });

    const next = await claimNextTask(deps as never, {
      tenantId: "tenant-a",
      employeeId: "employee-a",
    });

    expect(next).toBeNull();
    expect(await repository.findTask("tenant-a", "task-a")).toMatchObject({
      costLimitHeld: true,
      status: "working",
    });
    expect(await repository.listSteps("tenant-a", "task-a")).toEqual(
      stepsBefore,
    );
  });

  it.each([
    { limitYen: null, recordedCostYen: 1000, expectedStatus: "working" },
    { limitYen: 2000, recordedCostYen: 1000, expectedStatus: "working" },
  ])(
    "returns claimable work when the limit is absent or raised",
    async (input) => {
      const { deps, repository } = setup(input.limitYen, input.recordedCostYen);
      const task = await repository.findTask("tenant-a", "task-a");
      if (!task) throw new Error("task was not seeded");
      await repository.saveTask({
        ...task,
        costLimitHeld: true,
        status: "held",
      });

      const claimed = await claimNextTask(deps as never, {
        tenantId: "tenant-a",
        employeeId: "employee-a",
      });

      expect(claimed?.task.id).toBe("task-a");
      expect(claimed?.task.status).toBe(input.expectedStatus);
      expect(claimed?.task.costLimitHeld).toBe(false);
    },
  );
});
