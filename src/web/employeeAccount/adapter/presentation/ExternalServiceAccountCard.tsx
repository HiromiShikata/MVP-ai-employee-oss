import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import {
  accountStatusLabelOf,
  disconnectReasonLabelOf,
  type EmployeeAccountItem,
} from "../../domain/employeeAccount";

export function ExternalServiceAccountCard({
  serviceName,
  item,
  onConnect,
  onChooseChannels,
  channelsOpen,
  pending,
  children,
}: {
  serviceName: string;
  item: EmployeeAccountItem | null;
  onConnect: () => void;
  onChooseChannels: () => void;
  channelsOpen: boolean;
  pending: boolean;
  children?: React.ReactNode;
}) {
  const connected = item?.account.status === "connected";
  const disconnected = item !== null && !connected;
  return (
    <Card className="grid min-w-0 gap-3 p-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 truncate font-semibold">{serviceName}</h2>
        <Badge
          tone={connected ? "success" : disconnected ? "warning" : "neutral"}
          className="gap-[7px] before:size-2 before:rounded-full before:bg-current"
        >
          {accountStatusLabelOf(item)}
        </Badge>
      </div>
      {item ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">名前</dt>
          <dd className="min-w-0 break-words">{item.account.displayName}</dd>
          {disconnected && item.account.disconnectReason ? (
            <>
              <dt className="text-muted-foreground">理由</dt>
              <dd className="min-w-0 break-words">
                {disconnectReasonLabelOf(item.account.disconnectReason)}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">チャンネル</dt>
          <dd className="min-w-0 break-words">
            {item.targets.length === 0
              ? "未選択"
              : item.targets
                  .map((target) => target.externalChannelName)
                  .join("、")}
          </dd>
        </dl>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {item === null || disconnected ? (
          <Button type="button" onClick={onConnect} disabled={pending}>
            {item === null ? "つなぐ" : "つなぎ直す"}
          </Button>
        ) : null}
        {connected ? (
          <Button
            type="button"
            variant="outline"
            onClick={onChooseChannels}
            aria-expanded={channelsOpen}
          >
            チャンネル
          </Button>
        ) : null}
      </div>
      {connected && channelsOpen ? children : null}
    </Card>
  );
}
