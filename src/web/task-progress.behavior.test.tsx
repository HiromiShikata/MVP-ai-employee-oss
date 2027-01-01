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
import { TaskProgressView } from "./task/adapter/presentation/TaskProgressView";

const actor = {
  id: "owner",
  name: "高橋健一",
  email: "owner@example.test",
  tenantId: "tenant-a",
  tenantName: "星川工房株式会社",
  isOwner: true,
  permissions: [],
} as unknown as Actor;

beforeEach(() => {
  resourceData.clear();
  apiRequestMock.mockReset();
  window.history.replaceState(null, "", "/tasks/task-1");
  vi.stubEnv("VITE_TASK_REVISION_ENABLED", "true");
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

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

  it("keeps the revision editor enabled when the latest result version is selected", () => {
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "直しを頼む",
      body: "本文",
      status: "delivered",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    });
    const progress = {
      steps: [],
      remainingMinutes: null,
      result: {
        id: "result-2",
        version: 2,
        body: "最新版",
        createdAt: "2026-12-30T02:00:00.000Z",
        sources: [],
        reviews: [],
        revisionRequests: [],
      },
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T01:00:00.000Z" },
        { id: "result-2", version: 2, createdAt: "2026-12-30T02:00:00.000Z" },
      ],
      resolvedRevisionRequests: [],
    };
    resourceData.set("/api/tasks/task-1/progress", progress);
    resourceData.set("/api/tasks/task-1/progress?version=2", progress);

    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "2" },
    });
    expect(
      screen.getByRole("textbox", { name: "直してほしいこと" }),
    ).toBeTruthy();
  });

  it("adds a history entry when switching result versions", () => {
    const beforeLength = window.history.length;
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "版を切り替える",
      body: "本文",
      status: "delivered",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    });
    const progress = {
      steps: [],
      remainingMinutes: null,
      result: null,
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T01:00:00.000Z" },
        { id: "result-2", version: 2, createdAt: "2026-12-30T02:00:00.000Z" },
      ],
      resolvedRevisionRequests: [],
    };
    resourceData.set("/api/tasks/task-1/progress", progress);
    resourceData.set("/api/tasks/task-1/progress?version=2", progress);
    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "2" },
    });
    expect(window.history.length).toBe(beforeLength + 1);
    expect(window.location.search).toBe("?version=2");
  });

  it("updates the displayed result when browser history changes the selected version", () => {
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "版を戻す",
      body: "本文",
      status: "delivered",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    });
    const versionOne = {
      steps: [],
      remainingMinutes: null,
      result: {
        id: "result-1",
        version: 1,
        body: "初版の成果",
        createdAt: "2026-12-30T01:00:00.000Z",
        sources: [],
        reviews: [],
        revisionRequests: [],
      },
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T01:00:00.000Z" },
        { id: "result-2", version: 2, createdAt: "2026-12-30T02:00:00.000Z" },
      ],
      resolvedRevisionRequests: [],
    };
    const versionTwo = {
      ...versionOne,
      result: {
        ...versionOne.result,
        id: "result-2",
        version: 2,
        body: "新版の成果",
      },
    };
    resourceData.set("/api/tasks/task-1/progress", versionOne);
    resourceData.set("/api/tasks/task-1/progress?version=2", versionTwo);
    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "2" },
    });
    expect(screen.getByText("新版の成果")).toBeTruthy();
    window.history.pushState(null, "", "/tasks/task-1");
    resourceData.set("/api/tasks/task-1/progress", versionOne);
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    expect(screen.getByText("初版の成果")).toBeTruthy();
  });

  it("shows the waiting chip for an explicit latest version and for an unresolved working task", () => {
    const task = {
      id: "task-1",
      title: "直し待ちを表示する",
      body: "本文",
      status: "waiting",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    };
    const progress = {
      steps: [],
      remainingMinutes: null,
      result: {
        id: "result-2",
        version: 2,
        body: "最新版",
        createdAt: "2026-12-30T02:00:00.000Z",
        sources: [],
        reviews: [],
        revisionRequests: [
          {
            id: "revision-1",
            startLine: 1,
            endLine: 1,
            body: "直す",
            requesterName: "Owner",
            resolvedTaskResultId: null,
            resolvedVersion: null,
          },
        ],
      },
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T01:00:00.000Z" },
        { id: "result-2", version: 2, createdAt: "2026-12-30T02:00:00.000Z" },
      ],
      resolvedRevisionRequests: [],
    };
    resourceData.set("/api/tasks/task-1", task);
    resourceData.set("/api/tasks/task-1/progress", progress);
    resourceData.set("/api/tasks/task-1/progress?version=latest", progress);
    window.history.replaceState(null, "", "/tasks/task-1?version=latest");
    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "成果" }).parentElement?.textContent,
    ).toContain("直し待ち");
    cleanup();
    resourceData.set("/api/tasks/task-1", { ...task, status: "working" });
    resourceData.set("/api/tasks/task-1/progress", progress);
    window.history.replaceState(null, "", "/tasks/task-1");
    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "成果" }).parentElement?.textContent,
    ).toContain("直し待ち");
  });

  it("does not offer receive or revision controls for an older or unknown version", () => {
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "古い版を読む",
      body: "本文",
      status: "delivered",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    });
    const progress = {
      steps: [],
      remainingMinutes: null,
      result: {
        id: "result-1",
        version: 1,
        body: "旧版",
        createdAt: "2026-12-30T01:00:00.000Z",
        sources: [],
        reviews: [],
        revisionRequests: [],
      },
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T01:00:00.000Z" },
        { id: "result-2", version: 2, createdAt: "2026-12-30T02:00:00.000Z" },
      ],
      resolvedRevisionRequests: [],
    };
    resourceData.set("/api/tasks/task-1/progress?version=1", progress);
    window.history.replaceState(null, "", "/tasks/task-1?version=1");
    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );
    expect(screen.queryByText("受け取る")).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: "直してほしいこと" }),
    ).toBeNull();
    cleanup();
    window.history.replaceState(null, "", "/tasks/task-1?version=9");
    resourceData.set("/api/tasks/task-1/progress?version=9", null);
    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );
    expect(screen.queryByText("受け取る")).toBeNull();
  });

  it("separates progress steps by revision round", () => {
    render(
      <TaskProgressView
        progress={{
          steps: [
            {
              id: "step-1",
              position: 1,
              round: 0,
              instruction: "初回作業",
              state: "done",
            },
            {
              id: "step-2",
              position: 2,
              round: 1,
              instruction: "直し作業",
              state: "current",
            },
          ],
          remainingMinutes: null,
          result: null,
          resultVersions: [],
          resolvedRevisionRequests: [],
        }}
        asOf=""
        onAsOfChange={() => undefined}
        version={null}
        onVersionChange={() => undefined}
      />,
    );

    expect(screen.getByText("初回")).toBeTruthy();
    expect(screen.getByText("直し 1")).toBeTruthy();
  });
});

