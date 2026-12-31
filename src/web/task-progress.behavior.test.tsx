import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resourceData = vi.hoisted(() => new Map<string, unknown>());
const apiRequestMock = vi.hoisted(() => vi.fn());

vi.mock("./shared/adapter/repository/useResource", () => ({
  useResource: (path: string | null) => ({
    data: path ? (resourceData.get(path) ?? null) : null,
    error: null,
    reload: async () => undefined,
  }),
}));
vi.mock("./shared/adapter/repository/apiClient", async (importOriginal) => ({
  ...(await importOriginal()),
  apiRequest: apiRequestMock,
}));

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/tasks/task-1",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  FormData: dom.window.FormData,
  getComputedStyle: dom.window.getComputedStyle,
});
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

import type { Actor } from "./shared/domain/types";
import { TaskDetailPage } from "./task";

const actor = {
  id: "owner",
  name: "山田花子",
  email: "owner@example.test",
  tenantId: "tenant-a",
  tenantName: "海野制作株式会社",
  isOwner: true,
  permissions: [],
} as unknown as Actor;

beforeEach(() => {
  resourceData.clear();
  apiRequestMock.mockReset();
});

afterEach(() => cleanup());

describe("task progress screen", () => {
  it("renders step states, remaining time, numbered result lines, sources, reviews, and revision drafts", () => {
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "進捗を確認する",
      body: "本文",
      status: "working",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
      estimatedFinishAt: "2026-12-30T03:30:00.000Z",
      estimatedMinutes: 150,
    });
    resourceData.set("/api/tasks/task-1/progress", {
      steps: [
        { id: "step-1", position: 1, instruction: "調べる", state: "done" },
        {
          id: "step-2",
          position: 2,
          instruction: "まとめる",
          state: "current",
        },
        {
          id: "step-3",
          position: 3,
          instruction: "提出する",
          state: "waiting",
        },
      ],
      remainingMinutes: 90,
      result: {
        id: "result-1",
        version: 1,
        body: "一行目\n二行目",
        createdAt: "2026-12-30T02:00:00.000Z",
        sources: [{ id: "source-1", source: "仕様書" }],
        reviews: [
          {
            id: "review-1",
            reviewer: "検査担当",
            status: "passed",
            findings: [{ id: "finding-1", body: "問題なし", line: null }],
          },
        ],
        revisionRequests: [],
      },
    });

    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );

    expect(screen.getByText("調べる").getAttribute("data-state")).toBe("done");
    expect(screen.getByText("まとめる").getAttribute("data-state")).toBe(
      "current",
    );
    expect(screen.getByText("提出する").getAttribute("data-state")).toBe(
      "waiting",
    );
    expect(screen.getByText("残り 1時間30分")).toBeTruthy();
    expect(screen.getByText("一行目")).toBeTruthy();
    expect(screen.getByText("二行目")).toBeTruthy();
    expect(screen.getByRole("button", { name: "2行目" })).toBeTruthy();
    expect(screen.getByText("根拠")).toBeTruthy();
    expect(screen.getByText("仕様書")).toBeTruthy();
    expect(screen.getByText("検査")).toBeTruthy();
    expect(screen.getByText("合格")).toBeTruthy();
    expect(screen.getByText("問題なし")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "2行目" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "直してほしいこと" }),
      {
        target: { value: "説明を補う" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "追加" }));
    expect(screen.getByText("説明を補う")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "直しを頼む" }));
    expect(apiRequestMock).toHaveBeenCalledWith(
      "POST",
      "/api/tasks/task-1/revision-requests",
      expect.objectContaining({
        taskId: "task-1",
        taskResultId: "result-1",
        requests: [expect.objectContaining({ startLine: 2, endLine: 2 })],
      }),
    );
  });

  it("reloads progress with the selected as-of date", () => {
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "進捗",
      body: "本文",
      status: "working",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    });
    resourceData.set("/api/tasks/task-1/progress", {
      steps: [],
      remainingMinutes: null,
      result: null,
    });

    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText("日時"), {
      target: { value: "2026-12-30T01:15" },
    });
    expect(screen.getByLabelText("日時")).toHaveValue("2026-12-30T01:15");
  });
});
