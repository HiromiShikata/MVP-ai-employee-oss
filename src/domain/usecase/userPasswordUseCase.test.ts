import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import type { User } from "@/domain/entity/user";
import { hashPassword, verifyPassword } from "@/domain/password";
import {
  type UserPasswordChangeDependencies,
  userPasswordChange,
} from "@/domain/usecase/userPasswordUseCase";

const currentPassword = "Password-123";
const newPassword = "Password-456";

const actor: Actor = {
  id: "user-a",
  tenantId: "tenant-a",
  isSuperAdmin: false,
} as Actor;

async function setup(hasPassword: boolean) {
  const hash = hasPassword ? await hashPassword(currentPassword) : null;
  const users = new Map<string, User>([
    [
      actor.id,
      {
        id: actor.id,
        tenantId: actor.tenantId,
        email: "a@example.com",
        name: "A",
        passwordHash: hash,
        status: "active",
        isSuperAdmin: false,
      },
    ],
  ]);
  const deletedSessionUserIds: string[] = [];
  const dependencies: UserPasswordChangeDependencies = {
    users: {
      findById: async (id: string) => users.get(id) ?? null,
      updatePasswordHash: async (id: string, passwordHash: string) => {
        const user = users.get(id);
        if (user) users.set(id, { ...user, passwordHash });
      },
    },
    sessions: {
      deleteByUserId: async (userId: string) => {
        deletedSessionUserIds.push(userId);
      },
    },
  };
  return { dependencies, users, deletedSessionUserIds };
}

describe("userPasswordChange", () => {
  it("stores a hash of the new password that verifies only the new password", async () => {
    const { dependencies, users } = await setup(true);

    await userPasswordChange(dependencies, actor, currentPassword, newPassword);

    const stored = users.get(actor.id)?.passwordHash ?? "";
    expect(await verifyPassword(newPassword, stored)).toBe(true);
    expect(await verifyPassword(currentPassword, stored)).toBe(false);
  });

  it("ends every session of the user after the password is changed", async () => {
    const { dependencies, deletedSessionUserIds } = await setup(true);

    await userPasswordChange(dependencies, actor, currentPassword, newPassword);

    expect(deletedSessionUserIds).toEqual([actor.id]);
  });

  it.each([
    {
      name: "the current password is wrong",
      hasPassword: true,
      current: "Wrong-Password-1",
      next: newPassword,
      kind: "invalid",
      message: "現在のパスワードが違います",
    },
    {
      name: "the user has no password (SSO only)",
      hasPassword: false,
      current: currentPassword,
      next: newPassword,
      kind: "invalid",
      message: "現在のパスワードが違います",
    },
    {
      name: "the new password is shorter than 8 characters",
      hasPassword: true,
      current: currentPassword,
      next: "short",
      kind: "invalid",
      message: "パスワードは 8 文字以上にしてください",
    },
  ])(
    "rejects when $name and leaves the password and sessions unchanged",
    async ({ hasPassword, current, next, kind, message }) => {
      const { dependencies, users, deletedSessionUserIds } =
        await setup(hasPassword);
      const before = users.get(actor.id)?.passwordHash;

      await expect(
        userPasswordChange(dependencies, actor, current, next),
      ).rejects.toMatchObject({ kind, message });

      expect(users.get(actor.id)?.passwordHash).toBe(before);
      expect(deletedSessionUserIds).toEqual([]);
    },
  );
});
