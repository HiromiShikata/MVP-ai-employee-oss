import { describe, expect, it, vi } from "vitest";

import type { Actor } from "../entity/actor";
import { taskResultRevisionRequestCreate } from "./taskResultRevisionRequestCreateUseCase";

const owner: Actor = {
  id: "owner",
  name: "高橋健一",
  email: "owner@example.test",
  tenantId: "tenant-a",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

const task = {
  id: "task-1",
  tenantId: "tenant-a",
  employeeId: "employee-1",
  organizationId: "organization-1",
  taskTypeId: null,
  title: "成果を確認する",
  body: "本文",
  status: "delivered" as const,
  heldReason: null,
  position: 2,
  sourceEmployeeChatMessageId: null,
  createdAt: "2026-12-30T01:00:00.000Z",
};

function dependenciesCreate() {
  const revisionTask = { ...task };
  const working = {
    ...revisionTask,
    id: "task-working",
    status: "working" as const,
    position: 1,
    estimatedMinutes: 30,
    estimatedFinishAt: "2026-12-30T02:30:00.000Z",
  };
  const behind = {
    ...revisionTask,
    id: "task-behind",
    status: "waiting" as const,
    position: 3,
    estimatedMinutes: null,
    estimatedFinishAt: null,
  };
  return {
    tasks: {
      findById: vi.fn().mockResolvedValue(revisionTask),
      update: vi.fn().mockImplementation(async (updated) => {
        Object.assign(revisionTask, updated);
        return true;
      }),
      openQueue: vi.fn().mockResolvedValue([working, revisionTask, behind]),
      saveSchedules: vi.fn(),
    },
    taskResults: {
      findLatestAcceptedByTaskId: vi.fn().mockResolvedValue({
        id: "result-1",
        taskId: "task-1",
        version: 4,
        body: "一行目\n二行目\n三行目",
        status: "delivered",
      }),
    },
    taskResultRevisionRequests: {
      create: vi.fn().mockImplementation(async (request) => request),
    },
    users: { viewableOrganizationIds: vi.fn().mockResolvedValue([]) },
    now: () => new Date("2026-12-30T02:00:00.000Z"),
    newId: vi
      .fn()
      .mockReturnValueOnce("revision-1")
      .mockReturnValueOnce("revision-2"),
  };
}

describe("taskResultRevisionRequestCreate", () => {
  it("refreshes the returned task and the tasks behind it without an order tie", async () => {
    const dependencies = dependenciesCreate();

    const result = await taskResultRevisionRequestCreate(
      dependencies as never,
      owner,
      {
        taskId: "task-1",
        taskResultId: "result-1",
        requests: [{ startLine: 2, endLine: 2, body: "表現を直す" }],
      },
    );

    expect(result.task.position).toBe(2);
    expect(result.task.position).not.toBe(3);
    expect(dependencies.tasks.saveSchedules).toHaveBeenCalledWith("tenant-a", [
      {
        taskId: "task-working",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T02:30:00.000Z",
      },
      {
        taskId: "task-1",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T03:00:00.000Z",
      },
      {
        taskId: "task-behind",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T03:30:00.000Z",
      },
    ]);
  });

  it("creates every request, permits duplicate lines, and returns the task to waiting", async () => {
    const dependencies = dependenciesCreate();

    await expect(
      taskResultRevisionRequestCreate(dependencies as never, owner, {
        taskId: "task-1",
        taskResultId: "result-1",
        requests: [
          { startLine: 2, endLine: 2, body: "表現を直す" },
          { startLine: 2, endLine: 3, body: "根拠を補う" },
        ],
      }),
    ).resolves.toMatchObject({
      task: expect.objectContaining({ status: "waiting" }),
      requests: [
        expect.objectContaining({ id: "revision-1", startLine: 2, endLine: 2 }),
        expect.objectContaining({ id: "revision-2", startLine: 2, endLine: 3 }),
      ],
    });
    expect(
      dependencies.taskResultRevisionRequests.create,
    ).toHaveBeenCalledTimes(2);
    expect(dependencies.tasks.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "waiting" }),
      "delivered",
    );
  });

  it.each([
    { name: "empty", requests: [], message: "invalid" },
    {
      name: "line before one",
      requests: [{ startLine: 0, endLine: 1, body: "x" }],
      message: "invalid",
    },
    {
      name: "reversed range",
      requests: [{ startLine: 3, endLine: 2, body: "x" }],
      message: "invalid",
    },
    {
      name: "line outside body",
      requests: [{ startLine: 1, endLine: 4, body: "x" }],
      message: "invalid",
    },
  ])("rejects $name requests without writes", async ({ requests, message }) => {
    const dependencies = dependenciesCreate();

    await expect(
      taskResultRevisionRequestCreate(dependencies as never, owner, {
        taskId: "task-1",
        taskResultId: "result-1",
        requests,
      }),
    ).rejects.toMatchObject({ kind: message });
    expect(
      dependencies.taskResultRevisionRequests.create,
    ).not.toHaveBeenCalled();
  });
});
