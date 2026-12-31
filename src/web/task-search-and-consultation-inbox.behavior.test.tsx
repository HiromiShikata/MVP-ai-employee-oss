import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resourceData = vi.hoisted(() => new Map<string, unknown>());

vi.mock("./shared/adapter/repository/useResource", () => ({
  useResource: (path: string | null) => ({
    data: path ? (resourceData.get(path) ?? null) : null,
    error: null,
    reload: async () => undefined,
  }),
}));

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/tasks",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  getComputedStyle: dom.window.getComputedStyle,
});
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

import { ConsultationListPage } from "./consultation";
import type { Actor } from "./shared/domain/types";
import { TaskPage } from "./task";

const actor = {
  id: "owner",
  name: "高橋健一",
  email: "owner@example.test",
  tenantId: "tenant-a",
  tenantName: "星川工房株式会社",
  isOwner: true,
  permissions: [],
} as unknown as Actor;

beforeEach(() => resourceData.clear());
afterEach(() => cleanup());

describe("task search and consultation inbox screens", () => {
  it("searches visible tasks and shows the matched field in each result", () => {
    resourceData.set("/api/tasks?limit=50&offset=0", {
      items: [
        {
          id: "task-1",
          title: "決算資料を確認する",
          body: "本文",
          status: "completed",
          employeeName: "AI 花子",
          occupationName: "経理",
          organizationName: "経理部",
          createdAt: "2026-12-29T01:00:00.000Z",
        },
      ],
      total: 1,
    });
    resourceData.set("/api/task-search?query=決算&limit=20&offset=0", {
      items: [
        {
          taskId: "task-1",
          title: "決算資料を確認する",
          employeeName: "AI 花子",
          status: "completed",
          matchedIn: "title",
          snippet: "決算資料を確認する",
          createdAt: "2026-12-29T01:00:00.000Z",
        },
      ],
      total: 1,
    });

    render(<TaskPage actor={actor} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "検索" }), {
      target: { value: "決算" },
    });
    expect(
      screen.getByRole("link", { name: /決算資料を確認する/ }),
    ).toHaveAttribute("href", "/tasks/task-1");
    expect(screen.getByText("題名")).toBeTruthy();
  });

  it("shows consultation answers and waiting-time estimates", () => {
    resourceData.set("/api/consultations?limit=20&offset=0", {
      items: [
        {
          id: "consult-1",
          taskId: "task-1",
          taskTitle: "資料を確認する",
          question: "どちらにしますか",
          employeeName: "AI 花子",
          occupationName: "営業",
          answeredAt: null,
          createdAt: "2026-12-30T01:00:00.000Z",
          stoppedMinutes: 60,
          expectedFinishAt: "2026-12-30T04:30:00.000Z",
        },
      ],
      total: 1,
    });
    resourceData.set("/api/consultations/consult-1", {
      consultation: {
        id: "consult-1",
        taskId: "task-1",
        question: "どちらにしますか",
      },
      options: [{ id: "option-1", label: "A", effect: "Aで直す" }],
      task: { id: "task-1", title: "資料を確認する" },
    });

    render(<ConsultationListPage />);

    expect(screen.getByText("どちらにしますか")).toBeTruthy();
    expect(screen.getByText("止まっている時間")).toBeTruthy();
    expect(screen.getByText("答えた後の見込み")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "声で入力" })).toBeNull();
  });
});
