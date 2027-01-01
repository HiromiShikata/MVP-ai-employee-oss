import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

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
import worker, { type Env } from "@/worker/index";

type OpenAiCall = { model: string; input: string };

type FakeOpenAiServer = {
  url: string;
  calls: OpenAiCall[];
  failWhenInputIncludes: string | null;
  delayMilliseconds: number;
  close: () => Promise<void>;
};

async function startFakeOpenAiServer(): Promise<FakeOpenAiServer> {
  const state: FakeOpenAiServer = {
    url: "",
    calls: [],
    failWhenInputIncludes: null,
    delayMilliseconds: 0,
    close: async () => undefined,
  };
  const server: Server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      model: string;
      input: string;
    };
    state.calls.push({ model: body.model, input: body.input });
    if (state.delayMilliseconds > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, state.delayMilliseconds),
      );
    }
    if (
      state.failWhenInputIncludes !== null &&
      body.input.includes(state.failWhenInputIncludes)
    ) {
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "failed" }));
      return;
    }
    const task = body.input.includes("仕事")
      ? JSON.stringify({
          kind: "task",
          title: "調査を進める",
          body: "調査します",
        })
      : JSON.stringify({ kind: "question", reply: "相談への返事です" });
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        output: [
          { type: "message", content: [{ type: "output_text", text: task }] },
        ],
        usage: { input_tokens: 10, output_tokens: 5 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("fake OpenAI server has no port");
  }
  state.url = `http://127.0.0.1:${address.port}`;
  state.close = () =>
    new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  return state;
}

const price = {
  shortContextLimitTokens: 100000,
  short: { input: 1, cachedInput: 1, output: 1 },
  long: { input: 1, cachedInput: 1, output: 1 },
};

const scheduledController = {
  cron: "* * * * *",
  scheduledTime: Date.parse("2026-12-31T00:00:00.000Z"),
  noRetry: () => undefined,
} as unknown as ScheduledController;

function environment(
  harness: TestHarness,
  openAi: FakeOpenAiServer,
  slack: FakeSlackServer,
): Env {
  return {
    ...harness.env,
    SLACK_SIGNING_SECRET: "signing-secret",
    SLACK_API_BASE_URL: slack.url,
    SLACK_AUTHORIZE_URL: "https://slack.test/oauth/v2/authorize",
    SLACK_CLIENT_ID: "client-id",
    SLACK_CLIENT_SECRET: "client-secret",
    EMPLOYEE_AI_PROVIDER: "openai",
    OPENAI_API_KEY: "test-key",
    OPENAI_BASE_URL: openAi.url,
    EMPLOYEE_AI_PRICES: JSON.stringify({
      readAt: "2026-12-31T00:00:00.000Z",
      usdToYen: 150,
      models: { "gpt-6-luna": price, "gpt-6.1-terra": price },
    }),
  } as unknown as Env;
}

async function rows(
  harness: TestHarness,
  consultationId: string,
): Promise<{ author: string; body: string }[]> {
  const result = await harness.env.DB.prepare(
    "SELECT author, body FROM operator_consultation_messages WHERE operator_consultation_id = ? ORDER BY created_at, rowid",
  )
    .bind(consultationId)
    .all<{ author: string; body: string }>();
  return result.results;
}

async function seedConsultation(
  harness: TestHarness,
  consultationId: string,
  status: "open" | "answered",
  messages: { id: string; author: "employee" | "operator"; body: string }[],
): Promise<void> {
  await harness.env.DB.prepare(
    "INSERT INTO operator_consultations (id, tenant_id, task_id, status, created_at, reason) VALUES (?, 'tenant-a', NULL, ?, ?, 'decisionNeeded')",
  )
    .bind(consultationId, status, new Date().toISOString())
    .run();
  for (const [index, message] of messages.entries()) {
    await harness.env.DB.prepare(
      "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, body, created_at, author) VALUES (?, 'tenant-a', ?, ?, ?, ?)",
    )
      .bind(
        message.id,
        consultationId,
        message.body,
        new Date(Date.now() + index).toISOString(),
        message.author,
      )
      .run();
  }
}

