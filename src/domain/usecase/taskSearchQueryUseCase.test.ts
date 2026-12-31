import { describe, expect, it, vi } from "vitest";

import type { Actor } from "../entity/actor";
import { taskContextGet, taskSearch } from "./taskSearchQueryUseCase";

const actor: Actor = {
  id: "member",
  name: "閲覧者",
  email: "viewer@example.test",
  tenantId: "tenant-a",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: false,
  permissions: ["task_view"],
};

function dependenciesCreate() {
  return {
    taskSearch: {
      search: vi.fn().mockResolvedValue({
        items: [
          {
            taskId: "task-1",
            title: "決算資料を確認する",
            employeeName: "AI 花子",
            status: "completed",
            matchedIn: "result",
            snippet: "決算資料の確認結果",
            createdAt: "2026-12-29T01:00:00.000Z",
          },
        ],
        total: 1,
      }),
    },
    taskContext: {
      find: vi.fn().mockResolvedValue({
        previous: { id: "task-0", title: "前の仕事", status: "completed" },
        next: { id: "task-2", title: "次の仕事", status: "waiting" },
        messages: [
          {
            id: "message-1",
            authorName: "閲覧者",
            body: "決算資料を確認してください",
            createdAt: "2026-12-29T00:59:00.000Z",
          },
        ],
      }),
    },
    users: { viewableOrganizationIds: vi.fn().mockResolvedValue(["org-a"]) },
  };
}

describe("taskSearch and taskContextGet", () => {
  it("returns search matches and paginates with the contract values", async () => {
    const dependencies = dependenciesCreate();

    await expect(
      taskSearch(dependencies as never, actor, {
        query: "決算",
        limit: 20,
        offset: 0,
      }),
    ).resolves.toEqual({
      items: [
        expect.objectContaining({ taskId: "task-1", matchedIn: "result" }),
      ],
      total: 1,
    });
    expect(dependencies.taskSearch.search).toHaveBeenCalledWith(
      expect.objectContaining({ query: "決算", limit: 20, offset: 0 }),
    );
  });

  it("returns the neighboring tasks and only visible chat messages", async () => {
    const dependencies = dependenciesCreate();

    await expect(
      taskContextGet(dependencies as never, actor, "task-1"),
    ).resolves.toEqual({
      previous: { id: "task-0", title: "前の仕事", status: "completed" },
      next: { id: "task-2", title: "次の仕事", status: "waiting" },
      messages: [expect.objectContaining({ id: "message-1" })],
    });
  });

  it.each([
    { query: "", limit: 20, offset: 0 },
    { query: "決算", limit: 0, offset: 0 },
    { query: "決算", limit: 101, offset: 0 },
    { query: "決算", limit: 20, offset: -1 },
  ])("rejects invalid search paging $query/$limit/$offset", async (input) => {
    const dependencies = dependenciesCreate();

    await expect(
      taskSearch(dependencies as never, actor, input),
    ).rejects.toMatchObject({
      kind: "invalid",
    });
  });
});
