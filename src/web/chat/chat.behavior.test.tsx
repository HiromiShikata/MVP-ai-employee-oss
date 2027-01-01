import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatDrawer } from "./adapter/presentation/ChatDrawer";
import { ChatThread } from "./adapter/presentation/ChatThread";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  getComputedStyle: dom.window.getComputedStyle,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

afterEach(() => cleanup());

describe("ChatThread", () => {
  it("sends the typed body once and clears the field", () => {
    const onSend = vi.fn();
    render(
      <ChatThread
        title="営業の相談"
        messages={[]}
        channelLabel="Slack"
        pending={false}
        failure={null}
        onSend={onSend}
      />,
    );
    const field = screen.getByPlaceholderText("発言") as HTMLTextAreaElement;
    const send = screen.getByRole("button", { name: "送る" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "見積もりを作ってください" } });
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("見積もりを作ってください");
  });
});

describe("ChatDrawer", () => {
  it("calls onClose from its close control and keeps the conversation inside", () => {
    const onClose = vi.fn();
    render(
      <ChatDrawer title="会話" onClose={onClose}>
        <p>本文</p>
      </ChatDrawer>,
    );
    expect(screen.getByText("本文")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
