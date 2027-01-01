import type { Actor } from "@/domain/entity/actor";
import { DomainError } from "@/domain/entity/domainError";
import type { EmployeeChat } from "@/domain/entity/employeeChat";
import type { EmployeeChatMessage } from "@/domain/entity/employeeChatMessage";
import type {
  EmployeeExternalServiceAccount,
  EmployeeExternalServiceAccountCredential,
} from "@/domain/entity/employeeExternalServiceAccount";
import type { EmployeeExternalServiceAccountTarget } from "@/domain/entity/employeeExternalServiceAccountTarget";
import type { ExternalServiceOAuthState } from "@/domain/entity/externalServiceOAuthState";
import type { ExternalServiceReceivedEvent } from "@/domain/entity/externalServiceReceivedEvent";
import type { UserExternalServiceAccount } from "@/domain/entity/userExternalServiceAccount";
import type {
  EmployeeChatReply,
  EmployeeChatReplyInput,
  EmployeeChatReplyWriter,
} from "./adapter-interface/employeeChatReplyWriter";
import type {
  EmployeeChatTaskQueuePositionInput,
  EmployeeChatTaskStarter,
  EmployeeChatTaskStartInput,
} from "./adapter-interface/employeeChatTaskStarter";
import {
  ExternalServiceAuthFailure,
  type ExternalServiceAuthFailureReason,
  type ExternalServiceChannel,
  type ExternalServiceClient,
  type ExternalServiceHistoryMessage,
  type ExternalServiceTokenSet,
} from "./adapter-interface/externalServiceClient";
import type { ExternalServiceTokenSealer } from "./adapter-interface/externalServiceTokenSealer";
import type {
  ChatIdentityPrompt,
  ChatIdentityPromptRepository,
} from "./adapter-interface/repository/chatIdentityPromptRepository";
import type { EmployeeChatMessageRepository } from "./adapter-interface/repository/employeeChatMessageRepository";
import type { EmployeeChatRepository } from "./adapter-interface/repository/employeeChatRepository";
import type { EmployeeExternalServiceAccountRepository } from "./adapter-interface/repository/employeeExternalServiceAccountRepository";
import type { EmployeeNameRepository } from "./adapter-interface/repository/employeeNameRepository";
import type { ExternalServiceOAuthStateRepository } from "./adapter-interface/repository/externalServiceOAuthStateRepository";
import type { ExternalServiceReceivedEventRepository } from "./adapter-interface/repository/externalServiceReceivedEventRepository";
import type { UserExternalServiceAccountRepository } from "./adapter-interface/repository/userExternalServiceAccountRepository";
import type { ChatDependencies } from "./chatDependencies";
import type { Dependencies } from "./dependencies";

export class InMemoryEmployeeChats implements EmployeeChatRepository {
  readonly rows = new Map<string, EmployeeChat>();
  private normalize(row: EmployeeChat): EmployeeChat {
    return { ...row, directUserId: row.directUserId ?? null };
  }
  async findById(tenantId: string, chatId: string) {
    const row = this.rows.get(chatId);
    return row && row.tenantId === tenantId ? this.normalize(row) : null;
  }
  async findByExternalChannel(
    tenantId: string,
    externalChannelId: string,
    employeeId?: string,
  ) {
    const row = [...this.rows.values()].find(
      (row) =>
        row.tenantId === tenantId &&
        row.externalChannelId === externalChannelId &&
        (employeeId === undefined || row.employeeId === employeeId),
    );
    return row ? this.normalize(row) : null;
  }
  async listByEmployee(tenantId: string, employeeId: string) {
    return [...this.rows.values()]
      .filter(
        (row) => row.tenantId === tenantId && row.employeeId === employeeId,
      )
      .map((row) => this.normalize(row));
  }
  async listDirectByEmployee(tenantId: string, employeeId: string) {
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.tenantId === tenantId &&
          row.employeeId === employeeId &&
          row.directUserId !== null &&
          row.externalChannelId !== null,
      )
      .map((row) => this.normalize(row));
  }
  async listByTenant(tenantId: string) {
    return [...this.rows.values()]
      .filter((row) => row.tenantId === tenantId)
      .slice(0, 200)
      .map((row) => this.normalize(row));
  }
  async findDirect(tenantId: string, employeeId: string, userId: string) {
    const row = [...this.rows.values()].find((row) => {
      const directUserId = (
        row as EmployeeChat & { directUserId: string | null }
      ).directUserId;
      return (
        row.tenantId === tenantId &&
        row.employeeId === employeeId &&
        directUserId === userId
      );
    });
    return row ? this.normalize(row) : null;
  }
  async setExternalChannel(
    tenantId: string,
    chatId: string,
    externalChannelId: string,
  ) {
    const row = await this.findById(tenantId, chatId);
    if (row) row.externalChannelId = externalChannelId;
  }
  async create(chat: EmployeeChat) {
    if (
      chat.externalChannelId !== null &&
      (await this.findByExternalChannel(chat.tenantId, chat.externalChannelId))
    ) {
      return false;
    }
    this.rows.set(chat.id, { ...chat });
    return true;
  }
}

