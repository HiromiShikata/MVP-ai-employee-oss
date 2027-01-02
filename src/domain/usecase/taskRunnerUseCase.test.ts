import { describe, expect, it } from "vitest";

import { DomainError } from "../entity/domainError";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "./taskRunnerTestDoubles";
import {
  claimNextTask,
  deliverTaskResult,
  finishTaskStepRun,
  planTaskRevisionSteps,
  planTaskSteps,
  raiseOperatorConsultation,
  recordTaskResult,
  recordTaskResultReview,
  reopenTaskSteps,
  startTaskStepRun,
  taskStepFailureCount,
} from "./taskRunnerUseCase";

const tenantId = "tenant-a";
const otherTenantId = "tenant-b";
const employeeId = "employee-1";

function setup() {
  const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
  const repository = new InMemoryTaskRunnerRepository();
  seedTaskRunnerWorld(repository, {
    tenantId,
    employeeId,
    taskIds: ["task-1", "task-2"],
  });
  let sequence = 0;
  const deps = {
    repository,
    tasks: repository,
    now: clock.now,
    newId: () => {
      sequence += 1;
      return `id-${sequence}`;
    },
  };
  return { clock, repository, deps };
}

describe("claimNextTask", () => {
  it("does not start a waiting task that another runner claimed after this runner listed it", async () => {
    const { deps, repository } = setup();
    const listWaiting = repository.listWaitingTasks.bind(repository);
    let raced = false;
    repository.listWaitingTasks = async (tenant, employee) => {
      const listed = await listWaiting(tenant, employee);
      if (!raced) {
        raced = true;
        const first = await repository.findTask(tenantId, "task-1");
        await repository.claimWaitingTask({
          ...(first as NonNullable<typeof first>),
          status: "working",
          startedAt: "2027-01-05T00:00:00.000Z",
        });
      }
      return listed;
    };
    const claimed = await claimNextTask(deps, { tenantId, employeeId });
    expect(claimed).toBeNull();
    expect((await repository.findTask(tenantId, "task-1"))?.status).toBe(
      "working",
    );
    expect((await repository.findTask(tenantId, "task-2"))?.status).toBe(
      "waiting",
    );
  });

  it("takes the waiting task with the lowest position and marks it working", async () => {
    const { deps } = setup();
    const claimed = await claimNextTask(deps, { tenantId, employeeId });
    expect(claimed?.task.id).toBe("task-1");
    expect(claimed?.task.status).toBe("working");
    expect(claimed?.task.startedAt).toBe("2027-01-05T00:00:00.000Z");
  });

  it("returns the working task again instead of taking a second one", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    const again = await claimNextTask(deps, { tenantId, employeeId });
    expect(again?.task.id).toBe("task-1");
  });

  it("takes the next waiting task after the working task is delivered", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 10,
      steps: [{ kind: "work", instruction: "do it" }],
    });
    const stepId = (await deps.repository.listSteps(tenantId, "task-1"))[0]
      ?.id as string;
    const run = await startTaskStepRun(deps, { tenantId, taskStepId: stepId });
    await finishTaskStepRun(deps, {
      tenantId,
      taskStepRunId: run.id,
      outcome: "passed",
      result: "ok",
      error: null,
      usages: [],
    });
    const result = await recordTaskResult(deps, {
      tenantId,
      taskId: "task-1",
      body: "ok",
      sources: [],
    });
    await recordTaskResultReview(deps, {
      tenantId,
      taskResultId: result.id,
      reviewer: "check-command",
      passed: true,
      findings: [],
    });
    await deliverTaskResult(deps, {
      tenantId,
      taskResultId: result.id,
      requiredReviewers: ["check-command"],
    });
    const next = await claimNextTask(deps, { tenantId, employeeId });
    expect(next?.task.id).toBe("task-2");
  });

  it("does not hand over a task of another tenant or another employee", async () => {
    const { deps } = setup();
    await expect(
      claimNextTask(deps, { tenantId: otherTenantId, employeeId }),
    ).rejects.toThrow(DomainError);
    await expect(
      claimNextTask(deps, { tenantId, employeeId: "employee-unknown" }),
    ).rejects.toThrow(DomainError);
  });
});

