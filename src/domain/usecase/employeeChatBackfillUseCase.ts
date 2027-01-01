import type { EmployeeChatMessage } from "../entity/employeeChatMessage";
import type { EmployeeExternalServiceAccount } from "../entity/employeeExternalServiceAccount";
import type { ExternalServiceHistoryMessage } from "./adapter-interface/externalServiceClient";
import type { Dependencies } from "./dependencies";
import { employeeChatRequestSenderOf } from "./employeeChatRequestSender";
import { employeeChatDirectFindOrCreate } from "./employeeChatUseCase";
import { externalServiceClientOf } from "./externalServiceClientOf";
import { externalServiceAccountWithToken } from "./externalServiceTokenUseCase";

export const BACKFILL_HISTORY_LIMIT = 15;

export function backfillQuestionText(count: number): string {
  return `つなぎ直しました。切れていた間に依頼が ${count} 件あります。着手してよいか、このチャンネルで答えてください。`;
}

async function importedMessagesForEmployee(
  dependencies: Dependencies,
  account: EmployeeExternalServiceAccount,
): Promise<EmployeeChatMessage[]> {
  const chats = await dependencies.chat.chats.listByEmployee(
    account.tenantId,
    account.employeeId,
  );
  const rows = await Promise.all(
    chats.map((chat) =>
      dependencies.chat.chatMessages.listByChat(
        chat.tenantId,
        chat.id,
        BACKFILL_HISTORY_LIMIT * 20,
      ),
    ),
  );
  return rows
    .flat()
    .filter(
      (message) =>
        message.senderKind === "user" &&
        message.taskId === null &&
        message.externalServiceId === account.externalServiceId,
    );
}

async function postBundledQuestions(
  dependencies: Dependencies,
  account: EmployeeExternalServiceAccount,
): Promise<number> {
  const client = externalServiceClientOf(
    dependencies.chat,
    account.externalServiceId,
  );
  const chats = await dependencies.chat.chats.listByEmployee(
    account.tenantId,
    account.employeeId,
  );
  const messages = await importedMessagesForEmployee(dependencies, account);
  const byPerson = new Map<string, EmployeeChatMessage[]>();
  for (const message of messages) {
    let personId = message.senderUserId;
    if (
      personId === null &&
      message.externalSenderId !== null &&
      message.externalServiceId !== null
    ) {
      personId =
        (
          await dependencies.chat.userAccounts.findByExternalUser(
            message.externalServiceId,
            message.externalSenderId,
          )
        )?.userId ?? null;
    }
    if (personId === null) continue;
    const personMessages = byPerson.get(personId) ?? [];
    personMessages.push(message);
    byPerson.set(personId, personMessages);
  }
  let askedChats = 0;
  for (const personMessages of byPerson.values()) {
    if (
      personMessages.some((message) =>
        message.body.startsWith("つなぎ直しました。"),
      )
    )
      continue;
    const first = personMessages[0];
    if (!first) continue;
    const chat = chats.find(
      (candidate) => candidate.id === first.employeeChatId,
    );
    if (!chat?.externalChannelId) continue;
    const question = backfillQuestionText(personMessages.length);
    const posted = await externalServiceAccountWithToken(
      dependencies,
      account,
      (token) =>
        client.postMessage({
          accessToken: token,
          channelId: chat.externalChannelId as string,
          text: question,
          threadTs: null,
        }),
    );
    await dependencies.chat.chatMessages.insert({
      id: crypto.randomUUID(),
      tenantId: account.tenantId,
      employeeChatId: chat.id,
      senderKind: "employee",
      externalServiceId: account.externalServiceId,
      externalMessageId: posted.ts,
      externalThreadId: null,
      externalSenderId: account.externalUserId,
      senderUserId: null,
      body: question,
      taskId: null,
      createdAt: dependencies.now().toISOString(),
    });
    askedChats += 1;
  }
  return askedChats;
}

export async function employeeChatBackfill(
  dependencies: Dependencies,
  account: EmployeeExternalServiceAccount,
  disconnectedAtIso: string,
  requestedChannelId?: string,
): Promise<{ askedChats: number; pendingMessages: number }> {
  const client = externalServiceClientOf(
    dependencies.chat,
    account.externalServiceId,
  );
  const oldestTs = (Date.parse(disconnectedAtIso) / 1000).toFixed(6);
  const directConversations = await externalServiceAccountWithToken(
    dependencies,
    account,
    (token) => client.listDirectConversations(token),
  );
  for (const conversation of directConversations) {
    if (
      await dependencies.chat.chats.findByExternalChannel(
        account.tenantId,
        conversation.id,
        account.employeeId,
      )
    )
      continue;
    const sender = await employeeChatRequestSenderOf(dependencies, {
      externalServiceId: account.externalServiceId,
      externalUserId: conversation.userId,
      tenantId: account.tenantId,
    });
    if (sender.kind !== "sender") continue;
    await employeeChatDirectFindOrCreate(
      dependencies,
      sender.actor,
      account.employeeId,
      conversation.id,
    );
  }
  const targets = await dependencies.chat.chats.listByEmployee(
    account.tenantId,
    account.employeeId,
  );
  const channelId = requestedChannelId ?? targets[0]?.externalChannelId;
  if (!channelId) return { askedChats: 0, pendingMessages: 0 };
  const employeeChat = await dependencies.chat.chats.findByExternalChannel(
    account.tenantId,
    channelId,
    account.employeeId,
  );
  if (!employeeChat) return { askedChats: 0, pendingMessages: 0 };
  const history: ExternalServiceHistoryMessage[] =
    await externalServiceAccountWithToken(dependencies, account, (token) =>
      client.channelHistory({
        accessToken: token,
        channelId,
        oldestTs,
        limit: BACKFILL_HISTORY_LIMIT,
      }),
    );
  let pendingMessages = 0;
  for (const item of [...history].sort((a, b) => Number(a.ts) - Number(b.ts))) {
    if (
      item.senderId === null ||
      item.senderId === account.externalUserId ||
      item.subtype !== null
    )
      continue;
    const sender = await employeeChatRequestSenderOf(dependencies, {
      externalServiceId: account.externalServiceId,
      externalUserId: item.senderId,
      tenantId: account.tenantId,
    });
    if (sender.kind !== "sender") continue;
    const message: EmployeeChatMessage = {
      id: crypto.randomUUID(),
      tenantId: account.tenantId,
      employeeChatId: employeeChat.id,
      senderKind: "user",
      externalServiceId: account.externalServiceId,
      externalMessageId: item.ts,
      externalThreadId: item.threadTs,
      externalSenderId: item.senderId,
      senderUserId: null,
      body: item.text,
      taskId: null,
      createdAt: dependencies.now().toISOString(),
    };
    if (await dependencies.chat.chatMessages.insert(message))
      pendingMessages += 1;
  }
  const remaining = (
    await dependencies.chat.employeeAccounts.listPendingBackfills()
  ).filter((item) => item.accountId === account.id).length;
  return {
    pendingMessages,
    askedChats:
      remaining === 1 ||
      (requestedChannelId === undefined && pendingMessages > 0)
        ? await postBundledQuestions(dependencies, account)
        : 0,
  };
}
