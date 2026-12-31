import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import type { Dependencies } from "@/domain/usecase/dependencies";
import { tenantCreate } from "@/domain/usecase/tenantUseCase";

const admin: Actor = {
  id: "operator",
  name: "高橋健一",
  email: "operator@example.test",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};
const user: Actor = {
  ...admin,
  tenantId: "tenant",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: true,
};

function memoryDependencies() {
  const invitations: unknown[] = [];
  const send = vi.fn();
  const dependencies = {
    now: () => new Date("2026-12-30T00:00:00.000Z"),
    origin: "https://example.test",
    users: { findByEmail: async () => null },
    tenants: {
      createWithOwner: async () => ({
        id: "tenant-id",
        name: "星川工房株式会社",
      }),
    },
    userInvitations: {
      replace: async (invitation: unknown) => invitations.push(invitation),
    },
    mailer: { isAvailable: () => true, sendUserInvitation: send },
  } as unknown as Dependencies;
  return { dependencies, invitations, send };
}

describe("tenantCreate", () => {
  it("mails the Owner a seven-day invitation and does not return its token", async () => {
    const memory = memoryDependencies();
    const result = await tenantCreate(memory.dependencies, admin, {
      name: "星川工房株式会社",
      ownerName: "高橋健一",
      ownerEmail: "owner@example.test",
    });
    expect(result).toMatchObject({ name: "星川工房株式会社" });
    expect(result).not.toHaveProperty("invitationPath");
    expect(result).not.toHaveProperty("token");
    expect(memory.invitations).toHaveLength(1);
    expect(memory.send).toHaveBeenCalledWith(
      "owner@example.test",
      expect.stringMatching(/^https:\/\/example\.test\/invitations\/.+/),
    );
  });

  it.each([
    { name: "", ownerName: "高橋健一", ownerEmail: "owner@example.test" },
    {
      name: "星川工房株式会社",
      ownerName: "",
      ownerEmail: "owner@example.test",
    },
    { name: "星川工房株式会社", ownerName: "高橋健一", ownerEmail: "invalid" },
  ])("keeps validation errors", async (input) => {
    await expect(
      tenantCreate(memoryDependencies().dependencies, admin, input),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("keeps duplicate email and authorization errors", async () => {
    const memory = memoryDependencies();
    memory.dependencies.users.findByEmail = async () => ({ id: "existing" });
    await expect(
      tenantCreate(memory.dependencies, admin, {
        name: "星川工房株式会社",
        ownerName: "高橋健一",
        ownerEmail: "owner@example.test",
      }),
    ).rejects.toMatchObject({ kind: "conflict" });
    await expect(
      tenantCreate(memoryDependencies().dependencies, user, {
        name: "星川工房株式会社",
        ownerName: "高橋健一",
        ownerEmail: "owner@example.test",
      }),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });
});
