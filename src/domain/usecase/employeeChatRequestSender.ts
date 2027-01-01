import type { Actor } from "../entity/actor";
import type { Dependencies } from "./dependencies";

export type EmployeeChatRequestSender =
  | { kind: "sender"; actor: Actor }
  | { kind: "unregistered_sender" }
  | { kind: "no_permission" };

export async function employeeChatRequestSenderOf(
  dependencies: Dependencies,
  input: {
    externalServiceId: string;
    externalUserId: string;
    tenantId: string;
  },
): Promise<EmployeeChatRequestSender> {
  const userAccount = await dependencies.chat.userAccounts.findByExternalUser(
    input.externalServiceId,
    input.externalUserId,
  );
  const actor = userAccount
    ? await dependencies.sessions.findActorByUserId(userAccount.userId)
    : null;
  if (!actor || actor.tenantId !== input.tenantId)
    return { kind: "unregistered_sender" };
  if (!actor.isOwner && !actor.permissions.includes("task_request"))
    return { kind: "no_permission" };
  return { kind: "sender", actor };
}