describe("planTaskSteps", () => {
  it("refuses an empty plan and an estimate that is not a positive number", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await expect(
      planTaskSteps(deps, {
        tenantId,
        taskId: "task-1",
        estimatedMinutes: 10,
        steps: [],
      }),
    ).rejects.toThrow(DomainError);
    await expect(
      planTaskSteps(deps, {
        tenantId,
        taskId: "task-1",
        estimatedMinutes: 0,
        steps: [{ kind: "work", instruction: "x" }],
      }),
    ).rejects.toThrow(DomainError);
  });

  it("sets the expected finish time from the estimate", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [{ kind: "work", instruction: "x" }],
    });
    const task = await deps.repository.findTask(tenantId, "task-1");
    expect(task?.estimatedMinutes).toBe(30);
    expect(task?.estimatedFinishAt).toBe("2027-01-05T00:30:00.000Z");
  });

  it("overwrites a previously written finish time with the new plan estimate", async () => {
    const { deps, repository } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    const task = await repository.findTask(tenantId, "task-1");
    if (!task) throw new Error("task-1 was not seeded");
    repository.tasks.set(task.id, {
      ...task,
      estimatedFinishAt: "2027-01-06T00:00:00.000Z",
    });
    await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [{ kind: "work", instruction: "x" }],
    });
    expect(
      (await repository.findTask(tenantId, "task-1"))?.estimatedFinishAt,
    ).toBe("2027-01-05T00:30:00.000Z");
  });
});

describe("planTaskRevisionSteps", () => {
  it.each([
    {
      case: "an empty plan",
      estimatedMinutes: 10,
      steps: [],
    },
    {
      case: "an estimate of zero minutes",
      estimatedMinutes: 0,
      steps: [{ kind: "work" as const, instruction: "x" }],
    },
    {
      case: "a fractional estimate",
      estimatedMinutes: 1.5,
      steps: [{ kind: "work" as const, instruction: "x" }],
    },
  ])(
    "refuses $case as an invalid revision plan",
    async ({ estimatedMinutes, steps }) => {
      const { deps } = setup();
      await claimNextTask(deps, { tenantId, employeeId });
      await expect(
        planTaskRevisionSteps(deps, {
          tenantId,
          taskId: "task-1",
          estimatedMinutes,
          steps,
          revisionRequestIds: [],
        }),
      ).rejects.toThrow(DomainError);
      expect((await deps.repository.listSteps(tenantId, "task-1")).length).toBe(
        0,
      );
    },
  );
});

describe("step runs", () => {
  it("leaves an interrupted step not done, and counts only failed runs", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 10,
      steps: [{ kind: "work", instruction: "x" }],
    });
    const stepId = (await deps.repository.listSteps(tenantId, "task-1"))[0]
      ?.id as string;
    await startTaskStepRun(deps, { tenantId, taskStepId: stepId });
    expect(
      (await deps.repository.listSteps(tenantId, "task-1"))[0]?.status,
    ).toBe("waiting");
    const failing = await startTaskStepRun(deps, {
      tenantId,
      taskStepId: stepId,
    });
    await finishTaskStepRun(deps, {
      tenantId,
      taskStepRunId: failing.id,
      outcome: "failed",
      result: "",
      error: "boom",
      usages: [],
    });
    expect(
      await taskStepFailureCount(deps, { tenantId, taskStepId: stepId }),
    ).toBe(1);
  });

  it("records the AI usage of a finished run with its model and cost", async () => {
    const { deps, repository } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 10,
      steps: [{ kind: "work", instruction: "x" }],
    });
    const stepId = (await repository.listSteps(tenantId, "task-1"))[0]
      ?.id as string;
    const run = await startTaskStepRun(deps, { tenantId, taskStepId: stepId });
    await finishTaskStepRun(deps, {
      tenantId,
      taskStepRunId: run.id,
      outcome: "passed",
      result: "text",
      error: null,
      usages: [
        {
          model: "gpt-6-luna",
          inputTokens: 100,
          outputTokens: 50,
          costYen: 3,
        },
      ],
    });
    const costs = await repository.listAiUsageCosts(
      tenantId,
      "2027-01-01T00:00:00.000Z",
      "2027-02-01T00:00:00.000Z",
    );
    expect(costs).toEqual([
      {
        model: "gpt-6-luna",
        costYen: 3,
        startedAt: "2027-01-05T00:00:00.000Z",
      },
    ]);
  });

  it("reopens a done step so the work is done again from its beginning", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 10,
      steps: [{ kind: "work", instruction: "x" }],
    });
    const stepId = (await deps.repository.listSteps(tenantId, "task-1"))[0]
      ?.id as string;
    const run = await startTaskStepRun(deps, { tenantId, taskStepId: stepId });
    await finishTaskStepRun(deps, {
      tenantId,
      taskStepRunId: run.id,
      outcome: "passed",
      result: "text",
      error: null,
      usages: [],
    });
    await reopenTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      taskStepIds: [stepId],
    });
    expect(
      (await deps.repository.listSteps(tenantId, "task-1"))[0]?.status,
    ).toBe("waiting");
  });
});

