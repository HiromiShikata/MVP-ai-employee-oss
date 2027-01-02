import { describe, expect, it, vi } from "vitest";

import type { Actor } from "../entity/actor";
import { taskProgressGet } from "./taskProgressQueryUseCase";

const actor: Actor = {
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
  title: "進捗を確認する",
  body: "本文",
  status: "working" as const,
  heldReason: null,
  position: 1,
  sourceEmployeeChatMessageId: null,
  createdAt: "2026-12-30T01:00:00.000Z",
  estimatedFinishAt: "2026-12-30T03:30:00.000Z",
};

function dependenciesCreate() {
  return {
    tasks: { findById: vi.fn().mockResolvedValue(task) },
    taskSteps: {
      listByTaskId: vi.fn().mockResolvedValue([
        { id: "step-2", position: 2, instruction: "仕上げる" },
        { id: "step-1", position: 1, instruction: "調べる" },
      ]),
    },
    taskStepRuns: {
      listByStepIds: vi.fn().mockResolvedValue([
        {
          id: "run-1",
          taskStepId: "step-1",
          startedAt: "2026-12-30T01:10:00.000Z",
          endedAt: "2026-12-30T01:20:00.000Z",
          result: "passed",
        },
      ]),
    },
    taskResults: {
      listByTaskId: vi.fn().mockResolvedValue([
        {
          id: "result-draft",
          version: 3,
          body: "draft",
          status: "draft",
          createdAt: "2026-12-30T02:00:00.000Z",
        },
        {
          id: "result-passed",
          version: 2,
          body: "passed",
          status: "passed",
          createdAt: "2026-12-30T01:30:00.000Z",
        },
      ]),
    },
    taskResultSources: {
      listByTaskResultId: vi
        .fn()
        .mockResolvedValue([{ id: "source-1", source: "仕様書" }]),
    },
    taskResultReviews: {
      listByTaskResultId: vi
        .fn()
        .mockResolvedValue([
          { id: "review-1", reviewer: "検査担当", status: "failed" },
        ]),
    },
    taskResultReviewFindings: {
      listByTaskResultReviewId: vi
        .fn()
        .mockResolvedValue([{ id: "finding-1", body: "2行目を直す", line: 2 }]),
    },
    taskResultRevisionRequests: {
      listByTaskResultId: vi.fn().mockResolvedValue([
        {
          id: "revision-1",
          startLine: 2,
          endLine: 2,
          body: "2行目を直す",
          requesterName: "高橋健一",
          resolvedTaskResultId: null,
        },
      ]),
    },
    users: { viewableOrganizationIds: vi.fn().mockResolvedValue([]) },
    now: () => new Date("2026-12-30T02:00:00.000Z"),
  };
}

describe("taskProgressGet", () => {
  it("orders steps, marks passed steps done, and returns only the latest accepted result", async () => {
    const dependencies = dependenciesCreate();

    await expect(
      taskProgressGet(dependencies as never, actor, "task-1", { asOf: null }),
    ).resolves.toEqual({
      steps: [
        { id: "step-1", position: 1, instruction: "調べる", state: "done" },
        {
          id: "step-2",
          position: 2,
          instruction: "仕上げる",
          state: "current",
        },
      ],
      remainingMinutes: 90,
      result: {
        id: "result-passed",
        version: 2,
        body: "passed",
        createdAt: "2026-12-30T01:30:00.000Z",
        sources: [{ id: "source-1", source: "仕様書" }],
        reviews: [
          {
            id: "review-1",
            reviewer: "検査担当",
            status: "failed",
            findings: [{ id: "finding-1", body: "2行目を直す", line: 2 }],
          },
        ],
        revisionRequests: [
          {
            id: "revision-1",
            startLine: 2,
            endLine: 2,
            body: "2行目を直す",
            requesterName: "高橋健一",
            resolvedTaskResultId: null,
          },
        ],
      },
    });
  });

  it("uses the as-of boundary for runs and results and removes the remaining time", async () => {
    const dependencies = dependenciesCreate();

    await expect(
      taskProgressGet(dependencies as never, actor, "task-1", {
        asOf: "2026-12-30T01:15:00.000Z",
      }),
    ).resolves.toMatchObject({
      remainingMinutes: null,
      steps: [
        expect.objectContaining({ id: "step-1", state: "current" }),
        expect.objectContaining({ id: "step-2", state: "waiting" }),
      ],
      result: null,
    });
  });

  it("returns not_found for a task outside the actor visibility scope", async () => {
    const dependencies = dependenciesCreate();
    dependencies.tasks.findById.mockResolvedValue(null);

    await expect(
      taskProgressGet(dependencies as never, actor, "hidden", { asOf: null }),
    ).rejects.toMatchObject({ kind: "not_found" });
  });
});

describe("taskProgressGet permission", () => {
  it("rejects an actor without task_view even when the task is in scope", async () => {
    const requester: Actor = {
      ...actor,
      id: "requester",
      isOwner: false,
      permissions: ["task_request"],
    };

    await expect(
      taskProgressGet(dependenciesCreate() as never, requester, "task-1", {
        asOf: null,
      }),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });
});
