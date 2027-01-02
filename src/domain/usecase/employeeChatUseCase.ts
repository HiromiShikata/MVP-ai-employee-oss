import { type Actor, actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { EmployeeChat } from "../entity/employeeChat";
import type { EmployeeChatMessage } from "../entity/employeeChatMessage";
import { employeeChatReadable } from "../entity/employeeChatReadable";
import type { EmployeeExternalServiceAccount } from "../entity/employeeExternalServiceAccount";
import type { Dependencies } from "./dependencies";
import {
  employeeOrganizationVisibility,
  employeeVisibleEntryGet,
} from "./employeeVisibility";
import { externalServiceClientOf } from "./externalServiceClientOf";
import { externalServiceAccountWithToken } from "./externalServiceTokenUseCase";

export const CHAT_MESSAGE_LIST_LIMIT = 100;
export const CHAT_MESSAGE_BODY_MAX_LENGTH = 2000;
const REPLY_HISTORY_LIMIT = 10;
const SLACK_EXTERNAL_SERVICE_ID = "slack";

export type EmployeeChatView = {
  chat: EmployeeChat;
  messages: EmployeeChatMessage[];
  account: EmployeeExternalServiceAccount | null;
  employee: {
    id: string;
    name: string;
    occupationName: string;
    photoKey: string | null;
  };
};
export type EmployeeChatSummary = {
  id: string;
  title: string;
  employeeId: string;
  employeeName: string;
  occupationName: string;
  photoKey: string | null;
  externalChannelId: string | null;
  direct: boolean;
  lastMessage: {
    body: string;
    createdAt: string;
    senderKind: "user" | "employee";
    senderUserId: string | null;
  } | null;
};

async function chatOf(
  dependencies: Dependencies,
  tenantId: string,
  chatId: string,
): Promise<EmployeeChat> {
  const chat = await dependencies.chat.chats.findById(tenantId, chatId);
  if (!chat) throw new DomainError("not_found", "会話が見つかりません");
  return chat;
}

async function readableChatOf(
  dependencies: Dependencies,
  actor: Actor,
  chatId: string,
): Promise<EmployeeChat> {
  const tenant = actorRequirePermission(actor, "task_view");
  const chat = await chatOf(dependencies, tenant.tenantId, chatId);
  if (!(await employeeChatReadFilter(dependencies, tenant))(chat)) {
    throw new DomainError("not_found", "会話が見つかりません");
  }
  return chat;
}

async function employeeChatReadFilter(
  dependencies: Dependencies,
  actor: Actor,
): Promise<(chat: EmployeeChat) => boolean> {
  const tenant = actorRequirePermission(actor, "task_view");
  const organizationVisible = await employeeOrganizationVisibility(
    dependencies,
    tenant,
  );
  return (chat) =>
    employeeChatReadable({
      chat,
      readerUserId: tenant.id,
      organizationVisible,
    });
}

async function accountOfChat(
  dependencies: Dependencies,
  chat: EmployeeChat,
): Promise<EmployeeExternalServiceAccount | null> {
  if (chat.externalChannelId === null) return null;
  return dependencies.chat.employeeAccounts.findByEmployeeAndService(
    chat.tenantId,
    chat.employeeId,
    SLACK_EXTERNAL_SERVICE_ID,
  );
}

export async function employeeChatList(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string | null = null,
): Promise<{ items: EmployeeChat[] }> {
  const tenant = actorRequirePermission(actor, "task_view");
  const readable = await employeeChatReadFilter(dependencies, tenant);
  const chats =
    employeeId === null
      ? await dependencies.chat.chats.listByTenant(tenant.tenantId)
      : await dependencies.chat.chats.listByEmployee(
          tenant.tenantId,
          employeeId,
        );
  return {
    items: chats.filter(readable),
  };
}

export async function employeeChatSummaryList(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string | null,
): Promise<{ items: EmployeeChatSummary[] }> {
  const tenant = actorRequirePermission(actor, "task_view");
  const readable = await employeeChatReadFilter(dependencies, tenant);
  const chats =
    employeeId === null
      ? await dependencies.chat.chats.listByTenant(tenant.tenantId)
      : await dependencies.chat.chats.listByEmployee(
          tenant.tenantId,
          employeeId,
        );
  const entries = await dependencies.employeeRoster.listEntries(
    tenant.tenantId,
  );
  const occupations = await dependencies.employeeRoster.listOccupations();
  const chatsById = new Map(chats.map((chat) => [chat.id, chat]));
  const rosterChats = chats.filter(
    (chat) =>
      readable(chat) &&
      entries.some((entry) => entry.employee.id === chat.employeeId),
  );
  const items = await Promise.all(
    rosterChats.map(async (chat) => {
      const entry = entries.find(
        (candidate) => candidate.employee.id === chat.employeeId,
      );
      const messages = await dependencies.chat.chatMessages.listByChat(
        tenant.tenantId,
        chat.id,
        1,
      );
      return {
        id: chat.id,
        title: chat.title,
        employeeId: chat.employeeId,
        employeeName: entry?.employee.name ?? "",
        occupationName:
          occupations.find(
            (occupation) => occupation.id === entry?.employee.occupationId,
          )?.name ?? "",
        photoKey: entry?.employee.photoKey ?? null,
        externalChannelId: chat.externalChannelId,
        direct: chat.directUserId !== null,
        lastMessage: messages.at(-1)
          ? {
              body: messages.at(-1)?.body ?? "",
              createdAt: messages.at(-1)?.createdAt ?? "",
              senderKind: messages.at(-1)?.senderKind ?? "employee",
              senderUserId: messages.at(-1)?.senderUserId ?? null,
            }
          : null,
      } satisfies EmployeeChatSummary;
    }),
  );
  items.sort((left, right) => {
    const leftChat = chatsById.get(left.id);
    const rightChat = chatsById.get(right.id);
    if (!leftChat || !rightChat) return 0;
    const leftActivity = left.lastMessage?.createdAt ?? leftChat.createdAt;
    const rightActivity = right.lastMessage?.createdAt ?? rightChat.createdAt;
    const activityOrder = rightActivity.localeCompare(leftActivity);
    return activityOrder === 0
      ? left.id.localeCompare(right.id)
      : activityOrder;
  });
  return { items };
}

export async function employeeChatGet(
  dependencies: Dependencies,
  actor: Actor,
  chatId: string,
): Promise<EmployeeChatView> {
  const tenant = actorRequirePermission(actor, "task_view");
  const chat = await readableChatOf(dependencies, tenant, chatId);
  const entry = await dependencies.employeeRoster.findEntry(
    tenant.tenantId,
    chat.employeeId,
  );
  const occupations =
    entry === null ? [] : await dependencies.employeeRoster.listOccupations();
  return {
    chat,
    messages: await dependencies.chat.chatMessages.listByChat(
      tenant.tenantId,
      chat.id,
      CHAT_MESSAGE_LIST_LIMIT,
    ),
    account: await accountOfChat(dependencies, chat),
    employee: {
      id: chat.employeeId,
      name:
        entry?.employee.name ??
        (await dependencies.chat.employeeNames.findName(
          tenant.tenantId,
          chat.employeeId,
        )) ??
        "AI社員",
      occupationName:
        occupations.find(
          (occupation) => occupation.id === entry?.employee.occupationId,
        )?.name ?? "",
      photoKey: entry?.employee.photoKey ?? null,
    },
  };
}

export async function employeeChatScreenMessageSend(
  dependencies: Dependencies,
  actor: Actor,
  input: { chatId: string; body: string },
): Promise<{ message: EmployeeChatMessage }> {
  const tenant = actorRequirePermission(actor, "task_request");
  const body = input.body.trim();
  if (body === "" || body.length > CHAT_MESSAGE_BODY_MAX_LENGTH) {
    throw new DomainError(
      "invalid",
      `発言は 1 文字以上 ${CHAT_MESSAGE_BODY_MAX_LENGTH} 文字以内で入力してください`,
    );
  }
  const chat = await readableChatOf(dependencies, tenant, input.chatId);
  const nowIso = dependencies.now().toISOString();
  const account = await accountOfChat(dependencies, chat);
  let externalMessageId: string | null = null;
  if (account !== null && account.status === "connected") {
    const client = externalServiceClientOf(
      dependencies.chat,
      account.externalServiceId,
    );
    try {
      const posted = await externalServiceAccountWithToken(
        dependencies,
        account,
        (token) =>
          client.postMessage({
            accessToken: token,
            channelId: chat.externalChannelId ?? "",
            text: `${tenant.name}: ${body}`,
            threadTs: null,
          }),
      );
      externalMessageId = posted.ts;
    } catch (failure) {
      if (!(failure instanceof DomainError && failure.kind === "conflict"))
        throw failure;
    }
  }
  const message: EmployeeChatMessage = {
    id: crypto.randomUUID(),
    tenantId: tenant.tenantId,
    employeeChatId: chat.id,
    senderKind: "user",
    externalServiceId: null,
    externalMessageId,
    externalThreadId: null,
    externalSenderId: null,
    senderUserId: tenant.id,
    body,
    taskId: null,
    createdAt: nowIso,
  };
  await dependencies.chat.chatMessages.insert(message);
  await employeeChatMessageRespond(dependencies, {
    actor: tenant,
    chat,
    message,
  });
  return { message };
}

export async function employeeChatDirectFindOrCreate(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string,
  externalChannelId: string | null = null,
): Promise<EmployeeChat> {
  const tenant = actorRequirePermission(actor, "task_request");
  const { entry, visible } = await employeeVisibleEntryGet(
    dependencies,
    tenant,
    employeeId,
  );
  const organizationId = entry.organizationIds.find(visible);
  if (organizationId === undefined)
    throw new DomainError("invalid", "社員の部署が設定されていません");

  const existing = await dependencies.chat.chats.findDirect(
    tenant.tenantId,
    employeeId,
    tenant.id,
  );
  if (existing) {
    if (
      externalChannelId !== null &&
      existing.externalChannelId !== externalChannelId
    ) {
      await dependencies.chat.chats.setExternalChannel(
        tenant.tenantId,
        existing.id,
        externalChannelId,
      );
      return { ...existing, externalChannelId };
    }
    return existing;
  }
  const chat: EmployeeChat = {
    id: crypto.randomUUID(),
    tenantId: tenant.tenantId,
    employeeId,
    organizationId,
    title: "1 対 1",
    externalChannelId,
    directUserId: tenant.id,
    createdAt: dependencies.now().toISOString(),
  };
  const created = await dependencies.chat.chats.create(chat);
  if (created) return chat;
  const concurrent = await dependencies.chat.chats.findDirect(
    tenant.tenantId,
    employeeId,
    tenant.id,
  );
  if (concurrent) return concurrent;
  throw new DomainError("conflict", "会話を作成できませんでした");
}

export async function employeeChatDirectCreate(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string,
): Promise<{ chat: EmployeeChat }> {
  return {
    chat: await employeeChatDirectFindOrCreate(dependencies, actor, employeeId),
  };
}

export async function employeeChatMessageRespond(
  dependencies: Dependencies,
  input: { actor: Actor; chat: EmployeeChat; message: EmployeeChatMessage },
): Promise<EmployeeChatMessage> {
  const { chat, message, actor } = input;
  let text: string;
  if (message.taskId !== null) {
    const started = await dependencies.chat.taskStarter.getQueuePosition({
      tenantId: chat.tenantId,
      employeeId: chat.employeeId,
      taskId: message.taskId,
    });
    text = employeeChatTaskReplyText(dependencies.origin, started);
  } else {
    const recent = await dependencies.chat.chatMessages.listByChat(
      chat.tenantId,
      chat.id,
      REPLY_HISTORY_LIMIT,
    );
    const reply = await dependencies.chat.replyWriter.respond({
      tenantId: chat.tenantId,
      employeeId: chat.employeeId,
      organizationId: chat.organizationId,
      messageBody: message.body,
      recentBodies: recent.map((item) => item.body),
    });
    if (reply.kind === "task") {
      const started = await dependencies.chat.taskStarter.start({
        tenantId: chat.tenantId,
        actor,
        employeeId: chat.employeeId,
        organizationId: chat.organizationId,
        title: reply.title,
        body: reply.body,
        sourceEmployeeChatMessageId: message.id,
      });
      await dependencies.chat.chatMessages.setTaskId(
        chat.tenantId,
        message.id,
        started.taskId,
      );
      text = employeeChatTaskReplyText(dependencies.origin, started);
    } else {
      text = reply.reply;
    }
  }
  return employeeChatReplyPost(dependencies, {
    chat,
    replyTo: message,
    text,
  });
}

function employeeChatTaskReplyText(
  origin: string,
  started: {
    taskId: string;
    position: number;
    estimatedFinishAt: string | null;
  },
): string {
  const finish =
    typeof started.estimatedFinishAt === "string"
      ? new Intl.DateTimeFormat("ja-JP", {
          timeZone: "Asia/Tokyo",
          month: "numeric",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date(started.estimatedFinishAt))
      : null;
  return finish === null
    ? `受けました。順番は ${started.position} 番目です。${origin}/tasks/${started.taskId}`
    : `受けました。順番は ${started.position} 番目、終わる見込みは ${finish}（日本時間）です。${origin}/tasks/${started.taskId}`;
}

export async function employeeChatReplyPost(
  dependencies: Dependencies,
  input: { chat: EmployeeChat; replyTo: EmployeeChatMessage; text: string },
): Promise<EmployeeChatMessage> {
  const { chat, replyTo: message, text } = input;
  const account = await accountOfChat(dependencies, chat);
  let externalMessageId: string | null = null;
  if (account !== null && account.status === "connected") {
    const client = externalServiceClientOf(
      dependencies.chat,
      account.externalServiceId,
    );
    try {
      const posted = await externalServiceAccountWithToken(
        dependencies,
        account,
        (token) =>
          client.postMessage({
            accessToken: token,
            channelId: chat.externalChannelId ?? "",
            text,
            threadTs: message.externalThreadId ?? message.externalMessageId,
          }),
      );
      externalMessageId = posted.ts;
    } catch (failure) {
      if (!(failure instanceof DomainError && failure.kind === "conflict"))
        throw failure;
    }
  }
  const answer: EmployeeChatMessage = {
    id: crypto.randomUUID(),
    tenantId: chat.tenantId,
    employeeChatId: chat.id,
    senderKind: "employee",
    externalServiceId:
      externalMessageId === null ? null : SLACK_EXTERNAL_SERVICE_ID,
    externalMessageId,
    externalThreadId: message.externalThreadId ?? message.externalMessageId,
    externalSenderId:
      externalMessageId === null ? null : (account?.externalUserId ?? null),
    senderUserId: null,
    body: text,
    taskId: null,
    createdAt: dependencies.now().toISOString(),
  };
  await dependencies.chat.chatMessages.insert(answer);
  return answer;
}