describe("deliverTaskResult", () => {
  it("refuses delivery while a required reviewer has not passed or has failed", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    const result = await recordTaskResult(deps, {
      tenantId,
      taskId: "task-1",
      body: "answer",
      sources: ["doc-1"],
    });
    await recordTaskResultReview(deps, {
      tenantId,
      taskResultId: result.id,
      reviewer: "check-command",
      passed: false,
      findings: [{ body: "test failed", line: null }],
    });
    await expect(
      deliverTaskResult(deps, {
        tenantId,
        taskResultId: result.id,
        requiredReviewers: ["check-command", "ai-review"],
      }),
    ).rejects.toThrow(DomainError);
    expect(
      (await deps.repository.findResult(tenantId, result.id))?.status,
    ).toBe("failed");
  });

  it("refuses a failed review without any finding", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    const result = await recordTaskResult(deps, {
      tenantId,
      taskId: "task-1",
      body: "answer",
      sources: [],
    });
    await expect(
      recordTaskResultReview(deps, {
        tenantId,
        taskResultId: result.id,
        reviewer: "ai-review",
        passed: false,
        findings: [],
      }),
    ).rejects.toThrow(DomainError);
  });

  it("delivers a result whose required reviewers all passed, and frees the employee", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    const result = await recordTaskResult(deps, {
      tenantId,
      taskId: "task-1",
      body: "answer",
      sources: ["doc-1"],
    });
    expect(result.version).toBe(1);
    await recordTaskResultReview(deps, {
      tenantId,
      taskResultId: result.id,
      reviewer: "check-command",
      passed: true,
      findings: [],
    });
    const delivered = await deliverTaskResult(deps, {
      tenantId,
      taskResultId: result.id,
      requiredReviewers: ["check-command"],
    });
    expect(delivered.status).toBe("delivered");
    expect((await deps.repository.findTask(tenantId, "task-1"))?.status).toBe(
      "delivered",
    );
    const second = await recordTaskResult(deps, {
      tenantId,
      taskId: "task-1",
      body: "answer 2",
      sources: [],
    });
    expect(second.version).toBe(2);
  });
});

describe("raiseOperatorConsultation", () => {
  it("holds the task so the employee can take the next one", async () => {
    const { deps } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    const consultation = await raiseOperatorConsultation(deps, {
      tenantId,
      taskId: "task-1",
      reason: "repeatedStepFailure",
      body: "the same step failed three times",
    });
    expect(consultation.status).toBe("open");
    const held = await deps.repository.findTask(tenantId, "task-1");
    expect(held).toMatchObject({
      status: "held",
      heldReason: "operator_consultation",
    });
    const next = await claimNextTask(deps, { tenantId, employeeId });
    expect(next?.task.id).toBe("task-2");
  });

  it("records the AI usage spent on planning before the consultation was raised", async () => {
    const { deps, repository } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    await raiseOperatorConsultation(deps, {
      tenantId,
      taskId: "task-1",
      reason: "ambiguousRequest",
      body: "the request reads two ways",
      usages: [
        {
          model: "gpt-6-luna",
          inputTokens: 120,
          outputTokens: 30,
          costYen: 4,
        },
      ],
    });
    expect(repository.planningAiUsages).toEqual([
      {
        id: "id-1",
        tenantId,
        taskId: "task-1",
        model: "gpt-6-luna",
        inputTokens: 120,
        outputTokens: 30,
        costYen: 4,
        createdAt: "2027-01-05T00:00:00.000Z",
      },
    ]);
    const costs = await repository.listAiUsageCosts(
      tenantId,
      "2027-01-01T00:00:00.000Z",
      "2027-02-01T00:00:00.000Z",
    );
    expect(costs).toEqual([
      {
        model: "gpt-6-luna",
        costYen: 4,
        startedAt: "2027-01-05T00:00:00.000Z",
      },
    ]);
  });

  it("refreshes the finish estimate of waiting work behind the held task", async () => {
    const { deps, repository } = setup();
    await claimNextTask(deps, { tenantId, employeeId });
    let savedSchedules: {
      taskId: string;
      estimatedFinishAt: string | null;
    }[] = [];
    const tasks = {
      openQueue: async () => [
        {
          ...(await repository.findTask(tenantId, "task-1")),
          status: "held" as const,
          estimatedMinutes: null,
          estimatedFinishAt: null,
        },
        {
          ...(await repository.findTask(tenantId, "task-2")),
          status: "waiting" as const,
          estimatedMinutes: null,
          estimatedFinishAt: null,
        },
      ],
      taskTypeStandardMinutes: async () => null,
      saveSchedules: async (
        _tenantId: string,
        schedules: { taskId: string; estimatedFinishAt: string | null }[],
      ) => {
        savedSchedules = schedules;
      },
    } as import("./taskDependencies").TaskDependencies["tasks"];

    await raiseOperatorConsultation(
      { ...deps, tasks },
      {
        tenantId,
        taskId: "task-1",
        reason: "ambiguousRequest",
        body: "the request reads two ways",
      },
    );
    expect(savedSchedules).toContainEqual({
      taskId: "task-2",
      estimatedMinutes: 30,
      estimatedFinishAt: "2027-01-05T00:30:00.000Z",
    });
  });
});
