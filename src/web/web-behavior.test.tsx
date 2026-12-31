import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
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
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
const { cleanup, fireEvent, render, screen, waitFor } = await import(
  "@testing-library/react"
);

vi.mock("./shared/adapter/repository/useResource", () => ({
  useResource: vi.fn(),
}));
vi.mock("./shared/adapter/repository/apiClient", async (importOriginal) => ({
  ...(await importOriginal()),
  apiRequest: vi.fn(),
}));

import { App } from "./App";
import { AppLayout } from "./layout/adapter/presentation/AppLayout";
import { OrganizationListPage } from "./organization";
import { RoleListPage } from "./role";
import { RoleList } from "./role/adapter/presentation/RoleList";
import { ApiError, apiRequest } from "./shared/adapter/repository/apiClient";
import { useResource } from "./shared/adapter/repository/useResource";
import { TenantListPage } from "./tenant";
import { UserListPage } from "./user";
import { UserInvitationAcceptForm } from "./userInvitation/adapter/presentation/UserInvitationAcceptForm";

const actor = {
  id: "actor",
  name: "利用者",
  email: "actor@example.com",
  tenantId: "tenant",
  tenantName: "テナント",
  isSuperAdmin: false,
  isOwner: false,
  permissions: [],
} as const;

const owner = { ...actor, isOwner: true } as const;
const superAdmin = {
  ...actor,
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
} as const;

function renderLayout(currentActor: typeof actor) {
  return render(
    <AppLayout
      actor={currentActor}
      pathname="/"
      notifications={[]}
      unread={0}
      onNotificationRead={() => undefined}
      onLogout={() => undefined}
    >
      <div />
    </AppLayout>,
  );
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("role behavior", () => {
  it("keeps only the fixed Owner role without edit or delete navigation", () => {
    render(
      <RoleList
        roles={[
          {
            id: "owner",
            name: "Owner",
            fixed: 1,
            permissionCodes: [],
            customerIds: [],
          },
          {
            id: "reviewer",
            name: "Reviewer",
            fixed: 0,
            permissionCodes: [],
            customerIds: [],
          },
        ]}
        permissionScopes={[]}
        editable
      />,
    );

    expect(screen.getByText("Owner").closest("a")).toBeNull();
    expect(
      screen.getByRole("link", { name: /Reviewer/ }).getAttribute("href"),
    ).toBe("/roles/reviewer");
  });
});

describe("list pages", () => {
  it.each([
    ["ユーザー", "ユーザーはありません", UserListPage, { search: "" }],
    ["部署", "部署はありません", OrganizationListPage, { actor: owner }],
    ["ロールと権限", "ロールはありません", RoleListPage, { actor: owner }],
    ["会社", "会社はありません", TenantListPage, undefined],
  ])(
    "shows a heading and empty state for %s",
    (heading, emptyText, Page, props) => {
      vi.mocked(useResource).mockReturnValue({
        data: { items: [] },
        error: null,
        reload: async () => undefined,
      });

      render(<Page {...(props ?? {})} />);

      expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
      expect(screen.getByText(emptyText)).toBeTruthy();
    },
  );
});

describe("invitation acceptance", () => {
  it("requires consent and submits agreedToPrivacyPolicy", () => {
    const onSubmit = vi.fn();
    render(
      <UserInvitationAcceptForm
        invitation={{
          email: "invitee@example.com",
          name: "招待ユーザー",
          tenantName: "テナント",
        }}
        pending={false}
        failure={null}
        onSubmit={onSubmit}
      />,
    );

    expect(
      screen
        .getByRole("link", { name: "個人情報の取り扱い" })
        .getAttribute("href"),
    ).toBe("/privacy");
    const consent = screen.getByRole("checkbox");
    expect(consent).toHaveProperty("required", true);
    fireEvent.click(consent);
    fireEvent.change(screen.getByLabelText("パスワード（8 文字以上）"), {
      target: { value: "password" },
    });
    const form = screen
      .getByRole("button", { name: "アカウントを登録" })
      .closest("form");
    if (form === null) {
      throw new Error("Account registration form was not rendered");
    }
    fireEvent.submit(form);

    expect(onSubmit).toHaveBeenCalledWith({
      name: "招待ユーザー",
      password: "password",
      agreedToPrivacyPolicy: true,
    });
  });
});

describe("navigation and public routes", () => {
  it.each([false, true])(
    "shows chat entry points only when the chat feature is %s",
    async (chat) => {
      window.history.replaceState(null, "", "/employees/employee-1");
      vi.mocked(apiRequest).mockImplementation(async (_method, path) => {
        if (path === "/api/auth/session") return owner;
        if (path === "/api/features") return { chat };
        throw new Error(`Unexpected API request: ${path}`);
      });
      vi.mocked(useResource).mockImplementation((path: string) => {
        if (path === "/api/notifications") {
          return {
            data: { items: [], unread: 0 },
            error: null,
            reload: vi.fn(),
          };
        }
        if (path === "/api/employees/employee-1") {
          return {
            data: {
              employee: {
                id: "employee-1",
                name: "AI社員A",
                occupationName: "技術者",
                state: "idle",
                photoKey: null,
                currentTask: null,
              },
              currentSteps: [],
              waiting: [],
              consulting: [],
              finished: [],
              timeline: [],
            },
            error: null,
            reload: vi.fn(),
          };
        }
        return { data: { count: 0 }, error: null, reload: vi.fn() };
      });

      render(<App />);

      expect(
        await screen.findByRole("heading", { name: "AI社員A" }),
      ).toBeTruthy();
      if (chat) {
        expect(screen.getByRole("link", { name: "会話" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "会話を開く" })).toBeTruthy();
      } else {
        expect(screen.queryByRole("link", { name: "会話" })).toBeNull();
        expect(screen.queryByRole("link", { name: "会話を開く" })).toBeNull();
      }
    },
  );

  it("offers operator navigation to SuperAdmin but not tenant management", () => {
    renderLayout(superAdmin);

    expect(
      screen.getByRole("link", { name: "会社" }).getAttribute("href"),
    ).toBe("/operator/tenants");
    expect(screen.queryByRole("link", { name: "ユーザー" })).toBeNull();
  });

  it("does not offer user management without permission and gives Owner all management links", () => {
    const noPermission = renderLayout(actor);
    expect(noPermission.queryByRole("link", { name: "ユーザー" })).toBeNull();
    noPermission.unmount();

    renderLayout(owner);
    for (const label of ["ユーザー", "ロール", "部署", "設定"]) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
  });

  it("shows login at root for unauthenticated visitors and keeps privacy public", async () => {
    vi.mocked(apiRequest).mockRejectedValue(new ApiError(401, "unauthorized"));
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "ログイン" }),
    ).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe("/login"));

    window.history.replaceState(null, "", "/privacy");
    cleanup();
    render(<App />);
    expect(
      await screen.findByRole(
        "heading",
        { name: "個人情報の取り扱い" },
        { timeout: 10000 },
      ),
    ).toBeTruthy();
  });
});
