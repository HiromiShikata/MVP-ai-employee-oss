import {
  type Actor,
  actorRequireSuperAdmin,
} from "../../../../domain/entity/actor";
import { DomainError } from "../../../../domain/entity/domainError";
import type { CustomerQuestionInput } from "../../../../domain/usecase/operatorConsultationAnswerUseCase";
import { OperatorConsultationAnswerUseCase } from "../../../../domain/usecase/operatorConsultationAnswerUseCase";
import {
  operatorConsultationFind,
  operatorConsultationList,
  operatorConsultationMessageCreate,
} from "../../../../domain/usecase/operatorConsultationUseCase";
import {
  operatorCostReport,
  operatorEmployeeAiModelUpdate,
  operatorEmployeeMonthlySalaryUpdate,
} from "../../../../domain/usecase/operatorCostUseCase";
import {
  operatorOccupationCreate,
  operatorOccupationList,
  operatorOccupationUpdate,
  operatorTaskTypeCreate,
  operatorTaskTypeUpdate,
} from "../../../../domain/usecase/operatorOccupationUseCase";
import { operatorTaskGet } from "../../../../domain/usecase/operatorTaskUseCase";
import {
  tenantBenefitEmployeesFind,
  tenantBenefitFind,
  tenantBenefitUpdate,
} from "../../../../domain/usecase/tenantAiBudgetUseCase";
import {
  type RequestBody,
  requestBodyChoice,
  requestBodyNullableNumber,
  requestBodyNullableString,
  requestBodyRead,
  requestBodyString,
  requestBodyStringList,
} from "../requestBody";
import { responseEmpty, responseJson } from "../response";
import type { RouteContext } from "../router";

type OperatorRoute = {
  method: string;
  pattern: RegExp;
  handle: (context: RouteContext, actor: Actor) => Promise<Response>;
};

function invalid(): never {
  throw new DomainError("invalid", "入力内容を確認してください");
}

function bodyRecord(value: unknown): RequestBody {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RequestBody)
    : invalid();
}

function customerQuestionOf(value: unknown): CustomerQuestionInput | null {
  if (value === null) return null;
  const question = bodyRecord(value);
  const options = Array.isArray(question.options)
    ? question.options
    : invalid();
  return {
    body: requestBodyString(question, "body"),
    options: options.map((option) => {
      const record = bodyRecord(option);
      return {
        label: requestBodyString(record, "label"),
        consequence: requestBodyString(record, "consequence"),
      };
    }),
  };
}

const numberOf = (body: RequestBody, key: string): number =>
  requestBodyNullableNumber(body, key) ?? invalid();

const occupationInput = (body: RequestBody) => ({
  name: requestBodyString(body, "name"),
  monthlySalaryYen: numberOf(body, "monthlySalaryYen"),
});

const taskTypeInput = (body: RequestBody) => ({
  name: requestBodyString(body, "name"),
  checks: requestBodyStringList(body, "checks"),
});

const parameter = (context: RouteContext) => context.parameters[0] ?? "";

function operatorRoute(
  method: string,
  pattern: RegExp,
  handle: OperatorRoute["handle"],
): OperatorRoute {
  return {
    method,
    pattern,
    handle: (context, actor) => {
      actorRequireSuperAdmin(actor);
      return handle(context, actor);
    },
  };
}

