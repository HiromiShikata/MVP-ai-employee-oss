import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { AUDIT_OPERATION_LABELS } from "@/domain/entity/auditLog";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
});
const { cleanup, render, screen } = await import("@testing-library/react");

import { AuditLogList } from "./AuditLogList";

afterEach(() => cleanup());

describe("AuditLogList", () => {
  it("renders each operation label, actor name, and Tokyo time", () => {
    render(
      <AuditLogList
        items={[
          {
            id: "log-a",
            tenantId: "tenant-a",
            actorUserId: "actor-a",
            actorName: "佐藤花子",
            operation: "tenant.settings_update",
            objectType: "Tenant",
            objectId: "tenant-a",
            outcome: "succeeded",
            occurredAt: "2026-12-31T15:00:00.000Z",
          },
          {
            id: "log-b",
            tenantId: "tenant-a",
            actorUserId: null,
            actorName: null,
            operation: "session.delete",
            objectType: "User",
            objectId: null,
            outcome: "succeeded",
            occurredAt: "2026-01-02T00:05:00.000Z",
          },
        ]}
      />,
    );

    expect(
      screen.getByText(AUDIT_OPERATION_LABELS.tenant.settings_update),
    ).toBeTruthy();
    expect(screen.getByText("佐藤花子")).toBeTruthy();
    expect(screen.getByText("2027/01/01 00:00")).toBeTruthy();
    expect(
      screen.getByText(AUDIT_OPERATION_LABELS["session.delete"]),
    ).toBeTruthy();
    expect(screen.getByText("2026/01/02 09:05")).toBeTruthy();
  });
});