export class InMemoryEmployeeChatMessages
  implements EmployeeChatMessageRepository
{
  readonly rows: EmployeeChatMessage[] = [];
  readonly responseStates = new Map<
    string,
    { status: "pending" | "processing" | "completed"; until: string }
  >();
  async claimForResponse(
    message: EmployeeChatMessage,
    now: string,
    claimUntil: string,
  ) {
    const key = `${message.tenantId}:${message.employeeChatId}:${message.externalMessageId}`;
    const existing = this.responseStates.get(key);
    if (existing?.status === "completed") return "completed" as const;
    if (existing?.status === "processing" && existing.until > now)
      return "in_progress" as const;
    const stored = await this.findByExternalMessageId(
      message.tenantId,
      message.employeeChatId,
      message.externalMessageId ?? "",
    );
    if (stored && !existing) return "completed" as const;
    if (!stored) this.rows.push({ ...message });
    this.responseStates.set(key, { status: "processing", until: claimUntil });
    return "claimed" as const;
  }
  async releaseResponseClaim(tenantId: string, messageId: string) {
    const message = await this.findById(tenantId, messageId);
    if (message)
      this.responseStates.set(
        `${tenantId}:${message.employeeChatId}:${message.externalMessageId}`,
        { status: "pending", until: "" },
      );
  }
  async completeResponse(tenantId: string, messageId: string) {
    const message = await this.findById(tenantId, messageId);
    if (message)
      this.responseStates.set(
        `${tenantId}:${message.employeeChatId}:${message.externalMessageId}`,
        { status: "completed", until: "" },
      );
  }
  async listByChat(tenantId: string, chatId: string, limit: number) {
    return this.rows
      .filter(
        (row) => row.tenantId === tenantId && row.employeeChatId === chatId,
      )
      .slice(-limit);
  }
  async findById(tenantId: string, messageId: string) {
    return (
      this.rows.find(
        (row) => row.tenantId === tenantId && row.id === messageId,
      ) ?? null
    );
  }
  async findByExternalMessageId(
    tenantId: string,
    chatId: string,
    externalMessageId: string,
  ) {
    return (
      this.rows.find(
        (row) =>
          row.tenantId === tenantId &&
          row.employeeChatId === chatId &&
          row.externalMessageId === externalMessageId,
      ) ?? null
    );
  }
  async listEmployeeExternalMessageIds(tenantId: string, chatId: string) {
    return this.rows
      .filter(
        (row) =>
          row.tenantId === tenantId &&
          row.employeeChatId === chatId &&
          row.senderKind === "employee" &&
          row.externalMessageId !== null,
      )
      .map((row) => row.externalMessageId as string);
  }
  async insert(message: EmployeeChatMessage) {
    if (
      message.externalMessageId !== null &&
      (await this.findByExternalMessageId(
        message.tenantId,
        message.employeeChatId,
        message.externalMessageId,
      ))
    ) {
      return false;
    }
    if (
      message.taskId !== null &&
      this.rows.some((row) => row.taskId === message.taskId)
    ) {
      return false;
    }
    this.rows.push({ ...message });
    if (message.externalMessageId !== null) {
      this.responseStates.set(
        `${message.tenantId}:${message.employeeChatId}:${message.externalMessageId}`,
        { status: "completed", until: "" },
      );
    }
    return true;
  }
  async setTaskId(tenantId: string, messageId: string, taskId: string) {
    const row = await this.findById(tenantId, messageId);
    if (row) row.taskId = taskId;
  }
}

