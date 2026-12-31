export type ExternalServiceAccountView = {
  id: string;
  externalServiceId: string;
  displayName: string;
  status: "connected" | "disconnected";
  disconnectReason: "token_expired" | "token_revoked" | "refresh_failed" | null;
};

export type AccountTargetView = {
  externalChannelId: string;
  externalChannelName: string;
  organizationId: string;
};

export type EmployeeAccountItem = {
  account: ExternalServiceAccountView;
  targets: AccountTargetView[];
};

export type ChannelOption = { id: string; name: string };

export type OrganizationOption = { id: string; name: string };

export const SLACK_SERVICE = { id: "slack", name: "Slack" } as const;

export function accountStatusLabelOf(item: EmployeeAccountItem | null): string {
  if (item === null) return "つながっていません";
  return item.account.status === "connected"
    ? "つながっています"
    : "切れています";
}

export function disconnectReasonLabelOf(
  reason: ExternalServiceAccountView["disconnectReason"],
): string {
  switch (reason) {
    case "token_expired":
      return "期限が切れました";
    case "token_revoked":
      return "パスワードの変更などで取り消されました";
    case "refresh_failed":
      return "更新できませんでした";
    case null:
      return "";
  }
}

export function selectedTargetsOf(
  selected: Record<string, string>,
  channels: ChannelOption[],
): AccountTargetView[] {
  return channels
    .filter((channel) => Object.hasOwn(selected, channel.id))
    .map((channel) => ({
      externalChannelId: channel.id,
      externalChannelName: channel.name,
      organizationId: selected[channel.id] ?? "",
    }));
}
