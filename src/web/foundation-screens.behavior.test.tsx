import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resourceData = vi.hoisted(() => new Map<string, unknown>());
const resourcePaths = vi.hoisted(() => new Set<string>());
const apiRequestMock = vi.hoisted(() => vi.fn());

vi.mock("./shared/adapter/repository/useResource", () => ({
  useResource: (path: string | null) => {
    if (path) resourcePaths.add(path);
    return {
      data: path ? (resourceData.get(path) ?? null) : null,
      error: null,
      reload: async () => undefined,
    };
  },
}));
vi.mock("./shared/adapter/repository/apiClient", async (importOriginal) => ({
  ...(await importOriginal()),
  apiRequest: apiRequestMock,
}));

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  File: dom.window.File,
  FormData: dom.window.FormData,
  getComputedStyle: dom.window.getComputedStyle,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

import { App } from "./App";
import { ChatPage } from "./chat";
import { ConsultationPage } from "./consultation";
import { ContractPage } from "./contract";
import { EmployeePage } from "./employee";
import { AppLayout } from "./layout/adapter/presentation/AppLayout";
import { FileImportPage, OrganizationListPage } from "./organization";
import { ProfilePage } from "./profile";
import { RoleFormPage } from "./role";
import { SessionCreatePage } from "./session";
import { ApiError } from "./shared/adapter/repository/apiClient";
import type { Actor } from "./shared/domain/types";
import { TaskPage } from "./task";
import { TenantSettingsPage } from "./tenantSettings";

const actor = {
  id: "actor",
  name: "高橋健一",
  email: "owner@example.test",
  tenantId: "tenant",
  tenantName: "星川工房株式会社",
  tenantLogoUrl: "/logo.png",
  photoUrl: "/profile.png",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [
    "task_view",
    "tenant_settings",
    "organization_management",
    "user_role_management",
  ],
} as unknown as Actor;

beforeEach(() => {
  resourceData.clear();
  resourcePaths.clear();
  apiRequestMock.mockReset();
  window.history.replaceState(null, "", "/");
});

afterEach(() => cleanup());

function requiredForm(element: HTMLElement): HTMLFormElement {
  const form = element.closest("form");
  if (!form) throw new Error("Expected a form");
  return form;
}

function requiredFileInput(form: HTMLFormElement): HTMLInputElement {
  const input = form.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("Expected a file input");
  return input;
}