export class InMemoryEmployeeAccounts
  implements EmployeeExternalServiceAccountRepository
{
  readonly accounts = new Map<string, EmployeeExternalServiceAccount>();
  readonly credentials = new Map<
    string,
    EmployeeExternalServiceAccountCredential
  >();
  readonly targets: EmployeeExternalServiceAccountTarget[] = [];
  readonly pendingBackfills: {
    id: string;
    tenantId: string;
    accountId: string;
    channelId: string;
    disconnectedAt: string;
    createdAt: string;
  }[] = [];
  async enqueueBackfill(input: {
    id: string;
    tenantId: string;
    accountId: string;
    channelId: string;
    disconnectedAt: string;
    createdAt: string;
  }) {
    if (!this.pendingBackfills.some((row) => row.id === input.id))
      this.pendingBackfills.push({ ...input });
  }
  async listPendingBackfills() {
    return this.pendingBackfills
      .filter((row) => row.createdAt !== "completed")
      .map(({ id, tenantId, accountId, channelId, disconnectedAt }) => ({
        id,
        tenantId,
        accountId,
        channelId,
        disconnectedAt,
      }));
  }
  async completeBackfill(id: string) {
    const row = this.pendingBackfills.find((candidate) => candidate.id === id);
    if (row) row.createdAt = "completed";
  }
  async listByEmployee(tenantId: string, employeeId: string) {
    return [...this.accounts.values()].filter(
      (row) => row.tenantId === tenantId && row.employeeId === employeeId,
    );
  }
  async findById(tenantId: string, accountId: string) {
    const row = this.accounts.get(accountId);
    return row && row.tenantId === tenantId ? row : null;
  }
  async findByEmployeeAndService(
    tenantId: string,
    employeeId: string,
    externalServiceId: string,
  ) {
    return (
      [...this.accounts.values()].find(
        (row) =>
          row.tenantId === tenantId &&
          row.employeeId === employeeId &&
          row.externalServiceId === externalServiceId,
      ) ?? null
    );
  }
  async findConnectedByExternalUserId(
    externalServiceId: string,
    externalUserId: string,
  ) {
    return (
      [...this.accounts.values()].find(
        (row) =>
          row.externalServiceId === externalServiceId &&
          row.externalUserId === externalUserId &&
          row.status === "connected",
      ) ?? null
    );
  }
  async save(account: EmployeeExternalServiceAccount) {
    this.accounts.set(account.id, { ...account });
  }
  async findCredential(tenantId: string, accountId: string) {
    const row = this.credentials.get(accountId);
    return row && row.tenantId === tenantId ? row : null;
  }
  async saveCredential(credential: EmployeeExternalServiceAccountCredential) {
    this.credentials.set(credential.accountId, { ...credential });
  }
  async listTargets(tenantId: string, accountId: string) {
    return this.targets.filter(
      (row) => row.tenantId === tenantId && row.accountId === accountId,
    );
  }
  async listConnectedByTargetChannel(
    tenantId: string,
    externalServiceId: string,
    channelId: string,
  ) {
    const accountIds = new Set(
      this.targets
        .filter(
          (target) =>
            target.tenantId === tenantId &&
            target.externalChannelId === channelId,
        )
        .map((target) => target.accountId),
    );
    return [...this.accounts.values()].filter(
      (account) =>
        account.tenantId === tenantId &&
        account.externalServiceId === externalServiceId &&
        account.status === "connected" &&
        accountIds.has(account.id),
    );
  }
  async replaceTargets(
    tenantId: string,
    accountId: string,
    targets: EmployeeExternalServiceAccountTarget[],
  ) {
    for (let index = this.targets.length - 1; index >= 0; index -= 1) {
      const row = this.targets[index];
      if (row && row.tenantId === tenantId && row.accountId === accountId)
        this.targets.splice(index, 1);
    }
    this.targets.push(...targets);
  }
}

