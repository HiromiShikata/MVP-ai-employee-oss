import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { employeeAiPricesOf } from "@/adapter/ai/employeeAiPriceFile";
import {
  DockerTaskWorkspaceFactory,
  dockerCommandExec,
} from "@/adapter/workspace/dockerTaskWorkspace";
import type { TaskWorkspaceFactory } from "@/domain/usecase/adapter-interface/taskWorkspace";
import { officeTaskPipelinesOf } from "../occupationCatalog/officeTaskPipeline";
import { OCCUPATION_CATALOG } from "../occupationCatalog/roles";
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
  const pipelines: TaskPipeline[] = [
    ...(JSON.parse(
      readFileSync(requiredEnv("RUNNER_PIPELINES_PATH"), "utf8"),
    ) as TaskPipeline[]),
    ...officeTaskPipelinesOf(OCCUPATION_CATALOG),
  ];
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
  const dependencies: EmployeeRunnerDependencies = {
    gateway: new HttpRunnerGateway({
      baseUrl: requiredEnv("RUNNER_BASE_URL"),
      token: requiredEnv("RUNNER_TOKEN"),
    }),
    models: employeeAiModelsFromEnvironment(process.env, prices),
    workspaces,
    pipelines,
    now: () => new Date(),
    log: (line) => console.error(line),
  };
  const outcome = await runEmployeeLoop(dependencies, { tenantId, employeeId });
  console.log(JSON.stringify(outcome));
}

void main();
