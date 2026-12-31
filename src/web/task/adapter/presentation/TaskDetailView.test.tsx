import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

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

import type { TaskListItem } from "../../../shared/domain/types";
import { TaskDetailView } from "./TaskDetailView";

afterEach(() => cleanup());

const task: TaskListItem = {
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
  estimatedFinishAt: null,
  startedAt: null,
  estimatedMinutes: null,
};

describe("TaskDetailView", () => {
  it.each([
    [
      "tenants/tenant-a/employees/employee-a/photo",
      "/api/employees/employee-a/photo",
    ],
    [null, null],
  ])("shows the employee figure for photo key %s", (employeePhotoKey, src) => {
    render(<TaskDetailView task={{ ...task, employeePhotoKey }} />);
    expect(
      screen.getByRole("img", { name: "AI 花子" }).getAttribute("src"),
    ).toBe(src);
  });

  it.each([0, -1])(
    "shows the 1-based waiting order instead of the stored position %s when no task is working",
    (position) => {
      render(
        <TaskDetailView
          task={
            {
              ...task,
              status: "waiting",
              position,
              waitingOrder: 1,
            } as typeof task & {
              waitingOrder: number;
            }
          }
        />,
      );

      expect(screen.getByText("順番").nextElementSibling?.textContent).toBe(
        "1",
      );
    },
  );
});
