import type { Actor } from "../entity/actor";
import { actorRequirePermission, actorRequireTenant } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { TaskStatus, TaskWithDisplay } from "../entity/task";
import { TASK_RESULT_ACCEPTED_STATUSES } from "../entity/taskResult";
import type { TaskStep } from "../entity/taskStep";
import type { TaskStepRun } from "../entity/taskStepRun";
import type { TaskRepository } from "./adapter-interface/repository/taskRepository";
import type { TaskResultRepository } from "./adapter-interface/repository/taskResultRepository";
import type { TaskResultReviewFindingRepository } from "./adapter-interface/repository/taskResultReviewFindingRepository";
import type { TaskResultReviewRepository } from "./adapter-interface/repository/taskResultReviewRepository";
import type { TaskResultRevisionRequestRepository } from "./adapter-interface/repository/taskResultRevisionRequestRepository";
import type { TaskResultSourceRepository } from "./adapter-interface/repository/taskResultSourceRepository";
import type { TaskStepRepository } from "./adapter-interface/repository/taskStepRepository";
import type { TaskStepRunRepository } from "./adapter-interface/repository/taskStepRunRepository";
import {
  type OrganizationVisibility,
  organizationScopeOf,
} from "./organizationVisibility";

export type TaskProgressDependencies = {
  tasks: Pick<TaskRepository, "findById">;
  taskSteps: TaskStepRepository;
  taskStepRuns: TaskStepRunRepository;
  taskResults: Pick<TaskResultRepository, "listByTaskId">;
  taskResultSources: TaskResultSourceRepository;
  taskResultReviews: TaskResultReviewRepository;
  taskResultReviewFindings: TaskResultReviewFindingRepository;
  taskResultRevisionRequests: Pick<
    TaskResultRevisionRequestRepository,
    "listByTaskResultId"
  >;
  users: OrganizationVisibility;
  now: () => Date;
};

export type TaskStepState = "done" | "current" | "waiting";

export type TaskProgressStep = {
  id: string;
  position: number;
  instruction: string;
  state: TaskStepState;
};

export type TaskProgressResult = {
  id: string;
  version: number;
  body: string;
  createdAt: string;
  sources: { id: string; source: string }[];
  reviews: {
    id: string;
    reviewer: string;
    status: "passed" | "failed";
    findings: { id: string; body: string; line: number | null }[];
  }[];
  revisionRequests: {
    id: string;
    startLine: number | null;
    endLine: number | null;
    body: string;
    requesterName: string;
    resolvedTaskResultId: string | null;
  }[];
};

export type TaskProgress = {
  steps: TaskProgressStep[];
  remainingMinutes: number | null;
  result: TaskProgressResult | null;
};

export async function taskLoadInScope(
  dependencies: {
    tasks: Pick<TaskRepository, "findById">;
    users: OrganizationVisibility;
  },
  actor: Actor,
  taskId: string,
): Promise<TaskWithDisplay> {
  const tenantActor = actorRequireTenant(actor);
  const task = await dependencies.tasks.findById(tenantActor.tenantId, taskId);
  const scope = await organizationScopeOf(dependencies.users, tenantActor);
  if (!task || (scope !== null && !scope.includes(task.organizationId))) {
    throw new DomainError("not_found", "見つかりません");
  }
  return task;
}

function stepsAt(
  steps: TaskStep[],
  runs: TaskStepRun[],
  boundary: string,
  isWorkingNow: boolean,
): TaskProgressStep[] {
  const ended = runs.filter(
    (run) => run.endedAt !== null && run.endedAt <= boundary,
  );
  const underway =
    isWorkingNow ||
    ended.length > 0 ||
    runs.some(
      (run) =>
        run.startedAt <= boundary &&
        (run.endedAt === null || run.endedAt > boundary),
    );
  const done = new Set(
    ended.filter((run) => run.result === "passed").map((run) => run.taskStepId),
  );
  const ordered = [...steps].sort((a, b) => a.position - b.position);
  const currentId = underway
    ? ordered.find((step) => !done.has(step.id))?.id
    : undefined;
  return ordered.map((step) => ({
    id: step.id,
    position: step.position,
    instruction: step.instruction,
    state: done.has(step.id)
      ? "done"
      : step.id === currentId
        ? "current"
        : "waiting",
  }));
}

const UNFINISHED_STATUSES: TaskStatus[] = ["waiting", "working", "held"];

function remainingMinutesOf(task: TaskWithDisplay, now: Date): number | null {
  if (!task.estimatedFinishAt || !UNFINISHED_STATUSES.includes(task.status)) {
    return null;
  }
  const milliseconds = Date.parse(task.estimatedFinishAt) - now.getTime();
  return Math.max(0, Math.round(milliseconds / 60_000));
}

async function resultAt(
  dependencies: TaskProgressDependencies,
  task: TaskWithDisplay,
  boundary: string,
): Promise<TaskProgressResult | null> {
  const results = await dependencies.taskResults.listByTaskId(
    task.tenantId,
    task.id,
  );
  const [latest] = results
    .filter(
      (result) =>
        TASK_RESULT_ACCEPTED_STATUSES.includes(result.status) &&
        result.createdAt <= boundary,
    )
    .sort((a, b) => b.version - a.version);
  if (!latest) return null;
  const [sources, reviews, revisionRequests] = await Promise.all([
    dependencies.taskResultSources.listByTaskResultId(task.tenantId, latest.id),
    dependencies.taskResultReviews.listByTaskResultId(task.tenantId, latest.id),
    dependencies.taskResultRevisionRequests.listByTaskResultId(
      task.tenantId,
      latest.id,
    ),
  ]);
  return {
    id: latest.id,
    version: latest.version,
    body: latest.body,
    createdAt: latest.createdAt,
    sources: sources.map(({ id, source }) => ({ id, source })),
    reviews: await Promise.all(
      reviews.map(async ({ id, reviewer, status }) => {
        const findings =
          await dependencies.taskResultReviewFindings.listByTaskResultReviewId(
            task.tenantId,
            id,
          );
        return {
          id,
          reviewer,
          status,
          findings: findings.map(({ id, body, line }) => ({ id, body, line })),
        };
      }),
    ),
    revisionRequests: revisionRequests
      .filter((request) => !(request.createdAt > boundary))
      .map((request) => ({
        id: request.id,
        startLine: request.startLine,
        endLine: request.endLine,
        body: request.body,
        requesterName: request.requesterName,
        resolvedTaskResultId: request.resolvedTaskResultId,
      })),
  };
}

export async function taskProgressGet(
  dependencies: TaskProgressDependencies,
  actor: Actor,
  taskId: string,
  { asOf }: { asOf: string | null },
): Promise<TaskProgress> {
  actorRequirePermission(actor, "task_view");
  if (asOf !== null && Number.isNaN(Date.parse(asOf))) {
    throw new DomainError("invalid", "日時が正しくありません");
  }
  const task = await taskLoadInScope(dependencies, actor, taskId);
  const now = dependencies.now();
  const boundary = (asOf === null ? now : new Date(asOf)).toISOString();
  const steps = await dependencies.taskSteps.listByTaskId(
    task.tenantId,
    task.id,
  );
  const runs = await dependencies.taskStepRuns.listByStepIds(
    task.tenantId,
    steps.map((step) => step.id),
  );
  return {
    steps: stepsAt(
      steps,
      runs,
      boundary,
      asOf === null && task.status === "working",
    ),
    remainingMinutes: asOf === null ? remainingMinutesOf(task, now) : null,
    result: await resultAt(dependencies, task, boundary),
  };
}
