import { describe, expect, it } from "vitest";
import type { EmployeeExternalServiceAccount } from "../entity/employeeExternalServiceAccount";
import { sha256Hex } from "../entity/token";
import { actorOf, type ChatTestWorld, chatTestWorld } from "./chatTestDoubles";
import { employeeChatBackfill } from "./employeeChatBackfillUseCase";
import {
  employeeExternalServiceAccountList,
  employeeExternalServiceChannels,
  employeeExternalServiceConnectStart,
  employeeExternalServiceTargetsSave,
  externalServiceOAuthComplete,
  userExternalServiceConnectStart,
} from "./employeeExternalServiceAccountUseCase";

const OWNER = actorOf({
  id: "owner-1",
  tenantId: "t1",
  isOwner: true,
  permissions: [],
});
const MEMBER = actorOf({
  id: "member-1",
  tenantId: "t1",
  permissions: ["task_request"],
});

function stateOf(url: string): string {
  return new URL(url).searchParams.get("state") ?? "";
}

async function startConnect(world: ChatTestWorld): Promise<string> {
  const started = await employeeExternalServiceConnectStart(
    world.dependencies,
    OWNER,
    "emp-1",
  );
  return stateOf(started.authorizeUrl);
}

describe("employee external service account connect", () => {
  it("stores only the hash of the OAuth state and returns the authorize URL with that state", async () => {
    const world = chatTestWorld({});
    const started = await employeeExternalServiceConnectStart(
      world.dependencies,
      OWNER,
      "emp-1",
    );
    const state = stateOf(started.authorizeUrl);
    expect(state).not.toBe("");
    expect(world.oauthStates.rows.has(state)).toBe(false);
    expect(world.oauthStates.rows.has(await sha256Hex(state))).toBe(true);
    expect(started.authorizeUrl).toContain(
      "redirect_uri=https%3A%2F%2Fapp.test%2Fapi%2Fexternal-services%2Fslack%2Foauth%2Fcallback",
    );
  });

  it("connects the employee account, seals the tokens, and does not store them in clear", async () => {
    const world = chatTestWorld({});
    const state = await startConnect(world);
    const result = await externalServiceOAuthComplete(
      world.dependencies,
      OWNER,
      { state, code: "code-1" },
    );
    expect(result.redirectPath).toBe("/employees/emp-1/accounts");
    expect(world.slack.exchangedCodes).toEqual(["code-1"]);
    const account = [...world.accounts.accounts.values()][0];
    expect(account).toMatchObject({
      status: "connected",
      externalUserId: "UAI",
      displayName: "AI社員",
    });
    const credential = world.accounts.credentials.get(account?.id ?? "");
    expect(credential?.accessTokenCiphertext).toBe("sealed:xoxp-access-1");
    expect(credential?.refreshTokenCiphertext).toBe("sealed:xoxe-refresh-1");
  });

  it("rejects a reused state", async () => {
    const world = chatTestWorld({});
    const state = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state,
      code: "code-1",
    });
    await expect(
      externalServiceOAuthComplete(world.dependencies, OWNER, {
        state,
        code: "code-2",
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
    expect(world.slack.exchangedCodes).toEqual(["code-1"]);
  });

  it("rejects a state started by another person", async () => {
    const world = chatTestWorld({});
    const state = await startConnect(world);
    await expect(
      externalServiceOAuthComplete(world.dependencies, MEMBER, {
        state,
        code: "code-1",
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects a state after its ten-minute lifetime", async () => {
    const world = chatTestWorld({});
    const state = await startConnect(world);
    world.clock.current = new Date(
      world.clock.current.getTime() + 10 * 60 * 1000 + 1,
    );
    await expect(
      externalServiceOAuthComplete(world.dependencies, OWNER, {
        state,
        code: "code-1",
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("does not let a person without employee_management connect an employee account", async () => {
    const world = chatTestWorld({});
    await expect(
      employeeExternalServiceConnectStart(world.dependencies, MEMBER, "emp-1"),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });
});

describe("reconnecting a disconnected employee account", () => {
  it("posts the bundled question after the final channel even when that channel has no missed request", async () => {
    const world = chatTestWorld({});
    const account: EmployeeExternalServiceAccount = {
      id: "acc-1",
      tenantId: "t1",
      employeeId: "emp-1",
      externalServiceId: "slack",
      externalUserId: "UAI",
      displayName: "AI社員",
      status: "connected",
      disconnectReason: null,
      connectedAt: "2026-12-29T00:00:00.000Z",
      disconnectedAt: null,
      createdAt: "2026-12-29T00:00:00.000Z",
    };
    world.accounts.accounts.set(account.id, account);
    world.accounts.credentials.set(account.id, seededCredential());
    for (const [id, channelId] of [
      ["chat-1", "C1"],
      ["chat-2", "C2"],
    ]) {
      world.chats.rows.set(id, {
        id,
        tenantId: "t1",
        employeeId: "emp-1",
        organizationId: "org-1",
        title: channelId,
        externalChannelId: channelId,
        createdAt: account.createdAt,
      });
    }
    world.accounts.targets.push(
      { tenantId: "t1", accountId: account.id, externalChannelId: "C1" },
      { tenantId: "t1", accountId: account.id, externalChannelId: "C2" },
    );
    world.userAccounts.rows.push({
      id: "ua-1",
      tenantId: "t1",
      userId: "user-1",
      externalServiceId: "slack",
      externalUserId: "U1",
      linkedAt: account.createdAt,
    });
    world.sessionActors.set(
      "user-1",
      actorOf({ id: "user-1", tenantId: "t1", permissions: ["task_request"] }),
    );
    world.slack.histories.C1 = [
      {
        ts: "1767052900.000100",
        threadTs: null,
        senderId: "U1",
        text: "依頼",
        subtype: null,
      },
    ];
    await world.accounts.enqueueBackfill({
      id: "backfill-1",
      tenantId: "t1",
      accountId: account.id,
      channelId: "C1",
      disconnectedAt: account.createdAt,
      createdAt: account.createdAt,
    });
    await world.accounts.enqueueBackfill({
      id: "backfill-2",
      tenantId: "t1",
      accountId: account.id,
      channelId: "C2",
      disconnectedAt: account.createdAt,
      createdAt: account.createdAt,
    });
    const pending = await world.accounts.listPendingBackfills();
    const firstPending = pending[0];
    const lastPending = pending[1];
    if (!firstPending || !lastPending) throw new Error("backfills missing");
    await employeeChatBackfill(
      world.dependencies,
      account,
      firstPending.disconnectedAt,
      firstPending.channelId,
    );
    await world.accounts.completeBackfill(firstPending.id);
    const firstPostCount = world.slack.posts.length;
    await employeeChatBackfill(
      world.dependencies,
      account,
      lastPending.disconnectedAt,
      lastPending.channelId,
    );
    expect(firstPostCount).toBe(0);
    expect(world.slack.posts).toHaveLength(1);
  });

  it("defers a newly started direct conversation to the history cron after reconnecting", async () => {
    const world = chatTestWorld({});
    const disconnectedAt = "2026-12-30T00:30:00.000Z";
    world.accounts.accounts.set("acc-1", {
      id: "acc-1",
      tenantId: "t1",
      employeeId: "emp-1",
      externalServiceId: "slack",
      externalUserId: "UAI",
      displayName: "AI社員",
      status: "disconnected",
      disconnectReason: "token_revoked",
      connectedAt: "2026-12-29T00:00:00.000Z",
      disconnectedAt,
      createdAt: "2026-12-29T00:00:00.000Z",
    } satisfies EmployeeExternalServiceAccount);
    world.accounts.credentials.set("acc-1", seededCredential());
    world.userAccounts.rows.push({
      id: "ua-1",
      tenantId: "t1",
      userId: "user-1",
      externalServiceId: "slack",
      externalUserId: "U1",
      linkedAt: disconnectedAt,
    });
    world.sessionActors.set(
      "user-1",
      actorOf({ id: "user-1", tenantId: "t1", permissions: ["task_request"] }),
    );
    world.slack.directConversations = [{ id: "D1", userId: "U1" }];
    world.slack.histories.D1 = [
      {
        ts: "1767052900.000100",
        threadTs: null,
        senderId: "U1",
        text: "切断中に始めた依頼",
        subtype: null,
      },
    ];
    const state = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state,
      code: "code-r",
    });
    expect(world.slack.historyCalls).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
    expect([...world.chats.rows.values()]).toHaveLength(0);
    expect(world.messages.rows).toHaveLength(0);

    const account = world.accounts.accounts.get("acc-1");
    if (!account) throw new Error("account missing");
    world.accounts.accounts.set("acc-1", {
      ...account,
      status: "disconnected",
      disconnectedAt,
    });
    const secondState = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state: secondState,
      code: "code-r-2",
    });
    expect(world.slack.historyCalls).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
    expect(world.messages.rows).toHaveLength(0);
  });

  it("defers channel history and the bundled question to the history cron after reconnecting", async () => {
    const world = chatTestWorld({});
    const disconnectedAt = "2026-12-30T00:30:00.000Z";
    world.accounts.accounts.set("acc-1", {
      id: "acc-1",
      tenantId: "t1",
      employeeId: "emp-1",
      externalServiceId: "slack",
      externalUserId: "UAI",
      displayName: "AI社員",
      status: "disconnected",
      disconnectReason: "token_revoked",
      connectedAt: "2026-12-29T00:00:00.000Z",
      disconnectedAt,
      createdAt: "2026-12-29T00:00:00.000Z",
    } satisfies EmployeeExternalServiceAccount);
    world.accounts.targets.push({
      id: "tg-1",
      tenantId: "t1",
      accountId: "acc-1",
      externalChannelId: "C1",
      externalChannelName: "general",
      organizationId: "org-1",
      createdAt: "2026-12-29T00:00:00.000Z",
    });
    world.chats.rows.set("chat-1", {
      id: "chat-1",
      tenantId: "t1",
      employeeId: "emp-1",
      organizationId: "org-1",
      title: "general",
      externalChannelId: "C1",
      createdAt: "2026-12-29T00:00:00.000Z",
    });
    world.userAccounts.rows.push({
      id: "ua-1",
      tenantId: "t1",
      userId: "user-1",
      externalServiceId: "slack",
      externalUserId: "U1",
      linkedAt: disconnectedAt,
    });
    world.sessionActors.set(
      "user-1",
      actorOf({ id: "user-1", tenantId: "t1", permissions: ["task_request"] }),
    );
    world.slack.histories.C1 = [
      {
        ts: "1767052900.000100",
        threadTs: null,
        senderId: "U1",
        text: "<@UAI> 資料を作って",
        subtype: null,
      },
      {
        ts: "1767052950.000100",
        threadTs: null,
        senderId: "UAI",
        text: "受けました",
        subtype: null,
      },
      {
        ts: "1767052960.000100",
        threadTs: null,
        senderId: "U1",
        text: "ランチどうですか",
        subtype: null,
      },
    ];
    const state = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state,
      code: "code-r",
    });
    expect(world.slack.historyCalls).toHaveLength(0);
    expect(world.messages.rows).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
    expect(world.accounts.accounts.get("acc-1")?.status).toBe("connected");
  });

  it("does not store an unlinked sender's missed channel mention or ask about it", async () => {
    const world = chatTestWorld({});
    const disconnectedAt = "2026-12-30T00:30:00.000Z";
    world.accounts.accounts.set("acc-1", {
      id: "acc-1",
      tenantId: "t1",
      employeeId: "emp-1",
      externalServiceId: "slack",
      externalUserId: "UAI",
      displayName: "AI社員",
      status: "disconnected",
      disconnectReason: "token_revoked",
      connectedAt: "2026-12-29T00:00:00.000Z",
      disconnectedAt,
      createdAt: "2026-12-29T00:00:00.000Z",
    } satisfies EmployeeExternalServiceAccount);
    world.accounts.targets.push({
      id: "tg-1",
      tenantId: "t1",
      accountId: "acc-1",
      externalChannelId: "C1",
      externalChannelName: "general",
      organizationId: "org-1",
      createdAt: "2026-12-29T00:00:00.000Z",
    });
    world.chats.rows.set("chat-1", {
      id: "chat-1",
      tenantId: "t1",
      employeeId: "emp-1",
      organizationId: "org-1",
      title: "general",
      externalChannelId: "C1",
      createdAt: "2026-12-29T00:00:00.000Z",
    });
    world.slack.histories.C1 = [
      {
        ts: "1767052900.000100",
        threadTs: null,
        senderId: "U9",
        text: "<@UAI> 登録のない人の依頼",
        subtype: null,
      },
    ];
    const state = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state,
      code: "code-r",
    });
    expect(
      world.messages.rows.filter((row) => row.senderKind === "user"),
    ).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
  });

  it("does not store an unlinked sender's missed mention in a new direct conversation or ask about it", async () => {
    const world = chatTestWorld({});
    const disconnectedAt = "2026-12-30T00:30:00.000Z";
    world.accounts.accounts.set("acc-1", {
      id: "acc-1",
      tenantId: "t1",
      employeeId: "emp-1",
      externalServiceId: "slack",
      externalUserId: "UAI",
      displayName: "AI社員",
      status: "disconnected",
      disconnectReason: "token_revoked",
      connectedAt: "2026-12-29T00:00:00.000Z",
      disconnectedAt,
      createdAt: "2026-12-29T00:00:00.000Z",
    } satisfies EmployeeExternalServiceAccount);
    world.slack.directConversations = [{ id: "D1", userId: "U9" }];
    world.slack.histories.D1 = [
      {
        ts: "1767052900.000100",
        threadTs: null,
        senderId: "U9",
        text: "<@UAI> 登録のない人の依頼",
        subtype: null,
      },
    ];
    const state = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state,
      code: "code-r",
    });
    expect(world.chats.rows).toHaveLength(0);
    expect(
      world.messages.rows.filter((row) => row.senderKind === "user"),
    ).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
  });

  it("does not create a chat for a newly listed direct conversation with no missed messages", async () => {
    const world = chatTestWorld({});
    const disconnectedAt = "2026-12-30T00:30:00.000Z";
    world.accounts.accounts.set("acc-1", {
      id: "acc-1",
      tenantId: "t1",
      employeeId: "emp-1",
      externalServiceId: "slack",
      externalUserId: "UAI",
      displayName: "AI社員",
      status: "disconnected",
      disconnectReason: "token_revoked",
      connectedAt: "2026-12-29T00:00:00.000Z",
      disconnectedAt,
      createdAt: "2026-12-29T00:00:00.000Z",
    } satisfies EmployeeExternalServiceAccount);
    world.userAccounts.rows.push({
      id: "ua-1",
      tenantId: "t1",
      userId: "user-1",
      externalServiceId: "slack",
      externalUserId: "U1",
      linkedAt: disconnectedAt,
    });
    world.sessionActors.set(
      "user-1",
      actorOf({ id: "user-1", tenantId: "t1", permissions: ["task_request"] }),
    );
    world.slack.directConversations = [{ id: "D1", userId: "U1" }];
    const state = await startConnect(world);
    await externalServiceOAuthComplete(world.dependencies, OWNER, {
      state,
      code: "code-r",
    });
    expect(world.chats.rows).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
  });
});

