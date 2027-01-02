import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { hashPassword } from "@/domain/password";
import {
  type FakeSlackServer,
  startFakeSlackServer,
} from "@/test/fakeSlackServer";
import {
  assignRole,
  createTestHarness,
  grantScope,
  insertRole,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";
import worker from "@/worker/index";

type FakeOpenAiReply =
  | { kind: "task"; title: string; body: string }
  | { kind: "question"; reply: string };

type FakeOpenAiServer = {
  url: string;
  reply: FakeOpenAiReply;
  close: () => Promise<void>;
};

async function startFakeOpenAiServer(): Promise<FakeOpenAiServer> {
  const state: FakeOpenAiServer = {
    url: "",
    reply: { kind: "task", title: "不具合を直す", body: "直してください" },
    close: async () => undefined,
  };
  const server: Server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      text?: { format?: { type?: string; strict?: boolean } };
    };
    const format = body.text?.format;
    if (format?.type === "json_schema" && format.strict !== true) {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "strict schema required" }));
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        output: [
          {
            type: "message",
            content: [
              { type: "output_text", text: JSON.stringify(state.reply) },
            ],
          },
        ],
        usage: { input_tokens: 10, output_tokens: 5 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string")
    throw new Error("fake OpenAI server has no port");
  state.url = `http://127.0.0.1:${address.port}`;
  state.close = () =>
    new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  return state;
}

const password = "Password-123";
const SIGNING_SECRET = "signing-secret-for-integration";
const TOKEN_KEY = btoa("0123456789abcdef0123456789abcdef");

async function login(harness: TestHarness, email: string): Promise<string> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie") ?? "";
  return cookie.split(";", 1)[0] ?? "";
}

