import { DomainError } from "../entity/domainError";
import type { EmployeeChatMessage } from "../entity/employeeChatMessage";
import { externalChatMessageRoute } from "../entity/employeeChatMessageRoute";
import type { EmployeeExternalServiceAccount } from "../entity/employeeExternalServiceAccount";
import type { Dependencies } from "./dependencies";
import {
  backfillApprovalOf,
  employeeChatBackfillQuestionExists,
  employeeChatBackfillStart,
} from "./employeeChatBackfillStart";
import { employeeChatRequestSenderOf } from "./employeeChatRequestSender";
import {
  employeeChatDirectFindOrCreate,
  employeeChatMessageRespond,
} from "./employeeChatUseCase";
import { externalServiceClientOf } from "./externalServiceClientOf";
import { externalServiceAccountWithToken } from "./externalServiceTokenUseCase";

export type ExternalServiceMessageEvent = {
  externalServiceId: string;
  eventId: string;
  receivedAt: string;
  authorizedExternalUserId: string;
  channelId: string;
  isDirectMessage: boolean;
  senderExternalUserId: string | null;
  text: string;
  ts: string;
  threadTs: string | null;
  subtype: string | null;
};

export type ExternalServiceEventOutcome =
  | "duplicate_event"
  | "no_account"
  | "not_target_channel"
  | "system_message"
  | "own_message"
  | "not_addressed"
  | "unregistered_sender"
  | "no_permission"
  | "duplicate_message"
  | "backfill_started"
  | "responded";

const RESPONSE_CLAIM_MINUTES = 5;

function claimUntil(now: string): string {
  return new Date(
    new Date(now).getTime() + RESPONSE_CLAIM_MINUTES * 60 * 1000,
  ).toISOString();
}

export async function externalServiceMessageEventHandle(
  dependencies: Dependencies,
  event: ExternalServiceMessageEvent,
): Promise<ExternalServiceEventOutcome> {
  const claimed = await dependencies.chat.receivedEvents.claim(
    {
      externalServiceId: event.externalServiceId,
      eventId: event.eventId,
      receivedAt: event.receivedAt,
    },
    event.receivedAt,
    claimUntil(event.receivedAt),
  );
  if (!claimed) return "duplicate_event";
  try {
    const outcome = await externalServiceMessageEventProcess(
      dependencies,
      event,
    );
    await dependencies.chat.receivedEvents.complete(
      event.externalServiceId,
      event.eventId,
    );
    return outcome;
  } catch (error) {
    await dependencies.chat.receivedEvents.release(
      event.externalServiceId,
      event.eventId,
    );
    throw error;
  }
}

