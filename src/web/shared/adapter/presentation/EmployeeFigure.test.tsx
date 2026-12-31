import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
});
const { cleanup, render, screen } = await import("@testing-library/react");

import { EmployeeFigure } from "./EmployeeFigure";

afterEach(() => cleanup());

describe("EmployeeFigure", () => {
  it.each([
    { occupationName: "経理", name: "AI 花子", photoUrl: "/employee.png" },
    { occupationName: "営業", name: "AI 太郎", photoUrl: null },
  ])("exposes the employee name as an accessible image name", (employee) => {
    render(<EmployeeFigure {...employee} />);
    expect(screen.getByRole("img", { name: employee.name })).toBeTruthy();
  });

  it("uses the employee photo when supplied", () => {
    render(
      <EmployeeFigure
        occupationName="経理"
        name="AI 花子"
        photoUrl="/employee.png"
      />,
    );
    expect(
      screen.getByRole("img", { name: "AI 花子" }).getAttribute("src"),
    ).toBe("/employee.png");
  });
});