describe("foundation header and navigation", () => {
  it("keeps the signed-in identity and logout action visible in the header", () => {
    const onLogout = vi.fn();
    render(
      <AppLayout
        actor={{ ...actor, tenantLogoUrl: undefined, photoUrl: undefined }}
        pathname="/"
        notifications={[]}
        unread={0}
        counts={{ consultation: 0, notification: 0 }}
        onNotificationRead={() => undefined}
        onLogout={onLogout}
      >
        <div />
      </AppLayout>,
    );

    expect(screen.getByText("高橋健一")).toBeTruthy();
    expect(screen.getByText("星川工房株式会社")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ログアウト" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "星川工房株式会社" })).toBeNull();
  });

  it("shows the company identity, notifications, signed-in user and logout", () => {
    const onLogout = vi.fn();
    render(
      <AppLayout
        actor={actor}
        pathname="/"
        notifications={[]}
        unread={0}
        counts={{ consultation: 0, notification: 0 }}
        onNotificationRead={() => undefined}
        onLogout={onLogout}
      >
        <div />
      </AppLayout>,
    );

    expect(screen.getByRole("img", { name: "星川工房株式会社" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /通知/ }));
    expect(
      screen.getByRole("link", { name: "すべての通知" }).getAttribute("href"),
    ).toBe("/notifications");
    fireEvent.click(screen.getByRole("button", { name: "ユーザーメニュー" }));
    expect(screen.getByText("高橋健一")).toBeTruthy();
    expect(screen.getByRole("img", { name: "高橋健一" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("limits navigation to granted entries and opens it with the mobile menu", () => {
    const navigationActor = {
      ...actor,
      isOwner: false,
      permissions: ["task_view", "tenant_settings"],
    } as unknown as Actor;
    render(
      <AppLayout
        actor={navigationActor}
        pathname="/"
        notifications={[]}
        unread={0}
        counts={{ consultation: 0, notification: 0 }}
        onNotificationRead={() => undefined}
        onLogout={() => undefined}
      >
        <div />
      </AppLayout>,
    );

    expect(screen.getByRole("link", { name: "社員" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "設定" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "操作の記録" })).toBeNull();
    const menu = screen.getByRole("button", { name: "メニュー" });
    fireEvent.click(menu);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getAllByRole("link", { name: "社員" }).length,
    ).toBeGreaterThan(1);
  });
});

describe("foundation pages", () => {
  it.each([
    [
      () => {
        resourceData.set("/api/employees", { items: [], timeline: [] });
        return <EmployeePage actor={actor} />;
      },
      "社員",
      "社員はありません",
    ],
    [ChatPage, "会話", "会話はありません"],
    [
      () => {
        resourceData.set("/api/contracts", { items: [] });
        return <ContractPage />;
      },
      "契約と請求",
      "契約はありません",
    ],
  ])("shows the heading and empty state for %s", (Page, heading, empty) => {
    render(<Page />);
    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    expect(screen.getByText(empty)).toBeTruthy();
  });

  it("shows the task list heading and the empty state from GET /api/tasks", () => {
    resourceData.set("/api/tasks?limit=50&offset=0", { items: [], total: 0 });
    resourceData.set("/api/employees", { items: [], timeline: [] });
    resourceData.set("/api/organizations", { items: [] });

    render(<TaskPage actor={actor} />);

    expect(screen.getByRole("heading", { name: "仕事" })).toBeTruthy();
    expect(screen.getByText("仕事はありません")).toBeTruthy();
  });

  it("offers only non-retired employees in the task request select", () => {
    resourceData.set("/api/tasks?limit=50&offset=0", { items: [], total: 0 });
    resourceData.set("/api/employees", {
      items: [
        {
          id: "employee-working",
          name: "稼働中の AI",
          occupationName: "経理",
          photoKey: null,
          state: "working",
          currentTask: null,
          waitingCount: 0,
          consultingCount: 0,
          idleSince: null,
        },
        {
          id: "employee-retired",
          name: "契約終了の AI",
          occupationName: "経理",
          photoKey: null,
          state: "retired",
          currentTask: null,
          waitingCount: 0,
          consultingCount: 0,
          idleSince: null,
        },
      ],
      timeline: [],
    });
    resourceData.set("/api/organizations", { items: [] });

    render(<TaskPage actor={actor} />);
    fireEvent.click(screen.getByRole("button", { name: "頼む" }));

    const select = screen.getByLabelText("AI社員") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      "employee-working",
    ]);
  });

  it("uses employee departments for the task request and does not fetch all departments", () => {
    resourceData.set("/api/tasks?limit=50&offset=0", { items: [], total: 0 });
    resourceData.set("/api/employees", {
      items: [
        {
          id: "employee-a",
          name: "AI A",
          state: "idle",
          departments: [{ id: "department-a", name: "部署 A" }],
        },
      ],
      timeline: [],
    });

    render(<TaskPage actor={actor} />);
    fireEvent.click(screen.getByRole("button", { name: "頼む" }));

    expect(resourcePaths.has("/api/organizations")).toBe(false);
    expect(
      Array.from(
        (screen.getByLabelText("部署") as HTMLSelectElement).options,
      ).map((option) => option.value),
    ).toEqual(["department-a"]);
  });

  it("shows the customer's question and the options of a consultation", () => {
    resourceData.set("/api/consultations/consult-1", {
      consultation: {
        id: "consult-1",
        tenantId: "tenant",
        taskId: "task-1",
        question: "どちらにしますか",
        answer: null,
        createdAt: "2026-12-30T01:00:00.000Z",
      },
      options: [
        {
          id: "opt-a",
          tenantId: "tenant",
          customerConsultationId: "consult-1",
          label: "A",
          effect: "Aで直す",
        },
      ],
      task: {},
    });

    render(<ConsultationPage actor={actor} consultationId="consult-1" />);

    expect(screen.getByRole("heading", { name: "相談" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "どちらにしますか" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "A を選ぶ" })).toBeTruthy();
  });

  it("opens the consultation list from navigation and links each waiting task", async () => {
    apiRequestMock.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/auth/session") return actor;
      return null;
    });
    resourceData.set("/api/notifications", { items: [], unread: 0 });
    resourceData.set("/api/consultations/open-count", { count: 2 });
    resourceData.set("/api/consultations?limit=20&offset=0", {
      items: [
        {
          id: "consult-open-1",
          taskId: "task-open-1",
          taskTitle: "顧客への提案を確認する",
          question: "提案内容を確認してください",
          employeeName: "AI 花子",
          occupationName: "営業",
          answeredAt: null,
          createdAt: "2026-12-30T01:00:00.000Z",
          stoppedMinutes: 30,
          expectedFinishAt: "2026-12-30T02:30:00.000Z",
        },
        {
          id: "consult-answered-1",
          taskId: "task-answered-1",
          taskTitle: "回答済みの仕事",
          question: "回答済みの質問",
          employeeName: "AI 花子",
          occupationName: "営業",
          answeredAt: "2026-12-30T02:15:00.000Z",
          createdAt: "2026-12-30T02:00:00.000Z",
          stoppedMinutes: 20,
          expectedFinishAt: "2026-12-30T03:00:00.000Z",
        },
      ],
      total: 2,
    });
    resourceData.set("/api/consultations/consult-open-1", {
      consultation: {
        id: "consult-open-1",
        taskId: "task-open-1",
        question: "提案内容を確認してください",
        answer: null,
        createdAt: "2026-12-30T01:00:00.000Z",
      },
      options: [],
      task: { id: "task-open-1", title: "顧客への提案を確認する" },
    });
    window.history.replaceState(null, "", "/tasks");

    render(<App />);

    fireEvent.click(await screen.findByRole("link", { name: /相談/ }));

    expect(await screen.findByRole("heading", { name: "相談" })).toBeTruthy();
    expect(
      screen
        .getAllByRole("link", { name: /顧客への提案を確認する/ })
        .find(
          (link) =>
            link.getAttribute("href") === "/consultations/consult-open-1",
        ),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /回答済みの仕事/ }).getAttribute("href"),
    ).toBe("/consultations/consult-answered-1");
    expect(
      await screen.findByRole("heading", {
        name: "提案内容を確認してください",
      }),
    ).toBeTruthy();
  });

  it("fetches and shows the open consultation count in signed-in navigation", async () => {
    apiRequestMock.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/auth/session") return actor;
      return null;
    });
    resourceData.set("/api/notifications", { items: [], unread: 0 });
    resourceData.set("/api/consultations/open-count", { count: 4 });
    resourceData.set("/api/tasks?limit=50&offset=0", { items: [], total: 0 });
    resourceData.set("/api/employees", { items: [] });
    resourceData.set("/api/organizations", { items: [] });
    window.history.replaceState(null, "", "/tasks");

    render(<App />);

    expect(await screen.findByRole("link", { name: /相談 4/ })).toBeTruthy();
  });

  it("does not render the chat drawer from a query when chat is disabled", async () => {
    apiRequestMock.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/auth/session") return actor;
      if (method === "GET" && path === "/api/features") return { chat: false };
      return null;
    });
    resourceData.set("/api/notifications", { items: [], unread: 0 });
    resourceData.set("/api/tasks?limit=50&offset=0", { items: [], total: 0 });
    window.history.replaceState(null, "", "/tasks?chat=chat-1");

    render(<App />);

    await screen.findByRole("heading", { name: "仕事" });
    expect(resourcePaths.has("/api/chats/chat-1")).toBe(false);
  });

  it("lists audit records returned by GET /api/audit-logs", async () => {
    apiRequestMock.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/auth/session") return actor;
      return null;
    });
    resourceData.set("/api/notifications", { items: [], unread: 0 });
    resourceData.set("/api/audit-logs", {
      items: [{ id: "log-1", action: "ユーザーを招待", actorName: "高橋健一" }],
    });
    window.history.replaceState(null, "", "/audit-logs");

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "操作の記録" }),
    ).toBeTruthy();
    expect(screen.getByText("ユーザーを招待")).toBeTruthy();
  });

  it("routes /users/import to the user import form", async () => {
    apiRequestMock.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/auth/session") return actor;
      return null;
    });
    window.history.replaceState(null, "", "/users/import");

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "ユーザー" }),
    ).toBeTruthy();
    for (const column of ["email", "name", "organization_code", "role_name"]) {
      expect(screen.getByText(column)).toBeTruthy();
    }
  });

  it("keeps /organizations/import limited to department import", async () => {
    apiRequestMock.mockImplementation(async (method: string, path: string) => {
      if (method === "GET" && path === "/api/auth/session") return actor;
      return null;
    });
    window.history.replaceState(null, "", "/organizations/import");

    render(<App />);

    expect(await screen.findByRole("heading", { name: "部署" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "ユーザー" })).toBeNull();
  });

  it("names organizations as 部署", () => {
    render(<OrganizationListPage actor={actor} />);
    expect(screen.getByRole("heading", { name: "部署" })).toBeTruthy();
  });
});

