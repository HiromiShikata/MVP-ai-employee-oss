import { useCallback, useEffect, useRef, useState } from "react";
import { EmployeePortrait } from "../employee/adapter/presentation/EmployeeFigure";
import { occupationFigureOf } from "../employee/domain/occupationFigure";
import { DataState } from "../shared/adapter/presentation/DataState";
import { FormStatus } from "../shared/adapter/presentation/FormStatus";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import { actorCanManageEmployeeAccounts } from "../shared/domain/route";
import type { Actor } from "../shared/domain/types";
import { ChatDrawer } from "./adapter/presentation/ChatDrawer";
import { ChatList } from "./adapter/presentation/ChatList";
import { ChatThread } from "./adapter/presentation/ChatThread";
import { SlackConnectButton } from "./adapter/presentation/SlackConnectButton";
import {
  type ChatMessageView,
  chatListLastMessageOf,
  chatThreadMessagesOf,
} from "./domain/chatThread";

export type EmployeeChatView = {
  chat: {
    id: string;
    title: string;
    employeeId: string;
    externalChannelId: string | null;
  };
  messages: ChatMessageView[];
  account: { status: "connected" | "disconnected"; displayName: string } | null;
  employee: {
    id: string;
    name: string;
    occupationName: string;
    photoKey: string | null;
  };
};

function useChatConversation(chatId: string, actor: Actor) {
  const view = useResource<EmployeeChatView>(`/api/chats/${chatId}`);
  const send = useMutation<string>(async (body) => {
    await apiRequest("POST", `/api/chats/${chatId}/messages`, { body });
    await view.reload();
    return null;
  });
  const data = view.data;
  const messages = data
    ? chatThreadMessagesOf({
        messages: data.messages,
        actorId: actor.id,
        actorName: actor.name,
        employee: data.employee,
      })
    : [];
  return { view, send, data, messages };
}

function ChatConversationBody({
  chatId,
  actor,
}: {
  chatId: string;
  actor: Actor;
}) {
  const { view, send, data, messages } = useChatConversation(chatId, actor);
  if (!data) {
    return (
      <DataState
        loading={view.error === null}
        error={view.error}
        empty={false}
        emptyText=""
      />
    );
  }
  return (
    <div className="grid min-w-0 gap-3 rounded-xl border border-border bg-surface p-[22px] max-[699px]:p-[17px]">
      <header className="flex min-w-0 items-center gap-3">
        <EmployeePortrait
          name={data.employee.name}
          figure={occupationFigureOf(data.employee.occupationName)}
          photoUrl={
            data.employee.photoKey
              ? `/api/employees/${data.employee.id}/photo`
              : null
          }
          className="h-14 w-10"
        />
        <div className="min-w-0">
          <h2 className="font-bold">{data.employee.name}</h2>
          <span className="text-sm text-muted-foreground">
            {data.employee.occupationName}
          </span>
        </div>
        {actorCanManageEmployeeAccounts(actor) ? (
          <a
            className="ml-auto min-h-11 shrink-0 px-2 py-2 text-sm underline"
            href={`/employees/${data.employee.id}/accounts`}
          >
            アカウント
          </a>
        ) : null}
      </header>
      {data.account?.status === "disconnected" ? (
        <a
          href={`/employees/${data.chat.employeeId}/accounts`}
          className="rounded-md border-2 border-foreground px-3 py-2 text-sm"
        >
          AI社員のアカウントが切れています。つなぎ直してください
        </a>
      ) : null}
      <ChatThread
        title={data.chat.title}
        messages={messages}
        employeeName={data.employee.name}
        employeeOccupationName={data.employee.occupationName}
        channelLabel={
          data.chat.externalChannelId === null ? "画面だけ" : "Slack"
        }
        pending={send.pending}
        failure={send.failure}
        onSend={(body) => void send.submit(body)}
      />
    </div>
  );
}

