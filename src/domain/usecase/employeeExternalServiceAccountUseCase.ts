import {
  type Actor,
  actorRequirePermission,
  actorRequireTenant,
} from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { EmployeeChat } from "../entity/employeeChat";
import type {
  EmployeeExternalServiceAccount,
  EmployeeExternalServiceAccountCredential,
} from "../entity/employeeExternalServiceAccount";
import type { EmployeeExternalServiceAccountTarget } from "../entity/employeeExternalServiceAccountTarget";
import { sha256Hex, tokenGenerate } from "../entity/token";
import type {
  ExternalServiceChannel,
  ExternalServiceTokenSet,
} from "./adapter-interface/externalServiceClient";
import { ExternalServiceAuthFailure } from "./adapter-interface/externalServiceClient";
import type { Dependencies } from "./dependencies";
import { externalServiceClientOf } from "./externalServiceClientOf";
import { externalServiceAccountWithToken } from "./externalServiceTokenUseCase";

export const OAUTH_STATE_LIFETIME_MILLISECONDS = 10 * 60 * 1000;
export const SLACK_EXTERNAL_SERVICE_ID = "slack";

export type EmployeeAccountView = {
  account: EmployeeExternalServiceAccount;
  targets: EmployeeExternalServiceAccountTarget[];
};

export const externalServiceCallbackPath =
  "/api/external-services/slack/oauth/callback";

export function externalServiceRedirectUri(origin: string): string {
  return `${origin}${externalServiceCallbackPath}`;
}

async function newOAuthState(
  dependencies: Dependencies,
  input: {
    purpose: "employee_account" | "user_identity";
    tenantId: string;
    employeeId: string | null;
    actorUserId: string;
  },
): Promise<string> {
  const state = tokenGenerate();
  const now = dependencies.now();
  await dependencies.chat.oauthStates.create({
    stateHash: await sha256Hex(state),
    tenantId: input.tenantId,
    purpose: input.purpose,
    externalServiceId: SLACK_EXTERNAL_SERVICE_ID,
    employeeId: input.employeeId,
    actorUserId: input.actorUserId,
    expiresAt: new Date(
      now.getTime() + OAUTH_STATE_LIFETIME_MILLISECONDS,
    ).toISOString(),
    consumedAt: null,
    createdAt: now.toISOString(),
  });
  return state;
}

export async function employeeExternalServiceAccountList(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string,
): Promise<{ items: EmployeeAccountView[] }> {
  const tenant = actorRequirePermission(actor, "employee_management");
  const accounts = await dependencies.chat.employeeAccounts.listByEmployee(
    tenant.tenantId,
    employeeId,
  );
  const items: EmployeeAccountView[] = [];
  for (const account of accounts) {
    items.push({
      account,
      targets: await dependencies.chat.employeeAccounts.listTargets(
        tenant.tenantId,
        account.id,
      ),
    });
  }
  return { items };
}

export async function employeeExternalServiceConnectStart(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string,
): Promise<{ authorizeUrl: string }> {
  const tenant = actorRequirePermission(actor, "employee_management");
  const state = await newOAuthState(dependencies, {
    purpose: "employee_account",
    tenantId: tenant.tenantId,
    employeeId,
    actorUserId: tenant.id,
  });
  return {
    authorizeUrl: externalServiceClientOf(
      dependencies.chat,
      SLACK_EXTERNAL_SERVICE_ID,
    ).authorizeUrlForUser(
      state,
      externalServiceRedirectUri(dependencies.origin),
    ),
  };
}

export async function userExternalServiceConnectStart(
  dependencies: Dependencies,
  actor: Actor,
): Promise<{ authorizeUrl: string }> {
  const tenant = actorRequireTenant(actor);
  const state = await newOAuthState(dependencies, {
    purpose: "user_identity",
    tenantId: tenant.tenantId,
    employeeId: null,
    actorUserId: tenant.id,
  });
  return {
    authorizeUrl:
      externalServiceClientOf(
        dependencies.chat,
        SLACK_EXTERNAL_SERVICE_ID,
      ).authorizeUrlForUser?.(
        state,
        externalServiceRedirectUri(dependencies.origin),
      ) ??
      externalServiceClientOf(
        dependencies.chat,
        SLACK_EXTERNAL_SERVICE_ID,
      ).authorizeUrl(state, externalServiceRedirectUri(dependencies.origin)),
  };
}