export class InMemoryUserAccounts
  implements UserExternalServiceAccountRepository
{
  readonly rows: UserExternalServiceAccount[] = [];
  async findByExternalUser(externalServiceId: string, externalUserId: string) {
    return (
      this.rows.find(
        (row) =>
          row.externalServiceId === externalServiceId &&
          row.externalUserId === externalUserId,
      ) ?? null
    );
  }
  async findByUser(
    tenantId: string,
    userId: string,
    externalServiceId: string,
  ) {
    return (
      this.rows.find(
        (row) =>
          row.tenantId === tenantId &&
          row.userId === userId &&
          row.externalServiceId === externalServiceId,
      ) ?? null
    );
  }
  async create(account: UserExternalServiceAccount) {
    if (
      await this.findByExternalUser(
        account.externalServiceId,
        account.externalUserId,
      )
    )
      return false;
    this.rows.push({ ...account });
    return true;
  }
}

export class InMemoryOAuthStates
  implements ExternalServiceOAuthStateRepository
{
  readonly rows = new Map<string, ExternalServiceOAuthState>();
  async create(state: ExternalServiceOAuthState) {
    this.rows.set(state.stateHash, { ...state });
  }
  async consume(stateHash: string, consumedAt: string, nowIso: string) {
    const row = this.rows.get(stateHash);
    if (!row || row.consumedAt !== null || row.expiresAt <= nowIso) return null;
    const updated = { ...row, consumedAt };
    this.rows.set(stateHash, updated);
    return updated;
  }
}

export class InMemoryReceivedEvents
  implements ExternalServiceReceivedEventRepository
{
  readonly rows: ExternalServiceReceivedEvent[] = [];
  readonly states = new Map<
    string,
    { status: "pending" | "processing" | "completed"; until: string }
  >();
  async claim(
    event: ExternalServiceReceivedEvent,
    now: string,
    claimUntil: string,
  ) {
    const key = `${event.externalServiceId}:${event.eventId}`;
    const existing = this.states.get(key);
    if (existing?.status === "completed") return false;
    if (existing?.status === "processing" && existing.until > now) return false;
    if (
      !this.rows.some(
        (row) =>
          row.externalServiceId === event.externalServiceId &&
          row.eventId === event.eventId,
      )
    )
      this.rows.push({ ...event });
    this.states.set(key, { status: "processing", until: claimUntil });
    return true;
  }
  async release(externalServiceId: string, eventId: string) {
    this.states.delete(`${externalServiceId}:${eventId}`);
  }
  async complete(externalServiceId: string, eventId: string) {
    this.states.set(`${externalServiceId}:${eventId}`, {
      status: "completed",
      until: "",
    });
  }
}

export class InMemoryEmployeeNames implements EmployeeNameRepository {
  constructor(private readonly names: Map<string, string>) {}
  async findName(_tenantId: string, employeeId: string) {
    return this.names.get(employeeId) ?? null;
  }
}

export class FakeExternalServiceTokenSealer
  implements ExternalServiceTokenSealer
{
  async seal(plainText: string) {
    return `sealed:${plainText}`;
  }
  async open(ciphertext: string) {
    if (!ciphertext.startsWith("sealed:")) throw new Error("not sealed");
    return ciphertext.slice("sealed:".length);
  }
}

export class InMemoryChatIdentityPrompts
  implements ChatIdentityPromptRepository
{
  readonly rows: ChatIdentityPrompt[] = [];
  readonly states = new Map<
    string,
    { status: "pending" | "processing" | "completed"; until: string }
  >();
  async claim(prompt: ChatIdentityPrompt, now: string, claimUntil: string) {
    const key = `${prompt.externalServiceId}:${prompt.externalUserId}`;
    const existing = this.states.get(key);
    if (existing?.status === "completed") return false;
    if (existing?.status === "processing" && existing.until > now) return false;
    if (
      !this.rows.some(
        (row) =>
          row.externalServiceId === prompt.externalServiceId &&
          row.externalUserId === prompt.externalUserId,
      )
    )
      this.rows.push({ ...prompt });
    this.states.set(key, { status: "processing", until: claimUntil });
    return true;
  }
  async release(externalServiceId: string, externalUserId: string) {
    this.states.delete(`${externalServiceId}:${externalUserId}`);
  }
  async complete(externalServiceId: string, externalUserId: string) {
    this.states.set(`${externalServiceId}:${externalUserId}`, {
      status: "completed",
      until: "",
    });
  }
}

export type FakeSlackPost = {
  channelId: string;
  text: string;
  threadTs: string | null;
  accessToken: string;
  ts: string;
};

