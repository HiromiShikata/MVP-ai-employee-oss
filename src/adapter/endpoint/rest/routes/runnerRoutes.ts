import {
  DomainError,
  type DomainErrorKind,
} from "../../../../domain/entity/domainError";
import {
  EMPLOYEE_AI_MODEL_NAMES,
  type EmployeeAiModelName,
} from "../../../../domain/entity/employeeAiModel";
import { OPERATOR_CONSULTATION_REASONS } from "../../../../domain/entity/operatorConsultation";
import {
  TASK_STEP_KINDS,
  type TaskStepKind,
} from "../../../../domain/entity/taskStep";
import { jstMonthRangeIso } from "../../../../domain/entity/tenantAiBudget";
import type { OperatorNoticeMailer } from "../../../../domain/usecase/adapter-interface/operatorNoticeMailer";
import type { TaskRepository } from "../../../../domain/usecase/adapter-interface/repository/taskRepository";
import type { TaskRunnerRepository } from "../../../../domain/usecase/adapter-interface/repository/taskRunnerRepository";
import {
  OperatorConsultationAnswerUseCase,
  RUNNER_OPERATOR_ACTOR,
} from "../../../../domain/usecase/operatorConsultationAnswerUseCase";
import {
  claimNextTask,
  deliverTaskResult,
  finishTaskStepRun,
  planTaskRevisionSteps,
  planTaskSteps,
  raiseOperatorConsultation,
  recordTaskResult,
  recordTaskResultReview,
  reopenTaskSteps,
  startTaskStepRun,
} from "../../../../domain/usecase/taskRunnerUseCase";
import { responseJson } from "../response";

export type RunnerRouteDependencies = {
  repository: TaskRunnerRepository;
  tasks: TaskRepository;
  token: string | undefined;
  now: () => Date;
  newId: () => string;
  operatorNoticeMailer: OperatorNoticeMailer;
  operatorEmail: string | null;
};

const STATUS_OF_ERROR: Record<DomainErrorKind, number> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  unavailable: 503,
};

const RUNNER_PREFIX = "/runner/";

function sameSecret(given: string, expected: string): boolean {
  if (given.length !== expected.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < given.length; index += 1) {
    difference |= given.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

function isAuthorized(request: Request, token: string | undefined): boolean {
  if (!token) {
    return false;
  }
  const header = request.headers.get("authorization") ?? "";
  return sameSecret(header, `Bearer ${token}`);
}

async function readObject(request: Request): Promise<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new DomainError("invalid", "JSON の本文が読めません");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new DomainError("invalid", "本文はオブジェクトです");
  }
  return parsed as Record<string, unknown>;
}

function stringOf(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string") {
    throw new DomainError("invalid", `${key} は文字列です`);
  }
  return value;
}

function integerOf(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new DomainError("invalid", `${key} は 0 以上の整数です`);
  }
  return value;
}

function booleanOf(body: Record<string, unknown>, key: string): boolean {
  const value = body[key];
  if (typeof value !== "boolean") {
    throw new DomainError("invalid", `${key} は真偽値です`);
  }
  return value;
}

function listOf(body: Record<string, unknown>, key: string): unknown[] {
  const value = body[key];
  if (!Array.isArray(value)) {
    throw new DomainError("invalid", `${key} は配列です`);
  }
  return value;
}

function stringListOf(body: Record<string, unknown>, key: string): string[] {
  return listOf(body, key).map((item) => {
    if (typeof item !== "string") {
      throw new DomainError("invalid", `${key} の要素は文字列です`);
    }
    return item;
  });
}

function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  what: string,
): T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new DomainError("invalid", `${what} が不正です`);
  }
  return value as T;
}

function parseSteps(
  body: Record<string, unknown>,
): { kind: TaskStepKind; instruction: string }[] {
  return listOf(body, "steps").map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new DomainError("invalid", "工程はオブジェクトです");
    }
    const step = item as Record<string, unknown>;
    return {
      kind: oneOf(stringOf(step, "kind"), TASK_STEP_KINDS, "工程の種類"),
      instruction: stringOf(step, "instruction"),
    };
  });
}

function parseUsages(body: Record<string, unknown>): {
  model: EmployeeAiModelName;
  inputTokens: number;
  outputTokens: number;
  costYen: number;
}[] {
  return listOf(body, "usages").map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new DomainError("invalid", "使用量はオブジェクトです");
    }
    const usage = item as Record<string, unknown>;
    return {
      model: oneOf(
        stringOf(usage, "model"),
        EMPLOYEE_AI_MODEL_NAMES,
        "AI の名前",
      ),
      inputTokens: integerOf(usage, "inputTokens"),
      outputTokens: integerOf(usage, "outputTokens"),
      costYen: integerOf(usage, "costYen"),
    };
  });
}

