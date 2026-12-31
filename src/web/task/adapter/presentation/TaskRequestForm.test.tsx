import { fireEvent, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { TaskRequestForm } from "./TaskRequestForm";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  FormData: dom.window.FormData,
});

describe("TaskRequestForm", () => {
  it("shows only the selected employee's departments and follows employee selection", () => {
    const { getByLabelText } = render(
      <TaskRequestForm
        employees={[
          {
            id: "employee-a",
            name: "AI A",
            departments: [{ id: "department-a", name: "部署 A" }],
          },
          {
            id: "employee-b",
            name: "AI B",
            departments: [
              { id: "department-b", name: "部署 B" },
              { id: "department-c", name: "部署 C" },
            ],
          },
        ]}
        pending={false}
        failure={null}
        onSubmit={vi.fn()}
      />,
    );

    const employee = getByLabelText("AI社員") as HTMLSelectElement;
    const department = getByLabelText("部署") as HTMLSelectElement;
    expect(
      Array.from(department.options).map((option) => option.value),
    ).toEqual(["department-a"]);

    fireEvent.change(employee, { target: { value: "employee-b" } });

    expect(
      Array.from(department.options).map((option) => option.value),
    ).toEqual(["department-b", "department-c"]);
  });
});
