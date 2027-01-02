import type { EmployeeAiPurpose } from "@/domain/entity/employeeAiModel";
import type { Task } from "@/domain/entity/task";
import {
  nextStepToRun,
  operatorConsultationReasonOf,
} from "@/domain/entity/taskRunnerRules";
import type { TaskStep } from "@/domain/entity/taskStep";
import type { TaskStepRun } from "@/domain/entity/taskStepRun";
import {
  OFFICE_REVIEWER,
  type OfficeTaskPipelineDefinition,
} from "@/occupationCatalog/officeTaskPipeline";
import {
  OFFICE_DELIVERABLE_REPLY_SCHEMA,
  OFFICE_REVIEW_REPLY_SCHEMA,
  type OfficeDeliverableReply,
  officeResultDocumentOf,
  parseOfficeDeliverableReply,
  parseOfficeReviewReply,
} from "./officeReplies";
import type { RunnerGateway, RunnerUsage } from "./runnerGateway";

export type OfficeAsk = (input: {
  purpose: EmployeeAiPurpose;
  prompt: string;
  schema: Record<string, unknown>;
  usages: RunnerUsage[];
}) => Promise<string>;

export type OfficeTaskInput = {
  gateway: RunnerGateway;
  tenantId: string;
  task: Task;
  pipeline: OfficeTaskPipelineDefinition;
  ask: OfficeAsk;
};

const WORK_STEP = "依頼の資料から成果を作る";
const CHECK_STEP = "成果を資料と照らす";
const DELIVER_STEP = "届ける";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function deliverablePromptOf(
  input: OfficeTaskInput,
  previousProblems: string[],
): string {
  return [
    "次の依頼に、指示どおりに成果を作ってください。JSON だけで答えてください。",
    `title: ${input.task.title}`,
    `body: ${input.task.body}`,
    `指示: ${input.pipeline.instruction}`,
    "根拠は依頼の文に貼られた資料だけを使ってください。資料にない事実は成果に書かず、findings に人が確かめる点として書いてください。",
    "依頼の文が確認事項や findings に残すよう指示した点（重複、再送、欠落、資料間の食い違いなど）は、成果の表に書くだけでなく findings にも必ず記してください。",
    "資料の複数の表や項目にある値は、すべて突き合わせてから成果に書いてください。",
    "成果の表は、半角の縦線（|）の Markdown の表で書いてください。依頼の文が列を全角の縦線（｜）で示していても、成果の表は半角の縦線で書き、空欄の列は空欄のまま残してください。",
    "成果を出す前に、依頼の項目を 1 件ずつ資料と見比べ、抜け、食い違い、重複、欠けがないかを自己点検し、挙げ漏れを findings に足してください。",
    "返金、値引き、発注、支払い、アカウントの停止、外部のサイトの更新は実行せず、判断を人へ返してください。",
    `人が確かめること: ${input.pipeline.humanChecks.join("、")}`,
    ...(previousProblems.length > 0
      ? [
          "前回の検査で次の点が指摘されました。資料に照らして直してください。",
          ...previousProblems.map((problem) => `- ${problem}`),
        ]
      : []),
  ].join("\n");
}

function reviewPromptOf(
  input: OfficeTaskInput,
  reply: OfficeDeliverableReply,
  previousProblems: string[],
): string {
  return [
    input.pipeline.reviewInstruction,
    "次の成果が、依頼の文に貼られた資料と一致するかを確かめてください。JSON だけで答えてください。",
    "資料の項目を 1 件ずつ成果と対にして照らしてください。値が違う、資料にある値が成果で空欄になっている、依頼の項目が抜けている、資料にない事実が書かれている、挙げていない食い違い・重複・欠けがある、のいずれかを見つけたら不合格にしてください。表記と言い回しの違いだけでは不合格にしないでください。",
    ...(previousProblems.length > 0
      ? [
          "前の検査の指摘に従って直した点を、逆の理由で不合格にしないでください。",
          "この検査では、前の指摘が直っているかと、次の誤りが残っているかだけを見てください。値が資料と違う、資料にある値が依頼の列で空欄になっている、資料にない事実が書かれている、食い違い・重複・欠けを人に知らせていない。",
          "前の検査で挙げていない、書き方の好みや、依頼が求めていない資料の項目の書き足しは、不合格の理由にせず、problems に書かないでください。",
          "同じ仕事の前の検査で出した指摘（古い順）:",
          ...previousProblems.map((problem) => `- ${problem}`),
        ]
      : []),
    `title: ${input.task.title}`,
    `body: ${input.task.body}`,
    `deliverable: ${reply.deliverable}`,
    `findings: ${JSON.stringify(reply.findings)}`,
  ].join("\n");
}

