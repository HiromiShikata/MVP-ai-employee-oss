import type { Actor } from "../../../domain/entity/actor";
import { DomainError } from "../../../domain/entity/domainError";
import { USER_STATUSES } from "../../../domain/entity/user";
import {
  auditLogAppend,
  auditLogList,
} from "../../../domain/usecase/auditLogUseCase";
import type { Dependencies } from "../../../domain/usecase/dependencies";
import { fileImportCreate } from "../../../domain/usecase/fileImportUseCase";
import {
  organizationCreate,
  organizationDelete,
  organizationList,
  organizationUpdate,
} from "../../../domain/usecase/organizationUseCase";
import { profileUpdate } from "../../../domain/usecase/profileUseCase";
import {
  permissionScopeList,
  roleCreate,
  roleDelete,
  roleList,
  roleUpdate,
} from "../../../domain/usecase/roleUseCase";
import {
  sessionDelete,
  sessionFind,
} from "../../../domain/usecase/sessionUseCase";
import {
  tenantCreate,
  tenantList,
  tenantSettingsGet,
  tenantSettingsUpdate,
  tenantStatusUpdate,
} from "../../../domain/usecase/tenantUseCase";
import {
  sessionCompleteTwoFactor,
  sessionCreateWithTwoFactor,
  twoFactorCredentialDisable,
  twoFactorCredentialSetupConfirm,
  twoFactorCredentialSetupStart,
} from "../../../domain/usecase/twoFactorUseCase";
import {
  userInvitationAccept,
  userInvitationFind,
} from "../../../domain/usecase/userInvitationUseCase";
import {
  userNotificationList,
  userNotificationPreferenceGet,
  userNotificationPreferenceUpdate,
  userNotificationRead,
} from "../../../domain/usecase/userNotificationUseCase";
import {
  userPasswordChange,
  userPasswordResetConfirm,
  userPasswordResetRequest,
} from "../../../domain/usecase/userPasswordUseCase";
import {
  userGet,
  userInvitationResend,
  userInvite,
  userList,
  userUpdate,
} from "../../../domain/usecase/userUseCase";
import {
  requestBodyBoolean,
  requestBodyChoice,
  requestBodyFile,
  requestBodyRead,
  requestBodyString,
  requestBodyStringList,
} from "./requestBody";
import { responseEmpty, responseJson } from "./response";
import { chatPublicRoutes, chatRoutes } from "./routes/chatRoutes";
import { consultationRoutes } from "./routes/consultationRoutes";
import { contractRoutes } from "./routes/contractRoutes";
import { employeeRoutes } from "./routes/employeeRoutes";
import { operatorRoutes } from "./routes/operatorRoutes";
import { taskRoutes } from "./routes/taskRoutes";
import {
  sessionCookieClear,
  sessionCookieRead,
  sessionCookieWrite,
} from "./sessionCookie";

export type RouteContext = {
  request: Request;
  url: URL;
  dependencies: Dependencies;
  secureCookie: boolean;
  parameters: string[];
  chatEnabled: boolean;
  executionContext?: ExecutionContext;
  reportUnhandledError: (
    place: string,
    error: unknown,
  ) => Promise<string | null>;
};
type PublicRoute = {
  method: string;
  pattern: RegExp;
  public: (context: RouteContext) => Promise<Response>;
};
type ProtectedRoute = {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
};
const parameter = (context: RouteContext, index = 0) =>
  context.parameters[index] ?? "";
const userInput = (body: Record<string, unknown>) => ({
  name: requestBodyString(body, "name"),
  status: requestBodyChoice(body, "status", USER_STATUSES),
  roleIds: requestBodyStringList(body, "roleIds"),
  organizationIds: requestBodyStringList(body, "organizationIds"),
  viewableOrganizationIds: requestBodyStringList(
    body,
    "viewableOrganizationIds",
  ),
});
const organizationInput = (body: Record<string, unknown>) => ({
  name: requestBodyString(body, "name"),
  code: requestBodyString(body, "code"),
});
const roleInput = (body: Record<string, unknown>) => ({
  name: requestBodyString(body, "name"),
  permissionCodes: requestBodyStringList(body, "permissionCodes"),
});
const audit = async (
  dependencies: Dependencies,
  actor: Actor,
  operation: Parameters<typeof auditLogAppend>[1]["operation"],
  objectType: Parameters<typeof auditLogAppend>[1]["objectType"],
  objectId: string | null,
  outcome: "succeeded" | "failed" = "succeeded",
) => {
  if (actor.tenantId === null) return;
  await auditLogAppend(dependencies, {
    tenantId: actor.tenantId,
    actorUserId: actor.id,
    operation,
    objectType,
    objectId,
    outcome,
  });
};

