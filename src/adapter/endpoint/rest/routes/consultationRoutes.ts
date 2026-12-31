import type { Actor } from "../../../../domain/entity/actor";
import { actorRequireTenant } from "../../../../domain/entity/actor";
import { DomainError } from "../../../../domain/entity/domainError";
import {
  customerConsultationAnswer,
  customerConsultationGet,
} from "../../../../domain/usecase/customerConsultationAnswerUseCase";
import { customerConsultationInbox } from "../../../../domain/usecase/customerConsultationInboxQueryUseCase";
import { customerConsultationOpenCount } from "../../../../domain/usecase/customerConsultationOpenCountUseCase";
import { requestBodyRead, requestBodyString } from "../requestBody";
import { responseJson } from "../response";
import type { RouteContext } from "../router";
import { scopedDependencies } from "./scopedDependencies";

const parameter = (context: RouteContext) => context.parameters[0] ?? "";

export const consultationRoutes: {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
}[] = [
  {
    method: "GET",
    pattern: /^\/api\/consultations$/,
    handle: async ({ url, dependencies }, actor) =>
      responseJson(
        await customerConsultationInbox(
          scopedDependencies(dependencies, actor),
          actor,
          {
            limit: Number(url.searchParams.get("limit") ?? 20),
            offset: Number(url.searchParams.get("offset") ?? 0),
          },
        ),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/consultations\/open-count$/,
    handle: async (c, actor) =>
      responseJson(await customerConsultationOpenCount(c.dependencies, actor)),
  },
  {
    method: "GET",
    pattern: /^\/api\/consultations\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(
        await customerConsultationGet(c.dependencies, actor, parameter(c)),
      ),
  },
  {
    method: "POST",
    pattern: /^\/api\/consultations\/([^/]+)\/answer$/,
    handle: async (c, actor) => {
      const body = await requestBodyRead(c.request);
      const tenantActor = actorRequireTenant(actor);
      const answer =
        typeof body.optionId === "string"
          ? { kind: "option" as const, optionId: body.optionId }
          : { kind: "text" as const, text: requestBodyString(body, "text") };
      if (answer.kind !== "option" && answer.kind !== "text") {
        throw new DomainError(
          "invalid",
          "答えを選ぶか、文字で入力してください",
        );
      }
      return responseJson(
        await customerConsultationAnswer(c.dependencies, {
          tenantId: tenantActor.tenantId,
          actor,
          customerConsultationId: parameter(c),
          answer,
        }),
      );
    },
  },
];
