import { DomainError } from "../entity/domainError";
import {
  type EmployeeExternalServiceAccount,
  type ExternalServiceAccountDisconnectReason,
  isAccessTokenFresh,
} from "../entity/employeeExternalServiceAccount";
import { ExternalServiceAuthFailure } from "./adapter-interface/externalServiceClient";
import type { Dependencies } from "./dependencies";
import { externalServiceClientOf } from "./externalServiceClientOf";

export const ACCESS_TOKEN_REFRESH_MARGIN_MILLISECONDS = 60 * 1000;
export const ACCOUNT_DISCONNECTED_MESSAGE =
  "AI社員のアカウントが切れています。つなぎ直してください";

export async function externalServiceAccountDisconnect(
  dependencies: Dependencies,
  account: EmployeeExternalServiceAccount,
  reason: ExternalServiceAccountDisconnectReason,
): Promise<EmployeeExternalServiceAccount> {
  const disconnected: EmployeeExternalServiceAccount = {
    ...account,
    status: "disconnected",
    disconnectReason: reason,
    disconnectedAt: dependencies.now().toISOString(),
  };
  await dependencies.chat.employeeAccounts.save(disconnected);
  return disconnected;
}

export async function externalServiceAccountWithToken<T>(
  dependencies: Dependencies,
  account: EmployeeExternalServiceAccount,
  action: (accessToken: string) => Promise<T>,
): Promise<T> {
  const chat = dependencies.chat;
  if (account.status !== "connected") {
    throw new DomainError("conflict", ACCOUNT_DISCONNECTED_MESSAGE);
  }
  const credential = await chat.employeeAccounts.findCredential(
    account.tenantId,
    account.id,
  );
  if (!credential) {
    await externalServiceAccountDisconnect(
      dependencies,
      account,
      "token_expired",
    );
    throw new DomainError("conflict", ACCOUNT_DISCONNECTED_MESSAGE);
  }
  const nowIso = dependencies.now().toISOString();
  let accessToken: string;
  if (
    isAccessTokenFresh(
      credential.accessTokenExpiresAt,
      nowIso,
      ACCESS_TOKEN_REFRESH_MARGIN_MILLISECONDS,
    )
  ) {
    accessToken = await chat.tokenSealer.open(credential.accessTokenCiphertext);
  } else {
    if (credential.refreshTokenCiphertext === null) {
      await externalServiceAccountDisconnect(
        dependencies,
        account,
        "token_expired",
      );
      throw new DomainError("conflict", ACCOUNT_DISCONNECTED_MESSAGE);
    }
    try {
      const client = externalServiceClientOf(chat, account.externalServiceId);
      const refreshed = await client.refreshAccessToken(
        await chat.tokenSealer.open(credential.refreshTokenCiphertext),
      );
      accessToken = refreshed.accessToken;
      await chat.employeeAccounts.saveCredential({
        accountId: account.id,
        tenantId: account.tenantId,
        accessTokenCiphertext: await chat.tokenSealer.seal(
          refreshed.accessToken,
        ),
        refreshTokenCiphertext: refreshed.refreshToken
          ? await chat.tokenSealer.seal(refreshed.refreshToken)
          : credential.refreshTokenCiphertext,
        accessTokenExpiresAt:
          refreshed.accessTokenExpiresInSeconds === null
            ? null
            : new Date(
                dependencies.now().getTime() +
                  refreshed.accessTokenExpiresInSeconds * 1000,
              ).toISOString(),
      });
    } catch (failure) {
      if (failure instanceof ExternalServiceAuthFailure) {
        await externalServiceAccountDisconnect(
          dependencies,
          account,
          failure.reason,
        );
        throw new DomainError("conflict", ACCOUNT_DISCONNECTED_MESSAGE);
      }
      throw failure;
    }
  }
  try {
    return await action(accessToken);
  } catch (failure) {
    if (failure instanceof ExternalServiceAuthFailure) {
      await externalServiceAccountDisconnect(
        dependencies,
        account,
        failure.reason,
      );
      throw new DomainError("conflict", ACCOUNT_DISCONNECTED_MESSAGE);
    }
    throw failure;
  }
}
