import type { Actor } from "../../../../domain/entity/actor";
import { DomainError } from "../../../../domain/entity/domainError";
import { auditLogAppend } from "../../../../domain/usecase/auditLogUseCase";
import {
  employeeHire,
  occupationOfferList,
} from "../../../../domain/usecase/employeeHireUseCase";
import {
  employeeInstructionGet,
  employeeInstructionUpdate,
  employeePhotoGet,
  employeePhotoUpdate,
} from "../../../../domain/usecase/employeeInstructionUseCase";
import {
  employeeCardList,
  employeeDetailGet,
} from "../../../../domain/usecase/employeeScreenUseCase";
import { employeeWorkExportGet } from "../../../../domain/usecase/employeeWorkExportUseCase";
import { employeeImageContentType } from "../employeeImageContentType";
import {
  requestBodyNullableNumber,
  requestBodyRead,
  requestBodyString,
} from "../requestBody";
import { responseEmpty, responseJson } from "../response";
import type { RouteContext } from "../router";

const employeeIdOf = (context: RouteContext) => context.parameters[0] ?? "";

async function employeeAudit(
  context: RouteContext,
  actor: Actor,
  operation: "employee.hire" | "employee.update",
  objectId: string,
): Promise<void> {
  if (actor.tenantId === null) return;
  await auditLogAppend(context.dependencies, {
    tenantId: actor.tenantId,
    actorUserId: actor.id,
    operation,
    objectType: "Employee",
    objectId,
    outcome: "succeeded",
  });
}

async function uploadedImageRead(
  request: Request,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data")) {
    return {
      bytes: new Uint8Array(await request.arrayBuffer()),
      contentType,
    };
  }
  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) {
    throw new DomainError("invalid", "写真を選んでください");
  }
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    contentType: file.type,
  };
}

export const employeeRoutes: {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
}[] = [
  {
    method: "GET",
    pattern: /^\/api\/employees$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await employeeCardList(dependencies, actor)),
  },
  {
    method: "POST",
    pattern: /^\/api\/employees$/,
    handle: async (context, actor) => {
      const body = await requestBodyRead(context.request);
      const count = requestBodyNullableNumber(body, "count");
      const items = await employeeHire(context.dependencies, actor, {
        occupationId: requestBodyString(body, "occupationId"),
        count: count ?? 0,
        organizationId: requestBodyString(body, "organizationId"),
      });
      for (const employee of items) {
        await employeeAudit(context, actor, "employee.hire", employee.id);
      }
      return responseJson({ items }, 201);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/occupation-offers$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await occupationOfferList(dependencies, actor)),
  },
  {
    method: "GET",
    pattern: /^\/api\/employees\/([^/]+)$/,
    handle: async (context, actor) =>
      responseJson(
        await employeeDetailGet(
          context.dependencies,
          actor,
          employeeIdOf(context),
        ),
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/employees\/([^/]+)\/work$/,
    handle: async (context, actor) =>
      responseJson(
        await employeeWorkExportGet(
          context.dependencies,
          actor,
          employeeIdOf(context),
        ),
        200,
        {
          "content-disposition": 'attachment; filename="employee-work.json"',
        },
      ),
  },
  {
    method: "GET",
    pattern: /^\/api\/employees\/([^/]+)\/instruction$/,
    handle: async (context, actor) =>
      responseJson(
        await employeeInstructionGet(
          context.dependencies,
          actor,
          employeeIdOf(context),
        ),
      ),
  },
  {
    method: "PUT",
    pattern: /^\/api\/employees\/([^/]+)\/instruction$/,
    handle: async (context, actor) => {
      const body = await requestBodyRead(context.request);
      const view = await employeeInstructionUpdate(
        context.dependencies,
        actor,
        employeeIdOf(context),
        {
          name: requestBodyString(body, "name"),
          body: requestBodyString(body, "body"),
        },
      );
      await employeeAudit(context, actor, "employee.update", view.employee.id);
      return responseJson(view);
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/employees\/([^/]+)\/photo$/,
    handle: async (context, actor) => {
      const { bytes, contentType } = await uploadedImageRead(context.request);
      await employeePhotoUpdate(
        context.dependencies,
        actor,
        employeeIdOf(context),
        bytes,
        contentType,
      );
      await employeeAudit(
        context,
        actor,
        "employee.update",
        employeeIdOf(context),
      );
      return responseEmpty(200);
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/employees\/([^/]+)\/photo$/,
    handle: async (context, actor) => {
      const bytes = await employeePhotoGet(
        context.dependencies,
        actor,
        employeeIdOf(context),
      );
      return new Response(bytes, {
        headers: {
          "cache-control": "no-store",
          "content-type": employeeImageContentType(bytes),
          "x-content-type-options": "nosniff",
        },
      });
    },
  },
];
