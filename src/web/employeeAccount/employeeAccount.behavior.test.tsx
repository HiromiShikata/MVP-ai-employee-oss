import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChannelTargetForm } from "./adapter/presentation/ChannelTargetForm";
import { ExternalServiceAccountCard } from "./adapter/presentation/ExternalServiceAccountCard";
import { selectedTargetsOf } from "./domain/employeeAccount";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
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
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

const connectedItem = {
  account: {
    id: "acc-1",
    externalServiceId: "slack",
    displayName: "AI社員",
    status: "connected" as const,
    disconnectReason: null,
  },
  targets: [
    {
      externalChannelId: "C1",
      externalChannelName: "general",
      organizationId: "org-1",
    },
  ],
};

const disconnectedItem = {
  ...connectedItem,
  account: {
    ...connectedItem.account,
    status: "disconnected" as const,
    disconnectReason: "token_revoked" as const,
  },
};

const cardProps = {
  serviceName: "Slack",
  onConnect: () => {},
  onChooseChannels: () => {},
  channelsOpen: false,
  pending: false,
};

afterEach(() => cleanup());

describe("ExternalServiceAccountCard", () => {
  it.each([
    ["not connected", null, "つなぐ", null],
    [
      "disconnected with its reason",
      disconnectedItem,
      "つなぎ直す",
      "パスワードの変更などで取り消されました",
    ],
  ])(
    "shows the connect action when %s",
    (_label, item, buttonName, reasonText) => {
      const onConnect = vi.fn();
      render(
        <ExternalServiceAccountCard
          {...cardProps}
          item={item}
          onConnect={onConnect}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: buttonName }));
      expect(onConnect).toHaveBeenCalledTimes(1);
      if (reasonText === null) {
        expect(screen.queryByText("理由")).toBeNull();
      } else {
        expect(screen.getByText(reasonText)).toBeTruthy();
      }
    },
  );

  it("opens the channel choice when connected and shows the saved channels", () => {
    const onChooseChannels = vi.fn();
    render(
      <ExternalServiceAccountCard
        {...cardProps}
        item={connectedItem}
        onChooseChannels={onChooseChannels}
      />,
    );
    expect(screen.getByText("general")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "チャンネル" }));
    expect(onChooseChannels).toHaveBeenCalledTimes(1);
  });
});

describe("ChannelTargetForm", () => {
  const channels = [
    { id: "C1", name: "general" },
    { id: "C2", name: "sales" },
  ];
  const organizations = [{ id: "org-1", name: "営業" }];
  const formProps = {
    channels,
    organizations,
    selected: { C1: "org-1" },
    pending: false,
    failure: null,
    onToggle: () => {},
    onOrganizationChange: () => {},
    onSave: () => {},
  };

  it("reports channel toggles and disables the department choice of unchecked channels", () => {
    const onToggle = vi.fn();
    render(<ChannelTargetForm {...formProps} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "#sales" }));
    expect(onToggle).toHaveBeenCalledWith("C2", true);
    const salesSelect = screen.getByRole("combobox", { name: "#sales の部署" });
    expect((salesSelect as HTMLSelectElement).disabled).toBe(true);
    expect(
      (
        screen.getByRole("combobox", {
          name: "#general の部署",
        }) as HTMLSelectElement
      ).disabled,
    ).toBe(false);
  });

  it("reports the department chosen for a checked channel and saves", () => {
    const onOrganizationChange = vi.fn();
    const onSave = vi.fn();
    render(
      <ChannelTargetForm
        {...formProps}
        onOrganizationChange={onOrganizationChange}
        onSave={onSave}
      />,
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "#general の部署" }),
      {
        target: { value: "org-1" },
      },
    );
    expect(onOrganizationChange).toHaveBeenCalledWith("C1", "org-1");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe("selectedTargetsOf", () => {
  const channels = [
    { id: "C1", name: "general" },
    { id: "C2", name: "sales" },
  ];
  it.each([
    [{}, []],
    [
      { C2: "org-2" },
      [
        {
          externalChannelId: "C2",
          externalChannelName: "sales",
          organizationId: "org-2",
        },
      ],
    ],
    [
      { C1: "", C9: "org-9" },
      [
        {
          externalChannelId: "C1",
          externalChannelName: "general",
          organizationId: "",
        },
      ],
    ],
  ])("maps the selected channels %j to targets", (selected, expected) => {
    expect(selectedTargetsOf(selected, channels)).toEqual(expected);
  });
});