export class FakeSlackClient implements ExternalServiceClient {
  readonly externalServiceId = "slack" as const;
  readonly posts: FakeSlackPost[] = [];
  readonly joins: string[] = [];
  readonly exchangedCodes: string[] = [];
  readonly refreshCalls: string[] = [];
  channels: ExternalServiceChannel[] = [];
  histories: Record<string, ExternalServiceHistoryMessage[]> = {};
  directConversations: { id: string; userId: string }[] = [];
  historyCalls: { channelId: string; oldestTs: string; limit: number }[] = [];
  tokenSetOnExchange: ExternalServiceTokenSet = {
    accessToken: "xoxp-access-1",
    refreshToken: "xoxe-refresh-1",
    accessTokenExpiresInSeconds: 43200,
    authedUserId: "UAI",
    authedUserName: "AI社員",
  };
  refreshFailure: ExternalServiceAuthFailureReason | null = null;
  postFailure: ExternalServiceAuthFailureReason | null = null;
  private postCounter = 1000;
  authorizeUrl(state: string, redirectUri: string) {
    return `https://slack.test/authorize?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(redirectUri)}`;
  }
  authorizeUrlForUser(state: string, redirectUri: string) {
    return this.authorizeUrl(state, redirectUri);
  }
  async exchangeAuthorizationCode(code: string) {
    this.exchangedCodes.push(code);
    return this.tokenSetOnExchange;
  }
  async refreshAccessToken(refreshToken: string) {
    this.refreshCalls.push(refreshToken);
    if (this.refreshFailure)
      throw new ExternalServiceAuthFailure(
        this.refreshFailure,
        "invalid_refresh_token",
      );
    return {
      ...this.tokenSetOnExchange,
      accessToken: "xoxp-access-2",
      refreshToken: "xoxe-refresh-2",
    };
  }
  async listChannels() {
    return this.channels;
  }
  async listDirectConversations(_accessToken: string) {
    return this.directConversations;
  }
  async joinChannel(_accessToken: string, channelId: string) {
    this.joins.push(channelId);
  }
  async postMessage(input: {
    accessToken: string;
    channelId: string;
    text: string;
    threadTs: string | null;
  }) {
    if (this.postFailure)
      throw new ExternalServiceAuthFailure(this.postFailure, "token_revoked");
    this.postCounter += 1;
    const ts = `${this.postCounter}.000100`;
    this.posts.push({ ...input, ts });
    return { ts };
  }
  async channelHistory(input: {
    channelId: string;
    oldestTs: string;
    limit: number;
  }) {
    this.historyCalls.push({
      channelId: input.channelId,
      oldestTs: input.oldestTs,
      limit: input.limit,
    });
    return this.histories[input.channelId] ?? [];
  }
  async userEmail() {
    return null;
  }
}

export class RecordingTaskStarter implements EmployeeChatTaskStarter {
  readonly calls: EmployeeChatTaskStartInput[] = [];
  async start(input: EmployeeChatTaskStartInput) {
    this.calls.push(input);
    return {
      taskId: `task-${this.calls.length}`,
      position: 1,
      estimatedFinishAt: null,
    };
  }
  async getQueuePosition(input: EmployeeChatTaskQueuePositionInput) {
    return {
      taskId: input.taskId,
      position: 1,
      estimatedFinishAt: null,
    };
  }
}

export class ScriptedReplyWriter implements EmployeeChatReplyWriter {
  readonly calls: EmployeeChatReplyInput[] = [];
  constructor(private readonly reply: EmployeeChatReply) {}
  async respond(input: EmployeeChatReplyInput) {
    this.calls.push(input);
    return this.reply;
  }
}

export function actorOf(
  overrides: Partial<Actor> & { id: string; tenantId: string },
): Actor {
  return {
    name: "社員",
    email: `${overrides.id}@example.test`,
    tenantName: "会社",
    isSuperAdmin: false,
    isOwner: false,
    permissions: [],
    ...overrides,
  };
}

