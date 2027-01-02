import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
import type { EmployeeAiModel } from "@/domain/usecase/adapter-interface/employeeAiModel";
import { employeeRunnerSweep } from "@/domain/usecase/employeeRunnerSweepUseCase";
import type { EmployeeRunnerWaker } from "@/domain/usecase/taskDependencies";
import type { TaskRunnerDependencies } from "@/domain/usecase/taskRunnerUseCase";
import { employeeAiModelsFromEnvironment } from "../../runner/employeeAiModelsFromEnvironment";
import type { TaskPipeline } from "../../runner/taskPipelines";
import { taskPipelinesOfJson } from "../../runner/taskPipelines";
import type { EmployeeAiPrice } from "../ai/employeeAiPrice";
import { employeeAiPricesFromJson } from "../ai/employeeAiPriceParser";
import type { ErrorReportEnv } from "../error-report/reportUnhandledError";
import { reportUnhandledError } from "../error-report/reportUnhandledError";
import { type MailerEnv, mailerOf } from "../mail/mailerOf";
import { D1TaskRepository } from "../repository/d1/d1TaskRepository";
import { D1TaskRunnerRepository } from "../repository/d1/d1TaskRunnerRepository";
import type { EmployeeRunner } from "./employeeRunner";
import type { TaskContainer } from "./taskContainer";

export type RunnerVariables = MailerEnv &
  ErrorReportEnv & {
    DB: D1Database;
    ENVIRONMENT?: string;
    OPERATOR_EMAIL?: string;
    EMPLOYEE_AI_PROVIDER?: string;
    OPENAI_API_KEY?: string;
    OPENAI_BASE_URL?: string;
    ANTHROPIC_API_KEY?: string;
    ANTHROPIC_BASE_URL?: string;
    RUNNER_PRICES_JSON?: string;
    RUNNER_PIPELINES_JSON?: string;
    SCRIPTED_WORK_DELAY_MS?: string;
    RUNNER_WATCHDOG_MS?: string;
  };

export type RunnerBindings = RunnerVariables & {
  EMPLOYEE_RUNNER: DurableObjectNamespace<EmployeeRunner>;
  TASK_CONTAINER: DurableObjectNamespace<TaskContainer>;
};

export function taskRunnerDependenciesOf(
  env: RunnerVariables,
): TaskRunnerDependencies {
  const repository = new D1TaskRunnerRepository(env.DB);
  return {
    repository,
    tasks: new D1TaskRepository(env.DB),
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
    tenantBenefits: repository,
    operatorNoticeMailer: mailerOf(env),
    operatorEmail: env.OPERATOR_EMAIL ?? null,
  };
}

export function employeeAiModelsOf(
  env: RunnerVariables,
  scriptedModel: EmployeeAiModel,
): Record<EmployeeAiModelName, EmployeeAiModel> {
  const prices: Record<string, EmployeeAiPrice> = env.RUNNER_PRICES_JSON
    ? employeeAiPricesFromJson(env.RUNNER_PRICES_JSON, "RUNNER_PRICES_JSON")
    : {};
  return employeeAiModelsFromEnvironment(
    {
      ENVIRONMENT: env.ENVIRONMENT,
      EMPLOYEE_AI_PROVIDER: env.EMPLOYEE_AI_PROVIDER,
      OPENAI_API_KEY: env.OPENAI_API_KEY,
      OPENAI_BASE_URL: env.OPENAI_BASE_URL,
      ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
      ANTHROPIC_BASE_URL: env.ANTHROPIC_BASE_URL,
    },
    prices,
    scriptedModel,
  );
}

export function taskPipelinesOf(env: RunnerVariables): TaskPipeline[] {
  return taskPipelinesOfJson(env.RUNNER_PIPELINES_JSON ?? "[]");
}

export async function runEmployeeRunnerSweep(
  env: RunnerVariables & {
    EMPLOYEE_RUNNER: DurableObjectNamespace<EmployeeRunner>;
  },
): Promise<void> {
  try {
    await employeeRunnerSweep({
      unfinishedWork: new D1TaskRunnerRepository(env.DB),
      waker: employeeRunnerWakerOf(env),
    });
  } catch (error) {
    await reportUnhandledError(env, "AI社員の定期の起こし", error);
  }
}

export function employeeRunnerWakerOf(
  env: RunnerVariables & {
    EMPLOYEE_RUNNER: DurableObjectNamespace<EmployeeRunner>;
  },
): EmployeeRunnerWaker {
  return {
    wake: async (tenantId, employeeId) => {
      try {
        await env.EMPLOYEE_RUNNER.getByName(`${tenantId}/${employeeId}`).wake(
          tenantId,
          employeeId,
        );
      } catch (error) {
        await reportUnhandledError(env, "AI社員の仕事を起こす", error);
      }
    },
  };
}
