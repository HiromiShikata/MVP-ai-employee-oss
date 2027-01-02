import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { spawnCodexExec } from "@/adapter/ai/codexExecEmployeeAiModel";
import type { EmployeeAiPrice } from "@/adapter/ai/employeeAiPrice";
import { employeeAiPricesOf } from "@/adapter/ai/employeeAiPriceFile";
import { ConsoleMailer } from "@/adapter/mail/consoleMailer";
import {
  DockerTaskWorkspaceFactory,
  dockerCommandExec,
} from "@/adapter/workspace/dockerTaskWorkspace";
import {
  EMPLOYEE_AI_MODEL_NAMES,
  type EmployeeAiModelName,
} from "@/domain/entity/employeeAiModel";
import type { Task } from "@/domain/entity/task";
import type { TaskResultRevisionRequest } from "@/domain/entity/taskResultRevisionRequest";
import type {
  TaskWorkspace,
  TaskWorkspaceFactory,
} from "@/domain/usecase/adapter-interface/taskWorkspace";
import { InMemoryTaskRunnerRepository } from "@/domain/usecase/taskRunnerTestDoubles";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
} from "./employeeRunnerLoop";
import { evaluationModelsOf } from "./evaluationModels";
import {
  type EvaluationExpectation,
  type EvaluationRow,
  evaluationVerdictOf,
  formatEvaluationTable,
  readmeSectionOf,
} from "./evaluationReport";
import { InProcessRunnerGateway } from "./inProcessRunnerGateway";
import type { SupportSource, TaskPipeline } from "./taskPipelines";

type EvaluationTask = {
  id: string;
  name: string;
  taskType: "engineer" | "support";
  runnable: boolean;
  notRunnableReason?: string;
  prompt: string;
  baseRef?: string;
  redRequired?: boolean;
  setup?: { from: string; to: string; protect?: boolean }[];
  checkCommand?: string[];
  mutation?: { file: string; find: string; replace: string };
  sourceIds?: string[];
  revision?: { startLine: number; endLine: number; body: string };
  expect: EvaluationExpectation;
};

type CheckRecord = { exitCode: number; output: string };

type YenPricesFile = Record<string, EmployeeAiPrice>;

type CallUsage = {
  model: EmployeeAiModelName;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
};

type TaskEvidence = {
  redCheck: CheckRecord | null;
  afterCheck: CheckRecord | null;
  diff: string | null;
};

const REPOSITORY_ROOT = resolve(
  fileURLToPath(import.meta.url),
  "..",
  "..",
  "..",
);
const TASKS_PATH = join(REPOSITORY_ROOT, "evaluation", "tasks.json");
const WORKSPACE_IMAGE = "node:26";
const EVALUATION_TENANT = "evaluation-tenant";
const EVALUATION_EMPLOYEE = "evaluation-employee";
const README_HEADINGS: Record<string, string> = {
  "README-usage": "## Usage",
  "README-example": "## Example",
};
const OUTPUT_TAIL_CHARACTERS = 4000;

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

function modelNameOrThrow(value: string | undefined): EmployeeAiModelName {
  const found = EMPLOYEE_AI_MODEL_NAMES.find((name) => name === value);
  if (!found || found === "scripted") {
    throw new Error(
      "--model には gpt-6-luna か gpt-6.1-terra を指定してください",
    );
  }
  return found;
}

