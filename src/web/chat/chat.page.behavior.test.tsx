import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/chats",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  getComputedStyle: dom.window.getComputedStyle,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});

const { cleanup, fireEvent, render, screen, waitFor, within } = await import(
  "@testing-library/react"
);
const useResource = vi.hoisted(() => vi.fn());
const apiRequest = vi.hoisted(() => vi.fn());
vi.mock("../shared/adapter/repository/useResource", () => ({ useResource }));
vi.mock("../shared/adapter/repository/apiClient", () => ({ apiRequest }));

import { ChatPage } from ".";
import { ChatList } from "./adapter/presentation/ChatList";

const actor = {
  id: "user-1",
  name: "中村葵",
  email: "owner-c@example.test",
  tenantId: "tenant-1",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: false,
  permissions: ["task_request", "task_view"],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ChatList", () => {
  it("links each chat and marks the selected chat as the current page", () => {
    render(
      <ChatList
        selectedChatId="chat-1"
        items={[
          {
            id: "chat-1",
            title: "1 対 1",
            employeeId: "employee-1",
            employeeName: "AI社員A",
            lastMessage: {
              body: "相談を受けました",
              createdAt: "2026-12-30T00:00:00.000Z",
              senderKind: "employee",
            },
          },
        ]}
      />,
    );

    const link = screen.getByRole("link", { name: /AI社員A.*1 対 1/ });
    expect(link.getAttribute("href")).toBe("/chats/chat-1");
    expect(link.getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("相談を受けました")).toBeTruthy();
  });
});