export const PUBLIC_ROUTES: PublicRoute[] = [
  {
    method: "GET",
    pattern: /^\/api\/features$/,
    public: async ({ chatEnabled }) => responseJson({ chat: chatEnabled }),
  },
  {
    method: "GET",
    pattern: /^\/api\/health$/,
    public: async () => responseJson({ status: "ok" }),
  },
  {
    method: "POST",
    pattern: /^\/api\/auth\/login$/,
    public: async ({ request, dependencies, secureCookie }) => {
      const body = await requestBodyRead(request);
      const issued = await sessionCreateWithTwoFactor(
        dependencies,
        requestBodyString(body, "email"),
        requestBodyString(body, "password"),
        request.headers.get("cf-connecting-ip"),
      );
      if (issued.kind === "second_step_required") {
        return responseJson({
          step: "two_factor",
          challengeToken: issued.challengeToken,
        });
      }
      return responseJson(issued.actor, 200, {
        "set-cookie": sessionCookieWrite(issued.token, secureCookie),
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/auth\/two-factor$/,
    public: async ({ request, dependencies, secureCookie }) => {
      const body = await requestBodyRead(request);
      const issued = await sessionCompleteTwoFactor(
        dependencies,
        requestBodyString(body, "challengeToken"),
        body.recoveryCode !== undefined
          ? {
              kind: "recovery_code",
              code: requestBodyString(body, "recoveryCode"),
            }
          : { kind: "totp", code: requestBodyString(body, "code") },
      );
      return responseJson(issued.actor, 200, {
        "set-cookie": sessionCookieWrite(issued.token, secureCookie),
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/auth\/password-reset$/,
    public: async ({ request, dependencies }) => {
      const body = await requestBodyRead(request);
      await userPasswordResetRequest(
        dependencies,
        requestBodyString(body, "email"),
      );
      return responseEmpty(202);
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/auth\/password-reset\/confirm$/,
    public: async ({ request, dependencies }) => {
      const body = await requestBodyRead(request);
      await userPasswordResetConfirm(
        dependencies,
        requestBodyString(body, "token"),
        requestBodyString(body, "password"),
      );
      return responseEmpty();
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/invitations\/([^/]+)$/,
    public: async (c) => {
      const i = await userInvitationFind(c.dependencies, parameter(c));
      return responseJson({
        email: i.email,
        name: i.name,
        tenantName: i.tenantName,
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/invitations\/([^/]+)\/accept$/,
    public: async (c) => {
      const b = await requestBodyRead(c.request);
      const issued = await userInvitationAccept(c.dependencies, parameter(c), {
        name: requestBodyString(b, "name"),
        password: requestBodyString(b, "password"),
        agreedToPrivacyPolicy: b.agreedToPrivacyPolicy === true,
      });
      return responseJson(issued.actor, 200, {
        "set-cookie": sessionCookieWrite(issued.token, c.secureCookie),
      });
    },
  },
];

export const PROTECTED_ROUTES: ProtectedRoute[] = [
  {
    method: "POST",
    pattern: /^\/api\/auth\/logout$/,
    handle: async ({ request, dependencies, secureCookie }) => {
      await sessionDelete(dependencies, sessionCookieRead(request) ?? "");
      return responseEmpty(204, {
        "set-cookie": sessionCookieClear(secureCookie),
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/auth\/session$/,
    handle: async (_, actor) => responseJson(actor),
  },
  {
    method: "PUT",
    pattern: /^\/api\/profile$/,
    handle: async ({ request, dependencies }, actor) => {
      const b = await requestBodyRead(request);
      return responseJson(
        await profileUpdate(dependencies, actor, requestBodyString(b, "name")),
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/profile\/notification-preference$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await userNotificationPreferenceGet(dependencies, actor)),
  },
  {
    method: "PUT",
    pattern: /^\/api\/profile\/notification-preference$/,
    handle: async ({ request, dependencies }, actor) => {
      const body = await requestBodyRead(request);
      return responseJson(
        await userNotificationPreferenceUpdate(dependencies, actor, {
          inApp: requestBodyBoolean(body, "inApp"),
          email: requestBodyBoolean(body, "email"),
        }),
      );
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/profile\/password$/,
    handle: async ({ request, dependencies, secureCookie }, actor) => {
      const body = await requestBodyRead(request);
      const token = await userPasswordChange(
        dependencies,
        actor,
        requestBodyString(body, "currentPassword"),
        requestBodyString(body, "newPassword"),
      );
      await audit(
        dependencies,
        actor,
        "user_password.change",
        "User",
        actor.id,
      );
      return responseEmpty(204, {
        "set-cookie": sessionCookieWrite(token, secureCookie),
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/profile\/two-factor\/setup$/,
    handle: async ({ dependencies }, actor) => {
      const result = await twoFactorCredentialSetupStart(dependencies, actor);
      return responseJson({
        secret: result.secretBase32,
        otpauthUri: result.provisioningUri,
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/profile\/two-factor\/confirm$/,
    handle: async ({ request, dependencies }, actor) => {
      const body = await requestBodyRead(request);
      return responseJson(
        await twoFactorCredentialSetupConfirm(
          dependencies,
          actor,
          requestBodyString(body, "code"),
        ),
      );
    },
  },
  {
    method: "DELETE",
    pattern: /^\/api\/profile\/two-factor$/,
    handle: async ({ request, dependencies }, actor) => {
      const body = await requestBodyRead(request);
      await twoFactorCredentialDisable(
        dependencies,
        actor,
        requestBodyString(body, "code"),
      );
      return responseEmpty(204);
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/tenant\/logo$/,
    handle: async ({ request, dependencies }, actor) => {
      const manager = (
        await import("../../../domain/entity/actor")
      ).actorRequirePermission(actor, "tenant_settings");
      const type = request.headers.get("content-type") ?? "";
      const multipart = type.startsWith("multipart/form-data")
        ? await request.formData()
        : null;
      const upload = multipart?.get("file");
      const bytes = new Uint8Array(
        upload instanceof File
          ? await upload.arrayBuffer()
          : await request.arrayBuffer(),
      );
      const imageType = upload instanceof File ? upload.type : type;
      if (!imageType.startsWith("image/") || bytes.byteLength > 2 * 1024 * 1024)
        throw new DomainError("invalid", "画像は 2MB 以下で指定してください");
      await dependencies.files.put(`tenants/${manager.tenantId}/logo`, bytes);
      return responseEmpty(200);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/tenant\/logo$/,
    handle: async ({ dependencies }, actor) => {
      const manager = (
        await import("../../../domain/entity/actor")
      ).actorRequirePermission(actor, "tenant_settings");
      const file = await dependencies.files.get(
        `tenants/${manager.tenantId}/logo`,
      );
      if (!file) throw new DomainError("forbidden", "画像が見つかりません");
      return new Response(await file.arrayBuffer(), {
        headers: {
          "content-type": file.httpMetadata?.contentType ?? "image/png",
          "cache-control": "no-store",
        },
      });
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/profile\/photo$/,
    handle: async ({ request, dependencies }, actor) => {
      const type = request.headers.get("content-type") ?? "";
      const multipart = type.startsWith("multipart/form-data")
        ? await request.formData()
        : null;
      const upload = multipart?.get("file");
      const bytes = new Uint8Array(
        upload instanceof File
          ? await upload.arrayBuffer()
          : await request.arrayBuffer(),
      );
      const imageType = upload instanceof File ? upload.type : type;
      if (!imageType.startsWith("image/") || bytes.byteLength > 2 * 1024 * 1024)
        throw new DomainError("invalid", "画像は 2MB 以下で指定してください");
      await dependencies.files.put(`users/${actor.id}/photo`, bytes);
      return responseEmpty(200);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/profile\/photo$/,
    handle: async ({ dependencies }, actor) => {
      const file = await dependencies.files.get(`users/${actor.id}/photo`);
      if (!file) throw new DomainError("forbidden", "画像が見つかりません");
      return new Response(await file.arrayBuffer(), {
        headers: {
          "content-type": file.httpMetadata?.contentType ?? "image/png",
          "cache-control": "no-store",
        },
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/users$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await userList(dependencies, actor, 100, 0)),
  },
  {
    method: "GET",
    pattern: /^\/api\/users\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(await userGet(c.dependencies, actor, parameter(c))),
  },
  {
    method: "POST",
    pattern: /^\/api\/users\/invitations$/,
    handle: async ({ request, dependencies }, actor) => {
      const b = await requestBodyRead(request);
      const result = await userInvite(dependencies, actor, {
        email: requestBodyString(b, "email"),
        name: requestBodyString(b, "name"),
        roleIds: requestBodyStringList(b, "roleIds"),
        organizationIds: requestBodyStringList(b, "organizationIds"),
      });
      await audit(dependencies, actor, "user.invite", "User", result.id);
      return responseJson(result, 201);
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/users\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(
        await userUpdate(
          c.dependencies,
          actor,
          parameter(c),
          userInput(await requestBodyRead(c.request)),
        ),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/audit-logs$/,
    handle: async ({ url, dependencies }, actor) =>
      responseJson(
        await auditLogList(dependencies, actor, {
          fromUtc: url.searchParams.get("from") ?? "1970-01-01T00:00:00.000Z",
          toUtc: url.searchParams.get("to") ?? "9999-12-31T23:59:59.999Z",
          userId: url.searchParams.get("userId"),
          operation: null,
          limit: Number(url.searchParams.get("limit") ?? 100),
          offset: Number(url.searchParams.get("offset") ?? 0),
        }),
      ),
  },
  {
    method: "POST",
    pattern: /^\/api\/admin\/tenants$/,
    handle: async ({ request, dependencies }, actor) => {
      const body = await requestBodyRead(request);
      return responseJson(
        await tenantCreate(dependencies, actor, {
          name: requestBodyString(body, "name"),
          ownerName: requestBodyString(body, "ownerName"),
          ownerEmail: requestBodyString(body, "ownerEmail"),
        }),
        201,
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/admin\/tenants$/,
    handle: async ({ dependencies }, actor) =>
      responseJson({ items: await tenantList(dependencies, actor) }),
  },
  {
    method: "PUT",
    pattern: /^\/api\/admin\/tenants\/([^/]+)\/status$/,
    handle: async (c, actor) => {
      const body = await requestBodyRead(c.request);
      return responseJson(
        await tenantStatusUpdate(
          c.dependencies,
          actor,
          parameter(c),
          requestBodyChoice(body, "status", ["active", "suspended"] as const),
        ),
      );
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/users\/([^/]+)\/invitation$/,
    handle: async (c, actor) => {
      await userInvitationResend(c.dependencies, actor, parameter(c));
      return responseEmpty(204);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/roles$/,
    handle: async ({ dependencies }, actor) =>
      responseJson({ items: await roleList(dependencies, actor) }),
  },
  {
    method: "GET",
    pattern: /^\/api\/permission-scopes$/,
    handle: async ({ dependencies }, actor) =>
      responseJson({ items: await permissionScopeList(dependencies, actor) }),
  },
  {
    method: "POST",
    pattern: /^\/api\/roles$/,
    handle: async ({ request, dependencies }, actor) => {
      try {
        const result = await roleCreate(
          dependencies,
          actor,
          roleInput(await requestBodyRead(request)),
        );
        await audit(dependencies, actor, "role.create", "Role", result.id);
        return responseJson(result, 201);
      } catch (error) {
        await audit(dependencies, actor, "role.create", "Role", null, "failed");
        throw error;
      }
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/roles\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(
        await roleUpdate(
          c.dependencies,
          actor,
          parameter(c),
          roleInput(await requestBodyRead(c.request)),
        ),
      ),
  },
  {
    method: "DELETE",
    pattern: /^\/api\/roles\/([^/]+)$/,
    handle: async (c, actor) => {
      await roleDelete(c.dependencies, actor, parameter(c));
      return responseEmpty(204);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/organizations$/,
    handle: async ({ dependencies }, actor) =>
      responseJson({ items: await organizationList(dependencies, actor) }),
  },
  {
    method: "POST",
    pattern: /^\/api\/organizations$/,
    handle: async ({ request, dependencies }, actor) => {
      const result = await organizationCreate(
        dependencies,
        actor,
        organizationInput(await requestBodyRead(request)),
      );
      await audit(
        dependencies,
        actor,
        "organization.create",
        "Organization",
        result.id,
      );
      return responseJson(result, 201);
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/organizations\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(
        await organizationUpdate(
          c.dependencies,
          actor,
          parameter(c),
          organizationInput(await requestBodyRead(c.request)),
        ),
      ),
  },
  {
    method: "DELETE",
    pattern: /^\/api\/organizations\/([^/]+)$/,
    handle: async (c, actor) => {
      await organizationDelete(c.dependencies, actor, parameter(c));
      return responseEmpty(204);
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/imports\/(organizations|users)$/,
    handle: async (c, actor) => {
      const file = await requestBodyFile(c.request);
      const result = await fileImportCreate(
        c.dependencies,
        actor,
        parameter(c) === "users" ? "users" : "organizations",
        file,
      );
      await audit(
        c.dependencies,
        actor,
        "file_import.create",
        "FileImport",
        null,
      );
      return responseJson(result, 201);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/notifications$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await userNotificationList(dependencies, actor)),
  },
  {
    method: "PUT",
    pattern: /^\/api\/notifications\/([^/]+)\/read$/,
    handle: async (c, actor) => {
      await userNotificationRead(c.dependencies, actor, parameter(c));
      return responseEmpty(204);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/settings$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await tenantSettingsGet(dependencies, actor)),
  },
  {
    method: "PUT",
    pattern: /^\/api\/settings$/,
    handle: async ({ request, dependencies }, actor) => {
      const result = await tenantSettingsUpdate(dependencies, actor, {
        name: requestBodyString(await requestBodyRead(request), "name"),
      });
      await audit(
        dependencies,
        actor,
        "tenant.settings_update",
        "Tenant",
        actor.tenantId,
      );
      return responseJson(result);
    },
  },
];
PUBLIC_ROUTES.push(...chatPublicRoutes);
PROTECTED_ROUTES.push(
  ...employeeRoutes,
  ...taskRoutes,
  ...chatRoutes,
  ...consultationRoutes,
  ...contractRoutes,
  ...operatorRoutes,
);

function findRoute<T extends { method: string; pattern: RegExp }>(
  routes: T[],
  method: string,
  pathname: string,
) {
  for (const route of routes) {
    const found = route.method === method && route.pattern.exec(pathname);
    if (found) return { route, parameters: found.slice(1) };
  }
  return null;
}
export async function routeRequest(
  context: Omit<RouteContext, "parameters">,
): Promise<Response> {
  const open = findRoute(
    PUBLIC_ROUTES,
    context.request.method,
    context.url.pathname,
  );
  if (open)
    return open.route.public({ ...context, parameters: open.parameters });
  const found = findRoute(
    PROTECTED_ROUTES,
    context.request.method,
    context.url.pathname,
  );
  if (!found) throw new DomainError("not_found", "見つかりません");
  const actor = await sessionFind(
    context.dependencies,
    sessionCookieRead(context.request) ?? "",
  );
  return found.route.handle(
    { ...context, parameters: found.parameters },
    actor,
  );
}
export function routePatternOf(method: string, pathname: string): string {
  if (method === "GET" && pathname === "/api/users") return "/api/users";
  if (method === "GET" && /^\/api\/users\/[^/]+$/.test(pathname)) {
    return "/api/users/:id";
  }
  return findRoute([...PUBLIC_ROUTES, ...PROTECTED_ROUTES], method, pathname)
    ? "matched"
    : "unmatched";
}