export type ChatTestWorld = {
  dependencies: Dependencies;
  chat: ChatDependencies;
  chats: InMemoryEmployeeChats;
  messages: InMemoryEmployeeChatMessages;
  accounts: InMemoryEmployeeAccounts;
  userAccounts: InMemoryUserAccounts;
  oauthStates: InMemoryOAuthStates;
  receivedEvents: InMemoryReceivedEvents;
  identityPrompts: InMemoryChatIdentityPrompts;
  slack: FakeSlackClient;
  taskStarter: RecordingTaskStarter;
  replyWriter: ScriptedReplyWriter;
  sessionActors: Map<string, Actor>;
  clock: { current: Date };
};

export function chatTestWorld(options: {
  reply?: EmployeeChatReply;
  actors?: Actor[];
  organizationIds?: string[];
  now?: Date;
}): ChatTestWorld {
  const clock = {
    current: options.now ?? new Date("2026-12-30T01:00:00.000Z"),
  };
  const slack = new FakeSlackClient();
  const taskStarter = new RecordingTaskStarter();
  const replyWriter = new ScriptedReplyWriter(
    options.reply ?? { kind: "question", reply: "承知しました" },
  );
  const chats = new InMemoryEmployeeChats();
  const messages = new InMemoryEmployeeChatMessages();
  const accounts = new InMemoryEmployeeAccounts();
  const userAccounts = new InMemoryUserAccounts();
  const oauthStates = new InMemoryOAuthStates();
  const receivedEvents = new InMemoryReceivedEvents();
  const identityPrompts = new InMemoryChatIdentityPrompts();
  const sessionActors = new Map(
    (options.actors ?? []).map((actor) => [actor.id, actor]),
  );
  const chat: ChatDependencies = {
    chats,
    chatMessages: messages,
    employeeAccounts: accounts,
    userAccounts,
    oauthStates,
    receivedEvents,
    identityPrompts,
    employeeNames: new InMemoryEmployeeNames(new Map([["emp-1", "AI社員A"]])),
    externalServiceClients: { slack },
    tokenSealer: new FakeExternalServiceTokenSealer(),
    taskStarter,
    replyWriter,
    slackSigningSecret: null,
  };
  const organizationIds = new Set(options.organizationIds ?? ["org-1"]);
  const organizationList = [...organizationIds].map((id) => ({
    id,
    tenantId: "t1",
    name: id,
    code: id,
    parentOrganizationId: null,
  }));
  const employeeRosterEntry = {
    employee: {
      id: "emp-1",
      tenantId: "t1",
      occupationId: "occupation-1",
      name: "AI社員A",
      photoKey: null,
      createdAt: "2026-12-29T00:00:00.000Z",
    },
    contract: {
      id: "contract-1",
      tenantId: "t1",
      employeeId: "emp-1",
      monthlySalaryYen: 300000,
      startedAt: "2026-12-29T00:00:00.000Z",
      endedAt: null,
    },
    organizationIds: [...organizationIds],
  };
  const dependencies = {
    origin: "https://app.test",
    now: () => new Date(clock.current.getTime()),
    organizations: {
      list: async (_tenantId: string) => organizationList,
      findById: async (_tenantId: string, id: string) =>
        organizationIds.has(id) ? { id, name: id } : null,
    },
    users: {
      organizationIds: async (_userId: string) => [...organizationIds],
      viewableOrganizationIds: async (_userId: string) => [],
    },
    employeeRoster: {
      findEntry: async (_tenantId: string, employeeId: string) =>
        employeeId === employeeRosterEntry.employee.id
          ? employeeRosterEntry
          : null,
      listEntries: async (_tenantId: string) => [employeeRosterEntry],
      listOccupations: async () => [
        { id: "occupation-1", name: "エンジニア", monthlySalaryYen: 300000 },
      ],
    },
    sessions: {
      findActorByUserId: async (userId: string) =>
        sessionActors.get(userId) ?? null,
    },
    chat,
  } as unknown as Dependencies;
  return {
    dependencies,
    chat,
    chats,
    messages,
    accounts,
    userAccounts,
    oauthStates,
    receivedEvents,
    identityPrompts,
    slack,
    taskStarter,
    replyWriter,
    sessionActors,
    clock,
  };
}

export function expectDomainError(
  error: unknown,
  kind: DomainError["kind"],
): void {
  if (!(error instanceof DomainError)) throw error;
  if (error.kind !== kind)
    throw new Error(`expected ${kind} but got ${error.kind}: ${error.message}`);
}