async function externalServiceMessageEventProcess(
  dependencies: Dependencies,
  event: ExternalServiceMessageEvent,
): Promise<ExternalServiceEventOutcome> {
  const chat = dependencies.chat;
  const account = await chat.employeeAccounts.findConnectedByExternalUserId(
    event.externalServiceId,
    event.authorizedExternalUserId,
  );
  if (event.senderExternalUserId === null) return "system_message";
  const senderAccount =
    await chat.employeeAccounts.findConnectedByExternalUserId(
      event.externalServiceId,
      event.senderExternalUserId,
    );
  if (senderAccount) return "own_message";
  const linkedSender = await chat.userAccounts.findByExternalUser(
    event.externalServiceId,
    event.senderExternalUserId,
  );
  const tenantId = account?.tenantId ?? linkedSender?.tenantId;
  if (!tenantId) return "no_account";
  const calledAccounts = event.isDirectMessage
    ? []
    : await calledAccountsInChannel(dependencies, event, tenantId);
  const accounts = event.isDirectMessage
    ? account
      ? [account]
      : []
    : calledAccounts.length > 0
      ? calledAccounts
      : account
        ? [account]
        : [];
  let firstNonResponded: ExternalServiceEventOutcome | null = null;
  let backfillStarted = false;
  let responded = false;
  const failures: unknown[] = [];
  for (const chosen of accounts) {
    try {
      const result = await respondForAccount(dependencies, event, chosen);
      if (result === "responded") responded = true;
      else {
        if (result === "backfill_started") backfillStarted = true;
        if (firstNonResponded === null) firstNonResponded = result;
      }
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0)
    throw new AggregateError(failures, "Slack employee responses failed");
  if (backfillStarted) return "backfill_started";
  if (responded && firstNonResponded === "duplicate_message")
    return "responded";
  return firstNonResponded ?? "responded";
}

async function respondForAccount(
  dependencies: Dependencies,
  event: ExternalServiceMessageEvent,
  chosen: EmployeeExternalServiceAccount,
): Promise<ExternalServiceEventOutcome> {
  const chat = dependencies.chat;
  let employeeChat = await chat.chats.findByExternalChannel(
    chosen.tenantId,
    event.channelId,
    chosen.employeeId,
  );
  if (!employeeChat && !event.isDirectMessage) return "not_target_channel";
  const route = externalChatMessageRoute({
    isDirectMessage: event.isDirectMessage,
    senderExternalUserId: event.senderExternalUserId as string,
    employeeExternalUserId: chosen.externalUserId,
    text: event.text,
    threadTs: event.threadTs,
    subtype: event.subtype,
    employeeExternalMessageIds: employeeChat
      ? await chat.chatMessages.listEmployeeExternalMessageIds(
          chosen.tenantId,
          employeeChat.id,
        )
      : [],
  });
  if (
    route.kind === "ignore" &&
    route.reason === "not_addressed" &&
    !event.isDirectMessage &&
    !event.text.includes(`<@${chosen.externalUserId}>`)
  )
    return "not_addressed";
  if (route.kind === "ignore" && !backfillApprovalOf(event.text)) {
    if (route.reason === "own_message") return "own_message";
    if (route.reason === "system_message") return "system_message";
    const unregisteredSender = await employeeChatRequestSenderOf(dependencies, {
      externalServiceId: event.externalServiceId,
      externalUserId: event.senderExternalUserId as string,
      tenantId: chosen.tenantId,
    });
    const addressed =
      event.isDirectMessage ||
      event.text.includes(`<@${chosen.externalUserId}>`) ||
      (event.threadTs !== null &&
        (
          await chat.chatMessages.listEmployeeExternalMessageIds(
            chosen.tenantId,
            employeeChat?.id ?? "",
          )
        ).includes(event.threadTs));
    if (unregisteredSender.kind === "unregistered_sender" && addressed)
      await promptIdentityOnce(dependencies, event, chosen);
    return "not_addressed";
  }
  const sender = await employeeChatRequestSenderOf(dependencies, {
    externalServiceId: event.externalServiceId,
    externalUserId: event.senderExternalUserId as string,
    tenantId: chosen.tenantId,
  });
  if (sender.kind !== "sender") {
    if (sender.kind === "unregistered_sender")
      await promptIdentityOnce(dependencies, event, chosen);
    return sender.kind;
  }
  const actor = sender.actor;
  if (!employeeChat && event.isDirectMessage) {
    try {
      employeeChat = await employeeChatDirectFindOrCreate(
        dependencies,
        actor,
        chosen.employeeId,
        event.channelId,
      );
    } catch (error) {
      if (
        error instanceof DomainError &&
        (error.kind === "not_found" || error.kind === "forbidden")
      )
        return "no_permission";
      throw error;
    }
  }
  if (
    !employeeChat ||
    (employeeChat.directUserId !== null &&
      employeeChat.directUserId !== actor.id)
  )
    return "no_permission";
  const message: EmployeeChatMessage = {
    id: crypto.randomUUID(),
    tenantId: chosen.tenantId,
    employeeChatId: employeeChat.id,
    senderKind: "user",
    externalServiceId: event.externalServiceId,
    externalMessageId: event.ts,
    externalThreadId: event.threadTs,
    externalSenderId: event.senderExternalUserId,
    senderUserId: actor.id,
    body: event.text,
    taskId: null,
    createdAt: event.receivedAt,
  };
  const responseClaim = await chat.chatMessages.claimForResponse(
    message,
    event.receivedAt,
    claimUntil(event.receivedAt),
  );
  if (responseClaim !== "claimed") return "duplicate_message";
  const responseMessage =
    (await chat.chatMessages.findByExternalMessageId(
      employeeChat.tenantId,
      employeeChat.id,
      event.ts,
    )) ?? message;
  try {
    if (backfillApprovalOf(event.text)) {
      const started = await employeeChatBackfillStart(dependencies, {
        actor,
        chat: employeeChat,
        approval: responseMessage,
      });
      if (started !== null) {
        await chat.chatMessages.completeResponse(
          employeeChat.tenantId,
          responseMessage.id,
        );
        return "backfill_started";
      }
      if (
        await employeeChatBackfillQuestionExists(
          dependencies,
          employeeChat,
          responseMessage,
        )
      ) {
        await chat.chatMessages.completeResponse(
          employeeChat.tenantId,
          responseMessage.id,
        );
        return "responded";
      }
    }
    await employeeChatMessageRespond(dependencies, {
      actor,
      chat: employeeChat,
      message: responseMessage,
    });
    await chat.chatMessages.completeResponse(
      employeeChat.tenantId,
      responseMessage.id,
    );
    return "responded";
  } catch (error) {
    await chat.chatMessages.releaseResponseClaim(
      employeeChat.tenantId,
      responseMessage.id,
    );
    throw error;
  }
}

async function calledAccountsInChannel(
  dependencies: Dependencies,
  event: ExternalServiceMessageEvent,
  tenantId: string,
): Promise<EmployeeExternalServiceAccount[]> {
  const chat = dependencies.chat;
  const accounts = await chat.employeeAccounts.listConnectedByTargetChannel(
    tenantId,
    event.externalServiceId,
    event.channelId,
  );
  const mentioned = accounts
    .map((candidate) => ({
      candidate,
      index: event.text.indexOf(`<@${candidate.externalUserId}>`),
    }))
    .filter((item) => item.index >= 0)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.candidate);
  if (mentioned.length > 0) return mentioned;
  if (event.threadTs === null) return [];
  for (const candidate of accounts) {
    const employeeChat = await chat.chats.findByExternalChannel(
      tenantId,
      event.channelId,
      candidate.employeeId,
    );
    if (!employeeChat) continue;
    const messageIds = await chat.chatMessages.listEmployeeExternalMessageIds(
      tenantId,
      employeeChat.id,
    );
    if (messageIds.includes(event.threadTs)) return [candidate];
  }
  return [];
}