describe("settings, profile, imports and roles", () => {
  it("asks for a two-factor code and completes the second login step", async () => {
    apiRequestMock
      .mockResolvedValueOnce({
        step: "two_factor",
        challengeToken: "challenge",
      })
      .mockResolvedValueOnce(actor);
    render(<SessionCreatePage onSignIn={() => undefined} />);

    fireEvent.change(screen.getByLabelText("メールアドレス"), {
      target: { value: "owner@example.test" },
    });
    fireEvent.change(screen.getByLabelText("パスワード"), {
      target: { value: "password" },
    });
    fireEvent.submit(
      requiredForm(screen.getByRole("button", { name: "ログイン" })),
    );

    expect(await screen.findByLabelText("二要素認証コード")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("二要素認証コード"), {
      target: { value: "123456" },
    });
    fireEvent.submit(
      requiredForm(screen.getByRole("button", { name: "確認" })),
    );

    await vi.waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith(
        "POST",
        "/api/auth/two-factor",
        {
          challengeToken: "challenge",
          code: "123456",
        },
      ),
    );
  });

  it("sets up, confirms and disables two-factor authentication from the profile", async () => {
    apiRequestMock
      .mockResolvedValueOnce({
        secret: "BASE32SECRET",
        otpauthUri: "otpauth://totp/test",
      })
      .mockResolvedValueOnce({ recoveryCodes: ["ABCDE-FGHIJ"] })
      .mockResolvedValueOnce(null);
    render(<ProfilePage actor={actor} onActorChange={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "二要素認証を設定" }));
    expect(await screen.findByText("BASE32SECRET")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("二要素認証コード"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "二要素認証を確認" }));
    expect(await screen.findByText("ABCDE-FGHIJ")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("二要素認証コード"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "二要素認証を無効化" }));

    await vi.waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith(
        "DELETE",
        "/api/profile/two-factor",
        {
          code: "654321",
        },
      ),
    );
  });

  it("uploads a tenant logo and saves the company name", async () => {
    resourceData.set("/api/settings", { name: "星川工房株式会社" });
    apiRequestMock.mockResolvedValue({ name: "新しい会社" });
    render(<TenantSettingsPage />);

    fireEvent.change(screen.getByLabelText("会社ロゴ"), {
      target: {
        files: [new File(["logo"], "logo.png", { type: "image/png" })],
      },
    });
    fireEvent.change(screen.getByLabelText("テナント名"), {
      target: { value: "新しい会社" },
    });
    fireEvent.submit(requiredForm(screen.getByLabelText("テナント名")));

    await vi.waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        "PUT",
        "/api/tenant/logo",
        expect.any(FormData),
      );
      expect(apiRequestMock).toHaveBeenCalledWith("PUT", "/api/settings", {
        name: "新しい会社",
      });
    });
  });

  it("saves the chosen notification channels from the profile", async () => {
    resourceData.set("/api/profile/notification-preference", {
      inApp: true,
      email: true,
    });
    apiRequestMock.mockResolvedValue(null);
    render(<ProfilePage actor={actor} onActorChange={() => undefined} />);

    fireEvent.click(screen.getByLabelText("メール"));
    fireEvent.click(
      screen.getByRole("button", { name: "知らせの受け方を保存" }),
    );

    await vi.waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith(
        "PUT",
        "/api/profile/notification-preference",
        { inApp: true, email: false },
      ),
    );
  });

  it("does not let the last notification channel be turned off", async () => {
    resourceData.set("/api/profile/notification-preference", {
      inApp: true,
      email: false,
    });
    render(<ProfilePage actor={actor} onActorChange={() => undefined} />);

    const inApp = screen.getByLabelText("画面の知らせ") as HTMLInputElement;
    expect(inApp.checked).toBe(true);
    expect(inApp.disabled).toBe(true);
    expect((screen.getByLabelText("メール") as HTMLInputElement).disabled).toBe(
      false,
    );
  });

  it("uploads a profile photo", async () => {
    apiRequestMock.mockResolvedValue(actor);
    render(<ProfilePage actor={actor} onActorChange={() => undefined} />);
    fireEvent.change(screen.getByLabelText("写真"), {
      target: {
        files: [new File(["photo"], "photo.png", { type: "image/png" })],
      },
    });
    fireEvent.submit(requiredForm(screen.getByLabelText("写真")));

    await vi.waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith(
        "PUT",
        "/api/profile/photo",
        expect.any(FormData),
      ),
    );
  });

  it("shows the user CSV header hint email,name,organization_code,role_name", () => {
    render(<FileImportPage actor={actor} />);
    expect(screen.getByText("email")).toBeTruthy();
    expect(screen.getByText("name")).toBeTruthy();
    expect(screen.getByText("organization_code")).toBeTruthy();
    expect(screen.getByText("role_name")).toBeTruthy();
  });

  it("posts the user CSV and displays row errors", async () => {
    apiRequestMock.mockRejectedValue(
      new ApiError(422, "取り込みに失敗しました", [
        { line: 2, message: "role_name が不正です" },
      ]),
    );
    render(<FileImportPage actor={actor} />);
    const userForm = requiredForm(
      screen.getByRole("heading", { name: "ユーザー" }),
    );
    fireEvent.change(requiredFileInput(userForm), {
      target: {
        files: [
          new File(["email,name,organization_code,role_name"], "users.csv"),
        ],
      },
    });
    fireEvent.submit(userForm);

    expect((await screen.findByRole("alert")).textContent).toContain("2 行目");
    expect(apiRequestMock).toHaveBeenCalledWith(
      "POST",
      "/api/imports/users",
      expect.any(FormData),
    );
  });

  it("shows the organization import parent_code header", () => {
    render(<FileImportPage actor={actor} />);
    expect(screen.getByText("parent_code")).toBeTruthy();
  });

  it("offers a parent department when creating an organization", () => {
    render(<OrganizationListPage actor={actor} />);
    expect(screen.getByLabelText("親部署")).toBeTruthy();
  });

  it("offers exactly the eight Japanese permission scope names", () => {
    resourceData.set("/api/roles", { items: [] });
    resourceData.set("/api/permission-scopes", {
      items: [
        ["task_view", "仕事の閲覧"],
        ["task_request", "仕事の依頼"],
        ["employee_management", "AI社員の管理"],
        ["employment_contract_management", "採用と契約"],
        ["user_role_management", "ユーザーとロール"],
        ["organization_management", "部署の管理"],
        ["tenant_settings", "会社の設定"],
        ["audit_log_view", "操作の記録"],
      ].map(([code, name]) => ({ code, name })),
    });
    render(<RoleFormPage roleId={null} />);
    const names = [
      "仕事の閲覧",
      "仕事の依頼",
      "AI社員の管理",
      "採用と契約",
      "ユーザーとロール",
      "部署の管理",
      "会社の設定",
      "操作の記録",
    ];
    expect(screen.getAllByRole("checkbox")).toHaveLength(8);
    for (const name of names) expect(screen.getByText(name)).toBeTruthy();
  });
});