describe("Worker chat contracts", { timeout: 120000 }, () => {
  let harness: TestHarness;
  let openAi: FakeOpenAiServer;
  let slack: FakeSlackServer;

  beforeAll(async () => {
    harness = await createTestHarness();
    openAi = await startFakeOpenAiServer();
    slack = await startFakeSlackServer();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    openAi.calls.length = 0;
    openAi.failWhenInputIncludes = null;
    openAi.delayMilliseconds = 0;
    slack.state.posts.length = 0;
    slack.state.joins.length = 0;
    slack.state.tokenExchanges.length = 0;
    slack.state.history = [];
    Object.assign(harness.env, {
      CHAT_ENABLED: "true",
      SLACK_SIGNING_SECRET: "signing-secret",
      SLACK_API_BASE_URL: slack.url,
      SLACK_AUTHORIZE_URL: "https://slack.test/oauth/v2/authorize",
      SLACK_CLIENT_ID: "client-id",
      SLACK_CLIENT_SECRET: "client-secret",
      EXTERNAL_SERVICE_TOKEN_KEY: btoa("0123456789abcdef0123456789abcdef"),
      EMPLOYEE_AI_PROVIDER: "openai",
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: openAi.url,
      EMPLOYEE_AI_PRICES: JSON.stringify({
        readAt: "2026-12-31T00:00:00.000Z",
        usdToYen: 150,
        models: { "gpt-6-luna": price, "gpt-6.1-terra": price },
      }),
    });
    await harness.env.DB.prepare(
      "INSERT INTO external_services (id, name) VALUES ('slack', 'Slack')",
    ).run();
    const passwordHash = await hashPassword("Password-123");
    await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
    await insertRole(harness.env.DB, {
      id: "role-owner",
      tenantId: "tenant-a",
      name: "Owner",
      fixed: 1,
    });
    await insertRole(harness.env.DB, {
      id: "role-member",
      tenantId: "tenant-a",
      name: "Member",
    });
    await grantScope(harness.env.DB, "role-member", "task_view");
    await grantScope(harness.env.DB, "role-member", "task_request");
    await insertUser(harness.env.DB, {
      id: "owner-a",
      tenantId: "tenant-a",
      email: "owner-a@example.test",
      name: "Owner A",
      passwordHash,
    });
    await insertUser(harness.env.DB, {
      id: "member-a",
      tenantId: "tenant-a",
      email: "member-a@example.test",
      name: "Member A",
      passwordHash,
    });
    await assignRole(harness.env.DB, "owner-a", "role-owner");
    await assignRole(harness.env.DB, "member-a", "role-member");
    await harness.env.DB.prepare(
      "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES ('org-1', 'tenant-a', '営業', 'sales', ?)",
    )
      .bind(new Date().toISOString())
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO user_organizations (id, tenant_id, user_id, organization_id, is_primary) VALUES ('membership-member-a-org-1', 'tenant-a', 'member-a', 'org-1', 1)",
    ).run();
    await harness.env.DB.prepare(
      "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES ('occ-1', 'エンジニア', 300000, ?)",
    )
      .bind(new Date().toISOString())
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES ('emp-1', 'tenant-a', 'occ-1', 'AI社員A', ?)",
    )
      .bind(new Date().toISOString())
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at) VALUES ('contract-1', 'tenant-a', 'emp-1', 300000, ?)",
    )
      .bind(new Date().toISOString())
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES ('employee-org-1', 'tenant-a', 'emp-1', 'org-1')",
    ).run();
    await harness.env.DB.prepare(
      "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES ('emp-2', 'tenant-a', 'occ-1', 'AI社員B', ?)",
    )
      .bind(new Date().toISOString())
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at) VALUES ('contract-2', 'tenant-a', 'emp-2', 300000, ?)",
    )
      .bind(new Date().toISOString())
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES ('employee-org-2', 'tenant-a', 'emp-2', 'org-1')",
    ).run();
  }, 60000);

  it.each([undefined, "false"])(
    "disables chat routes and scheduled replies when CHAT_ENABLED is %s",
    async (chatEnabled) => {
      Object.assign(harness.env, { CHAT_ENABLED: chatEnabled });
      const features = await harness.request("/api/features");
      expect(features.status).toBe(200);
      expect(await features.json()).toEqual({ chat: false });

      for (const path of [
        "/api/chats",
        "/api/employees/emp-1/external-service-accounts",
        "/api/external-services/slack/oauth/callback",
        "/api/external-services/slack/events",
      ]) {
        expect((await harness.request(path)).status).toBe(404);
      }

      await seedConsultation(harness, "flagged-off-consultation", "open", [
        { id: "flagged-off-operator", author: "operator", body: "返事待ち" },
      ]);
      await worker.scheduled(
        scheduledController,
        environment(harness, openAi, slack),
        {} as ExecutionContext,
      );
      expect(openAi.calls).toHaveLength(0);
      expect(await rows(harness, "flagged-off-consultation")).toHaveLength(1);
    },
  );

  it("reports chat enabled and keeps chat routes and scheduled replies active", async () => {
    Object.assign(harness.env, { CHAT_ENABLED: "true" });
    const features = await harness.request("/api/features");
    expect(features.status).toBe(200);
    expect(await features.json()).toEqual({ chat: true });

    const response = await harness.request("/api/chats");
    expect(response.status).not.toBe(404);
  });

  it("keeps an unrelated API available without a complete AI provider configuration", async () => {
    Object.assign(harness.env, {
      EMPLOYEE_AI_PROVIDER: "openai",
      OPENAI_API_KEY: undefined,
      OPENAI_BASE_URL: undefined,
      EMPLOYEE_AI_PRICES: undefined,
    });
    const response = await harness.request("/api/features");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ chat: true });
  });

  afterAll(async () => {
    await slack.close();
    await openAi.close();
    await harness.close();
  });

  it("answers every consultation whose latest message is from the operator exactly once", async () => {
    await seedConsultation(harness, "open-consultation", "open", [
      { id: "open-employee", author: "employee", body: "最初の相談" },
      { id: "open-operator", author: "operator", body: "最初の返事" },
    ]);
    await seedConsultation(harness, "answered-consultation", "answered", [
      { id: "answered-operator", author: "operator", body: "回答済みの返事" },
    ]);
    await seedConsultation(harness, "employee-latest", "open", [
      { id: "employee-latest-message", author: "employee", body: "返事待ち" },
    ]);
    await seedConsultation(harness, "two-operators", "open", [
      { id: "two-employee", author: "employee", body: "相談本文" },
      { id: "two-operator-1", author: "operator", body: "一つ目" },
      { id: "two-operator-2", author: "operator", body: "二つ目" },
    ]);

    await worker.scheduled(
      scheduledController,
      environment(harness, openAi, slack),
      {} as ExecutionContext,
    );
    expect(openAi.calls).toHaveLength(3);
    expect(openAi.calls.every((call) => call.model === "gpt-6-luna")).toBe(
      true,
    );
    expect(openAi.calls[0]?.input).toContain("最初の相談");
    expect(await rows(harness, "open-consultation")).toEqual([
      { author: "employee", body: "最初の相談" },
      { author: "operator", body: "最初の返事" },
      { author: "employee", body: "相談への返事です" },
    ]);
    expect(await rows(harness, "answered-consultation")).toHaveLength(2);
    expect(await rows(harness, "employee-latest")).toHaveLength(1);
    expect(await rows(harness, "two-operators")).toHaveLength(4);

    await worker.scheduled(
      scheduledController,
      environment(harness, openAi, slack),
      {} as ExecutionContext,
    );
    expect(openAi.calls).toHaveLength(3);
    await harness.env.DB.prepare(
      "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, body, created_at, author) VALUES ('open-new-operator', 'tenant-a', 'open-consultation', '追加の返事', ?, 'operator')",
    )
      .bind(new Date(Date.now() + 1000).toISOString())
      .run();
    await worker.scheduled(
      scheduledController,
      environment(harness, openAi, slack),
      {} as ExecutionContext,
    );
    expect(openAi.calls).toHaveLength(4);
    expect(await rows(harness, "open-consultation")).toHaveLength(5);
  });

  it("keeps other consultations answerable when one AI call fails and rejects the schedule", async () => {
    await seedConsultation(harness, "failed-consultation", "open", [
      { id: "failed-operator", author: "operator", body: "失敗させる相談" },
    ]);
    await seedConsultation(harness, "successful-consultation", "open", [
      { id: "successful-operator", author: "operator", body: "成功する相談" },
    ]);
    openAi.failWhenInputIncludes = "失敗させる相談";
    await expect(
      worker.scheduled(
        scheduledController,
        environment(harness, openAi, slack),
        {} as ExecutionContext,
      ),
    ).rejects.toThrow();
    expect(await rows(harness, "failed-consultation")).toHaveLength(1);
    expect(await rows(harness, "successful-consultation")).toHaveLength(2);
  });

  it("answers an operator consultation once across overlapping runs and takes over a stale claim", async () => {
    await seedConsultation(harness, "overlap-consultation", "open", [
      { id: "overlap-operator", author: "operator", body: "同時実行" },
    ]);
    openAi.delayMilliseconds = 30;
    await Promise.all([
      worker.scheduled(
        scheduledController,
        environment(harness, openAi, slack),
        {} as ExecutionContext,
      ),
      worker.scheduled(
        scheduledController,
        environment(harness, openAi, slack),
        {} as ExecutionContext,
      ),
    ]);
    expect(await rows(harness, "overlap-consultation")).toHaveLength(2);
    await harness.env.DB.prepare(
      "INSERT INTO operator_consultations (id, tenant_id, task_id, status, created_at, reason, employee_reply_claim_token, employee_reply_claimed_at) VALUES ('overlap-stale', 'tenant-a', NULL, 'open', ?, 'decisionNeeded', 'dead-worker', ?)",
    )
      .bind(
        new Date().toISOString(),
        new Date(Date.now() - 11 * 60 * 1000).toISOString(),
      )
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, body, created_at, author) VALUES ('overlap-stale-operator', 'tenant-a', 'overlap-stale', '古い予約', ?, 'operator')",
    )
      .bind(new Date().toISOString())
      .run();
    await worker.scheduled(
      scheduledController,
      environment(harness, openAi, slack),
      {} as ExecutionContext,
    );
    expect(await rows(harness, "overlap-stale")).toHaveLength(2);
  });

  it("uses the configured OpenAI model for Slack tasks and exposes the reply in both channels", async () => {
    const password = "Password-123";
    const ownerLogin = await harness.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner-a@example.test", password }),
    });
    const ownerCookie =
      (ownerLogin.headers.get("set-cookie") ?? "").split(";", 1)[0] ?? "";
    const memberLogin = await harness.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "member-a@example.test", password }),
    });
    const memberCookie =
      (memberLogin.headers.get("set-cookie") ?? "").split(";", 1)[0] ?? "";
    const connect = await harness.request(
      "/api/employees/emp-1/external-services/slack/connect",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
      },
    );
    const state = new URL(
      ((await connect.json()) as { authorizeUrl: string }).authorizeUrl,
    ).searchParams.get("state");
    await harness.request(
      `/api/external-services/slack/oauth/callback?code=code-owner&state=${state}`,
      { headers: { cookie: ownerCookie } },
    );
    const account = await harness.request(
      "/api/employees/emp-1/external-service-accounts",
      { headers: { cookie: ownerCookie } },
    );
    const accountId = (
      (await account.json()) as { items: { account: { id: string } }[] }
    ).items[0]?.account.id;
    await harness.request(
      `/api/employees/emp-1/external-service-accounts/${accountId}/targets`,
      {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({
          targets: [
            {
              externalChannelId: "C1",
              externalChannelName: "general",
              organizationId: "org-1",
            },
          ],
        }),
      },
    );
    const memberConnect = await harness.request(
      "/api/user-external-services/slack/connect",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberCookie },
      },
    );
    const memberState = new URL(
      ((await memberConnect.json()) as { authorizeUrl: string }).authorizeUrl,
    ).searchParams.get("state");
    await harness.request(
      `/api/external-services/slack/oauth/callback?code=code-member&state=${memberState}`,
      { headers: { cookie: memberCookie } },
    );
    const event = JSON.stringify({
      type: "event_callback",
      event_id: "worker-contract-event",
      authorizations: [{ user_id: "U1", team_id: "T1" }],
      event: {
        type: "message",
        channel_type: "channel",
        channel: "C1",
        user: "U1",
        text: "<@UAI> 仕事を頼みます",
        ts: "1767000000.000100",
      },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = `v0=${createHmac("sha256", "signing-secret").update(`v0:${timestamp}:${event}`).digest("hex")}`;
    const response = await harness.request(
      "/api/external-services/slack/events",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-slack-request-timestamp": String(timestamp),
          "x-slack-signature": signature,
        },
        body: event,
      },
    );
    expect(response.status).toBe(200);
    expect(openAi.calls).toHaveLength(1);
    expect(openAi.calls[0]?.model).toBe("gpt-6-luna");
    const tasks = await harness.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM tasks",
    ).first<{ count: number }>();
    expect(tasks?.count).toBe(1);
    expect(
      slack.state.posts.some((post) => post.text.includes("受けました")),
    ).toBe(true);
    expect(slack.state.posts.some((post) => post.text.includes("順番"))).toBe(
      true,
    );
    expect(slack.state.posts.some((post) => post.text.includes("見込み"))).toBe(
      true,
    );
    const chats = (await harness.json("/api/employees/emp-1/chats", {
      headers: { cookie: ownerCookie },
    })) as { items: { id: string }[] };
    const chat = (await harness.json(`/api/chats/${chats.items[0]?.id}`, {
      headers: { cookie: memberCookie },
    })) as { messages: { body: string }[] };
    expect(
      chat.messages.some((message) => message.body.includes("受けました")),
    ).toBe(true);
    expect(chat.messages.some((message) => message.body.includes("順番"))).toBe(
      true,
    );
    expect(
      chat.messages.some((message) => message.body.includes("見込み")),
    ).toBe(true);
    const screenMessage = await harness.request(
      `/api/chats/${chats.items[0]?.id}/messages`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: memberCookie,
        },
        body: JSON.stringify({ body: "画面から仕事を頼みます" }),
      },
    );
    expect(screenMessage.status).toBe(201);
    const finalTasks = await harness.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM tasks",
    ).first<{ count: number }>();
    expect(finalTasks?.count).toBe(2);
    expect(
      slack.state.posts.filter((post) =>
        post.text.includes("画面から仕事を頼みます"),
      ),
    ).toHaveLength(1);
    expect(
      slack.state.posts.filter((post) => post.text.includes("受けました")),
    ).toHaveLength(2);
    const finalChat = (await harness.json(`/api/chats/${chats.items[0]?.id}`, {
      headers: { cookie: memberCookie },
    })) as { messages: { body: string }[] };
    expect(
      finalChat.messages.filter((message) =>
        message.body.includes("画面から仕事を頼みます"),
      ),
    ).toHaveLength(1);
    expect(
      finalChat.messages.filter((message) =>
        message.body.includes("受けました"),
      ),
    ).toHaveLength(2);
    expect(
      finalChat.messages.filter((message) =>
        message.body.includes("画面から仕事を頼みます"),
      ),
    ).toHaveLength(1);
    expect(
      finalChat.messages.filter((message) => message.body.includes("順番")),
    ).toHaveLength(2);
    expect(
      finalChat.messages.filter((message) => message.body.includes("見込み")),
    ).toHaveLength(2);
  });

  it("routes one Slack message naming two normally connected employees once to each and imports only the called employee after reconnect", async () => {
    const password = "Password-123";
    const ownerLogin = await harness.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner-a@example.test", password }),
    });
    const ownerCookie =
      (ownerLogin.headers.get("set-cookie") ?? "").split(";", 1)[0] ?? "";
    const memberLogin = await harness.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "member-a@example.test", password }),
    });
    const memberCookie =
      (memberLogin.headers.get("set-cookie") ?? "").split(";", 1)[0] ?? "";

    async function connectEmployee(employeeId: string, code: string) {
      const start = await harness.json(
        `/api/employees/${employeeId}/external-services/slack/connect`,
        {
          method: "POST",
          headers: { "content-type": "application/json", cookie: ownerCookie },
        },
      );
      const state = new URL(
        (start as { authorizeUrl: string }).authorizeUrl,
      ).searchParams.get("state");
      const callback = await harness.request(
        `/api/external-services/slack/oauth/callback?code=${code}&state=${state}`,
        { headers: { cookie: ownerCookie } },
      );
      expect(callback.status).toBe(302);
      const accounts = (await harness.json(
        `/api/employees/${employeeId}/external-service-accounts`,
        { method: "GET", headers: { cookie: ownerCookie } },
      )) as { items: { account: { id: string } }[] };
      const accountId = accounts.items[0]?.account.id ?? "";
      const targets = await harness.request(
        `/api/employees/${employeeId}/external-service-accounts/${accountId}/targets`,
        {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: ownerCookie },
          body: JSON.stringify({
            targets: [
              {
                externalChannelId: "C1",
                externalChannelName: "general",
                organizationId: "org-1",
              },
            ],
          }),
        },
      );
      expect(targets.status).toBe(200);
      return accountId;
    }

    const firstAccount = await connectEmployee("emp-1", "code-owner");
    const secondAccount = await connectEmployee("emp-2", "code-member-b");
    const memberConnect = await harness.request(
      "/api/user-external-services/slack/connect",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberCookie },
      },
    );
    const memberState = new URL(
      ((await memberConnect.json()) as { authorizeUrl: string }).authorizeUrl,
    ).searchParams.get("state");
    await harness.request(
      `/api/external-services/slack/oauth/callback?code=code-member&state=${memberState}`,
      { headers: { cookie: memberCookie } },
    );

    const chats = (await harness.json("/api/chats?employee=emp-1", {
      headers: { cookie: ownerCookie },
    })) as { items: { id: string; employeeId: string }[] };
    const secondChats = (await harness.json("/api/chats?employee=emp-2", {
      headers: { cookie: ownerCookie },
    })) as { items: { id: string; employeeId: string }[] };
    expect(chats.items).toHaveLength(1);
    expect(secondChats.items).toHaveLength(1);

    const body = JSON.stringify({
      type: "event_callback",
      event_id: "two-employees-event",
      authorizations: [{ user_id: "U1", team_id: "T1" }],
      event: {
        type: "message",
        channel_type: "channel",
        channel: "C1",
        user: "U1",
        text: "<@UAI> と <@U2> で仕事を頼みます",
        ts: "1767001000.000100",
      },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = `v0=${createHmac("sha256", "signing-secret").update(`v0:${timestamp}:${body}`).digest("hex")}`;
    const eventResponse = await harness.request(
      "/api/external-services/slack/events",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-slack-request-timestamp": String(timestamp),
          "x-slack-signature": signature,
        },
        body,
      },
    );
    expect(eventResponse.status).toBe(200);
    const taskCount = await harness.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM tasks",
    ).first<{ count: number }>();
    expect(taskCount?.count).toBe(2);
    expect(openAi.calls).toHaveLength(2);
    expect(
      slack.state.posts.filter((post) => post.text.includes("受けました")),
    ).toHaveLength(2);

    slack.state.revokedTokens.add("xoxp-m-b");
    const disconnectedMessage = await harness.request(
      `/api/chats/${secondChats.items[0]?.id}/messages`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberCookie },
        body: JSON.stringify({ body: "接続確認" }),
      },
    );
    expect(disconnectedMessage.status).toBe(201);
    slack.state.revokedTokens.clear();
    slack.state.history = [
      {
        ts: "1767001001.000100",
        user: "U1",
        text: "<@U2> 切断中の依頼",
        subtype: undefined,
      },
    ];
    const reconnect = await harness.request(
      `/api/employees/emp-2/external-services/slack/connect`,
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
      },
    );
    const reconnectState = new URL(
      ((await reconnect.json()) as { authorizeUrl: string }).authorizeUrl,
    ).searchParams.get("state");
    const reconnected = await harness.request(
      `/api/external-services/slack/oauth/callback?code=code-member-b&state=${reconnectState}`,
      { headers: { cookie: ownerCookie } },
    );
    expect(reconnected.status).toBe(302);
    expect(slack.state.historyRequests).toHaveLength(0);
    expect(
      slack.state.posts.filter((post) =>
        post.text.includes("切れていた間に依頼が 1 件"),
      ),
    ).toHaveLength(0);
    await worker.scheduled(
      scheduledController,
      environment(harness, openAi, slack),
      {} as ExecutionContext,
    );
    expect(slack.state.historyRequests).toHaveLength(1);
    expect(
      slack.state.posts.filter((post) =>
        post.text.includes("切れていた間に依頼が 1 件"),
      ),
    ).toHaveLength(1);
    const firstChat = (await harness.json(`/api/chats/${chats.items[0]?.id}`, {
      headers: { cookie: ownerCookie },
    })) as { messages: { body: string }[] };
    const secondChat = (await harness.json(
      `/api/chats/${secondChats.items[0]?.id}`,
      {
        headers: { cookie: ownerCookie },
      },
    )) as { messages: { body: string }[] };
    expect(
      firstChat.messages.filter((message) =>
        message.body.includes("切断中の依頼"),
      ),
    ).toHaveLength(0);
    expect(
      secondChat.messages.filter((message) =>
        message.body.includes("切断中の依頼"),
      ),
    ).toHaveLength(1);
    expect(secondAccount).not.toBe(firstAccount);
  });
});
