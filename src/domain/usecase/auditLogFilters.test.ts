import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import type { AuditLog, AuditOperation } from "@/domain/entity/auditLog";
import type { AuditLogRepository } from "@/domain/usecase/adapter-interface/repository/auditLogRepository";
import { auditLogList } from "@/domain/usecase/auditLogUseCase";

const owner: Actor = {
  id: "owner-a",
  name: "Owner A",
  email: "owner-a@example.test",
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

const row: AuditLog = {
  id: "log-a",
  tenantId: "tenant-a",
  actorUserId: "actor-a",
  operation: "tenant.settings_update",
  objectType: "Tenant",
  objectId: "tenant-a",
  outcome: "succeeded",
  occurredAt: "2026-12-31T15:00:00.000Z",
};

describe("auditLogList filter and actor data contract", () => {
  it("passes user and operation filters, preserves actor names, and scopes actors to the owner tenant", async () => {
    const list = vi.fn(async () => ({
      items: [{ ...row, actorName: "佐藤花子" }],
      total: 1,
    }));
    const listActors = vi.fn(async (tenantId: string) =>
      tenantId === "tenant-a"
        ? [{ id: "actor-a", name: "佐藤花子" }]
        : [{ id: "actor-b", name: "別会社の人" }],
    );
    const auditLogs = {
      list,
      listActors,
    } as unknown as AuditLogRepository;

    const result = await auditLogList(
      { auditLogs, now: () => new Date("2027-01-01T00:00:00.000Z") },
      owner,
      {
        fromUtc: "2026-12-01T00:00:00.000Z",
        toUtc: "2027-01-31T23:59:59.999Z",
        userId: "actor-a",
        operation: "tenant.settings_update" as AuditOperation,
        limit: 10,
        offset: 0,
      },
    );

    expect(list).toHaveBeenCalledWith({
      tenantId: "tenant-a",
      fromUtc: "2026-12-01T00:00:00.000Z",
      toUtc: "2027-01-31T23:59:59.999Z",
      userId: "actor-a",
      operation: "tenant.settings_update",
      limit: 10,
      offset: 0,
    });
    expect(listActors).toHaveBeenCalledWith("tenant-a");
    expect(result.items[0]?.actorName).toBe("佐藤花子");
    expect(result.actors).toEqual([{ id: "actor-a", name: "佐藤花子" }]);
    expect(result.actors).not.toContainEqual({
      id: "actor-b",
      name: "別会社の人",
    });
  });
});
