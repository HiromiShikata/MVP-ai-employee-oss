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

import { TaskResultView } from "./TaskResultView";

afterEach(() => cleanup());

const result = {
  id: "result-2",
  version: 2,
  body: "一行目\n二行目",
  createdAt: "2026-12-30T01:00:00.000Z",
  sources: [],
  reviews: [],
  revisionRequests: [
    {
      id: "revision-1",
      startLine: 2,
      endLine: 2,
      body: "二行目を明確にする",
      requesterName: "Owner",
      resolvedTaskResultId: "result-2",
      resolvedVersion: 2,
    },
  ],
};

describe("TaskResultView", () => {
  it("shows revision status and the version that resolved each request", () => {
    render(
      <TaskResultView
        result={result}
        revisable={false}
        revising
        pending={false}
        failure={null}
        onRequestRevisions={async () => true}
      />,
    );
    expect(screen.getByText("直し待ち")).toBeTruthy();
    expect(screen.getByText("版2で直した")).toBeTruthy();
    expect(screen.getByText("一行目")).toBeTruthy();
    expect(screen.getByText("二行目")).toBeTruthy();
  });
});
