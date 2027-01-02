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

import type { OperatorTaskView } from "@/domain/entity/operatorTaskView";
import { OperatorTaskDetailView } from "./OperatorTaskDetailView";

afterEach(() => cleanup());

const task: OperatorTaskView = {
  taskId: "task-1",
  tenantName: "星川工房株式会社",
  employeeName: "AI 花子",
  taskTypeName: "請求書確認",
  title: null,
  createdAt: "2027-01-02T09:30:00.000Z",
  costYen: 12345,
  consulted: false,
};

describe("OperatorTaskDetailView", () => {
  it("shows facts and hides the unconsulted title", () => {
    render(<OperatorTaskDetailView task={task} />);

    expect(screen.getByText("星川工房株式会社")).toBeTruthy();
    expect(screen.getByText("AI 花子")).toBeTruthy();
    expect(screen.getByText("請求書確認")).toBeTruthy();
    expect(screen.getByText("2027/01/02 18:30")).toBeTruthy();
    expect(screen.getByText("12,345円")).toBeTruthy();
    expect(screen.queryByText("未相談の本文")).toBeNull();
  });

  it.each([
    ["a null task type", null, "種類の指定なし"],
    ["a named task type", "請求書確認", "請求書確認"],
  ] as const)("shows %s", (_description, taskTypeName, expected) => {
    render(
      <OperatorTaskDetailView
        task={{
          ...task,
          taskTypeName,
          consulted: true,
          title: "相談済みの仕事",
        }}
      />,
    );

    expect(screen.getByText(expected)).toBeTruthy();
    expect(screen.getByText("相談済みの仕事")).toBeTruthy();
  });
});
