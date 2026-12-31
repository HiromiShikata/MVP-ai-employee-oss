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
const { cleanup, render, screen } = await import("@testing-library/react");

vi.mock("../shared/adapter/repository/useResource", () => ({
  useResource: vi.fn(),
}));

import { AppLayout } from "./adapter/presentation/AppLayout";

const actor = {
  id: "actor",
  name: "Actor",
  email: "actor@example.test",
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: false,
  permissions: ["task_view"],
} as const;

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("foundation layout", () => {
  it("renders only navigation granted by the actor", () => {
    render(
      <AppLayout
        actor={actor}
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
    expect(screen.queryByRole("link", { name: "設定" })).toBeNull();
  });

  it("renders an icon for each navigation entry and displays positive counts", () => {
    const { container } = render(
      <AppLayout
        actor={{ ...actor, isOwner: true }}
        pathname="/"
        notifications={[]}
        unread={0}
        counts={{ consultation: 3, notification: 2 }}
        onNotificationRead={() => undefined}
        onLogout={() => undefined}
      >
        <div />
      </AppLayout>,
    );
    expect(container.querySelectorAll("nav svg").length).toBeGreaterThanOrEqual(
      10,
    );
    expect(screen.getByRole("link", { name: /相談 3/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /通知/ }).textContent).toContain(
      "2",
    );
  });

  it("does not render consultation or notification badges for zero counts", () => {
    render(
      <AppLayout
        actor={{ ...actor, isOwner: true }}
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
    expect(screen.getByRole("link", { name: "相談" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /通知/ }).textContent,
    ).not.toContain("0");
  });
});
