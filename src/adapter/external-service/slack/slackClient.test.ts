import { describe, expect, it } from "vitest";
import { DomainError } from "../../../domain/entity/domainError";
import { ExternalServiceAuthFailure } from "../../../domain/usecase/adapter-interface/externalServiceClient";
import { SLACK_USER_SCOPES, SlackExternalServiceClient } from "./slackClient";

function fakeFetch(
  responses: { status?: number; body: unknown; retryAfter?: string }[],
) {
  const requests: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: string | null;
  }[] = [];
  const fetchFunction = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const next = responses.shift();
    if (!next) throw new Error("no response scripted");
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? init.body : null,
    });
    return new Response(JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: next.retryAfter ? { "retry-after": next.retryAfter } : {},
    });
  }) as typeof fetch;
  return { fetchFunction, requests };
}

const clientWith = (fetchFunction: typeof fetch) =>
  new SlackExternalServiceClient({
    clientId: "cid",
    clientSecret: "csecret",
    authorizeUrl: "https://slack.test/oauth/v2/authorize",
    apiBaseUrl: "https://slack.test/api",
    fetchFunction,
  });

const missingSlackAppSettings = [
  { name: "client ID", clientId: null, clientSecret: "csecret" },
  { name: "client secret", clientId: "cid", clientSecret: null },
] as const;

const missingAsyncSettingOperations = [
  {
    name: "exchanges an authorization code",
    call: (client: SlackExternalServiceClient) =>
      client.exchangeAuthorizationCode("code-9", "https://app.test/cb"),
  },
  {
    name: "refreshes an access token",
    call: (client: SlackExternalServiceClient) =>
      client.refreshAccessToken("xoxe-1"),
  },
] as const;

describe("SlackExternalServiceClient", () => {
  it.each(missingSlackAppSettings)(
    "throws unavailable synchronously when $name is missing while building the authorization URL",
    (settings) => {
      const { fetchFunction, requests } = fakeFetch([]);
      const client = new SlackExternalServiceClient({
        clientId: settings.clientId,
        clientSecret: settings.clientSecret,
        authorizeUrl: "https://slack.test/oauth/v2/authorize",
        apiBaseUrl: "https://slack.test/api",
        fetchFunction,
      } as never);

      expect(() =>
        client.authorizeUrl("st-1", "https://app.test/cb"),
      ).toThrowError(expect.objectContaining({ kind: "unavailable" }));
      expect(requests).toHaveLength(0);
    },
  );

  it.each(
    missingSlackAppSettings.flatMap((settings) =>
      missingAsyncSettingOperations.map((operation) => ({
        settings,
        operation,
      })),
    ),
  )(
    "$operation.name rejects with unavailable and does not request Slack when $settings.name is missing",
    async ({ settings, operation }) => {
      const { fetchFunction, requests } = fakeFetch([
        {
          body: {
            ok: true,
            authed_user: { id: "UAI", access_token: "xoxp-1" },
          },
        },
        { body: { ok: true, user: { name: "ai" } } },
      ]);
      const client = new SlackExternalServiceClient({
        clientId: settings.clientId,
        clientSecret: settings.clientSecret,
        authorizeUrl: "https://slack.test/oauth/v2/authorize",
        apiBaseUrl: "https://slack.test/api",
        fetchFunction,
      } as never);
      const result = operation.call(client);

      await expect(result).rejects.toBeInstanceOf(DomainError);
      await expect(result).rejects.toMatchObject({
        kind: "unavailable",
      });
      expect(requests).toHaveLength(0);
    },
  );

  it("builds the person authorize URL without history scopes", () => {
    const url = new URL(
      clientWith(fetch).authorizeUrlForUser("st-1", "https://app.test/cb"),
    );
    expect(url.origin + url.pathname).toBe(
      "https://slack.test/oauth/v2/authorize",
    );
    expect(url.searchParams.get("state")).toBe("st-1");
    expect(url.searchParams.get("user_scope")).toBe(
      SLACK_USER_SCOPES.filter((scope) => !scope.endsWith(":history")).join(
        ",",
      ),
    );
    expect(url.searchParams.get("client_id")).toBe("cid");
  });

  it("exchanges the code for the authed user's token and reads the display name", async () => {
    const { fetchFunction, requests } = fakeFetch([
      {
        body: {
          ok: true,
          authed_user: {
            id: "UAI",
            access_token: "xoxp-1",
            refresh_token: "xoxe-1",
            expires_in: 43200,
          },
        },
      },
      { body: { ok: true, user: { name: "ai", real_name: "AI社員" } } },
    ]);
    const tokens = await clientWith(fetchFunction).exchangeAuthorizationCode(
      "code-9",
      "https://app.test/cb",
    );
    expect(tokens).toEqual({
      accessToken: "xoxp-1",
      refreshToken: "xoxe-1",
      accessTokenExpiresInSeconds: 43200,
      authedUserId: "UAI",
      authedUserName: "AI社員",
    });
    expect(requests[0]?.url).toBe("https://slack.test/api/oauth.v2.access");
    expect(requests[0]?.body).toContain("code=code-9");
    expect(requests[1]?.headers.authorization).toBe("Bearer xoxp-1");
  });

  it.each([
    { error: "token_revoked", reason: "token_revoked" },
    { error: "invalid_auth", reason: "token_revoked" },
    { error: "token_expired", reason: "token_expired" },
    { error: "invalid_refresh_token", reason: "refresh_failed" },
  ])(
    "maps the Slack error $error to the $reason authentication failure",
    async ({ error, reason }) => {
      const { fetchFunction } = fakeFetch([{ body: { ok: false, error } }]);
      const failure = await clientWith(fetchFunction)
        .channelHistory({
          accessToken: "t",
          channelId: "C1",
          oldestTs: "0",
          limit: 15,
        })
        .catch((caught: unknown) => caught);
      expect(failure).toBeInstanceOf(ExternalServiceAuthFailure);
      expect((failure as ExternalServiceAuthFailure).reason).toBe(reason);
    },
  );

  it("reports a rate limit as an error instead of an authentication failure", async () => {
    const { fetchFunction } = fakeFetch([
      { status: 429, body: {}, retryAfter: "42" },
    ]);
    await expect(
      clientWith(fetchFunction).channelHistory({
        accessToken: "t",
        channelId: "C1",
        oldestTs: "0",
        limit: 15,
      }),
    ).rejects.toThrow("retry after 42 seconds");
  });

  it("posts a thread reply with the thread timestamp", async () => {
    const { fetchFunction, requests } = fakeFetch([
      { body: { ok: true, ts: "5.5" } },
    ]);
    const posted = await clientWith(fetchFunction).postMessage({
      accessToken: "xoxp-1",
      channelId: "C1",
      text: "受けました",
      threadTs: "4.4",
    });
    expect(posted).toEqual({ ts: "5.5" });
    expect(requests[0]?.body).toContain("thread_ts=4.4");
  });
});
