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

import { StatusChip } from "./StatusChip";

afterEach(() => cleanup());

describe("StatusChip", () => {
  it("renders its label and tone data attribute", () => {
    render(<StatusChip tone="consulting" label="相談中" />);
    expect(screen.getByText("相談中").getAttribute("data-tone")).toBe(
      "consulting",
    );
  });
});