export async function promptIdentityOnce(
  dependencies: Dependencies,
  event: ExternalServiceMessageEvent,
  account: EmployeeExternalServiceAccount,
): Promise<void> {
  if (event.senderExternalUserId === null) return;
  const prompt = {
    externalServiceId: event.externalServiceId,
    externalUserId: event.senderExternalUserId,
    promptedAt: event.receivedAt,
  };
  const claimed = await dependencies.chat.identityPrompts.claim(
    prompt,
    event.receivedAt,
    claimUntil(event.receivedAt),
  );
  if (!claimed) return;
  const client = externalServiceClientOf(
    dependencies.chat,
    event.externalServiceId,
  );
  try {
    await externalServiceAccountWithToken(dependencies, account, (token) =>
      client.postMessage({
        accessToken: token,
        channelId: event.channelId,
        text: `本人確認のため、${dependencies.origin}/login からログインし、${dependencies.origin}/chats で Slack をつないでください。`,
        threadTs: event.threadTs ?? event.ts,
      }),
    );
    await dependencies.chat.identityPrompts.complete(
      event.externalServiceId,
      event.senderExternalUserId,
    );
  } catch (error) {
    await dependencies.chat.identityPrompts.release(
      event.externalServiceId,
      event.senderExternalUserId,
    );
    throw error;
  }
}
