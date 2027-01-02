import type { Actor } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { UserNotification } from "../entity/userNotification";
import type { UserNotificationPreference } from "../entity/userNotificationPreference";
import type { Dependencies } from "./dependencies";

export async function userNotificationList(
  dependencies: Dependencies,
  actor: Actor,
): Promise<{ items: UserNotification[]; unread: number }> {
  const items = await dependencies.userNotifications.list(actor.id);
  return { items, unread: items.filter((item) => !item.readAt).length };
}

export async function userNotificationRead(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
): Promise<void> {
  const found = await dependencies.userNotifications.markRead(
    actor.id,
    id,
    dependencies.now().toISOString(),
  );
  if (!found) {
    throw new DomainError("not_found", "通知が見つかりません");
  }
}

export async function userNotificationPreferenceGet(
  dependencies: Dependencies,
  actor: Actor,
): Promise<UserNotificationPreference> {
  const preference = await dependencies.users.findNotificationPreference(
    actor.id,
  );
  if (!preference) {
    throw new DomainError("not_found", "ユーザーが見つかりません");
  }
  return preference;
}

export async function userNotificationPreferenceUpdate(
  dependencies: Dependencies,
  actor: Actor,
  input: UserNotificationPreference,
): Promise<UserNotificationPreference> {
  if (!input.inApp && !input.email) {
    throw new DomainError(
      "invalid",
      "画面の知らせとメールの少なくとも一方を選んでください",
    );
  }
  const preference = { inApp: input.inApp, email: input.email };
  await dependencies.users.updateNotificationPreference(actor.id, preference);
  return preference;
}

export type UserNotificationRecipient = {
  userId: string;
  preference: UserNotificationPreference;
  email: string | null;
};

export async function userNotificationRecipientResolve(
  dependencies: Dependencies,
  userId: string,
): Promise<UserNotificationRecipient> {
  const preference =
    await dependencies.users.findNotificationPreference(userId);
  if (!preference) {
    throw new DomainError(
      "not_found",
      "通知を受け取るユーザーが見つかりません",
    );
  }
  if (!preference.email) {
    return { userId, preference, email: null };
  }
  const user = await dependencies.users.findById(userId);
  if (!user) {
    throw new DomainError(
      "not_found",
      "通知を受け取るユーザーが見つかりません",
    );
  }
  return { userId, preference, email: user.email };
}

export async function userNotificationSend(
  dependencies: Dependencies,
  recipient: UserNotificationRecipient,
  message: string,
  createdAt: string,
): Promise<void> {
  if (recipient.preference.inApp) {
    await dependencies.userNotifications.create(
      crypto.randomUUID(),
      recipient.userId,
      message,
      createdAt,
    );
  }
  if (recipient.preference.email && recipient.email !== null) {
    try {
      await dependencies.mailer.sendUserNotification(recipient.email, message);
    } catch (error) {
      console.error(
        `[notification] email delivery failed for user ${recipient.userId}`,
        error,
      );
    }
  }
}

export async function userNotificationDeliver(
  dependencies: Dependencies,
  userId: string,
  message: string,
  createdAt: string,
): Promise<void> {
  const recipient = await userNotificationRecipientResolve(
    dependencies,
    userId,
  );
  await userNotificationSend(dependencies, recipient, message, createdAt);
}
