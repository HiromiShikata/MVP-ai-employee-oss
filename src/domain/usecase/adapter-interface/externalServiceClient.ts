import type { ExternalServiceId } from "../../entity/externalService";

export type ExternalServiceTokenSet = {
  accessToken: string;
  refreshToken: string | null;
  accessTokenExpiresInSeconds: number | null;
  authedUserId: string;
  authedUserName: string;
};

export type ExternalServiceChannel = {
  id: string;
  name: string;
};

export type ExternalServiceDirectConversation = {
  id: string;
  userId: string;
};

export type ExternalServiceHistoryMessage = {
  ts: string;
  threadTs: string | null;
  senderId: string | null;
  text: string;
  subtype: string | null;
};

export type ExternalServiceAuthFailureReason =
  "token_expired" | "token_revoked" | "refresh_failed";

export class ExternalServiceAuthFailure extends Error {
  constructor(
    readonly reason: ExternalServiceAuthFailureReason,
    readonly serviceError: string,
  ) {
    super(`external service authentication failed: ${serviceError}`);
  }
}

export interface ExternalServiceClient {
  readonly externalServiceId: ExternalServiceId;
  authorizeUrl(state: string, redirectUri: string): string;
  authorizeUrlForUser(state: string, redirectUri: string): string;
  exchangeAuthorizationCode(
    code: string,
    redirectUri: string,
  ): Promise<ExternalServiceTokenSet>;
  refreshAccessToken(refreshToken: string): Promise<ExternalServiceTokenSet>;
  listChannels(accessToken: string): Promise<ExternalServiceChannel[]>;
  listDirectConversations(
    accessToken: string,
  ): Promise<ExternalServiceDirectConversation[]>;
  joinChannel(accessToken: string, channelId: string): Promise<void>;
  postMessage(input: {
    accessToken: string;
    channelId: string;
    text: string;
    threadTs: string | null;
  }): Promise<{ ts: string }>;
  channelHistory(input: {
    accessToken: string;
    channelId: string;
    oldestTs: string;
    limit: number;
  }): Promise<ExternalServiceHistoryMessage[]>;
  userEmail(
    accessToken: string,
    externalUserId: string,
  ): Promise<string | null>;
}
