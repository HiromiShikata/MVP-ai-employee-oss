import { DomainError } from "../../../domain/entity/domainError";
import {
  ExternalServiceAuthFailure,
  type ExternalServiceAuthFailureReason,
  type ExternalServiceChannel,
  type ExternalServiceClient,
  type ExternalServiceDirectConversation,
  type ExternalServiceHistoryMessage,
  type ExternalServiceTokenSet,
} from "../../../domain/usecase/adapter-interface/externalServiceClient";

export const SLACK_USER_SCOPES = [
  "chat:write",
  "channels:read",
  "groups:read",
  "im:read",
  "mpim:read",
  "channels:history",
  "groups:history",
  "im:history",
  "mpim:history",
  "channels:join",
  "users:read",
  "users:read.email",
] as const;

export type SlackClientOptions = {
  clientId: string | null;
  clientSecret: string | null;
  authorizeUrl: string;
  apiBaseUrl: string;
  fetchFunction?: typeof fetch;
};

const AUTH_FAILURE_REASONS: Record<string, ExternalServiceAuthFailureReason> = {
  token_expired: "token_expired",
  token_revoked: "token_revoked",
  invalid_auth: "token_revoked",
  not_authed: "token_revoked",
  account_inactive: "token_revoked",
  invalid_refresh_token: "refresh_failed",
  expired_refresh_token: "refresh_failed",
  invalid_grant: "refresh_failed",
};

type SlackResponse = { ok: boolean; error?: string } & Record<string, unknown>;