export async function externalServiceOAuthComplete(
  dependencies: Dependencies,
  actor: Actor,
  input: { state: string; code: string },
): Promise<{ redirectPath: string }> {
  const tenant = actorRequireTenant(actor);
  const nowIso = dependencies.now().toISOString();
  const state = await dependencies.chat.oauthStates.consume(
    await sha256Hex(input.state),
    nowIso,
    nowIso,
  );
  if (
    !state ||
    state.actorUserId !== tenant.id ||
    state.tenantId !== tenant.tenantId
  ) {
    throw new DomainError(
      "invalid",
      "認証の有効期限が切れています。もう一度やり直してください",
    );
  }
  const client = externalServiceClientOf(
    dependencies.chat,
    state.externalServiceId,
  );
  let tokens: ExternalServiceTokenSet;
  try {
    tokens = await client.exchangeAuthorizationCode(
      input.code,
      externalServiceRedirectUri(dependencies.origin),
    );
  } catch (failure) {
    if (failure instanceof ExternalServiceAuthFailure) {
      throw new DomainError(
        "invalid",
        "外のサービスの認証に失敗しました。もう一度やり直してください",
      );
    }
    throw failure;
  }
  if (state.purpose === "user_identity") {
    const created = await dependencies.chat.userAccounts.create({
      id: crypto.randomUUID(),
      tenantId: tenant.tenantId,
      userId: tenant.id,
      externalServiceId: state.externalServiceId,
      externalUserId: tokens.authedUserId,
      linkedAt: nowIso,
    });
    if (!created) {
      throw new DomainError(
        "conflict",
        "この外のアカウントは、すでにほかの人とつながっています",
      );
    }
    return { redirectPath: "/profile" };
  }
  if (state.employeeId === null) {
    throw new DomainError(
      "invalid",
      "認証の有効期限が切れています。もう一度やり直してください",
    );
  }
  actorRequirePermission(actor, "employee_management");
  const employeeId = state.employeeId;
  const existing =
    await dependencies.chat.employeeAccounts.findByEmployeeAndService(
      tenant.tenantId,
      employeeId,
      state.externalServiceId,
    );
  const account: EmployeeExternalServiceAccount = {
    id: existing?.id ?? crypto.randomUUID(),
    tenantId: tenant.tenantId,
    employeeId,
    externalServiceId: state.externalServiceId,
    externalUserId: tokens.authedUserId,
    displayName: tokens.authedUserName,
    status: "connected",
    disconnectReason: null,
    connectedAt: nowIso,
    disconnectedAt: null,
    createdAt: existing?.createdAt ?? nowIso,
  };
  await dependencies.chat.employeeAccounts.save(account);
  const credential: EmployeeExternalServiceAccountCredential = {
    accountId: account.id,
    tenantId: tenant.tenantId,
    accessTokenCiphertext: await dependencies.chat.tokenSealer.seal(
      tokens.accessToken,
    ),
    refreshTokenCiphertext:
      tokens.refreshToken === null
        ? null
        : await dependencies.chat.tokenSealer.seal(tokens.refreshToken),
    accessTokenExpiresAt:
      tokens.accessTokenExpiresInSeconds === null
        ? null
        : new Date(
            dependencies.now().getTime() +
              tokens.accessTokenExpiresInSeconds * 1000,
          ).toISOString(),
  };
  await dependencies.chat.employeeAccounts.saveCredential(credential);
  if (existing?.status === "disconnected" && existing.disconnectedAt) {
    for (const target of await dependencies.chat.employeeAccounts.listTargets(
      account.tenantId,
      account.id,
    )) {
      await dependencies.chat.employeeAccounts.enqueueBackfill({
        id: crypto.randomUUID(),
        tenantId: account.tenantId,
        accountId: account.id,
        channelId: target.externalChannelId,
        disconnectedAt: existing.disconnectedAt,
        createdAt: nowIso,
      });
    }
    const client = externalServiceClientOf(
      dependencies.chat,
      account.externalServiceId,
    );
    for (const conversation of await externalServiceAccountWithToken(
      dependencies,
      account,
      (token) => client.listDirectConversations(token),
    )) {
      await dependencies.chat.employeeAccounts.enqueueBackfill({
        id: crypto.randomUUID(),
        tenantId: account.tenantId,
        accountId: account.id,
        channelId: conversation.id,
        disconnectedAt: existing.disconnectedAt,
        createdAt: nowIso,
      });
    }
  }
  return { redirectPath: `/employees/${employeeId}/accounts` };
}

