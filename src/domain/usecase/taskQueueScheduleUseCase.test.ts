import { describe, expect, it } from "vitest";

import type { Task, TaskSchedule } from "../entity/task";
import {
  TASK_STANDARD_MINUTES_UNTYPED,
  taskQueueScheduleRefresh,
} from "./taskQueueScheduleUseCase";
import {
  taskTestDependenciesCreate,
  taskTestStateCreate,
} from "./taskTestDoubles";

const now = new Date("2026-12-30T01:00:00.000Z");

function taskOf(
  id: string,
  status: Task["status"],
  position: number,
  overrides: Partial<TaskSchedule & Pick<Task, "taskTypeId">> = {},
): Task & TaskSchedule {
  return {
    id,
    tenantId: "tenant-a",
    employeeId: "employee-a",
    organizationId: "organization-a",
    taskTypeId: null,
    title: id,
    body: id,
    status,
    heldReason: status === "held" ? "customer_consultation" : null,
    position,
    sourceEmployeeChatMessageId: null,
    createdAt: now.toISOString(),
    estimatedMinutes: null,
    estimatedFinishAt: null,
    startedAt: null,
    ...overrides,
  };
}

describe("taskQueueScheduleRefresh", () => {
  it("keeps in-progress completion, fills missing typed and untyped durations, and schedules waiting work around held work", async () => {
    const state = taskTestStateCreate();
    state.taskTypeStandardMinutes = { "task-type-long": 45 };
    state.tasks = [
      taskOf("working-kept", "working", 1, {
        taskTypeId: "task-type-long",
        estimatedMinutes: 45,
        estimatedFinishAt: "2026-12-30T01:20:00.000Z",
      }),
      taskOf("working-missing", "working", 2, {
        estimatedMinutes: 10,
      }),
      taskOf("waiting-typed", "waiting", 3, {
        taskTypeId: "task-type-long",
      }),
      taskOf("held", "held", 4, {
        estimatedMinutes: 99,
        estimatedFinishAt: "2026-12-30T02:00:00.000Z",
      }),
      taskOf("waiting-untyped", "waiting", 5),
    ];
    const dependencies = taskTestDependenciesCreate(state, { now });

    await taskQueueScheduleRefresh(dependencies, {
      tenantId: "tenant-a",
      employeeId: "employee-a",
    });

    expect(state.tasks).toMatchObject([
      {
        id: "working-kept",
        estimatedMinutes: 45,
        estimatedFinishAt: "2026-12-30T01:20:00.000Z",
      },
      {
        id: "working-missing",
        estimatedMinutes: 10,
        estimatedFinishAt: "2026-12-30T01:10:00.000Z",
      },
      {
        id: "waiting-typed",
        estimatedMinutes: 45,
        estimatedFinishAt: "2026-12-30T02:05:00.000Z",
      },
      {
        id: "held",
        estimatedMinutes: 99,
        estimatedFinishAt: null,
      },
      {
        id: "waiting-untyped",
        estimatedMinutes: TASK_STANDARD_MINUTES_UNTYPED,
        estimatedFinishAt: "2026-12-30T02:35:00.000Z",
      },
    ]);
    expect(state.scheduleSaves).toHaveLength(1);
    expect(state.scheduleSaves[0]).toHaveLength(5);
  });

  it("does not move the cursor backward when an in-progress finish is already past", async () => {
    const state = taskTestStateCreate();
    state.tasks = [
      taskOf("working-past", "working", 1, {
        estimatedMinutes: 20,
        estimatedFinishAt: "2026-12-30T00:30:00.000Z",
      }),
      taskOf("waiting-next", "waiting", 2, { estimatedMinutes: 5 }),
    ];
    const dependencies = taskTestDependenciesCreate(state, { now });

    await taskQueueScheduleRefresh(dependencies, {
      tenantId: "tenant-a",
      employeeId: "employee-a",
    });

    expect(state.tasks).toMatchObject([
      {
        id: "working-past",
        estimatedFinishAt: "2026-12-30T00:30:00.000Z",
      },
      {
        id: "waiting-next",
        estimatedFinishAt: "2026-12-30T01:05:00.000Z",
      },
    ]);
  });
});