describe("task revision flag while it is off", () => {
  it("shows the delivered result without a revision request or version switch", () => {
    vi.stubEnv("VITE_TASK_REVISION_ENABLED", "false");
    resourceData.set("/api/tasks/task-1", {
      id: "task-1",
      title: "旧い設定",
      body: "本文",
      status: "delivered",
      employeeName: "AI 花子",
      occupationName: "営業",
      organizationName: "営業部",
      createdAt: "2026-12-30T01:00:00.000Z",
    });
    resourceData.set("/api/tasks/task-1/progress", {
      steps: [],
      remainingMinutes: null,
      result: {
        id: "result-1",
        version: 1,
        body: "初版の成果",
        createdAt: "2026-12-30T01:00:00.000Z",
        sources: [],
        reviews: [],
        revisionRequests: [],
      },
      resultVersions: [
        { id: "result-1", version: 1, createdAt: "2026-12-30T01:00:00.000Z" },
      ],
      resolvedRevisionRequests: [],
    });

    render(
      <TaskDetailPage
        actor={actor}
        taskId="task-1"
        onConsultationAnswered={async () => undefined}
      />,
    );

    expect(screen.getByText("初版の成果")).toBeTruthy();
    expect(
      screen.queryByRole("textbox", { name: "直してほしいこと" }),
    ).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
