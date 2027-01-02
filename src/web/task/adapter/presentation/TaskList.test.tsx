import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  getComputedStyle: dom.window.getComputedStyle,
});
const { cleanup, render, screen } = await import("@testing-library/react");

import type { Task } from "../../../shared/domain/types";
import { TaskList } from "./TaskList";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type TaskListItem = Task & {
  employeeName: string;
  occupationName: string;
  employeePhotoKey: string | null;
  organizationName: string;
  estimatedFinishAt: string | null;
  startedAt: string | null;
  estimatedMinutes: number | null;
};

const task = (overrides: Partial<TaskListItem> = {}): TaskListItem => ({
  id: "task-1",
  tenantId: "tenant-a",
  employeeId: "employee-a",
  organizationId: "organization-a",
  taskTypeId: null,
  title: "見積書を作る",
  body: "内容",
  status: "working",
  heldReason: null,
  position: 1,
  sourceEmployeeChatMessageId: null,
  createdAt: "2026-12-30T01:00:00.000Z",
  employeeName: "AI 花子",
  occupationName: "経理",
  employeePhotoKey: null,
  organizationName: "製造",
  estimatedFinishAt: "2026-12-30T06:05:00.000Z",
  startedAt: "2026-12-30T03:00:00.000Z",
  estimatedMinutes: 185,
  ...overrides,
});

function renderList(items: TaskListItem[]) {
  return render(
    <TaskList
      tasks={items}
      canRequest={false}
      pending={false}
      onFront={() => undefined}
      onCancel={() => undefined}
      onAccept={() => undefined}
    />,
  );
}

describe("TaskList", () => {
  it.each(["working", "waiting", "delivered"] as const)(
    "shows the employee photo of a %s task",
    (status) => {
      renderList([
        task({
          status,
          employeePhotoKey: "tenants/tenant-a/employees/employee-a/photo",
        }),
      ]);
      expect(
        screen.getByRole("img", { name: "AI 花子" }).getAttribute("src"),
      ).toBe("/api/employees/employee-a/photo");
    },
  );

  it("shows employee, organization, local expected finish time, and the status tone", () => {
    const { container } = renderList([task()]);
    expect(screen.getByRole("img", { name: "AI 花子" })).toBeTruthy();
    expect(screen.getByText("AI 花子")).toBeTruthy();
    expect(screen.getByText("製造")).toBeTruthy();
    expect(screen.getByText(/06:05/)).toBeTruthy();
    expect(container.querySelector('[data-tone="working"]')).toBeTruthy();
  });

  it("shows month and day for a finish date that is not today and omits the finish time when null", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));
    renderList([
      task({ id: "future", estimatedFinishAt: "2027-01-02T09:10:00.000Z" }),
      task({ id: "none", estimatedFinishAt: null }),
    ]);
    expect(screen.getByText(/1\/2.*09:10|1月2日.*09:10/)).toBeTruthy();
    expect(screen.getAllByText("AI 花子")).toHaveLength(2);
  });

  it("shows the working task first and numbers waiting tasks by ascending queue position", () => {
    renderList([
      task({
        id: "waiting-later",
        title: "後の仕事",
        status: "waiting",
        position: 3,
      }),
      task({ id: "working", title: "いまの仕事", status: "working" }),
      task({
        id: "waiting-first",
        title: "先の仕事",
        status: "waiting",
        position: 1,
      }),
    ]);

    const headings = screen.getAllByRole("heading");
    expect(headings[0]?.textContent).toBe("いまの仕事");
    const waitingSection = screen.getByRole("heading", {
      name: /次の仕事/,
    }).parentElement;
    if (!waitingSection) throw new Error("Expected waiting task section");
    const rows = Array.from(waitingSection.querySelectorAll("li"));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("先の仕事");
    expect(rows[1]?.textContent).toContain("後の仕事");
    expect(rows[0]?.querySelector("span")?.textContent).toBe("1");
    expect(rows[1]?.querySelector("span")?.textContent).toBe("2");
  });
});