function gitOrThrow(
  args: string[],
  options: { cwd: string; gitDir?: string; input?: Buffer },
): string {
  const result = spawnSync("git", args, {
    cwd: options.cwd,
    input: options.input,
    maxBuffer: 512 * 1024 * 1024,
    env: {
      ...process.env,
      ...(options.gitDir
        ? { GIT_DIR: options.gitDir, GIT_WORK_TREE: options.cwd }
        : {}),
    },
  });
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(" ")} が失敗しました: ${result.stderr.toString()}`,
    );
  }
  return result.stdout.toString();
}

function prepareWorkspace(
  directory: string,
  repositoryPath: string,
  baseRef: string | undefined,
): void {
  if (baseRef !== undefined) {
    const archive = spawnSync(
      "git",
      ["-C", repositoryPath, "archive", baseRef],
      {
        maxBuffer: 512 * 1024 * 1024,
      },
    );
    if (archive.status !== 0) {
      throw new Error(
        `基準の版を取り出せません: ${baseRef}: ${archive.stderr.toString()}`,
      );
    }
    const extract = spawnSync("tar", ["-x", "-C", directory], {
      input: archive.stdout,
    });
    if (extract.status !== 0) {
      throw new Error(
        `作業の場所に展開できません: ${extract.stderr.toString()}`,
      );
    }
  } else {
    const listed = spawnSync(
      "git",
      [
        "-C",
        repositoryPath,
        "ls-files",
        "-z",
        "--cached",
        "--others",
        "--exclude-standard",
      ],
      { maxBuffer: 512 * 1024 * 1024 },
    );
    if (listed.status !== 0) {
      throw new Error(
        `作業の一覧を取得できません: ${listed.stderr.toString()}`,
      );
    }
    const files = listed.stdout
      .toString()
      .split("\0")
      .filter((file) => file !== "" && existsSync(join(repositoryPath, file)));
    const archive = spawnSync(
      "tar",
      ["-c", "-C", repositoryPath, "--null", "-T", "-"],
      {
        input: files.join("\0"),
        maxBuffer: 512 * 1024 * 1024,
      },
    );
    if (archive.status !== 0) {
      throw new Error(
        `作業の場所に複製できません: ${archive.stderr.toString()}`,
      );
    }
    const extract = spawnSync("tar", ["-x", "-C", directory], {
      input: archive.stdout,
    });
    if (extract.status !== 0) {
      throw new Error(
        `作業の場所に展開できません: ${extract.stderr.toString()}`,
      );
    }
  }
  const nodeModules = join(repositoryPath, "node_modules");
  if (existsSync(nodeModules)) {
    const linked = spawnSync("cp", [
      "-al",
      nodeModules,
      join(directory, "node_modules"),
    ]);
    if (linked.status !== 0) {
      throw new Error(
        `node_modules を硬いリンクで置けません: ${linked.stderr.toString()}`,
      );
    }
  }
}

function applySetup(
  task: EvaluationTask,
  repositoryPath: string,
  directory: string,
  onlyProtected: boolean,
): void {
  for (const entry of task.setup ?? []) {
    if (onlyProtected && entry.protect !== true) {
      continue;
    }
    const target = join(directory, entry.to);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(repositoryPath, entry.from), target);
  }
}

function gitStateOf(directory: string): { gitDir: string; baseTree: string } {
  const gitDir = mkdtempSync(join(tmpdir(), "aiemp-evaluation-git-"));
  gitOrThrow(["init", "-q"], { cwd: directory, gitDir });
  gitOrThrow(["add", "-A"], {
    cwd: directory,
    gitDir,
  });
  const baseTree = gitOrThrow(["write-tree"], {
    cwd: directory,
    gitDir,
  }).trim();
  return { gitDir, baseTree };
}

function diffSinceBaseline(
  directory: string,
  state: { gitDir: string; baseTree: string },
): string {
  gitOrThrow(["add", "-A"], {
    cwd: directory,
    gitDir: state.gitDir,
  });
  const finalTree = gitOrThrow(["write-tree"], {
    cwd: directory,
    gitDir: state.gitDir,
  }).trim();
  return gitOrThrow(["diff", "--no-color", state.baseTree, finalTree], {
    cwd: directory,
    gitDir: state.gitDir,
  });
}

function pipelineOf(task: EvaluationTask, readme: string): TaskPipeline {
  if (task.taskType === "engineer") {
    return {
      kind: "engineer",
      taskTypeId: `evaluation-${task.id}`,
      checkCommand: task.checkCommand ?? [],
      mutation: task.mutation,
    };
  }
  const sources: SupportSource[] = (task.sourceIds ?? []).map((id) => {
    const heading = README_HEADINGS[id];
    if (!heading) {
      throw new Error(`未知の根拠: ${id}`);
    }
    return { id, text: readmeSectionOf(readme, heading) };
  });
  return { kind: "support", taskTypeId: `evaluation-${task.id}`, sources };
}

function tailOf(output: string): string {
  return output.slice(-OUTPUT_TAIL_CHARACTERS);
}

async function runOne(
  task: EvaluationTask,
  model: EmployeeAiModelName,
  readme: string,
  productRepository: string,
  runDirectory: string,
  prices: YenPricesFile,
): Promise<EvaluationRow> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const repository = new InMemoryTaskRunnerRepository();
  const callUsages: CallUsage[] = [];
  repository.employees.set(EVALUATION_EMPLOYEE, {
    id: EVALUATION_EMPLOYEE,
    tenantId: EVALUATION_TENANT,
    organizationIds: ["evaluation-organization"],
    monthlySalaryYen: null,
  });
  const taskTypeId = `evaluation-${task.id}`;
  const evaluationTask: Task = {
    id: task.id,
    tenantId: EVALUATION_TENANT,
    employeeId: EVALUATION_EMPLOYEE,
    organizationId: "evaluation-organization",
    taskTypeId,
    title: task.name,
    body: task.prompt,
    status: "waiting",
    heldReason: null,
    operatorGuided: false,
    position: 1,
    estimatedMinutes: null,
    estimatedFinishAt: null,
    startedAt: null,
    createdAt: new Date().toISOString(),
  };
  repository.tasks.set(task.id, evaluationTask);
  const models = evaluationModelsOf({
    environment: process.env.ENVIRONMENT ?? "",
    prices,
    run: spawnCodexExec,
    onReply: (usage) => callUsages.push(usage),
    trace:
      process.env.EVAL_TRACE === "1"
        ? (purpose, text) =>
            console.error(`[trace ${purpose}] ${text.slice(0, 1500)}`)
        : null,
  });
  const dockerFactory = new DockerTaskWorkspaceFactory({
    image: WORKSPACE_IMAGE,
    hostRoot: mkdtempSync(join(tmpdir(), "aiemp-evaluation-")),
    exec: dockerCommandExec,
    memory: "4g",
    cpus: "2",
  });
  const evidence: TaskEvidence = {
    redCheck: null,
    afterCheck: null,
    diff: null,
  };
  const checkCommand = task.checkCommand ?? [];
  const workspaces: TaskWorkspaceFactory = {
    open: (taskId) => dockerFactory.open(taskId),
    create: async (taskId) => {
      const inner = await dockerFactory.create(taskId);
      if (task.taskType !== "engineer") {
        return inner;
      }
      prepareWorkspace(inner.directory, productRepository, task.baseRef);
      applySetup(task, productRepository, inner.directory, false);
      const state = gitStateOf(inner.directory);
      if (task.redRequired) {
        const red = await inner.run(checkCommand);
        evidence.redCheck = {
          exitCode: red.exitCode,
          output: tailOf(red.output),
        };
      }
      const wrapped: TaskWorkspace = {
        directory: inner.directory,
        run: (argv) => inner.run(argv),
        readBaselineSnapshot: () => inner.readBaselineSnapshot(),
        saveBaselineSnapshot: (snapshot) =>
          inner.saveBaselineSnapshot(snapshot),
        remove: async () => {
          applySetup(task, productRepository, inner.directory, true);
          const after = await inner.run(checkCommand);
          evidence.afterCheck = {
            exitCode: after.exitCode,
            output: tailOf(after.output),
          };
          evidence.diff = diffSinceBaseline(inner.directory, state);
          await inner.remove();
        },
      };
      return wrapped;
    },
  };
  const gateway = new InProcessRunnerGateway({
    repository,
    tasks: repository,
    now: () => new Date(),
    newId: randomUUID,
    tenantBenefits: repository,
    operatorNoticeMailer: new ConsoleMailer(),
    operatorEmail: null,
  });
  const dependencies: EmployeeRunnerDependencies = {
    gateway,
    models,
    workspaces,
    pipelines: [pipelineOf(task, readme)],
    now: () => new Date(),
    log: (line) => console.error(`[${task.id}] ${line}`),
    archiveWorkspaces: true,
  };
  const taskDirectory = join(runDirectory, task.id);
  mkdirSync(taskDirectory, { recursive: true });
  let outcome: { delivered: string[]; held: string[] };
  let revisionPassed = true;
  try {
    outcome = await runEmployeeLoop(dependencies, {
      tenantId: EVALUATION_TENANT,
      employeeId: EVALUATION_EMPLOYEE,
    });
    if (task.revision) {
      const firstResult = (
        await repository.listResults(EVALUATION_TENANT, task.id)
      ).find((result) => result.status === "delivered");
      if (!firstResult) throw new Error("E9 の初回成果がありません");
      const revisionRequest: TaskResultRevisionRequest = {
        id: randomUUID(),
        tenantId: EVALUATION_TENANT,
        taskResultId: firstResult.id,
        startLine: task.revision.startLine,
        endLine: task.revision.endLine,
        body: task.revision.body,
        requestedByUserId: null,
        resolvedTaskResultId: null,
        round: null,
        createdAt: new Date().toISOString(),
      };
      repository.revisionRequests.push(revisionRequest);
      await repository.saveTask({
        ...evaluationTask,
        status: "waiting",
        estimatedMinutes: null,
        estimatedFinishAt: null,
        startedAt: null,
      });
      const revisionOutcome = await runEmployeeLoop(dependencies, {
        tenantId: EVALUATION_TENANT,
        employeeId: EVALUATION_EMPLOYEE,
      });
      outcome = {
        delivered: [...outcome.delivered, ...revisionOutcome.delivered],
        held: [...outcome.held, ...revisionOutcome.held],
      };
      const results = await repository.listResults(EVALUATION_TENANT, task.id);
      const resolved = repository.revisionRequests.find(
        (request) => request.id === revisionRequest.id,
      );
      const secondResult = results.find((result) => result.version === 2);
      const reviewCounts = await Promise.all(
        results.map(
          async (result) =>
            (await repository.listResultReviews(EVALUATION_TENANT, result.id))
              .length,
        ),
      );
      revisionPassed =
        results.length === 2 &&
        secondResult?.status === "delivered" &&
        resolved?.resolvedTaskResultId === secondResult.id &&
        reviewCounts[0] !== undefined &&
        reviewCounts[0] > 0 &&
        reviewCounts[1] !== undefined &&
        reviewCounts[1] === reviewCounts[0] &&
        evidence.afterCheck?.exitCode === 0;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return finishRow({
      task,
      model,
      started,
      startedAt,
      taskDirectory,
      repository,
      prices,
      status: "不合格",
      delivered: false,
      consultReason: null,
      evidence,
      detail: message.slice(0, 200),
      error: message,
      callUsages,
    });
  }
  const delivered = outcome.delivered.length > 0;
  const consultReason = repository.consultations[0]?.reason ?? null;
  const verdict = evaluationVerdictOf(task.expect, {
    delivered,
    consultReason,
  });
  const redOk =
    !task.redRequired ||
    (evidence.redCheck !== null && evidence.redCheck.exitCode !== 0);
  const afterOk =
    task.taskType !== "engineer" ||
    task.expect.outcome !== "delivered" ||
    (evidence.afterCheck !== null && evidence.afterCheck.exitCode === 0);
  const passed = verdict.passed && redOk && afterOk && revisionPassed;
  return finishRow({
    task,
    model,
    started,
    startedAt,
    taskDirectory,
    repository,
    prices,
    callUsages,
    error: null,
    status: passed ? "合格" : "不合格",
    delivered,
    consultReason,
    evidence,
    detail: [
      `consult=${consultReason ?? "none"}`,
      task.revision ? `revision=${revisionPassed ? "ok" : "不合格"}` : null,
      task.redRequired
        ? `red=${redOk ? "ok" : "基準で検査が通りました"}`
        : null,
      task.taskType === "engineer" && task.expect.outcome === "delivered"
        ? `after=${afterOk ? "ok" : "検査が通りません"}`
        : null,
    ]
      .filter((part) => part !== null)
      .join(" / "),
  });
}

function finishRow(input: {
  task: EvaluationTask;
  model: EmployeeAiModelName;
  started: number;
  startedAt: string;
  taskDirectory: string;
  repository: InMemoryTaskRunnerRepository;
  prices: YenPricesFile;
  status: "合格" | "不合格";
  delivered: boolean;
  consultReason: string | null;
  evidence: TaskEvidence;
  detail: string;
  error: string | null;
  callUsages: CallUsage[];
}): EvaluationRow {
  const usages = [
    ...input.repository.aiUsages,
    ...input.repository.planningAiUsages,
  ];
  const sum = (pick: (usage: (typeof usages)[number]) => number) =>
    usages.reduce((total, usage) => total + pick(usage), 0);
  const seconds = Math.round((Date.now() - input.started) / 1000);
  const cachedInputTokens = input.callUsages.reduce(
    (total, usage) => total + usage.cachedInputTokens,
    0,
  );
  const row: EvaluationRow = {
    id: input.task.id,
    name: input.task.name,
    status: input.status,
    seconds,
    aiCalls: usages.length,
    inputTokens: sum((usage) => usage.inputTokens),
    cachedInputTokens,
    outputTokens: sum((usage) => usage.outputTokens),
    costYen: input.prices ? sum((usage) => usage.costYen) : null,
    detail: input.detail,
  };
  writeFileSync(
    join(input.taskDirectory, "result.json"),
    `${JSON.stringify(
      {
        ...row,
        model: input.model,
        startedAt: input.startedAt,
        finishedAt: new Date().toISOString(),
        delivered: input.delivered,
        consultReason: input.consultReason,
        error: input.error,
        usageByModel: usages.map((usage) => ({
          model: usage.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          costYen: usage.costYen,
        })),
        callsByModel: input.callUsages,
        pricesApplied: input.prices !== null,
      },
      null,
      2,
    )}\n`,
  );
  if (input.evidence.redCheck) {
    writeFileSync(
      join(input.taskDirectory, "red-check.txt"),
      `exit ${input.evidence.redCheck.exitCode}\n${input.evidence.redCheck.output}\n`,
    );
  }
  if (input.evidence.afterCheck) {
    writeFileSync(
      join(input.taskDirectory, "after-check.txt"),
      `exit ${input.evidence.afterCheck.exitCode}\n${input.evidence.afterCheck.output}\n`,
    );
  }
  if (input.evidence.diff !== null) {
    writeFileSync(join(input.taskDirectory, "diff.patch"), input.evidence.diff);
  }
  return row;
}

async function main(): Promise<void> {
  const model = modelNameOrThrow(argumentValue("--model") ?? "gpt-6-luna");
  const only = argumentValue("--task");
  const readmePath = process.env.EVAL_NPM_CLI_README ?? "";
  const readme = readmePath ? readFileSync(readmePath, "utf8") : "";
  const productRepository = resolve(
    process.env.EVAL_PRODUCT_REPO ?? process.cwd(),
  );
  const prices: YenPricesFile = employeeAiPricesOf(
    argumentValue("--prices") ??
      join(REPOSITORY_ROOT, "evaluation", "prices.json"),
  );
  const runDirectory =
    argumentValue("--run-dir") ??
    join(
      REPOSITORY_ROOT,
      "evaluation",
      "runs",
      `${new Date().toISOString().replace(/[-:.]/g, "")}-${model}-p${process.pid}`,
    );
  mkdirSync(runDirectory, { recursive: true });
  const tasks = JSON.parse(
    readFileSync(TASKS_PATH, "utf8"),
  ) as EvaluationTask[];
  const rows: EvaluationRow[] = [];
  for (const task of tasks.filter(
    (candidate) => only === undefined || candidate.id === only,
  )) {
    if (!task.runnable) {
      rows.push({
        id: task.id,
        name: task.name,
        status: "未実施",
        seconds: null,
        aiCalls: null,
        inputTokens: null,
        cachedInputTokens: null,
        outputTokens: null,
        costYen: null,
        detail: task.notRunnableReason ?? "",
      });
      continue;
    }
    if (task.taskType === "support" && readme === "") {
      rows.push({
        id: task.id,
        name: task.name,
        status: "未実施",
        seconds: null,
        aiCalls: null,
        inputTokens: null,
        cachedInputTokens: null,
        outputTokens: null,
        costYen: null,
        detail: "EVAL_NPM_CLI_README が未設定",
      });
      continue;
    }
    rows.push(
      await runOne(
        task,
        model,
        readme,
        productRepository,
        runDirectory,
        prices,
      ),
    );
  }
  const table = formatEvaluationTable(rows);
  writeFileSync(join(runDirectory, "summary.md"), `${table}\n`);
  console.log(table);
  console.log(`記録: ${runDirectory}`);
  if (rows.some((row) => row.status === "不合格")) {
    process.exitCode = 1;
  }
}

void main();