function parseFindings(
  body: Record<string, unknown>,
): { body: string; line: number | null }[] {
  return listOf(body, "findings").map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new DomainError("invalid", "指摘はオブジェクトです");
    }
    const finding = item as Record<string, unknown>;
    const line = finding.line;
    if (
      line !== null &&
      (typeof line !== "number" || !Number.isInteger(line))
    ) {
      throw new DomainError("invalid", "指摘の行は整数か null です");
    }
    return { body: stringOf(finding, "body"), line };
  });
}

function matchPath(
  pathname: string,
  method: string,
): { name: string; params: string[] } | null {
  const routes: { method: string; pattern: RegExp; name: string }[] = [
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/employees\/([^/]+)\/claim$/,
      name: "claim",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/employees\/([^/]+)\/ai-model$/,
      name: "employeeAiModel",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)$/,
      name: "findTask",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/steps$/,
      name: "planSteps",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/steps$/,
      name: "listSteps",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/revision-steps$/,
      name: "planRevisionSteps",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/results$/,
      name: "listResults",
    },
    {
      method: "GET",
      pattern:
        /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/revision-requests$/,
      name: "listRevisionRequests",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/steps\/([^/]+)\/runs$/,
      name: "startRun",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/steps\/([^/]+)\/runs$/,
      name: "listRuns",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/runs\/([^/]+)\/finish$/,
      name: "finishRun",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/reopen$/,
      name: "reopen",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/results$/,
      name: "recordResult",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/results\/([^/]+)\/reviews$/,
      name: "recordReview",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/results\/([^/]+)\/reviews$/,
      name: "listReviews",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/results\/([^/]+)\/deliver$/,
      name: "deliver",
    },
    {
      method: "POST",
      pattern: /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/consultations$/,
      name: "consult",
    },
    {
      method: "POST",
      pattern:
        /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/operator-consultations\/([^/]+)\/answer$/,
      name: "answerOperatorConsultation",
    },
    {
      method: "GET",
      pattern:
        /^\/runner\/tenants\/([^/]+)\/tasks\/([^/]+)\/operator-consultation-messages$/,
      name: "listOperatorConsultationMessages",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/budget$/,
      name: "budget",
    },
    {
      method: "GET",
      pattern: /^\/runner\/tenants\/([^/]+)\/ai-usage-costs$/,
      name: "usageCosts",
    },
  ];
  for (const route of routes) {
    const match = route.pattern.exec(pathname);
    if (match && route.method === method) {
      return {
        name: route.name,
        params: match.slice(1).map((part) => decodeURIComponent(part)),
      };
    }
  }
  return null;
}