describe("ChatPage", () => {
  it("lists chats and displays the selected thread on /chats", async () => {
    useResource.mockImplementation((path: string) => {
      if (path === "/api/chats") {
        return {
          data: {
            items: [
              {
                id: "chat-1",
                title: "相談",
                employeeId: "employee-1",
                employeeName: "AI社員A",
                occupationName: "技術者",
                photoKey: null,
                externalChannelId: null,
                direct: false,
                lastMessage: null,
              },
            ],
          },
          error: null,
          reload: vi.fn(),
        };
      }
      return {
        data: {
          chat: {
            id: "chat-1",
            title: "相談",
            employeeId: "employee-1",
            externalChannelId: null,
          },
          messages: [],
          account: null,
          employee: {
            id: "employee-1",
            name: "AI社員A",
            occupationName: "技術者",
            photoKey: null,
          },
        },
        error: null,
        reload: vi.fn(),
      };
    });

    render(<ChatPage actor={actor} />);

    expect(
      await screen.findByRole("heading", { name: "AI社員A" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "相談" })).toBeTruthy();
  });

  it("requests the unfiltered chat list without employeeId", async () => {
    useResource.mockReturnValue({
      data: { items: [] },
      error: null,
      reload: vi.fn(),
    });

    render(<ChatPage actor={actor} />);

    expect(useResource).toHaveBeenCalledWith("/api/chats");
  });

  it("offers the logged-in user a Slack connection and starts OAuth", async () => {
    useResource.mockImplementation((path: string) => {
      if (path === "/api/user-external-services/slack") {
        return { data: { connected: false }, error: null, reload: vi.fn() };
      }
      return { data: { items: [] }, error: null, reload: vi.fn() };
    });
    apiRequest.mockResolvedValue({
      authorizeUrl: "https://slack.test/authorize",
    });
    render(<ChatPage actor={actor} />);

    const connect = await screen.findByRole("button", {
      name: "自分の Slack をつなぐ",
    });
    fireEvent.click(connect);
    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        "POST",
        "/api/user-external-services/slack/connect",
      );
    });
  });

  it("creates and selects the employee direct chat for employeeId", async () => {
    useResource.mockReturnValue({
      data: { items: [] },
      error: null,
      reload: vi.fn(),
    });
    apiRequest.mockResolvedValue({ chat: { id: "direct-1" } });

    render(<ChatPage actor={actor} employeeId="employee-1" />);

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        "POST",
        "/api/employees/employee-1/chats/direct",
      );
    });
  });

  it("keeps the direct thread selected while showing every employee chat", async () => {
    useResource.mockImplementation((path: string) => {
      if (path === "/api/chats?employee=employee-1") {
        return {
          data: {
            items: [
              {
                id: "listed-1",
                title: "先に表示された会話",
                employeeId: "employee-1",
                employeeName: "AI社員A",
                lastMessage: {
                  body: "先の発言",
                  createdAt: "2026-12-30T00:00:00.000Z",
                  senderKind: "employee",
                },
              },
              {
                id: "direct-1",
                title: "直接相談",
                employeeId: "employee-1",
                employeeName: "AI社員A",
                lastMessage: {
                  body: "直接の発言",
                  createdAt: "2026-12-30T00:00:00.000Z",
                  senderKind: "employee",
                },
              },
            ],
          },
          error: null,
          reload: vi.fn(),
        };
      }
      if (path === "/api/chats/direct-1") {
        return {
          data: {
            chat: {
              id: "direct-1",
              title: "直接相談",
              employeeId: "employee-1",
              externalChannelId: null,
            },
            messages: [],
            account: null,
            employee: {
              id: "employee-1",
              name: "AI社員A",
              occupationName: "技術者",
              photoKey: null,
            },
          },
          error: null,
          reload: vi.fn(),
        };
      }
      return { data: null, error: null, reload: vi.fn() };
    });
    apiRequest.mockResolvedValue({ chat: { id: "direct-1" } });

    render(<ChatPage actor={actor} employeeId="employee-1" />);

    const chatList = await screen.findByRole("navigation", {
      name: "会話一覧",
    });
    const rows = within(chatList).getAllByRole("link");
    expect(useResource).toHaveBeenCalledWith("/api/chats?employee=employee-1");
    expect(rows).toHaveLength(2);
    await waitFor(() => {
      expect(
        within(chatList)
          .getByRole("link", { name: /AI社員A.*直接相談/ })
          .getAttribute("aria-current"),
      ).toBe("page");
    });
    expect(within(chatList).getByText("先に表示された会話")).toBeTruthy();
    expect(within(chatList).getByText("先の発言")).toBeTruthy();
  });

  it("renders every employee chat row with its employee, title, and last message", async () => {
    const items = [
      {
        id: "direct-1",
        title: "直接相談",
        employeeId: "employee-1",
        employeeName: "AI社員A",
        lastMessage: {
          body: "直接の発言",
          createdAt: "2026-12-30T00:00:00.000Z",
          senderKind: "employee" as const,
        },
      },
      {
        id: "chat-2",
        title: "進捗確認",
        employeeId: "employee-1",
        employeeName: "AI社員A",
        lastMessage: {
          body: "進捗を確認しました",
          createdAt: "2026-12-30T00:00:00.000Z",
          senderKind: "user" as const,
        },
      },
    ];
    useResource.mockImplementation((path: string) => {
      if (path === "/api/chats?employee=employee-1") {
        return { data: { items }, error: null, reload: vi.fn() };
      }
      if (path === "/api/chats/direct-1") {
        return {
          data: {
            chat: {
              id: "direct-1",
              title: "直接相談",
              employeeId: "employee-1",
              externalChannelId: null,
            },
            messages: [],
            account: null,
            employee: {
              id: "employee-1",
              name: "AI社員A",
              occupationName: "技術者",
              photoKey: null,
            },
          },
          error: null,
          reload: vi.fn(),
        };
      }
      return { data: null, error: null, reload: vi.fn() };
    });
    apiRequest.mockResolvedValue({ chat: { id: "direct-1" } });

    render(<ChatPage actor={actor} employeeId="employee-1" />);

    const chatList = await screen.findByRole("navigation", {
      name: "会話一覧",
    });
    const rows = within(chatList).getAllByRole("link");
    expect(useResource).toHaveBeenCalledWith("/api/chats?employee=employee-1");
    expect(rows).toHaveLength(items.length);
    expect(screen.getByText(`${items.length}件`)).toBeTruthy();
    await waitFor(() => {
      expect(
        within(chatList)
          .getByRole("link", { name: /AI社員A.*直接相談/ })
          .getAttribute("aria-current"),
      ).toBe("page");
    });
    for (const item of items) {
      const row = rows.find(
        (candidate) => candidate.getAttribute("href") === `/chats/${item.id}`,
      );
      expect(row).toBeTruthy();
      expect(
        within(row as HTMLElement).getAllByText(item.employeeName).length,
      ).toBeGreaterThan(0);
      expect(within(row as HTMLElement).getByText(item.title)).toBeTruthy();
      expect(
        within(row as HTMLElement).getByText(item.lastMessage.body),
      ).toBeTruthy();
    }
  });

  it("shows the employee name and occupation in the direct thread header", async () => {
    useResource.mockImplementation((path: string) => {
      if (path.includes("/api/chats/direct-1")) {
        return {
          data: {
            chat: {
              id: "direct-1",
              title: "直接相談",
              employeeId: "employee-1",
              externalChannelId: null,
            },
            messages: [],
            account: null,
            employee: {
              id: "employee-1",
              name: "AI社員A",
              occupationName: "技術者",
              photoKey: null,
            },
          },
          error: null,
          reload: vi.fn(),
        };
      }
      return {
        data: {
          items: [
            {
              id: "direct-1",
              title: "直接相談",
              employeeId: "employee-1",
              employeeName: "AI社員A",
              occupationName: "技術者",
              photoKey: null,
              externalChannelId: null,
              direct: true,
              lastMessage: null,
            },
          ],
        },
        error: null,
        reload: vi.fn(),
      };
    });
    apiRequest.mockResolvedValue({ chat: { id: "direct-1" } });

    render(<ChatPage actor={actor} employeeId="employee-1" />);

    const threadHeader = (
      await screen.findByRole("heading", { name: "AI社員A" })
    ).parentElement;
    expect(threadHeader).not.toBeNull();
    expect(
      within(threadHeader as HTMLElement).getByText("AI社員A"),
    ).toBeTruthy();
    expect(
      within(threadHeader as HTMLElement).getByText("技術者"),
    ).toBeTruthy();
  });

  it("shows the direct-chat creation error", async () => {
    useResource.mockReturnValue({
      data: { items: [] },
      error: null,
      reload: vi.fn(),
    });
    apiRequest.mockRejectedValue(new Error("直接チャットを作成できません"));

    render(<ChatPage actor={actor} employeeId="employee-1" />);

    expect(
      await screen.findByText("直接チャットを作成できません"),
    ).toBeTruthy();
  });

  it("labels an employee message with employee.name when no account is connected", async () => {
    useResource.mockImplementation((path: string) => {
      if (path.includes("/api/chats/chat-1")) {
        return {
          data: {
            chat: {
              id: "chat-1",
              title: "相談",
              employeeId: "employee-1",
              externalChannelId: null,
            },
            messages: [
              {
                id: "message-1",
                body: "対応しました",
                createdAt: "2026-12-30T00:00:00.000Z",
                senderKind: "employee",
              },
            ],
            account: null,
            employee: {
              id: "employee-1",
              name: "AI社員A",
              occupationName: "技術者",
              photoKey: null,
            },
          },
          error: null,
          reload: vi.fn(),
        };
      }
      return {
        data: {
          items: [
            {
              id: "chat-1",
              title: "相談",
              employeeId: "employee-1",
              employeeName: "AI社員A",
              occupationName: "技術者",
              photoKey: null,
              externalChannelId: null,
              direct: false,
              lastMessage: null,
            },
          ],
        },
        error: null,
        reload: vi.fn(),
      };
    });

    render(<ChatPage actor={actor} selectedChatId="chat-1" />);

    expect(await screen.findByText("対応しました")).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: "発言" })).getByText("AI社員A"),
    ).toBeTruthy();
  });
});