type SlackAuthedUser = {
  id: string;
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

export class SlackExternalServiceClient implements ExternalServiceClient {
  readonly externalServiceId = "slack" as const;
  private readonly fetchFunction: typeof fetch;

  constructor(private readonly options: SlackClientOptions) {
    this.fetchFunction = options.fetchFunction ?? fetch;
  }

  authorizeUrl(state: string, redirectUri: string): string {
    return this.authorizeUrlWithScopes(state, redirectUri, SLACK_USER_SCOPES);
  }

  authorizeUrlForUser(state: string, redirectUri: string): string {
    return this.authorizeUrlWithScopes(
      state,
      redirectUri,
      SLACK_USER_SCOPES.filter((scope) => !scope.endsWith(":history")),
    );
  }

  private authorizeUrlWithScopes(
    state: string,
    redirectUri: string,
    scopes: readonly string[],
  ): string {
    if (!this.hasSlackAppSettings()) throw this.slackAppUnavailableError();
    const { clientId } = this.slackAppSettings();
    const url = new URL(this.options.authorizeUrl);
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("user_scope", scopes.join(","));
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    return url.toString();
  }

  async exchangeAuthorizationCode(
    code: string,
    redirectUri: string,
  ): Promise<ExternalServiceTokenSet> {
    const { clientId, clientSecret } = this.slackAppSettings();
    const response = await this.call("oauth.v2.access", null, {
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    });
    return this.tokenSetOf(response, "refresh_failed");
  }

  async refreshAccessToken(
    refreshToken: string,
  ): Promise<ExternalServiceTokenSet> {
    const { clientId, clientSecret } = this.slackAppSettings();
    const response = await this.call("oauth.v2.access", null, {
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    return this.tokenSetOf(response, "refresh_failed");
  }

  async listChannels(accessToken: string): Promise<ExternalServiceChannel[]> {
    const response = await this.call("conversations.list", accessToken, {
      types: "public_channel,private_channel",
      exclude_archived: "true",
      limit: "200",
    });
    const channels = (response.channels ?? []) as {
      id: string;
      name: string;
    }[];
    return channels.map((channel) => ({ id: channel.id, name: channel.name }));
  }

  async listDirectConversations(
    accessToken: string,
  ): Promise<ExternalServiceDirectConversation[]> {
    const conversations: ExternalServiceDirectConversation[] = [];
    let cursor = "";
    do {
      const response = await this.call("conversations.list", accessToken, {
        types: "im",
        exclude_archived: "true",
        limit: "200",
        ...(cursor === "" ? {} : { cursor }),
      });
      const channels = (response.channels ?? []) as {
        id: string;
        user?: string;
      }[];
      conversations.push(
        ...channels
          .filter((channel) => typeof channel.user === "string")
          .map((channel) => ({
            id: channel.id,
            userId: channel.user as string,
          })),
      );
      cursor = String(
        (response.response_metadata as { next_cursor?: string } | undefined)
          ?.next_cursor ?? "",
      );
    } while (cursor !== "");
    return conversations;
  }

  async joinChannel(accessToken: string, channelId: string): Promise<void> {
    await this.call(
      "conversations.join",
      accessToken,
      { channel: channelId },
      "POST",
    );
  }

  async postMessage(input: {
    accessToken: string;
    channelId: string;
    text: string;
    threadTs: string | null;
  }): Promise<{ ts: string }> {
    const params: Record<string, string> = {
      channel: input.channelId,
      text: input.text,
    };
    if (input.threadTs !== null) params.thread_ts = input.threadTs;
    const response = await this.call(
      "chat.postMessage",
      input.accessToken,
      params,
      "POST",
    );
    return { ts: String(response.ts) };
  }

  async channelHistory(input: {
    accessToken: string;
    channelId: string;
    oldestTs: string;
    limit: number;
  }): Promise<ExternalServiceHistoryMessage[]> {
    const response = await this.call(
      "conversations.history",
      input.accessToken,
      {
        channel: input.channelId,
        oldest: input.oldestTs,
        inclusive: "false",
        limit: String(input.limit),
      },
    );
    const messages = (response.messages ?? []) as {
      ts: string;
      thread_ts?: string;
      user?: string;
      text?: string;
      subtype?: string;
    }[];
    return messages.map((message) => ({
      ts: message.ts,
      threadTs: message.thread_ts ?? null,
      senderId: message.user ?? null,
      text: message.text ?? "",
      subtype: message.subtype ?? null,
    }));
  }

  async userEmail(
    accessToken: string,
    externalUserId: string,
  ): Promise<string | null> {
    const response = await this.call("users.info", accessToken, {
      user: externalUserId,
    });
    const user = response.user as { profile?: { email?: string } } | undefined;
    return user?.profile?.email ?? null;
  }

  private tokenSetOf(
    response: SlackResponse,
    failureReason: ExternalServiceAuthFailureReason,
  ): Promise<ExternalServiceTokenSet> {
    const authed = response.authed_user as SlackAuthedUser | undefined;
    if (!authed) {
      return Promise.reject(
        new ExternalServiceAuthFailure(failureReason, "authed_user missing"),
      );
    }
    return this.userNameOf(authed.access_token, authed.id).then((name) => ({
      accessToken: authed.access_token,
      refreshToken: authed.refresh_token ?? null,
      accessTokenExpiresInSeconds: authed.expires_in ?? null,
      authedUserId: authed.id,
      authedUserName: name,
    }));
  }

  private async userNameOf(
    accessToken: string,
    userId: string,
  ): Promise<string> {
    const response = await this.call("users.info", accessToken, {
      user: userId,
    });
    const user = response.user as
      | { name?: string; real_name?: string }
      | undefined;
    return user?.real_name || user?.name || userId;
  }

  private hasSlackAppSettings(): boolean {
    return Boolean(this.options.clientId && this.options.clientSecret);
  }

  private slackAppSettings(): {
    clientId: string;
    clientSecret: string;
  } {
    const { clientId, clientSecret } = this.options;
    if (!clientId || !clientSecret) throw this.slackAppUnavailableError();
    return { clientId, clientSecret };
  }

  private slackAppUnavailableError(): DomainError {
    return new DomainError("unavailable", "Slackが設定されていません");
  }

  private async call(
    method: string,
    accessToken: string | null,
    params: Record<string, string>,
    httpMethod: "GET" | "POST" = "POST",
  ): Promise<SlackResponse> {
    const url = `${this.options.apiBaseUrl.replace(/\/$/, "")}/${method}`;
    const headers: Record<string, string> = {};
    if (accessToken !== null) headers.authorization = `Bearer ${accessToken}`;
    const init: RequestInit = { method: httpMethod, headers };
    let requestUrl = url;
    if (httpMethod === "POST") {
      headers["content-type"] = "application/x-www-form-urlencoded";
      init.body = new URLSearchParams(params).toString();
    } else {
      requestUrl = `${url}?${new URLSearchParams(params).toString()}`;
    }
    const response = await this.fetchFunction(requestUrl, init);
    if (response.status === 429) {
      throw new Error(
        `Slack ${method} rate limited; retry after ${response.headers.get("retry-after") ?? "unknown"} seconds`,
      );
    }
    const body = (await response.json()) as SlackResponse;
    if (!body.ok) {
      const error = body.error ?? "unknown_error";
      const reason = AUTH_FAILURE_REASONS[error];
      if (reason !== undefined)
        throw new ExternalServiceAuthFailure(reason, error);
      throw new Error(`Slack ${method} failed: ${error}`);
    }
    return body;
  }
}
