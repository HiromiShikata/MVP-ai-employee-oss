import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import { DomainError } from "@/domain/entity/domainError";
import type { UserNotificationPreference } from "@/domain/entity/userNotificationPreference";
import type { Dependencies } from "@/domain/usecase/dependencies";
import {
  userNotificationDeliver,
  userNotificationPreferenceGet,
  userNotificationPreferenceUpdate,
} from "@/domain/usecase/userNotificationUseCase";

const actor: Actor = {
  id: "user-1",
  name: "星川 花子",
  email: "hanako@example.test",
  tenantId: "tenant-1",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

type Created = { id: string; userId: string; message: string; at: string };

function memoryDependencies(
  initial: UserNotificationPreference | null = { inApp: true, email: true },
) {
  let preference = initial;
  const created: Created[] = [];
  const sent: { to: string; message: string }[] = [];
  const updated: UserNotificationPreference[] = [];
  const dependencies = {
    now: () => new Date("2027-01-01T00:00:00.000Z"),
    users: {
      findNotificationPreference: async () => preference,
      updateNotificationPreference: async (
        _userId: string,
        next: UserNotificationPreference,
      ) => {
        preference = next;
        updated.push(next);
      },
      findById: async (id: string) =>
        id === actor.id ? { id, email: actor.email } : null,
    },
    userNotifications: {
      create: async (
        id: string,
        userId: string,
        message: string,
        at: string,
      ) => {
        created.push({ id, userId, message, at });
      },
    },
    mailer: {
      isAvailable: () => true,
      sendUserNotification: async (to: string, message: string) => {
        sent.push({ to, message });
      },
    },
  } as unknown as Dependencies;
  return { dependencies, created, sent, updated };
}

describe("userNotificationPreferenceGet", () => {
  it("returns the stored choice of the signed-in person", async () => {
    const memory = memoryDependencies({ inApp: false, email: true });
    expect(
      await userNotificationPreferenceGet(memory.dependencies, actor),
    ).toEqual({ inApp: false, email: true });
  });

  it("fails as not found when the person has no stored choice", async () => {
    const memory = memoryDependencies(null);
    await expect(
      userNotificationPreferenceGet(memory.dependencies, actor),
    ).rejects.toMatchObject({ kind: "not_found" });
  });
});

describe("userNotificationPreferenceUpdate", () => {
  it.each([
    { input: { inApp: true, email: true }, saved: true },
    { input: { inApp: true, email: false }, saved: true },
    { input: { inApp: false, email: true }, saved: true },
    { input: { inApp: false, email: false }, saved: false },
  ])(
    "saves $input and keeps at least one channel on: saved=$saved",
    async ({ input, saved }) => {
      const memory = memoryDependencies();
      const run = userNotificationPreferenceUpdate(
        memory.dependencies,
        actor,
        input,
      );
      if (saved) {
        await expect(run).resolves.toEqual(input);
        expect(memory.updated).toEqual([input]);
      } else {
        await expect(run).rejects.toBeInstanceOf(DomainError);
        await expect(run).rejects.toMatchObject({ kind: "invalid" });
        expect(memory.updated).toEqual([]);
      }
    },
  );
});

describe("userNotificationDeliver", () => {
  it.each([
    { preference: { inApp: true, email: true }, inApp: 1, email: 1 },
    { preference: { inApp: true, email: false }, inApp: 1, email: 0 },
    { preference: { inApp: false, email: true }, inApp: 0, email: 1 },
  ])(
    "delivers only through the chosen channels: $preference",
    async ({ preference, inApp, email }) => {
      const memory = memoryDependencies(preference);
      await userNotificationDeliver(
        memory.dependencies,
        actor.id,
        "星川 花子 さんが招待を受け付けました",
        "2027-01-01T00:00:00.000Z",
      );
      expect(memory.created).toHaveLength(inApp);
      expect(memory.sent).toHaveLength(email);
      if (inApp === 1) {
        expect(memory.created[0]).toMatchObject({
          userId: actor.id,
          message: "星川 花子 さんが招待を受け付けました",
          at: "2027-01-01T00:00:00.000Z",
        });
      }
      if (email === 1) {
        expect(memory.sent[0]).toEqual({
          to: actor.email,
          message: "星川 花子 さんが招待を受け付けました",
        });
      }
    },
  );

  it("keeps the in-app notice and logs the failure when the email cannot be sent", async () => {
    const memory = memoryDependencies({ inApp: true, email: true });
    const failure = new Error("mail delivery is not configured");
    memory.dependencies.mailer.sendUserNotification = async () => {
      throw failure;
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await userNotificationDeliver(
      memory.dependencies,
      actor.id,
      "お知らせ",
      "2027-01-01T00:00:00.000Z",
    );
    expect(memory.created).toHaveLength(1);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining(actor.id),
      failure,
    );
    logged.mockRestore();
  });

  it("fails as not found when the recipient does not exist", async () => {
    const memory = memoryDependencies(null);
    await expect(
      userNotificationDeliver(
        memory.dependencies,
        "missing",
        "お知らせ",
        "2027-01-01T00:00:00.000Z",
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
    expect(memory.created).toEqual([]);
    expect(memory.sent).toEqual([]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
