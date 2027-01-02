export type ChatListItem = {
  id: string;
  title: string;
  employeeId: string;
  employeeName: string;
  lastMessage: {
    body: string;
    createdAt: string;
    speakerName: string;
  } | null;
};

export function ChatList({
  items,
  selectedChatId,
}: {
  items: ChatListItem[];
  selectedChatId?: string;
}) {
  return (
    <nav
      aria-label="会話一覧"
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface"
    >
      {items.map((item) => (
        <a
          key={item.id}
          href={`/chats/${item.id}`}
          aria-current={item.id === selectedChatId ? "page" : undefined}
          className={`block min-h-24 border-l-4 border-b border-border px-4 py-3 text-foreground last:border-b-0 ${item.id === selectedChatId ? "border-l-primary bg-chat-selected-row !text-foreground" : "border-l-transparent"}`}
        >
          <strong className="block truncate">{item.employeeName}</strong>
          <span className="block truncate text-sm">{item.title}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {item.lastMessage ? (
              <>
                <span>{item.lastMessage.speakerName}</span> ・{" "}
                <span>{item.lastMessage.body}</span>
              </>
            ) : null}
          </span>
        </a>
      ))}
    </nav>
  );
}