export async function employeeExternalServiceChannels(
  dependencies: Dependencies,
  actor: Actor,
  input: { employeeId: string; accountId: string },
): Promise<{ items: ExternalServiceChannel[] }> {
  const tenant = actorRequirePermission(actor, "employee_management");
  const account = await requireAccount(
    dependencies,
    tenant.tenantId,
    input.accountId,
    input.employeeId,
  );
  const client = externalServiceClientOf(
    dependencies.chat,
    account.externalServiceId,
  );
  return {
    items: await externalServiceAccountWithToken(
      dependencies,
      account,
      (token) => client.listChannels(token),
    ),
  };
}

export type EmployeeTargetInput = {
  externalChannelId: string;
  externalChannelName: string;
  organizationId: string;
};

export async function employeeExternalServiceTargetsSave(
  dependencies: Dependencies,
  actor: Actor,
  input: {
    employeeId: string;
    accountId: string;
    targets: EmployeeTargetInput[];
  },
): Promise<EmployeeAccountView> {
  const tenant = actorRequirePermission(actor, "employee_management");
  const account = await requireAccount(
    dependencies,
    tenant.tenantId,
    input.accountId,
    input.employeeId,
  );
  const nowIso = dependencies.now().toISOString();
  for (const target of input.targets) {
    const organization = await dependencies.organizations.findById(
      tenant.tenantId,
      target.organizationId,
    );
    if (!organization) {
      throw new DomainError("not_found", "部署が見つかりません");
    }
  }
  const targets: EmployeeExternalServiceAccountTarget[] = input.targets.map(
    (target) => ({
      id: crypto.randomUUID(),
      tenantId: tenant.tenantId,
      accountId: account.id,
      externalChannelId: target.externalChannelId,
      externalChannelName: target.externalChannelName,
      organizationId: target.organizationId,
      createdAt: nowIso,
    }),
  );
  await dependencies.chat.employeeAccounts.replaceTargets(
    tenant.tenantId,
    account.id,
    targets,
  );
  const employeeName =
    (await dependencies.chat.employeeNames.findName(
      tenant.tenantId,
      input.employeeId,
    )) ?? "";
  for (const target of targets) {
    await openEmployeeChatForTarget(
      dependencies,
      account,
      target,
      employeeName,
      nowIso,
    );
  }
  return {
    account,
    targets: await dependencies.chat.employeeAccounts.listTargets(
      tenant.tenantId,
      account.id,
    ),
  };
}

async function openEmployeeChatForTarget(
  dependencies: Dependencies,
  account: EmployeeExternalServiceAccount,
  target: EmployeeExternalServiceAccountTarget,
  employeeName: string,
  nowIso: string,
): Promise<void> {
  const chat = dependencies.chat;
  const existing = await chat.chats.findByExternalChannel(
    account.tenantId,
    target.externalChannelId,
    account.employeeId,
  );
  if (existing) return;
  const created: EmployeeChat = {
    id: crypto.randomUUID(),
    tenantId: account.tenantId,
    employeeId: account.employeeId,
    organizationId: target.organizationId,
    title: target.externalChannelName,
    externalChannelId: target.externalChannelId,
    directUserId: null,
    createdAt: nowIso,
  };
  const inserted = await chat.chats.create(created);
  if (!inserted) return;
  const client = externalServiceClientOf(chat, account.externalServiceId);
  await externalServiceAccountWithToken(
    dependencies,
    account,
    async (token) => {
      await client.joinChannel(token, target.externalChannelId);
      await client.postMessage({
        accessToken: token,
        channelId: target.externalChannelId,
        text: `${employeeName}です。このチャンネルで仕事を頼めます。`,
        threadTs: null,
      });
    },
  );
}

export async function requireAccount(
  dependencies: Dependencies,
  tenantId: string,
  accountId: string,
  employeeId: string,
): Promise<EmployeeExternalServiceAccount> {
  const account = await dependencies.chat.employeeAccounts.findById(
    tenantId,
    accountId,
  );
  if (!account || account.employeeId !== employeeId) {
    throw new DomainError("not_found", "アカウントが見つかりません");
  }
  return account;
}