export async function handleRunnerRoute(
  request: Request,
  deps: RunnerRouteDependencies,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(RUNNER_PREFIX)) {
    return null;
  }
  if (!isAuthorized(request, deps.token)) {
    return responseJson({ error: "unauthorized" }, 401);
  }
  const route = matchPath(url.pathname, request.method);
  if (!route) {
    return responseJson({ error: "not found" }, 404);
  }
  const [tenantId = "", secondId = "", thirdId = ""] = route.params;
  const usecaseDependencies = {
    repository: deps.repository,
    tasks: deps.tasks,
    now: deps.now,
    newId: deps.newId,
    tenantBenefits: deps.repository,
    operatorNoticeMailer: deps.operatorNoticeMailer,
    operatorEmail: deps.operatorEmail,
  };
  try {
    switch (route.name) {
      case "employeeAiModel":
        return responseJson(
          {
            aiModel: await deps.repository.findEmployeeSelectedAiModel(
              tenantId,
              secondId,
            ),
          },
          200,
        );
      case "claim": {
        const claimed = await claimNextTask(usecaseDependencies, {
          tenantId,
          employeeId: secondId,
        });
        return responseJson(
          claimed
            ? { task: claimed.task, steps: claimed.steps }
            : { task: null, steps: [] },
          200,
        );
      }
      case "findTask": {
        const task = await deps.repository.findTask(tenantId, secondId);
        if (!task) {
          throw new DomainError("not_found", "仕事が見つかりません");
        }
        return responseJson({ task }, 200);
      }
      case "planSteps": {
        const body = await readObject(request);
        const steps = await planTaskSteps(usecaseDependencies, {
          tenantId,
          taskId: secondId,
          estimatedMinutes: integerOf(body, "estimatedMinutes"),
          steps: parseSteps(body),
        });
        return responseJson({ steps }, 200);
      }
      case "listSteps":
        return responseJson(
          { steps: await deps.repository.listSteps(tenantId, secondId) },
          200,
        );
      case "planRevisionSteps": {
        const body = await readObject(request);
        const steps = await planTaskRevisionSteps(usecaseDependencies, {
          tenantId,
          taskId: secondId,
          estimatedMinutes: integerOf(body, "estimatedMinutes"),
          steps: parseSteps(body),
          revisionRequestIds: stringListOf(body, "revisionRequestIds"),
        });
        return responseJson({ steps }, 200);
      }
      case "listResults":
        return responseJson(
          { results: await deps.repository.listResults(tenantId, secondId) },
          200,
        );
      case "listRevisionRequests":
        return responseJson(
          {
            requests: await deps.repository.listRevisionRequests(
              tenantId,
              secondId,
            ),
          },
          200,
        );
      case "answerOperatorConsultation": {
        const body = await readObject(request);
        const answered = await new OperatorConsultationAnswerUseCase(
          usecaseDependencies,
        ).execute({
          actor: RUNNER_OPERATOR_ACTOR,
          operatorConsultationId: thirdId,
          body: stringOf(body, "body"),
          decision: "proceed",
          customerQuestion: null,
        });
        return responseJson({ consultation: answered.consultation }, 200);
      }
      case "listOperatorConsultationMessages":
        return responseJson(
          {
            messages: await deps.repository.listOperatorConsultationMessages(
              tenantId,
              secondId,
            ),
          },
          200,
        );
      case "startRun": {
        const run = await startTaskStepRun(usecaseDependencies, {
          tenantId,
          taskStepId: secondId,
        });
        return responseJson({ run }, 200);
      }
      case "listRuns":
        return responseJson(
          { runs: await deps.repository.listStepRuns(tenantId, secondId) },
          200,
        );
      case "finishRun": {
        const body = await readObject(request);
        const run = await finishTaskStepRun(usecaseDependencies, {
          tenantId,
          taskStepRunId: secondId,
          outcome: oneOf(
            stringOf(body, "outcome"),
            ["passed", "failed"] as const,
            "結果",
          ),
          result: stringOf(body, "result"),
          error: body.error === null ? null : stringOf(body, "error"),
          usages: parseUsages(body),
        });
        return responseJson({ run }, 200);
      }
      case "reopen": {
        const body = await readObject(request);
        await reopenTaskSteps(usecaseDependencies, {
          tenantId,
          taskId: secondId,
          taskStepIds: stringListOf(body, "taskStepIds"),
        });
        return responseJson({}, 200);
      }
      case "recordResult": {
        const body = await readObject(request);
        const result = await recordTaskResult(usecaseDependencies, {
          tenantId,
          taskId: secondId,
          body: stringOf(body, "body"),
          sources: stringListOf(body, "sources"),
        });
        return responseJson({ result }, 200);
      }
      case "recordReview": {
        const body = await readObject(request);
        const review = await recordTaskResultReview(usecaseDependencies, {
          tenantId,
          taskResultId: secondId,
          reviewer: stringOf(body, "reviewer"),
          passed: booleanOf(body, "passed"),
          findings: parseFindings(body),
        });
        return responseJson({ review }, 200);
      }
      case "listReviews":
        return responseJson(
          {
            reviews: await deps.repository.listResultReviews(
              tenantId,
              secondId,
            ),
          },
          200,
        );
      case "deliver": {
        const body = await readObject(request);
        const result = await deliverTaskResult(usecaseDependencies, {
          tenantId,
          taskResultId: secondId,
          requiredReviewers: stringListOf(body, "requiredReviewers"),
          revisionRequestIds: stringListOf(body, "revisionRequestIds"),
        });
        return responseJson({ result }, 200);
      }
      case "consult": {
        const body = await readObject(request);
        const consultation = await raiseOperatorConsultation(
          usecaseDependencies,
          {
            tenantId,
            taskId: secondId,
            reason: oneOf(
              stringOf(body, "reason"),
              OPERATOR_CONSULTATION_REASONS,
              "相談の理由",
            ),
            body: stringOf(body, "body"),
            usages: parseUsages(body),
          },
        );
        return responseJson({ consultation }, 200);
      }
      case "budget": {
        return responseJson(
          { budget: await deps.repository.findTenantBudget(tenantId) },
          200,
        );
      }
      case "usageCosts": {
        const from = url.searchParams.get("from");
        const to = url.searchParams.get("to");
        const range =
          from && to
            ? { fromIso: from, toIso: to }
            : jstMonthRangeIso(deps.now());
        return responseJson(
          {
            rows: await deps.repository.listAiUsageCosts(
              tenantId,
              range.fromIso,
              range.toIso,
            ),
          },
          200,
        );
      }
      default:
        return responseJson({ error: "not found" }, 404);
    }
  } catch (error) {
    if (error instanceof DomainError) {
      return responseJson(
        { error: error.message },
        STATUS_OF_ERROR[error.kind],
      );
    }
    throw error;
  }
}
