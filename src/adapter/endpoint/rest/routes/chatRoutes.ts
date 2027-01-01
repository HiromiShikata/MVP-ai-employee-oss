import {
  type Actor,
  actorRequireTenant,
} from "../../../../domain/entity/actor";
import { DomainError } from "../../../../domain/entity/domainError";
import {
  employeeChatDirectCreate,
  employeeChatGet,
  employeeChatList,
  employeeChatScreenMessageSend,
  employeeChatSummaryList,
} from "../../../../domain/usecase/employeeChatUseCase";
import {
  type EmployeeTargetInput,
  employeeExternalServiceAccountList,
  employeeExternalServiceChannels,
  employeeExternalServiceConnectStart,
  employeeExternalServiceTargetsSave,
  externalServiceOAuthComplete,
  userExternalServiceConnectStart,
} from "../../../../domain/usecase/employeeExternalServiceAccountUseCase";
import { externalServiceMessageEventHandle } from "../../../../domain/usecase/externalServiceEventUseCase";
import {
  type SlackEventEnvelope,
  slackMessageEventOf,
} from "../../../external-service/slack/slackEventPayload";
import { slackRequestSignatureValid } from "../../../external-service/slack/slackRequestSignature";
import { requestBodyRead, requestBodyString } from "../requestBody";
import { responseEmpty, responseJson } from "../response";
import type { RouteContext } from "../router";

type RouteHandler = {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
};

const parameter = (context: RouteContext, index: number): string =>
  context.parameters[index] ?? "";

function targetsOf(body: Record<string, unknown>): EmployeeTargetInput[] {
  const value = body.targets;
  if (!Array.isArray(value))
    throw new DomainError("invalid", "入力内容を確認してください");
  return value.map((item: unknown) => {
    const target = item as Record<string, unknown>;
    return {
      externalChannelId: requestBodyString(target, "externalChannelId"),
      externalChannelName: requestBodyString(target, "externalChannelName"),
      organizationId: requestBodyString(target, "organizationId"),
    };
  });
}

export const chatRoutes: RouteHandler[] = [
  {
    method: "GET",
    pattern: /^\/api\/chats$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeChatSummaryList(
          c.dependencies,
          actor,
          c.url.searchParams.get("employee"),
        ),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/user-external-services\/slack$/,
    handle: async (c, actor) =>
      responseJson({
        connected:
          (await c.dependencies.chat.userAccounts.findByUser(
            actorRequireTenant(actor).tenantId,
            actor.id,
            "slack",
          )) !== null,
      }),
  },
  {
    method: "POST",
    pattern: /^\/api\/employees\/([^/]+)\/chats\/direct$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeChatDirectCreate(c.dependencies, actor, parameter(c, 0)),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/employees\/([^/]+)\/chats$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeChatList(c.dependencies, actor, parameter(c, 0)),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/chats\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeChatGet(c.dependencies, actor, parameter(c, 0)),
      ),
  },
  {
    method: "POST",
    pattern: /^\/api\/chats\/([^/]+)\/messages$/,
    handle: async (c, actor) => {
      const body = await requestBodyRead(c.request);
      return responseJson(
        await employeeChatScreenMessageSend(c.dependencies, actor, {
          chatId: parameter(c, 0),
          body: requestBodyString(body, "body"),
        }),
        201,
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/employees\/([^/]+)\/external-service-accounts$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeExternalServiceAccountList(
          c.dependencies,
          actor,
          parameter(c, 0),
        ),
      ),
  },
  {
    method: "POST",
    pattern: /^\/api\/employees\/([^/]+)\/external-services\/slack\/connect$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeExternalServiceConnectStart(
          c.dependencies,
          actor,
          parameter(c, 0),
        ),
      ),
  },
  {
    method: "GET",
    pattern:
      /^\/api\/employees\/([^/]+)\/external-service-accounts\/([^/]+)\/channels$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeExternalServiceChannels(c.dependencies, actor, {
          employeeId: parameter(c, 0),
          accountId: parameter(c, 1),
        }),
      ),
  },
  {
    method: "PUT",
    pattern:
      /^\/api\/employees\/([^/]+)\/external-service-accounts\/([^/]+)\/targets$/,
    handle: async (c, actor) =>
      responseJson(
        await employeeExternalServiceTargetsSave(c.dependencies, actor, {
          employeeId: parameter(c, 0),
          accountId: parameter(c, 1),
          targets: targetsOf(await requestBodyRead(c.request)),
        }),
      ),
  },
  {
    method: "POST",
    pattern: /^\/api\/user-external-services\/slack\/connect$/,
    handle: async (c, actor) =>
      responseJson(
        await userExternalServiceConnectStart(c.dependencies, actor),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/external-services\/slack\/oauth\/callback$/,
    handle: async (c, actor) => {
      const result = await externalServiceOAuthComplete(c.dependencies, actor, {
        state: c.url.searchParams.get("state") ?? "",
        code: c.url.searchParams.get("code") ?? "",
      });
      return responseEmpty(302, { location: result.redirectPath });
    },
  },
];

export const chatPublicRoutes = [
  {
    method: "POST",
    pattern: /^\/api\/external-services\/slack\/events$/,
    public: async (c: RouteContext): Promise<Response> => {
      const signingSecret = c.dependencies.chat.slackSigningSecret;
      if (signingSecret === null) {
        throw new DomainError(
          "unavailable",
          "Slack とはまだつながっていません",
        );
      }
      const body = await c.request.text();
      const valid = await slackRequestSignatureValid({
        signingSecret,
        timestampHeader: c.request.headers.get("x-slack-request-timestamp"),
        signatureHeader: c.request.headers.get("x-slack-signature"),
        body,
        nowSeconds: Math.floor(c.dependencies.now().getTime() / 1000),
      });
      if (!valid) return responseJson({ error: "invalid signature" }, 401);
      const envelope = JSON.parse(body) as SlackEventEnvelope;
      if (envelope.type === "url_verification") {
        return new Response(
          String((envelope as { challenge?: unknown }).challenge ?? ""),
          {
            headers: {
              "content-type": "text/plain",
              "cache-control": "no-store",
            },
          },
        );
      }
      const event = slackMessageEventOf(
        envelope,
        c.dependencies.now().toISOString(),
      );
      if (event !== null) {
        const processing = externalServiceMessageEventHandle(
          c.dependencies,
          event,
        ).catch((error) => {
          return c.reportUnhandledError("Slack event processing", error);
        });
        if (c.executionContext) c.executionContext.waitUntil(processing);
        else await processing;
      }
      return responseEmpty(200);
    },
  },
];
