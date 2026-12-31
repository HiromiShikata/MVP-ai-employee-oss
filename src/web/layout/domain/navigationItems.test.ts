import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import { navigationItems } from "./navigationItems";

const actor = (
  permissions: Actor["permissions"],
  isSuperAdmin = false,
): Actor => ({
  id: "actor",
  name: "Actor",
  email: "actor@example.test",
  tenantId: isSuperAdmin ? null : "tenant-a",
  tenantName: isSuperAdmin ? null : "Tenant A",
  isSuperAdmin,
  isOwner: false,
  permissions,
});

describe("navigationItems", () => {
  it("returns tenant navigation in contract order and only for held scopes", () => {
    expect(
      navigationItems(
        actor([
          "audit_log_view",
          "task_view",
          "tenant_settings",
          "user_role_management",
        ]),
      ),
    ).toEqual([
      { label: "社員", path: "/employees" },
      { label: "仕事", path: "/tasks" },
      { label: "会話", path: "/chats" },
      { label: "ユーザー", path: "/users" },
      { label: "ロール", path: "/roles" },
      { label: "設定", path: "/settings" },
      { label: "操作の記録", path: "/audit-logs" },
    ]);
  });

  it("returns the operator navigation for SuperAdmin instead of tenant navigation", () => {
    expect(navigationItems(actor([], true))).toEqual([
      { label: "会社", path: "/operator/tenants" },
      { label: "役割と月給", path: "/operator/occupations" },
      { label: "費用", path: "/operator/costs" },
      { label: "相談", path: "/operator/consultations" },
    ]);
  });
});
