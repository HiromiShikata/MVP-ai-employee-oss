import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";

export type FakeSlackPostRecord = {
  channel: string;
  text: string;
  thread_ts: string | null;
  token: string;
  ts: string;
};

export type FakeSlackState = {
  revokedTokens: Set<string>;
  history: Record<string, unknown>[];
  historyRequests: { oldest: string | null; limit: string | null }[];
  posts: FakeSlackPostRecord[];
  joins: string[];
  refreshTokenRequests: string[];
  refreshedAccessToken: string;
  tokenExchanges: string[];
  postCounter: number;
  historyResponses: { status?: number; body: unknown; retryAfter?: string }[];
  historyByChannel: Record<string, Record<string, unknown>[]>;
  includeDirectMessages: boolean;
};

export type FakeSlackServer = {
  url: string;
  state: FakeSlackState;
  close: () => Promise<void>;
};

const CHANNELS = [
  { id: "C1", name: "general" },
  { id: "C2", name: "secret" },
];

const USERS: Record<
  string,
  { name: string; real_name: string; profile: { email: string } }
> = {
  UAI: {
    name: "ai",
    real_name: "AI社員",
    profile: { email: "ai@example.test" },
  },
  U1: {
    name: "member",
    real_name: "Member A",
    profile: { email: "member-a@example.test" },
  },
  U2: {
    name: "restricted-member",
    real_name: "Member B",
    profile: { email: "member-b@example.test" },
  },
};

async function readForm(request: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function send(response: ServerResponse, body: unknown, status = 200): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

export async function startFakeSlackServer(): Promise<FakeSlackServer> {
  const state: FakeSlackState = {
    revokedTokens: new Set(),
    history: [],
    historyRequests: [],
    posts: [],
    joins: [],
    refreshTokenRequests: [],
    refreshedAccessToken: "xoxp-refreshed",
    tokenExchanges: [],
    postCounter: 100,
    historyResponses: [],
    historyByChannel: {},
    includeDirectMessages: false,
  };
  const server: Server = createServer((request, response) => {
    void handle(request, response, state).catch((error: unknown) => {
      send(response, { ok: false, error: String(error) }, 500);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string")
    throw new Error("fake Slack server has no port");
  return {
    url: `http://127.0.0.1:${address.port}/api`,
    state,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  state: FakeSlackState,
): Promise<void> {
  const method = request.url?.split("?")[0]?.replace(/^\/api\//, "") ?? "";
  const url = new URL(request.url ?? "/", "http://fake.local");
  const params =
    request.method === "POST" ? await readForm(request) : url.searchParams;
  const token = (request.headers.authorization ?? "").replace(/^Bearer /, "");
  if (method === "oauth.v2.access") {
    if (params.get("grant_type") === "refresh_token") {
      state.refreshTokenRequests.push(params.get("refresh_token") ?? "");
      return send(response, {
        ok: true,
        authed_user: {
          id: "UAI",
          access_token: state.refreshedAccessToken,
          refresh_token: "xoxe-rotated",
          expires_in: 43200,
        },
      });
    }
    const code = params.get("code") ?? "";
    state.tokenExchanges.push(code);
    if (code === "code-owner") {
      return send(response, {
        ok: true,
        authed_user: {
          id: "UAI",
          access_token: "xoxp-a",
          refresh_token: "xoxe-a",
          expires_in: 43200,
        },
      });
    }
    if (code === "code-member") {
      return send(response, {
        ok: true,
        authed_user: {
          id: "U1",
          access_token: "xoxp-m",
          refresh_token: null,
          expires_in: null,
        },
      });
    }
    if (code === "code-member-b") {
      return send(response, {
        ok: true,
        authed_user: {
          id: "U2",
          access_token: "xoxp-m-b",
          refresh_token: null,
          expires_in: null,
        },
      });
    }
    return send(response, { ok: false, error: "invalid_code" });
  }
  if (token !== "" && state.revokedTokens.has(token)) {
    return send(response, { ok: false, error: "token_revoked" });
  }
  if (method === "users.info") {
    const user = params.get("user") ?? "";
    const profile = USERS[user];
    return send(
      response,
      profile
        ? { ok: true, user: { id: user, ...profile } }
        : { ok: false, error: "user_not_found" },
    );
  }
  if (method === "conversations.list") {
    if (params.get("types") === "im" && state.includeDirectMessages) {
      return send(response, {
        ok: true,
        channels: [{ id: "D1", user: "U1", is_im: true }],
      });
    }
    return send(response, { ok: true, channels: CHANNELS });
  }
  if (method === "conversations.join") {
    state.joins.push(params.get("channel") ?? "");
    return send(response, { ok: true });
  }
  if (method === "chat.postMessage") {
    state.postCounter += 1;
    const ts = `${state.postCounter}.000100`;
    state.posts.push({
      channel: params.get("channel") ?? "",
      text: params.get("text") ?? "",
      thread_ts: params.get("thread_ts"),
      token,
      ts,
    });
    return send(response, { ok: true, ts });
  }
  if (method === "conversations.history") {
    state.historyRequests.push({
      oldest: params.get("oldest"),
      limit: params.get("limit"),
    });
    const scripted = state.historyResponses.shift();
    if (scripted) {
      response.writeHead(scripted.status ?? 200, {
        "content-type": "application/json",
        ...(scripted.retryAfter ? { "retry-after": scripted.retryAfter } : {}),
      });
      response.end(JSON.stringify(scripted.body));
      return;
    }
    return send(response, {
      ok: true,
      messages:
        state.historyByChannel[params.get("channel") ?? ""] ?? state.history,
    });
  }
  return send(response, { ok: false, error: `unknown_method:${method}` }, 404);
}
