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
  Event: dom.window.Event,
  getComputedStyle: dom.window.getComputedStyle,
});
const { cleanup, render, screen } = await import("@testing-library/react");

import { OperatorEmployeeCostList } from "./OperatorEmployeeCostList";

afterEach(() => cleanup());

const employee = {
  employeeId: "employee-1",
  employeeName: "AI 花子",
  tenantId: "tenant-1",
  tenantName: "星川工房株式会社",
  occupationName: "経理",
  monthlySalaryYen: 100000,
  costYen: 12345,
  ratio: 0.12345,
  overThreshold: false,
};

describe("OperatorEmployeeCostList cause tasks", () => {
  it.each([
    {
      description: "a cause task without a title or task type",
      causeTask: {
        taskId: "task-1",
        title: null,
        taskTypeName: null,
        createdAt: "2027-01-02T09:30:00.000Z",
        costYen: 12345,
      },
      label: "種類の指定なし",
    },
    {
      description: "a cause task with a title",
      causeTask: {
        taskId: "task-1",
        title: "請求書を確認する",
        taskTypeName: "請求書確認",
        createdAt: "2027-01-02T09:30:00.000Z",
        costYen: 12345,
      },
      label: "請求書を確認する",
    },
  ])("shows $description with its task link", ({ causeTask, label }) => {
    render(
      <OperatorEmployeeCostList
        employees={[{ ...employee, causeTasks: [causeTask] }]}
      />,
    );

    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText("2027/01/02 18:30")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: new RegExp(label) }),
    ).toHaveAttribute("href", "/operator/tasks/task-1");
  });
});
