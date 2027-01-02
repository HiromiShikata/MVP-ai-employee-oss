import { describe, expect, it } from "vitest";
import { DomainError } from "@/domain/entity/domainError";
import type { UserNotificationPreference } from "@/domain/entity/userNotificationPreference";
import type { Dependencies } from "@/domain/usecase/dependencies";
import { userInvitationAccept } from "@/domain/usecase/userInvitationUseCase";

const invitation = {
  id: "invitation-1",
  userId: "invitee-1",
  email: "invitee@example.test",
  name: "招待される人",
  tenantName: "星川工房株式会社",
  invitedByUserId: "inviter-1",
};

const inviterEmail = "inviter@example.test";

const acceptInput = {
  name: "招待 太郎",
  password: "password-123",
  agreedToPrivacyPolicy: true,
};

const notice = "招待 太郎 さんが招待を受け付けました";

type Accepted = { invitationId: string; userId: string; name: string };

function memoryDependencies(options: {
  preference: UserNotificationPreference | null;
  inviterRowExists: boolean;
}) {
  const accepted: Accepted[] = [];
  const created: { userId: string; message: string }[] = [];
  const sent: { to: string; message: string }[] = [];
  const sessionActor = { id: invitation.userId, name: invitation.name };
  const dependencies = {
    now: () => new Date("2027-01-01T00:00:00.000Z"),
    userInvitations: {
      findPending: async () => invitation,
      accept: async (acceptance: Accepted & { passwordHash: string }) => {
        accepted.push({
          invitationId: acceptance.invitationId,
          userId: acceptance.userId,
          name: acceptance.name,
        });
        return true;
      },
    },
    users: {
      findNotificationPreference: async (userId: string) =>
        userId === invitation.invitedByUserId ? options.preference : null,
      findById: async (id: string) =>
        id === invitation.invitedByUserId && options.inviterRowExists
          ? { id, email: inviterEmail }
          : null,
    },
    userNotifications: {
      create: async (_id: string, userId: string, message: string) => {
        created.push({ userId, message });
      },
    },
    mailer: {
      isAvailable: () => true,
      sendUserNotification: async (to: string, message: string) => {
        sent.push({ to, message });
      },
    },
    sessions: {
      findActorByUserId: async () => sessionActor,
      create: async () => {},
    },
  } as unknown as Dependencies;
  return { dependencies, accepted, created, sent, sessionActor };
}

describe("userInvitationAccept", () => {
  it.each([
    {
      case: "the inviter has no notification preference",
      preference: null,
      inviterRowExists: true,
    },
    {
      case: "email is on and the inviter's row is missing",
      preference: { inApp: true, email: true },
      inviterRowExists: false,
    },
  ])(
    "rejects as not found before committing the acceptance when $case",
    async ({ preference, inviterRowExists }) => {
      const memory = memoryDependencies({ preference, inviterRowExists });
      const run = userInvitationAccept(
        memory.dependencies,
        "token",
        acceptInput,
      );
      await expect(run).rejects.toBeInstanceOf(DomainError);
      await expect(run).rejects.toMatchObject({
        kind: "not_found",
        message: "通知を受け取るユーザーが見つかりません",
      });
      expect(memory.accepted).toEqual([]);
      expect(memory.created).toEqual([]);
      expect(memory.sent).toEqual([]);
    },
  );

  it.each([
    { preference: { inApp: true, email: true }, inApp: 1, email: 1 },
    { preference: { inApp: true, email: false }, inApp: 1, email: 0 },
    { preference: { inApp: false, email: true }, inApp: 0, email: 1 },
  ])(
    "commits the acceptance once and notifies by the inviter's choice: $preference",
    async ({ preference, inApp, email }) => {
      const memory = memoryDependencies({ preference, inviterRowExists: true });
      const result = await userInvitationAccept(
        memory.dependencies,
        "token",
        acceptInput,
      );
      expect(result.actor).toBe(memory.sessionActor);
      expect(memory.accepted).toEqual([
        {
          invitationId: invitation.id,
          userId: invitation.userId,
          name: acceptInput.name,
        },
      ]);
      expect(memory.created).toHaveLength(inApp);
      expect(memory.sent).toHaveLength(email);
      if (inApp === 1) {
        expect(memory.created[0]).toEqual({
          userId: invitation.invitedByUserId,
          message: notice,
        });
      }
      if (email === 1) {
        expect(memory.sent[0]).toEqual({ to: inviterEmail, message: notice });
      }
    },
  );
});
