import type { Actor } from "../../../../domain/entity/actor";
import { auditLogAppend } from "../../../../domain/usecase/auditLogUseCase";
import {
  employeeContractEnd,
  employeeContractList,
} from "../../../../domain/usecase/employeeContractUseCase";
import { responseEmpty, responseJson } from "../response";
import type { RouteContext } from "../router";

export const contractRoutes: {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
}[] = [
  {
    method: "GET",
    pattern: /^\/api\/contracts$/,
    handle: async ({ dependencies }, actor) =>
      responseJson(await employeeContractList(dependencies, actor)),
  },
  {
    method: "PUT",
    pattern: /^\/api\/contracts\/([^/]+)\/end$/,
    handle: async ({ dependencies, parameters }, actor) => {
      const contractId = parameters[0] ?? "";
      await employeeContractEnd(dependencies, actor, contractId);
      if (actor.tenantId !== null) {
        await auditLogAppend(dependencies, {
          tenantId: actor.tenantId,
          actorUserId: actor.id,
          operation: "employee_contract.end",
          objectType: "EmployeeContract",
          objectId: contractId,
          outcome: "succeeded",
        });
      }
      return responseEmpty();
    },
  },
];