function json(cookie: string, method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { "content-type": "application/json", cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

function signedEvent(
  payload: unknown,
  timestamp = Math.floor(Date.now() / 1000),
  secret = SIGNING_SECRET,
): RequestInit {
  const body = JSON.stringify(payload);
  const signature = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex")}`;
  return {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-slack-request-timestamp": String(timestamp),
      "x-slack-signature": signature,
    },
    body,
  };
}

function messageEvent(eventId: string, event: Record<string, unknown>) {
  return {
    type: "event_callback",
    event_id: eventId,
    authorizations: [{ user_id: "UAI", team_id: "T1" }],
    event: { type: "message", channel_type: "channel", ...event },
  };
}

describe("chat with Slack through the Worker and D1", {
  timeout: 120000,
}, () => {
  let harness: TestHarness;
  let fake: FakeSlackServer;
  let openAi: FakeOpenAiServer;
  let ownerCookie: string;
  let memberCookie: string;
  let restrictedMemberCookie: string;

  beforeAll(async () => {
    harness = await createTestHarness();
    fake = await startFakeSlackServer();
    openAi = await startFakeOpenAiServer();
  }, 60000);

  afterAll(async () => {
    await fake.close();
    await openAi.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    await harness.reset();
    fake.state.revokedTokens.clear();
    fake.state.history = [];
    fake.state.historyRequests = [];
    fake.state.historyResponses = [];
    fake.state.historyByChannel = {};
    fake.state.includeDirectMessages = false;
    fake.state.posts.length = 0;
    fake.state.joins.length = 0;
    fake.state.refreshTokenRequests.length = 0;
    fake.state.tokenExchanges.length = 0;
    openAi.reply = {
      kind: "task",
      title: "不具合を直す",
      body: "直してください",
    };
    Object.assign(harness.env, {
      CHAT_ENABLED: "true",
      SLACK_SIGNING_SECRET: SIGNING_SECRET,
      SLACK_API_BASE_URL: fake.url,
      SLACK_AUTHORIZE_URL: "https://slack.test/oauth/v2/authorize",
      SLACK_CLIENT_ID: "client-id",
      SLACK_CLIENT_SECRET: "client-secret",
      EXTERNAL_SERVICE_TOKEN_KEY: TOKEN_KEY,
      EMPLOYEE_AI_PROVIDER: "openai",
      OPENAI_API_KEY: "dummy-openai-api-key",
      OPENAI_BASE_URL: openAi.url,
      EMPLOYEE_AI_PRICES: JSON.stringify({
        models: {
          "gpt-6-luna": {
            shortContextLimitTokens: 100000,
            short: { input: 1, cachedInput: 0.1, output: 2 },
            long: { input: 2, cachedInput: 0.2, output: 4 },
          },
        },
      }),
    });
    const db = harness.env.DB;
    await db
      .prepare(
        "INSERT OR IGNORE INTO external_services (id, name) VALUES ('slack', 'Slack')",
      )
      .run();
    const passwordHash = await hashPassword(password);
    await insertTenant(db, "tenant-a", "Tenant A");
    await insertTenant(db, "tenant-b", "Tenant B");
    await insertRole(db, {
      id: "role-owner",
      tenantId: "tenant-a",
      name: "Owner",
      fixed: 1,
    });
    await insertRole(db, {
      id: "role-member",
      tenantId: "tenant-a",
      name: "Member",
    });
    await grantScope(db, "role-member", "task_view");
    await grantScope(db, "role-member", "task_request");
    await insertUser(db, {
      id: "owner-a",
      tenantId: "tenant-a",
      email: "owner-a@example.test",
      name: "Owner A",
      passwordHash,
    });
    await insertUser(db, {
      id: "member-a",
      tenantId: "tenant-a",
      email: "member-a@example.test",
      name: "Member A",
      passwordHash,
    });
    await insertUser(db, {
      id: "member-b",
      tenantId: "tenant-a",
      email: "member-b@example.test",
      name: "Member B",
      passwordHash,
    });
    await insertRole(db, {
      id: "role-owner-b",
      tenantId: "tenant-b",
      name: "Owner",
      fixed: 1,
    });
    await insertUser(db, {
      id: "owner-b",
      tenantId: "tenant-b",
      email: "owner-b@example.test",
      name: "Owner B",
      passwordHash,
    });
    await assignRole(db, "owner-b", "role-owner-b");
    await assignRole(db, "owner-a", "role-owner");
    await assignRole(db, "member-a", "role-member");
    await assignRole(db, "member-b", "role-member");
    await db
      .prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES ('org-1', 'tenant-a', '営業', 'sales', ?)",
      )
      .bind(new Date().toISOString())
      .run();
    await db
      .prepare(
        "INSERT INTO user_organizations (id, tenant_id, user_id, organization_id, is_primary) VALUES ('membership-member-a-org-1', 'tenant-a', 'member-a', 'org-1', 1)",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES ('occ-1', 'エンジニア', 300000, ?)",
      )
      .bind(new Date().toISOString())
      .run();
    await db
      .prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES ('emp-1', 'tenant-a', 'occ-1', 'AI社員A', ?)",
      )
      .bind(new Date().toISOString())
      .run();
    await db
      .prepare(
        "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at) VALUES ('contract-1', 'tenant-a', 'emp-1', 300000, ?)",
      )
      .bind(new Date().toISOString())
      .run();
    await db
      .prepare(
        "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES ('employee-org-1', 'tenant-a', 'emp-1', 'org-1')",
      )
      .run();
    ownerCookie = await login(harness, "owner-a@example.test");
    memberCookie = await login(harness, "member-a@example.test");
    restrictedMemberCookie = await login(harness, "member-b@example.test");
  }, 60000);

  async function createdTasks(): Promise<
    { title: string; actorUserId: string }[]
  > {
    const rows = await harness.env.DB.prepare(
      "SELECT tasks.title AS title, employee_chat_messages.sender_user_id AS actorUserId FROM tasks JOIN employee_chat_messages ON employee_chat_messages.id = tasks.source_chat_message_id",
    ).all<{ title: string; actorUserId: string }>();
    return rows.results;
  }

  async function connectEmployeeAccount(): Promise<string> {
    const started = await harness.json(
      "/api/employees/emp-1/external-services/slack/connect",
      json(ownerCookie, "POST"),
    );
    const state =
      new URL(
        (started as { authorizeUrl: string }).authorizeUrl,
      ).searchParams.get("state") ?? "";
    const callback = await harness.request(
      `/api/external-services/slack/oauth/callback?code=code-owner&state=${state}`,
      {
        headers: { cookie: ownerCookie },
      },
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/employees/emp-1/accounts");
    const accounts = (await harness.json(
      "/api/employees/emp-1/external-service-accounts",
      json(ownerCookie, "GET"),
    )) as {
      items: { account: { id: string; status: string } }[];
    };
    return accounts.items[0]?.account.id ?? "";
  }

  async function chooseChannel(accountId: string): Promise<void> {
    const response = await harness.request(
      `/api/employees/emp-1/external-service-accounts/${accountId}/targets`,
      json(ownerCookie, "PUT", {
        targets: [
          {
            externalChannelId: "C1",
            externalChannelName: "general",
            organizationId: "org-1",
          },
        ],
      }),
    );
    expect(response.status).toBe(200);
  }

  async function chooseChannels(
    accountId: string,
    channels: { id: string; name: string }[],
  ): Promise<void> {
    const response = await harness.request(
      `/api/employees/emp-1/external-service-accounts/${accountId}/targets`,
      json(ownerCookie, "PUT", {
        targets: channels.map((channel) => ({
          externalChannelId: channel.id,
          externalChannelName: channel.name,
          organizationId: "org-1",
        })),
      }),
    );
    expect(response.status).toBe(200);
  }

  async function linkMember(): Promise<void> {
    await linkSlackUser(memberCookie, "code-member");
  }

  async function linkRestrictedMember(): Promise<void> {
    await linkSlackUser(restrictedMemberCookie, "code-member-b");
  }

  async function linkSlackUser(cookie: string, code: string): Promise<void> {
    const started = await harness.json(
      "/api/user-external-services/slack/connect",
      json(cookie, "POST"),
    );
    const state =
      new URL(
        (started as { authorizeUrl: string }).authorizeUrl,
      ).searchParams.get("state") ?? "";
    const callback = await harness.request(
      `/api/external-services/slack/oauth/callback?code=${code}&state=${state}`,
      {
        headers: { cookie },
      },
    );
    expect(callback.headers.get("location")).toBe("/profile");
  }

  it("connects the employee account without storing tokens in the response, and posts the greeting once", async () => {
    const accountId = await connectEmployeeAccount();
    const accounts = await harness.request(
      "/api/employees/emp-1/external-service-accounts",
      json(ownerCookie, "GET"),
    );
    const text = await accounts.text();
    expect(text).not.toContain("xoxp-a");
    expect(text).not.toContain("xoxe-a");
    expect(text).toContain("AI社員");
    await chooseChannel(accountId);
    await chooseChannel(accountId);
    expect(fake.state.joins).toEqual(["C1"]);
    expect(fake.state.posts).toHaveLength(1);
    expect(fake.state.posts[0]?.text).toContain("AI社員A");
  });

  it("lists only channels from Slack and refuses an unknown department", async () => {
    const accountId = await connectEmployeeAccount();
    const channels = await harness.json(
      `/api/employees/emp-1/external-service-accounts/${accountId}/channels`,
      json(ownerCookie, "GET"),
    );
    expect(channels).toEqual({
      items: [
        { id: "C1", name: "general" },
        { id: "C2", name: "secret" },
      ],
    });
    const bad = await harness.request(
      `/api/employees/emp-1/external-service-accounts/${accountId}/targets`,
      json(ownerCookie, "PUT", {
        targets: [
          {
            externalChannelId: "C1",
            externalChannelName: "general",
            organizationId: "org-missing",
          },
        ],
      }),
    );
    expect(bad.status).toBe(404);
  });

  it("starts a task once for a signed mention, acknowledges in the thread, and rejects forged or stale deliveries", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await linkMember();
    const mention = messageEvent("EvA", {
      channel: "C1",
      user: "U1",
      text: "<@UAI> この不具合を直して",
      ts: "1767000000.000100",
    });

    const forged = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(mention, undefined, "wrong-secret"),
    );
    expect(forged.status).toBe(401);
    const stale = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(mention, Math.floor(Date.now() / 1000) - 600),
    );
    expect(stale.status).toBe(401);
    expect(await createdTasks()).toHaveLength(0);

    expect(
      (
        await harness.request(
          "/api/external-services/slack/events",
          signedEvent(mention),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.request(
          "/api/external-services/slack/events",
          signedEvent(mention),
        )
      ).status,
    ).toBe(200);
    await vi.waitFor(
      async () => {
        expect(await createdTasks()).toHaveLength(1);
      },
      { timeout: 10000 },
    );
    expect((await createdTasks())[0]).toMatchObject({
      title: "不具合を直す",
      actorUserId: "member-a",
    });

    const ack = await vi.waitFor(
      () => {
        const post = fake.state.posts.find((item) =>
          item.text.includes("受けました"),
        );
        expect(post).toBeDefined();
        return post;
      },
      { timeout: 10000 },
    );
    expect(ack?.thread_ts).toBe("1767000000.000100");
    expect(ack?.text).toContain("/tasks/");

    const chat = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    const view = (await harness.json(
      `/api/chats/${chat.items[0]?.id}`,
      json(memberCookie, "GET"),
    )) as {
      messages: { senderKind: string; body: string; taskId: string | null }[];
    };
    expect(view.messages.map((message) => message.senderKind)).toEqual([
      "user",
      "employee",
    ]);
    expect(view.messages[0]?.taskId).toEqual(expect.any(String));
    const responseStatus = await harness.env.DB.prepare(
      "SELECT response_status AS status FROM employee_chat_messages WHERE external_message_id = ?",
    )
      .bind("1767000000.000100")
      .first<{ status: string }>();
    expect(responseStatus?.status).toBe("completed");
  });

  it("ignores the employee's own posts, unselected channels, and people without a linked account", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    const selfPost = messageEvent("EvSelf", {
      channel: "C1",
      user: "UAI",
      text: "<@UAI> x",
      ts: "1767000001.000100",
    });
    const otherChannel = messageEvent("EvC2", {
      channel: "C2",
      user: "U1",
      text: "<@UAI> x",
      ts: "1767000002.000100",
    });
    const unlinked = messageEvent("EvU9", {
      channel: "C1",
      user: "U9",
      text: "<@UAI> x",
      ts: "1767000003.000100",
    });
    for (const event of [selfPost, otherChannel, unlinked]) {
      expect(
        (
          await harness.request(
            "/api/external-services/slack/events",
            signedEvent(event),
          )
        ).status,
      ).toBe(200);
    }
    await vi.waitFor(
      async () => {
        expect(await createdTasks()).toHaveLength(0);
        expect(fake.state.posts).toHaveLength(2);
      },
      { timeout: 10000 },
    );
    const login = fake.state.posts.find((post) => post.text.includes("/login"));
    expect(login?.thread_ts).toBe("1767000003.000100");
  });

  it("answers a screen message in both the screen and the channel", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await linkMember();
    openAi.reply = { kind: "question", reply: "資料にある範囲で答えます" };
    const chat = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    const chatId = chat.items[0]?.id ?? "";
    const sent = await harness.request(
      `/api/chats/${chatId}/messages`,
      json(memberCookie, "POST", { body: "使い方を教えて" }),
    );
    expect(sent.status).toBe(201);
    const posted = fake.state.posts.map((post) => post.text);
    expect(posted).toContain("Member A: 使い方を教えて");
    expect(posted).toContain("資料にある範囲で答えます");
    expect(await createdTasks()).toHaveLength(0);
  });

  it("marks the account disconnected when Slack revokes the token, shows it, and asks once after reconnecting", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await linkMember();
    fake.state.revokedTokens.add("xoxp-a");
    const chat = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    const chatId = chat.items[0]?.id ?? "";
    const sent = await harness.request(
      `/api/chats/${chatId}/messages`,
      json(memberCookie, "POST", { body: "資料を作って" }),
    );
    expect(sent.status).toBe(201);
    const accounts = (await harness.json(
      "/api/employees/emp-1/external-service-accounts",
      json(ownerCookie, "GET"),
    )) as {
      items: { account: { status: string; disconnectReason: string } }[];
    };
    expect(accounts.items[0]?.account).toMatchObject({
      status: "disconnected",
      disconnectReason: "token_revoked",
    });

    fake.state.revokedTokens.clear();
    fake.state.history = [
      {
        ts: "1767000100.000100",
        thread_ts: undefined,
        user: "U1",
        text: "<@UAI> 切れていた間の依頼",
        subtype: undefined,
      },
      { ts: "1767000101.000100", user: "UAI", text: "自分の発言" },
    ];
    const reconnected = await connectReconnect();
    expect(reconnected).toBe(true);
    expect(fake.state.historyRequests).toHaveLength(0);
    expect(
      fake.state.posts.filter((post) =>
        post.text.includes("切れていた間に依頼が 1 件"),
      ),
    ).toHaveLength(0);
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:00:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    const questions = fake.state.posts.filter(
      (post) =>
        post.channel === "C1" &&
        post.text.includes("切れていた間に依頼が 1 件"),
    );
    expect(questions).toHaveLength(1);
    expect(fake.state.historyRequests[0]?.limit).toBe("15");
  }, 30000);

  it("refreshes an expired access token before posting and keeps the rotated refresh token", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await harness.env.DB.prepare(
      "UPDATE employee_external_service_accounts SET access_token_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?",
    )
      .bind(accountId)
      .run();
    await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvR", {
          channel: "C1",
          user: "UAI",
          text: "self",
          ts: "1767000200.000100",
        }),
      ),
    );
    const channels = await harness.request(
      `/api/employees/emp-1/external-service-accounts/${accountId}/channels`,
      json(ownerCookie, "GET"),
    );
    expect(channels.status).toBe(200);
    await vi.waitFor(
      () => {
        expect(fake.state.refreshTokenRequests).toEqual(["xoxe-a"]);
      },
      { timeout: 10000 },
    );
    const stored = await harness.env.DB.prepare(
      "SELECT access_token_ciphertext AS ciphertext, refresh_token_ciphertext AS refresh FROM employee_external_service_accounts WHERE id = ?",
    )
      .bind(accountId)
      .first<{ ciphertext: string; refresh: string }>();
    expect(stored?.ciphertext).not.toContain("xoxp-refreshed");
    expect(stored?.refresh).not.toContain("xoxe-rotated");
  });

  it("keeps one company's chats and accounts out of another company's view", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    const otherOwner = await login(harness, "owner-b@example.test");
    const chat = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    const other = await harness.request(
      `/api/chats/${chat.items[0]?.id}`,
      json(otherOwner, "GET"),
    );
    expect(other.status).toBe(404);
    expect(
      await harness.json(
        "/api/employees/emp-1/external-service-accounts",
        json(otherOwner, "GET"),
      ),
    ).toEqual({ items: [] });
  });

  it("keeps direct chats private across every screen read and message path", async () => {
    const created = await harness.request(
      "/api/employees/emp-1/chats/direct",
      json(memberCookie, "POST"),
    );
    expect(created.status).toBe(200);
    const body = (await created.json()) as {
      chat: { id: string; directUserId: string; title: string };
    };
    expect(body.chat).toMatchObject({
      directUserId: "member-a",
      title: "1 対 1",
    });
    const chatId = body.chat.id;

    for (const path of [
      "/api/chats",
      "/api/chats?employee=emp-1",
      "/api/employees/emp-1/chats",
    ]) {
      const visible = await harness.json(path, json(memberCookie, "GET"));
      expect(
        (visible as { items: { id: string }[] }).items.map((item) => item.id),
      ).toContain(chatId);
      const hidden = await harness.json(path, json(ownerCookie, "GET"));
      expect(
        (hidden as { items: { id: string }[] }).items.map((item) => item.id),
      ).not.toContain(chatId);
    }
    for (const method of ["GET", "POST"] as const) {
      const response = await harness.request(
        `/api/chats/${chatId}${method === "POST" ? "/messages" : ""}`,
        json(
          ownerCookie,
          method,
          method === "POST" ? { body: "見えません" } : undefined,
        ),
      );
      expect(response.status).toBe(404);
    }
  });

  it("hides a channel chat from a member without visibility to its organization", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    const ownerChats = (await harness.json(
      "/api/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    const chatId = ownerChats.items[0]?.id ?? "";

    for (const path of ["/api/chats", "/api/employees/emp-1/chats"]) {
      const response = await harness.request(
        path,
        json(restrictedMemberCookie, "GET"),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { items: { id: string }[] };
      expect(body.items.map((item) => item.id)).not.toContain(chatId);
    }

    expect(
      (
        await harness.request(
          `/api/chats/${chatId}`,
          json(restrictedMemberCookie, "GET"),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await harness.request(
          `/api/chats/${chatId}/messages`,
          json(restrictedMemberCookie, "POST", { body: "見えません" }),
        )
      ).status,
    ).toBe(404);
  });

  it("rejects an invisible member's direct chat and Slack DM without creating chat data or a reply", async () => {
    const direct = await harness.request(
      "/api/employees/emp-1/chats/direct",
      json(restrictedMemberCookie, "POST"),
    );
    expect(direct.status).toBe(404);

    await connectEmployeeAccount();
    await linkRestrictedMember();
    const dm = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvInvisibleDM", {
          channel: "D2",
          channel_type: "im",
          user: "U2",
          text: "見えない社員への依頼",
          ts: "1767000400.000100",
        }),
      ),
    );
    expect(dm.status).toBe(200);

    await vi.waitFor(
      async () => {
        const currentChats = await harness.env.DB.prepare(
          "SELECT COUNT(*) AS count FROM employee_chats",
        ).first<{ count: number }>();
        const currentMessages = await harness.env.DB.prepare(
          "SELECT COUNT(*) AS count FROM employee_chat_messages",
        ).first<{ count: number }>();
        expect(currentChats?.count).toBe(0);
        expect(currentMessages?.count).toBe(0);
        expect(await createdTasks()).toHaveLength(0);
        expect(fake.state.posts).toHaveLength(0);
      },
      { timeout: 10000 },
    );
  });

  it("rejects an Owner direct chat when the employee has no organization", async () => {
    await harness.env.DB.prepare(
      "DELETE FROM employee_organizations WHERE employee_id = ?",
    )
      .bind("emp-1")
      .run();

    const direct = await harness.request(
      "/api/employees/emp-1/chats/direct",
      json(ownerCookie, "POST"),
    );
    expect(direct.status).toBe(400);
  });

  it("runs the connected Slack conversation through OAuth, channel selection, DM reuse, revocation, reconnect and approval", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await linkMember();

    const mention = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvE2E", {
          channel: "C1",
          user: "U1",
          text: "<@UAI> 仕事を始めて",
          ts: "1767000300.000100",
        }),
      ),
    );
    expect(mention.status).toBe(200);
    await vi.waitFor(
      async () => {
        expect(await createdTasks()).toHaveLength(1);
      },
      { timeout: 10000 },
    );
    expect((await createdTasks())[0]).toMatchObject({
      title: "不具合を直す",
      actorUserId: "member-a",
    });
    expect(fake.state.tokenExchanges).toEqual(["code-owner", "code-member"]);
    expect(fake.state.joins).toEqual(["C1"]);
    const acknowledgement = await vi.waitFor(
      () => {
        const post = fake.state.posts.find((item) =>
          item.text.includes("受けました"),
        );
        expect(post).toBeDefined();
        return post;
      },
      { timeout: 10000 },
    );
    expect(acknowledgement).toMatchObject({
      channel: "C1",
      thread_ts: "1767000300.000100",
    });
    expect(
      fake.state.posts.some((post) => post.text.includes("受けました")),
    ).toBe(true);

    const screenChat = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    const answered = await harness.request(
      `/api/chats/${screenChat.items[0]?.id}/messages`,
      json(memberCookie, "POST", { body: "画面から質問します" }),
    );
    expect(answered.status).toBe(201);
    expect(
      fake.state.posts.some(
        (post) =>
          post.channel === "C1" && post.text.includes("画面から質問します"),
      ),
    ).toBe(true);

    const dm = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvDM", {
          channel: "D1",
          channel_type: "im",
          user: "U1",
          text: "DMから質問します",
          ts: "1767000301.000100",
        }),
      ),
    );
    expect(dm.status).toBe(200);
    await vi.waitFor(
      () => {
        expect(fake.state.posts.some((post) => post.channel === "D1")).toBe(
          true,
        );
      },
      { timeout: 10000 },
    );

    fake.state.revokedTokens.add("xoxp-a");
    const revoked = await harness.request(
      `/api/chats/${screenChat.items[0]?.id}/messages`,
      json(memberCookie, "POST", { body: "切断確認" }),
    );
    expect(revoked.status).toBe(201);
    const disconnected = (await harness.json(
      "/api/employees/emp-1/external-service-accounts",
      json(ownerCookie, "GET"),
    )) as { items: { account: { status: string } }[] };
    expect(disconnected.items[0]?.account.status).toBe("disconnected");
    expect(
      fake.state.posts.some((post) => post.text.includes("切断確認")),
    ).toBe(false);

    fake.state.revokedTokens.clear();
    fake.state.history = [
      {
        ts: "1767000302.000100",
        user: "U1",
        text: "<@UAI> 切断中の依頼",
        subtype: undefined,
      },
    ];
    expect(await connectReconnect()).toBe(true);
    expect(fake.state.historyRequests).toHaveLength(0);
    expect(
      fake.state.posts.filter((post) =>
        post.text.includes("切れていた間に依頼が 1 件"),
      ),
    ).toHaveLength(0);
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:00:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    expect(fake.state.tokenExchanges).toEqual([
      "code-owner",
      "code-member",
      "code-owner",
    ]);
    const questions = fake.state.posts.filter(
      (post) =>
        post.channel === "C1" &&
        post.text.includes("切れていた間に依頼が 1 件"),
    );
    expect(questions).toHaveLength(1);
    const taskCountBeforeApproval = (await createdTasks()).length;
    const approval = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvApproval", {
          channel: "C1",
          user: "U1",
          text: "着手してよいです",
          ts: "1767000303.000100",
          thread_ts: questions[0]?.ts,
        }),
      ),
    );
    expect(approval.status).toBe(200);
    let taskCountAfterApproval = 0;
    await vi.waitFor(
      async () => {
        expect(
          fake.state.posts.some(
            (post) =>
              post.thread_ts === questions[0]?.ts &&
              post.text.includes("着手しました。"),
          ),
        ).toBe(true);
        taskCountAfterApproval = (await createdTasks()).length;
        expect(taskCountAfterApproval).toBe(taskCountBeforeApproval + 1);
      },
      { timeout: 10000 },
    );
    const repeatedApproval = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvApprovalRepeated", {
          channel: "C1",
          user: "U1",
          text: "着手してよいです",
          ts: "1767000304.000100",
          thread_ts: questions[0]?.ts,
        }),
      ),
    );
    expect(repeatedApproval.status).toBe(200);
    await vi.waitFor(
      async () => {
        expect(await createdTasks()).toHaveLength(taskCountAfterApproval);
      },
      { timeout: 10000 },
    );
  }, 120000);

  it("imports an outage channel mention and a newly started DM once, then starts both after one approval", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await linkMember();
    fake.state.includeDirectMessages = true;
    fake.state.revokedTokens.add("xoxp-a");
    const chats = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    await harness.request(
      `/api/chats/${chats.items[0]?.id}/messages`,
      json(memberCookie, "POST", { body: "切断を確認" }),
    );
    fake.state.revokedTokens.clear();
    fake.state.historyByChannel = {
      C1: [
        {
          ts: "1767002000.000100",
          user: "U1",
          text: "<@UAI> チャンネルの依頼",
        },
      ],
      D1: [
        {
          ts: "1767002001.000100",
          user: "U1",
          text: "DMで始めた依頼",
        },
      ],
    };
    expect(await connectReconnect()).toBe(true);
    expect(fake.state.historyRequests).toHaveLength(0);

    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:00:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:01:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    const questions = fake.state.posts.filter((post) =>
      post.text.includes("切れていた間に依頼が 2 件"),
    );
    expect(questions).toHaveLength(1);
    const taskCountBeforeApproval = (await createdTasks()).length;
    const approval = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvApprovalBoth", {
          channel: "C1",
          user: "U1",
          text: "着手してよいです",
          ts: "1767002002.000100",
          thread_ts: questions[0]?.ts,
        }),
      ),
    );
    expect(approval.status).toBe(200);
    await vi.waitFor(
      async () => {
        expect(await createdTasks()).toHaveLength(taskCountBeforeApproval + 2);
        expect(
          fake.state.posts.filter((post) => post.text.includes("受けました")),
        ).toHaveLength(2);
      },
      { timeout: 10000 },
    );
    expect(await connectReconnect()).toBe(true);
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:02:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    await vi.waitFor(
      async () => {
        expect(await createdTasks()).toHaveLength(taskCountBeforeApproval + 2);
      },
      { timeout: 10000 },
    );
  }, 30000);

  it("makes at most one history request for an employee account in one cron run", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannels(accountId, [
      { id: "C1", name: "general" },
      { id: "C2", name: "secret" },
    ]);
    await linkMember();
    fake.state.revokedTokens.add("xoxp-a");
    const chats = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    await harness.request(
      `/api/chats/${chats.items[0]?.id}/messages`,
      json(memberCookie, "POST", { body: "切断を確認" }),
    );
    fake.state.revokedTokens.clear();
    fake.state.historyByChannel = {
      C1: [{ ts: "1767002200.000100", user: "U1", text: "依頼" }],
      C2: [],
    };
    expect(await connectReconnect()).toBe(true);

    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:05:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    expect(fake.state.historyRequests).toHaveLength(1);

    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:06:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    expect(fake.state.historyRequests).toHaveLength(2);
  }, 30000);

  it("leaves a rate-limited history item pending and imports it on the next cron run", async () => {
    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    await linkMember();
    fake.state.revokedTokens.add("xoxp-a");
    const chats = (await harness.json(
      "/api/employees/emp-1/chats",
      json(ownerCookie, "GET"),
    )) as { items: { id: string }[] };
    await harness.request(
      `/api/chats/${chats.items[0]?.id}/messages`,
      json(memberCookie, "POST", { body: "切断を確認" }),
    );
    fake.state.revokedTokens.clear();
    fake.state.history = [
      { ts: "1767002100.000100", user: "U1", text: "待機中の依頼" },
    ];
    expect(await connectReconnect()).toBe(true);
    fake.state.historyResponses = [
      {
        status: 429,
        body: { ok: false, error: "ratelimited" },
        retryAfter: "60",
      },
    ];
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:03:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    expect(fake.state.historyRequests).toHaveLength(1);
    expect(
      fake.state.posts.filter((post) =>
        post.text.includes("切れていた間に依頼が"),
      ),
    ).toHaveLength(0);
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-31T00:04:00.000Z"),
        noRetry: () => undefined,
      } as unknown as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );
    expect(fake.state.historyRequests).toHaveLength(2);
    expect(
      fake.state.posts.filter((post) =>
        post.text.includes("切れていた間に依頼が 1 件"),
      ),
    ).toHaveLength(1);
  }, 30000);

  it("reports user Slack connection state and links an unregistered sender to chats", async () => {
    const before = await harness.request(
      "/api/user-external-services/slack",
      json(memberCookie, "GET"),
    );
    expect(before.status).toBe(200);
    expect(await before.json()).toEqual({ connected: false });
    await linkMember();
    const after = await harness.request(
      "/api/user-external-services/slack",
      json(memberCookie, "GET"),
    );
    expect(after.status).toBe(200);
    expect(await after.json()).toEqual({ connected: true });

    const accountId = await connectEmployeeAccount();
    await chooseChannel(accountId);
    const response = await harness.request(
      "/api/external-services/slack/events",
      signedEvent(
        messageEvent("EvIdentityChats", {
          channel: "C1",
          user: "U9",
          text: "<@UAI> 未登録の依頼",
          ts: "1767002200.000100",
        }),
      ),
    );
    expect(response.status).toBe(200);
    await vi.waitFor(
      () => {
        expect(
          fake.state.posts.some((post) =>
            post.text.includes("http://localhost/chats"),
          ),
        ).toBe(true);
      },
      { timeout: 10000 },
    );
  });

  async function connectReconnect(): Promise<boolean> {
    const started = await harness.json(
      "/api/employees/emp-1/external-services/slack/connect",
      json(ownerCookie, "POST"),
    );
    const state =
      new URL(
        (started as { authorizeUrl: string }).authorizeUrl,
      ).searchParams.get("state") ?? "";
    const callback = await harness.request(
      `/api/external-services/slack/oauth/callback?code=code-owner&state=${state}`,
      {
        headers: { cookie: ownerCookie },
      },
    );
    return callback.status === 302;
  }
});
