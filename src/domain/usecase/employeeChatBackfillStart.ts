import type { Actor } from "../entity/actor";
import type { EmployeeChat } from "../entity/employeeChat";
import type { EmployeeChatMessage } from "../entity/employeeChatMessage";
import type { Dependencies } from "./dependencies";
import {
  CHAT_MESSAGE_LIST_LIMIT,
  employeeChatMessageRespond,
  employeeChatReplyPost,
} from "./employeeChatUseCase";

const STARTED_PREFIX = "着手しました。";

export function backfillApprovalOf(text: string): boolean {
  const body = text.replace(/<@[^>]+>/g, "").trim();
  return (
    body.includes("着手してよい") &&
    !/だめ|ダメ|しないで|待って|やめ/.test(body)
  );
}

export function backfillStartedText(count: number): string {
  return `${STARTED_PREFIX}切れていた間の依頼 ${count} 件を順番に始めます。`;
}

async function pendingBackfillRequests(
  dependencies: Dependencies,
  chat: EmployeeChat,
  actor: Actor,
  approval: EmployeeChatMessage,
): Promise<EmployeeChatMessage[]> {
  const rows = await dependencies.chat.chatMessages.listByChat(
    chat.tenantId,
    chat.id,
    CHAT_MESSAGE_LIST_LIMIT,
  );
  let start = 0;
  rows.forEach((row, index) => {
    if (row.senderKind === "employee" && row.body.startsWith(STARTED_PREFIX))
      start = index + 1;
  });
  const pending: EmployeeChatMessage[] = [];
  for (const row of rows.slice(start)) {
    if (row.id === approval.id) continue;
    if (row.senderKind !== "user" || row.taskId !== null) continue;
    if (backfillApprovalOf(row.body)) continue;
    if (row.senderUserId !== null) continue;
    if (row.externalSenderId === null || row.externalServiceId === null)
      continue;
    const externalServiceId = row.externalServiceId;
    const externalSenderId = row.externalSenderId;
    const linked = await dependencies.chat.userAccounts.findByExternalUser(
      externalServiceId,
      externalSenderId,
    );
    if (linked?.userId === actor.id) pending.push(row);
  }
  return pending;
}

async function hasPendingQuestion(
  dependencies: Dependencies,
  chat: EmployeeChat,
  approval: EmployeeChatMessage,
): Promise<boolean> {
  const rows = await dependencies.chat.chatMessages.listByChat(
    chat.tenantId,
    chat.id,
    CHAT_MESSAGE_LIST_LIMIT,
  );
  return rows.some(
    (row) =>
      row.senderKind === "employee" &&
      row.body.startsWith("つなぎ直しました。") &&
      (chat.directUserId !== null ||
        approval.externalThreadId === row.externalMessageId ||
        approval.body.includes(`<@${row.externalSenderId}>`)),
  );
}

export async function employeeChatBackfillQuestionExists(
  dependencies: Dependencies,
  chat: EmployeeChat,
  approval: EmployeeChatMessage,
): Promise<boolean> {
  return hasPendingQuestion(dependencies, chat, approval);
}

export async function employeeChatBackfillStart(
  dependencies: Dependencies,
  input: { actor: Actor; chat: EmployeeChat; approval: EmployeeChatMessage },
): Promise<number | null> {
  if (!(await hasPendingQuestion(dependencies, input.chat, input.approval)))
    return null;
  const chats = await dependencies.chat.chats.listByEmployee(
    input.chat.tenantId,
    input.chat.employeeId,
  );
  let startedCount = 0;
  for (const chat of chats) {
    const pending = await pendingBackfillRequests(
      dependencies,
      chat,
      input.actor,
      input.approval,
    );
    for (const request of pending) {
      await employeeChatMessageRespond(dependencies, {
        actor: input.actor,
        chat,
        message: {
          ...request,
        },
      });
      startedCount += 1;
    }
  }
  if (startedCount === 0) return null;
  await employeeChatReplyPost(dependencies, {
    chat: input.chat,
    replyTo: input.approval,
    text: backfillStartedText(startedCount),
  });
  return startedCount;
}