describe("channels and targets", () => {
  it("lists channels with a fresh token and returns only the employee's own account", async () => {
    const world = chatTestWorld({});
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", seededCredential());
    world.slack.channels = [{ id: "C1", name: "general" }];
    const result = await employeeExternalServiceChannels(
      world.dependencies,
      OWNER,
      {
        employeeId: "emp-1",
        accountId: "acc-1",
      },
    );
    expect(result.items).toEqual([{ id: "C1", name: "general" }]);
    await expect(
      employeeExternalServiceChannels(world.dependencies, OWNER, {
        employeeId: "emp-2",
        accountId: "acc-1",
      }),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it("opens one chat per chosen channel, joins it, and greets it only once", async () => {
    const world = chatTestWorld({});
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", seededCredential());
    const input = {
      employeeId: "emp-1",
      accountId: "acc-1",
      targets: [
        {
          externalChannelId: "C1",
          externalChannelName: "general",
          organizationId: "org-1",
        },
      ],
    };
    await employeeExternalServiceTargetsSave(world.dependencies, OWNER, input);
    await employeeExternalServiceTargetsSave(world.dependencies, OWNER, input);
    expect(world.chats.rows.size).toBe(1);
    expect(world.slack.joins).toEqual(["C1"]);
    expect(world.slack.posts).toHaveLength(1);
    expect(world.slack.posts[0]?.text).toContain("AI社員A");
    const view = await employeeExternalServiceAccountList(
      world.dependencies,
      OWNER,
      "emp-1",
    );
    expect(
      view.items[0]?.targets.map((target) => target.externalChannelId),
    ).toEqual(["C1"]);
  });

  it("lets a person whose only permission is employee_management choose the department of each channel", async () => {
    const world = chatTestWorld({ organizationIds: ["org-1", "org-2"] });
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", seededCredential());
    world.slack.channels = [
      { id: "C1", name: "general" },
      { id: "C2", name: "sales" },
    ];
    const manager = actorOf({
      id: "manager-1",
      tenantId: "t1",
      permissions: ["employee_management"],
    });
    const channels = await employeeExternalServiceChannels(
      world.dependencies,
      manager,
      { employeeId: "emp-1", accountId: "acc-1" },
    );
    expect(channels.items.map((channel) => channel.id)).toEqual(["C1", "C2"]);
    await employeeExternalServiceTargetsSave(world.dependencies, manager, {
      employeeId: "emp-1",
      accountId: "acc-1",
      targets: [
        {
          externalChannelId: "C1",
          externalChannelName: "general",
          organizationId: "org-1",
        },
        {
          externalChannelId: "C2",
          externalChannelName: "sales",
          organizationId: "org-2",
        },
      ],
    });
    const chatOrganizations = [...world.chats.rows.values()].map((chat) => [
      chat.externalChannelId,
      chat.organizationId,
    ]);
    expect(chatOrganizations.sort()).toEqual([
      ["C1", "org-1"],
      ["C2", "org-2"],
    ]);
  });

  it("refuses a channel choice from a person without employee_management", async () => {
    const world = chatTestWorld({});
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", seededCredential());
    const member = actorOf({
      id: "member-3",
      tenantId: "t1",
      permissions: ["task_request"],
    });
    await expect(
      employeeExternalServiceTargetsSave(world.dependencies, member, {
        employeeId: "emp-1",
        accountId: "acc-1",
        targets: [
          {
            externalChannelId: "C1",
            externalChannelName: "general",
            organizationId: "org-1",
          },
        ],
      }),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("rejects a department that does not belong to the company", async () => {
    const world = chatTestWorld({});
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", seededCredential());
    await expect(
      employeeExternalServiceTargetsSave(world.dependencies, OWNER, {
        employeeId: "emp-1",
        accountId: "acc-1",
        targets: [
          {
            externalChannelId: "C1",
            externalChannelName: "general",
            organizationId: "org-x",
          },
        ],
      }),
    ).rejects.toMatchObject({ kind: "not_found" });
  });
});

describe("token refresh and disconnection", () => {
  it("refreshes an expired access token before use and keeps the rotated refresh token", async () => {
    const world = chatTestWorld({ now: new Date("2026-12-30T01:00:00.000Z") });
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", {
      ...seededCredential(),
      accessTokenExpiresAt: "2026-12-30T00:30:00.000Z",
    });
    world.slack.channels = [{ id: "C1", name: "general" }];
    await employeeExternalServiceChannels(world.dependencies, OWNER, {
      employeeId: "emp-1",
      accountId: "acc-1",
    });
    expect(world.slack.refreshCalls).toEqual(["xoxe-refresh-1"]);
    expect(world.accounts.credentials.get("acc-1")?.accessTokenCiphertext).toBe(
      "sealed:xoxp-access-2",
    );
  });

  it("marks the account disconnected with the reason when refresh fails", async () => {
    const world = chatTestWorld({ now: new Date("2026-12-30T01:00:00.000Z") });
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", {
      ...seededCredential(),
      accessTokenExpiresAt: "2026-12-30T00:30:00.000Z",
    });
    world.slack.refreshFailure = "refresh_failed";
    await expect(
      employeeExternalServiceChannels(world.dependencies, OWNER, {
        employeeId: "emp-1",
        accountId: "acc-1",
      }),
    ).rejects.toMatchObject({ kind: "conflict" });
    expect(world.accounts.accounts.get("acc-1")).toMatchObject({
      status: "disconnected",
      disconnectReason: "refresh_failed",
    });
  });

  it("marks the account disconnected when Slack revokes the token during a post", async () => {
    const world = chatTestWorld({});
    world.accounts.accounts.set("acc-1", connectedAccount(world));
    world.accounts.credentials.set("acc-1", seededCredential());
    world.slack.postFailure = "token_revoked";
    await expect(
      employeeExternalServiceTargetsSave(world.dependencies, OWNER, {
        employeeId: "emp-1",
        accountId: "acc-1",
        targets: [
          {
            externalChannelId: "C1",
            externalChannelName: "general",
            organizationId: "org-1",
          },
        ],
      }),
    ).rejects.toMatchObject({ kind: "conflict" });
    expect(world.accounts.accounts.get("acc-1")).toMatchObject({
      status: "disconnected",
      disconnectReason: "token_revoked",
    });
  });
});

describe("user identity link", () => {
  it("links the logged-in person's Slack user once and refuses a second person with the same Slack user", async () => {
    const world = chatTestWorld({});
    const started = await userExternalServiceConnectStart(
      world.dependencies,
      MEMBER,
    );
    const first = stateOf(started.authorizeUrl);
    world.slack.tokenSetOnExchange = {
      ...world.slack.tokenSetOnExchange,
      authedUserId: "U1",
    };
    expect(
      await externalServiceOAuthComplete(world.dependencies, MEMBER, {
        state: first,
        code: "c1",
      }),
    ).toEqual({
      redirectPath: "/profile",
    });
    expect(world.userAccounts.rows).toHaveLength(1);
    expect(world.userAccounts.rows[0]).toMatchObject({
      userId: "member-1",
      externalUserId: "U1",
    });
    const other = actorOf({ id: "member-2", tenantId: "t1" });
    const again = stateOf(
      (await userExternalServiceConnectStart(world.dependencies, other))
        .authorizeUrl,
    );
    await expect(
      externalServiceOAuthComplete(world.dependencies, other, {
        state: again,
        code: "c2",
      }),
    ).rejects.toMatchObject({ kind: "conflict" });
  });
});

function connectedAccount(
  world: ChatTestWorld,
): EmployeeExternalServiceAccount {
  void world;
  return {
    id: "acc-1",
    tenantId: "t1",
    employeeId: "emp-1",
    externalServiceId: "slack",
    externalUserId: "UAI",
    displayName: "AI社員",
    status: "connected",
    disconnectReason: null,
    connectedAt: "2026-12-29T00:00:00.000Z",
    disconnectedAt: null,
    createdAt: "2026-12-29T00:00:00.000Z",
  };
}

function seededCredential() {
  return {
    accountId: "acc-1",
    tenantId: "t1",
    accessTokenCiphertext: "sealed:xoxp-access-1",
    refreshTokenCiphertext: "sealed:xoxe-refresh-1",
    accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
  };
}
