import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { employeeAiPricesOf } from "@/adapter/ai/employeeAiPriceFile";
import {
  DockerTaskWorkspaceFactory,
  dockerCommandExec,
} from "@/adapter/workspace/dockerTaskWorkspace";
import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
import type { EmployeeAiModel } from "@/domain/usecase/adapter-interface/employeeAiModel";
import type { TaskWorkspaceFactory } from "@/domain/usecase/adapter-interface/taskWorkspace";
import {
  AiCostLimitedEmployeeAiModel,
  AiCostLimitReachedError,
} from "@/domain/usecase/aiCostLimitedEmployeeAiModel";
import { employeeAiModelsFromEnvironment } from "./employeeAiModelsFromEnvironment";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
} from "./employeeRunnerLoop";
import { HttpRunnerGateway } from "./httpRunnerGateway";
import type { TaskPipeline } from "./taskPipelines";

const WORKSPACE_IMAGE = "node:26";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`環境変数 ${name} が必要です`);
  }
  return value;
}

async function main(): Promise<void> {
  const tenantId = requiredEnv("RUNNER_TENANT_ID");
  const employeeId = requiredEnv("RUNNER_EMPLOYEE_ID");
  const pipelines = JSON.parse(
    readFileSync(requiredEnv("RUNNER_PIPELINES_PATH"), "utf8"),
  ) as TaskPipeline[];
  const workspaces: TaskWorkspaceFactory = new DockerTaskWorkspaceFactory({
    image: WORKSPACE_IMAGE,
    hostRoot: mkdtempSync(join(tmpdir(), "aiemp-runner-")),
    exec: dockerCommandExec,
    memory: "4g",
    cpus: "2",
  });
  const prices = process.env.RUNNER_PRICES_PATH
    ? employeeAiPricesOf(process.env.RUNNER_PRICES_PATH)
    : {};
  const gateway = new HttpRunnerGateway({
    baseUrl: requiredEnv("RUNNER_BASE_URL"),
    token: requiredEnv("RUNNER_TOKEN"),
  });
  const models = employeeAiModelsFromEnvironment(process.env, prices);
  const limitModel = (model: EmployeeAiModel): EmployeeAiModel =>
    new AiCostLimitedEmployeeAiModel({
      inner: model,
      isCallAllowed: () => gateway.isAiCallAllowed(tenantId),
    });
  const limitedModels: Record<EmployeeAiModelName, EmployeeAiModel> = {
    "gpt-6-luna": limitModel(models["gpt-6-luna"]),
    "gpt-6.1-terra": limitModel(models["gpt-6.1-terra"]),
    "claude-sonnet-5.6": limitModel(models["claude-sonnet-5.6"]),
    scripted: limitModel(models.scripted),
  };
  const dependencies: EmployeeRunnerDependencies = {
    gateway,
    models: limitedModels,
    workspaces,
    pipelines,
    now: () => new Date(),
    log: (line) => console.error(line),
  };
  let outcome: Awaited<ReturnType<typeof runEmployeeLoop>>;
  try {
    outcome = await runEmployeeLoop(dependencies, { tenantId, employeeId });
  } catch (error) {
    if (!(error instanceof AiCostLimitReachedError)) throw error;
    await gateway.holdWorkingTaskForAiCostLimit(tenantId, employeeId);
    dependencies.log("AI cost limit reached; working task held");
    return;
  }
  console.log(JSON.stringify(outcome));
}

void main();
