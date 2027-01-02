import type { Actor } from "../../../../domain/entity/actor";
import { actorRequireTenant } from "../../../../domain/entity/actor";
import { DomainError } from "../../../../domain/entity/domainError";
import { taskCreate } from "../../../../domain/usecase/taskCreateUseCase";
import { taskProgressGet } from "../../../../domain/usecase/taskProgressQueryUseCase";
import {
  taskAccept,
  taskCancel,
  taskGet,
  taskList,
  taskMoveToFront,
} from "../../../../domain/usecase/taskQueryUseCase";
import { taskResultRevisionRequestCreate } from "../../../../domain/usecase/taskResultRevisionRequestCreateUseCase";
import {
  taskContextGet,
  taskSearch,
} from "../../../../domain/usecase/taskSearchQueryUseCase";
import {
  requestBodyNullableString,
  requestBodyObjectList,
  requestBodyRead,
  requestBodyString,
} from "../requestBody";
import { responseJson } from "../response";
import type { RouteContext } from "../router";
import { scopedDependencies } from "./scopedDependencies";

const parameter = (context: RouteContext) => context.parameters[0] ?? "";

const pageOf = (url: URL) => ({
  limit: Number(url.searchParams.get("limit") ?? 20),
  offset: Number(url.searchParams.get("offset") ?? 0),
});

export function requestedVersionOf(value: string | null): number | null {
  if (value === null || value === "latest") return null;
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new DomainError("invalid", "成果の版の指定が正しくありません");
  }
  return Number(value);
}

export const taskRoutes: {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
}[] = [
  {
    method: "GET",
    pattern: /^\/api\/tasks$/,
    handle: async ({ url, dependencies }, actor) =>
      responseJson(await taskList(dependencies, actor, pageOf(url))),
  },
  {
    method: "POST",
    pattern: /^\/api\/tasks$/,
    handle: async ({ request, dependencies }, actor) => {
      const body = await requestBodyRead(request);
      const tenantActor = actorRequireTenant(actor);
      return responseJson(
        await taskCreate(dependencies, {
          tenantId: tenantActor.tenantId,
          actor,
          employeeId: requestBodyString(body, "employeeId"),
          organizationId: requestBodyString(body, "organizationId"),
          taskTypeId: requestBodyNullableString(body, "taskTypeId"),
          title: requestBodyString(body, "title"),
          body: requestBodyString(body, "body"),
          sourceEmployeeChatMessageId: null,
        }),
        201,
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/tasks\/([^/]+)$/,
    handle: async (c, actor) =>
      responseJson(await taskGet(c.dependencies, actor, parameter(c))),
  },
  {
    method: "POST",
    pattern: /^\/api\/tasks\/([^/]+)\/cancel$/,
    handle: async (c, actor) =>
      responseJson(await taskCancel(c.dependencies, actor, parameter(c))),
  },
  {
    method: "POST",
    pattern: /^\/api\/tasks\/([^/]+)\/front$/,
    handle: async (c, actor) =>
      responseJson(await taskMoveToFront(c.dependencies, actor, parameter(c))),
  },
  {
    method: "POST",
    pattern: /^\/api\/tasks\/([^/]+)\/accept$/,
    handle: async (c, actor) =>
      responseJson(await taskAccept(c.dependencies, actor, parameter(c))),
  },
  {
    method: "GET",
    pattern: /^\/api\/task-search$/,
    handle: async ({ url, dependencies }, actor) =>
      responseJson(
        await taskSearch(scopedDependencies(dependencies, actor), actor, {
          query: url.searchParams.get("query") ?? "",
          ...pageOf(url),
        }),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/tasks\/([^/]+)\/progress$/,
    handle: async (c, actor) =>
      responseJson(
        await taskProgressGet(
          scopedDependencies(c.dependencies, actor),
          actor,
          parameter(c),
          {
            asOf: c.url.searchParams.get("asOf"),
            version:
              c.dependencies.taskRevisionEnabled === true
                ? requestedVersionOf(c.url.searchParams.get("version"))
                : null,
          },
        ),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/tasks\/([^/]+)\/context$/,
    handle: async (c, actor) =>
      responseJson(
        await taskContextGet(
          scopedDependencies(c.dependencies, actor),
          actor,
          parameter(c),
        ),
      ),
  },
  {
    method: "POST",
    pattern: /^\/api\/tasks\/([^/]+)\/revision-requests$/,
    handle: async (c, actor) => {
      if (c.dependencies.taskRevisionEnabled !== true) {
        throw new DomainError("invalid", "直しの依頼は、まだ使えません");
      }
      const body = await requestBodyRead(c.request);
      return responseJson(
        await taskResultRevisionRequestCreate(
          scopedDependencies(c.dependencies, actor),
          actor,
          {
            taskId: parameter(c),
            taskResultId: requestBodyString(body, "taskResultId"),
            requests: requestBodyObjectList(body, "requests").map(
              (request) => ({
                startLine: Number(request.startLine),
                endLine: Number(request.endLine),
                body: requestBodyString(request, "body"),
              }),
            ),
          },
        ),
        201,
      );
    },
  },
];