export const operatorRoutes: OperatorRoute[] = [
  operatorRoute(
    "GET",
    /^\/api\/operator\/consultations$/,
    async ({ dependencies }, actor) =>
      responseJson({
        items: await operatorConsultationList(dependencies, actor),
      }),
  ),
  operatorRoute(
    "GET",
    /^\/api\/operator\/consultations\/([^/]+)$/,
    async (context, actor) =>
      responseJson({
        ...(await operatorConsultationFind(
          context.dependencies,
          actor,
          parameter(context),
        )),
        answerAvailable: true,
      }),
  ),
  operatorRoute(
    "POST",
    /^\/api\/operator\/consultations\/([^/]+)\/messages$/,
    async (context, actor) => {
      const body = await requestBodyRead(context.request);
      await operatorConsultationMessageCreate(
        context.dependencies,
        actor,
        parameter(context),
        requestBodyString(body, "body"),
      );
      return responseEmpty();
    },
  ),
  operatorRoute(
    "POST",
    /^\/api\/operator\/consultations\/([^/]+)\/answer$/,
    async (context, actor) => {
      const body = await requestBodyRead(context.request);
      if (!context.dependencies.taskRunner) {
        throw new DomainError("unavailable", "この操作はまだ利用できません");
      }
      await new OperatorConsultationAnswerUseCase(
        context.dependencies.taskRunner,
      ).execute({
        actor,
        operatorConsultationId: parameter(context),
        body: requestBodyString(body, "body"),
        decision: requestBodyChoice(body, "decision", [
          "proceed",
          "ask_customer",
        ]),
        customerQuestion: customerQuestionOf(body.customerQuestion),
      });
      return responseEmpty();
    },
  ),
  operatorRoute(
    "GET",
    /^\/api\/operator\/occupations$/,
    async ({ dependencies }, actor) =>
      responseJson({
        items: await operatorOccupationList(dependencies, actor),
      }),
  ),
  operatorRoute(
    "POST",
    /^\/api\/operator\/occupations$/,
    async ({ request, dependencies }, actor) =>
      responseJson(
        await operatorOccupationCreate(
          dependencies,
          actor,
          occupationInput(await requestBodyRead(request)),
        ),
      ),
  ),
  operatorRoute(
    "PUT",
    /^\/api\/operator\/occupations\/([^/]+)$/,
    async (context, actor) => {
      await operatorOccupationUpdate(
        context.dependencies,
        actor,
        parameter(context),
        occupationInput(await requestBodyRead(context.request)),
      );
      return responseEmpty();
    },
  ),
  operatorRoute(
    "POST",
    /^\/api\/operator\/occupations\/([^/]+)\/task-types$/,
    async (context, actor) =>
      responseJson(
        await operatorTaskTypeCreate(
          context.dependencies,
          actor,
          parameter(context),
          taskTypeInput(await requestBodyRead(context.request)),
        ),
      ),
  ),
  operatorRoute(
    "PUT",
    /^\/api\/operator\/task-types\/([^/]+)$/,
    async (context, actor) => {
      await operatorTaskTypeUpdate(
        context.dependencies,
        actor,
        parameter(context),
        taskTypeInput(await requestBodyRead(context.request)),
      );
      return responseEmpty();
    },
  ),
  operatorRoute(
    "GET",
    /^\/api\/operator\/costs$/,
    async ({ dependencies }, actor) =>
      responseJson({
        ...(await operatorCostReport(dependencies, actor)),
      }),
  ),
  operatorRoute(
    "GET",
    /^\/api\/operator\/tasks\/([^/]+)$/,
    async (context, actor) =>
      responseJson(
        await operatorTaskGet(context.dependencies, actor, parameter(context)),
      ),
  ),
  operatorRoute(
    "PUT",
    /^\/api\/operator\/employees\/([^/]+)\/monthly-salary$/,
    async (context, actor) => {
      const body = await requestBodyRead(context.request);
      await operatorEmployeeMonthlySalaryUpdate(
        context.dependencies,
        actor,
        parameter(context),
        numberOf(body, "monthlySalaryYen"),
      );
      return responseEmpty(200);
    },
  ),
  operatorRoute(
    "PUT",
    /^\/api\/operator\/employees\/([^/]+)\/ai-model$/,
    async (context, actor) => {
      const body = await requestBodyRead(context.request);
      await operatorEmployeeAiModelUpdate(
        context.dependencies,
        actor,
        parameter(context),
        requestBodyNullableString(body, "aiModel"),
      );
      return responseEmpty(200);
    },
  ),
  operatorRoute(
    "PUT",
    /^\/api\/operator\/tenants\/([^/]+)\/benefit$/,
    async (context, actor) => {
      const body = await requestBodyRead(context.request);
      const startMonth =
        typeof body.startMonth === "string" ? body.startMonth : "";
      const employeeId =
        typeof body.employeeId === "string" ? body.employeeId : null;
      return responseJson({
        benefit: await tenantBenefitUpdate(context.dependencies, actor, {
          tenantId: context.parameters[0] ?? "",
          startMonth,
          employeeId,
        }),
      });
    },
  ),
  operatorRoute(
    "GET",
    /^\/api\/operator\/tenants\/([^/]+)\/benefit$/,
    async (context, actor) => {
      const tenantId = context.parameters[0] ?? "";
      return responseJson({
        benefit: await tenantBenefitFind(context.dependencies, actor, {
          tenantId,
        }),
        employees: await tenantBenefitEmployeesFind(
          context.dependencies,
          actor,
          { tenantId },
        ),
      });
    },
  ),
];