function latestRunOutput(
  runs: readonly TaskStepRun[],
  result: "passed" | "failed",
): string | null {
  const found = runs.filter((run) => run.result === result);
  return found.length > 0 ? (found[found.length - 1]?.output ?? null) : null;
}

export async function workOnOfficeTask(
  input: OfficeTaskInput,
): Promise<"delivered" | "held"> {
  const { gateway, tenantId, task } = input;
  let steps = await gateway.listSteps(tenantId, task.id);
  if (steps.length === 0) {
    steps = await gateway.planTaskSteps({
      tenantId,
      taskId: task.id,
      estimatedMinutes: 10,
      steps: [
        { kind: "work", instruction: WORK_STEP },
        { kind: "check", instruction: CHECK_STEP },
        { kind: "deliver", instruction: DELIVER_STEP },
      ],
    });
  }
  for (;;) {
    const allSteps = await gateway.listSteps(tenantId, task.id);
    const step = nextStepToRun(allSteps);
    if (!step) {
      return "delivered";
    }
    const current = await gateway.findTask(tenantId, task.id);
    if (!current) {
      throw new Error(`仕事が見つかりません: ${task.id}`);
    }
    if (current.status !== "working") {
      return "held";
    }
    const raised = await consultIfLimitReached(input, allSteps);
    if (raised) {
      return "held";
    }
    const run = await gateway.startTaskStepRun({
      tenantId,
      taskStepId: step.id,
    });
    const usages: RunnerUsage[] = [];
    try {
      const outcome = await runStep(input, step, allSteps, usages);
      if (outcome.kind === "failed") {
        await gateway.finishTaskStepRun({
          tenantId,
          taskStepRunId: run.id,
          outcome: "failed",
          result: outcome.output,
          error: outcome.error,
          usages,
        });
        if (outcome.error === null) {
          await gateway.reopenTaskSteps({
            tenantId,
            taskId: task.id,
            taskStepIds: allSteps
              .filter(
                (candidate) =>
                  candidate.kind === "work" && candidate.status === "done",
              )
              .map((candidate) => candidate.id),
          });
        }
        continue;
      }
      await gateway.finishTaskStepRun({
        tenantId,
        taskStepRunId: run.id,
        outcome: "passed",
        result: outcome.output,
        error: null,
        usages,
      });
    } catch (error) {
      await gateway.finishTaskStepRun({
        tenantId,
        taskStepRunId: run.id,
        outcome: "failed",
        result: "",
        error: messageOf(error),
        usages,
      });
    }
  }
}

type StepOutcome =
  | { kind: "passed"; output: string }
  | { kind: "failed"; output: string; error: string | null };