export function ChatPage({
  chatId,
  selectedChatId,
  employeeId,
  actor,
}: {
  chatId?: string;
  selectedChatId?: string;
  employeeId?: string;
  actor?: Actor;
}) {
  if (actor === undefined) {
    return (
      <>
        <PageHeading title="会話" />
        <DataState
          loading={false}
          error={null}
          empty={true}
          emptyText="会話はありません"
        />
      </>
    );
  }
  return (
    <ChatPageContent
      actor={actor}
      chatId={chatId ?? selectedChatId}
      employeeId={employeeId}
    />
  );
}

function ChatPageContent({
  actor,
  chatId,
  employeeId,
}: {
  actor: Actor;
  chatId?: string;
  employeeId?: string;
}) {
  const slackConnection = useResource<{ connected: boolean }>(
    "/api/user-external-services/slack",
  );
  const connectSlack = useMutation<void>(async () => {
    const result = await apiRequest<{ authorizeUrl: string }>(
      "POST",
      "/api/user-external-services/slack/connect",
    );
    window.location.assign(result.authorizeUrl);
    return null;
  });
  const list = useResource<{
    items: {
      id: string;
      title: string;
      employeeId: string;
      employeeName: string;
      lastMessage: {
        body: string;
        createdAt: string;
        senderKind: "user" | "employee";
        senderUserId: string | null;
      } | null;
    }[];
  }>(`/api/chats${employeeId ? `?employee=${employeeId}` : ""}`);
  const [selected, setSelected] = useState(chatId ?? "");
  const directChatRequested = useRef<string | null>(null);
  useEffect(() => {
    setSelected(chatId ?? "");
  }, [chatId]);
  const createDirectChat = useCallback(async () => {
    if (!employeeId) return null;
    const result = await apiRequest<{ chat: { id: string } }>(
      "POST",
      `/api/employees/${employeeId}/chats/direct`,
    );
    setSelected(result.chat.id);
    await list.reload();
    return null;
  }, [employeeId, list.reload]);
  const directChat = useMutation<void>(createDirectChat);
  const directChatSubmit = useRef(directChat.submit);
  directChatSubmit.current = directChat.submit;
  useEffect(() => {
    if (
      !employeeId ||
      !actor.permissions.includes("task_request") ||
      directChatRequested.current === employeeId
    )
      return;
    directChatRequested.current = employeeId;
    void directChatSubmit.current(undefined);
  }, [actor.permissions, employeeId]);
  const selectedId =
    selected ||
    (!employeeId || !actor.permissions.includes("task_request")
      ? list.data?.items[0]?.id
      : undefined);
  return (
    <div className="grid min-w-0 gap-4">
      <PageHeading title="会話">
        <div className="flex items-center gap-3">
          {slackConnection.data?.connected === false ? (
            <SlackConnectButton
              failure={connectSlack.failure}
              onConnect={() => void connectSlack.submit(undefined)}
            />
          ) : null}
          <span className="text-sm text-muted-foreground">
            {list.data?.items.length ?? 0}件
          </span>
        </div>
      </PageHeading>
      <div className="grid min-w-0 gap-4 min-[700px]:grid-cols-[380px_minmax(0,1fr)]">
        <ChatList
          items={(list.data?.items ?? []).map((item) => ({
            id: item.id,
            title: item.title,
            employeeId: item.employeeId,
            employeeName: item.employeeName,
            lastMessage: chatListLastMessageOf({
              lastMessage: item.lastMessage,
              actorId: actor.id,
              actorName: actor.name,
              employee: {
                id: item.employeeId,
                name: item.employeeName,
                photoKey: null,
              },
            }),
          }))}
          selectedChatId={selectedId}
        />
        {selectedId ? (
          <ChatConversationBody
            key={selectedId}
            chatId={selectedId}
            actor={actor}
          />
        ) : (
          <div className="grid gap-3">
            <DataState
              loading={list.data === null || directChat.pending}
              error={list.error}
              empty={list.data !== null && !directChat.pending}
              emptyText="会話はありません"
            />
            <FormStatus failure={directChat.failure} message={null} />
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatDrawerPanel({
  chatId,
  actor,
  onClose,
}: {
  chatId: string;
  actor: Actor;
  onClose: () => void;
}) {
  return (
    <ChatDrawer title="会話" onClose={onClose}>
      <ChatConversationBody chatId={chatId} actor={actor} />
    </ChatDrawer>
  );
}