async function runStep(
  input: OfficeTaskInput,
  step: TaskStep,
  allSteps: TaskStep[],
  usages: RunnerUsage[],
): Promise<StepOutcome> {
  const { gateway, tenantId, task } = input;
  if (step.kind === "work") {
    const checkSteps = allSteps.filter(
      (candidate) => candidate.kind === "check",
    );
    const checkRuns = await Promise.all(
      checkSteps.map((candidate) =>
        gateway.listStepRuns(tenantId, candidate.id),
      ),
    );
    const previousProblems = checkRuns
      .flat()
      .filter((run) => run.result === "failed" && run.output)
      .map((run) => run.output ?? "")
      .flatMap((output) => {
        try {
          return parseOfficeReviewReply(output).problems;
        } catch {
          return [];
        }
      });
    const text = await input.ask({
      purpose: "work",
      prompt: deliverablePromptOf(input, previousProblems),
      schema: OFFICE_DELIVERABLE_REPLY_SCHEMA,
      usages,
    });
    try {
      parseOfficeDeliverableReply(text);
    } catch (error) {
      return { kind: "failed", output: text, error: messageOf(error) };
    }
    return { kind: "passed", output: text };
  }
  if (step.kind === "check") {
    const checkSteps = allSteps.filter(
      (candidate) => candidate.kind === "check",
    );
    const checkRuns = await Promise.all(
      checkSteps.map((candidate) =>
        gateway.listStepRuns(tenantId, candidate.id),
      ),
    );
    const workSteps = allSteps.filter((candidate) => candidate.kind === "work");
    const workRuns = await Promise.all(
      workSteps.map((candidate) =>
        gateway.listStepRuns(tenantId, candidate.id),
      ),
    );
    const workOutput = latestRunOutput(workRuns.flat(), "passed");
    if (workOutput === null) {
      throw new Error("検査する成果がありません");
    }
    const reply = parseOfficeDeliverableReply(workOutput);
    const text = await input.ask({
      purpose: "review",
      prompt: reviewPromptOf(
        input,
        reply,
        checkRuns
          .flat()
          .filter((run) => run.result === "failed" && run.output)
          .flatMap((run) => {
            try {
              return parseOfficeReviewReply(run.output ?? "").problems;
            } catch {
              return [];
            }
          }),
      ),
      schema: OFFICE_REVIEW_REPLY_SCHEMA,
      usages,
    });
    const review = parseOfficeReviewReply(text);
    if (!review.passed) {
      return { kind: "failed", output: text, error: null };
    }
    return { kind: "passed", output: text };
  }
  const workSteps = allSteps.filter((candidate) => candidate.kind === "work");
  const workRuns = await Promise.all(
    workSteps.map((candidate) => gateway.listStepRuns(tenantId, candidate.id)),
  );
  const deliverable = parseOfficeDeliverableReply(
    latestRunOutput(workRuns.flat(), "passed") ?? "{}",
  );
  const result = await gateway.recordTaskResult({
    tenantId,
    taskId: task.id,
    body: officeResultDocumentOf(deliverable),
    sources: [],
  });
  await gateway.recordTaskResultReview({
    tenantId,
    taskResultId: result.id,
    reviewer: OFFICE_REVIEWER,
    passed: true,
    findings: [],
  });
  await gateway.deliverTaskResult({
    tenantId,
    taskResultId: result.id,
    requiredReviewers: [OFFICE_REVIEWER],
  });
  return { kind: "passed", output: result.id };
}

async function consultIfLimitReached(
  input: OfficeTaskInput,
  allSteps: TaskStep[],
): Promise<boolean> {
  const { gateway, tenantId, task } = input;
  let stepRunFailures = 0;
  let checkFailures = 0;
  for (const step of allSteps) {
    const runs = await gateway.listStepRuns(tenantId, step.id);
    for (const run of runs) {
      if (run.result !== "failed") continue;
      if (run.error !== null && run.error !== undefined) {
        stepRunFailures += 1;
      } else if (step.kind !== "work") {
        checkFailures += 1;
      }
    }
  }
  const reason = operatorConsultationReasonOf({
    stepRunFailures,
    checkFailures,
    ambiguousRequest: false,
    decisionNeeded: null,
    elapsedMinutes: 0,
    estimatedMinutes: task.estimatedMinutes ?? 0,
  });
  if (reason === null) {
    return false;
  }
  await gateway.raiseOperatorConsultation({
    tenantId,
    taskId: task.id,
    reason,
    body: `成果が資料と合わないまま止まりました: ${reason}`,
    usages: [],
  });
  return true;
}
