import {
  type EmployeeContract,
  employeeContractAcceptsWork,
} from "./employeeContract";

export type EmployeeWorkTaskStatus =
  "waiting" | "working" | "held" | "delivered" | "completed" | "canceled";

export type EmployeeWorkTask = {
  id: string;
  employeeId: string;
  organizationId: string;
  title: string;
  status: EmployeeWorkTaskStatus;
  heldReason: string | null;
  position: number;
  estimatedFinishAt: string | null;
};

export type EmployeeWorkStep = {
  position: number;
  status: string;
  instruction: string;
};

export type EmployeeWorkResult = {
  taskId: string;
  version: number;
  body: string;
  status: string;
};

export type EmployeeWorkRun = {
  taskId: string;
  employeeId: string;
  startedAt: string;
  endedAt: string | null;
};

export type EmployeeState =
  "working" | "consulting" | "held" | "idle" | "retired";

export type EmployeeTimelineSegmentKind =
  "done" | "working" | "consulting" | "idle";

export type EmployeeTimelineSegment = {
  taskId: string | null;
  kind: EmployeeTimelineSegmentKind;
  startedAt: string;
  endedAt: string;
  minutes: number;
};

const MINUTE_MILLISECONDS = 60 * 1000;
export const EMPLOYEE_TIMELINE_MINUTES = 24 * 60;

export function employeeWorkTaskIsConsulting(task: EmployeeWorkTask): boolean {
  return (
    task.status === "held" &&
    (task.heldReason === "operator_consultation" ||
      task.heldReason === "customer_consultation")
  );
}

export function employeeStateOf(
  tasks: EmployeeWorkTask[],
  contract: EmployeeContract,
  now: Date,
): EmployeeState {
  if (!employeeContractAcceptsWork(contract, now)) return "retired";
  if (tasks.some((task) => task.status === "working")) return "working";
  if (tasks.some(employeeWorkTaskIsConsulting)) return "consulting";
  return tasks.some((task) => task.status === "held") ? "held" : "idle";
}

function segmentKindOf(
  task: EmployeeWorkTask | undefined,
): EmployeeTimelineSegmentKind {
  if (task?.status === "working") return "working";
  if (task && employeeWorkTaskIsConsulting(task)) return "consulting";
  return "done";
}

export function employeeTimeline(
  runs: EmployeeWorkRun[],
  tasks: EmployeeWorkTask[],
  now: Date,
): EmployeeTimelineSegment[] {
  const windowEnd = now.getTime();
  const windowStart =
    windowEnd - EMPLOYEE_TIMELINE_MINUTES * MINUTE_MILLISECONDS;
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const segments: EmployeeTimelineSegment[] = [];
  let cursor = windowStart;
  const push = (
    taskId: string | null,
    kind: EmployeeTimelineSegmentKind,
    until: number,
  ) => {
    segments.push({
      taskId,
      kind,
      startedAt: new Date(cursor).toISOString(),
      endedAt: new Date(until).toISOString(),
      minutes: (until - cursor) / MINUTE_MILLISECONDS,
    });
    cursor = until;
  };
  const ordered = [...runs].sort(
    (left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt),
  );
  for (const run of ordered) {
    const start = Math.max(Date.parse(run.startedAt), cursor);
    const end = Math.min(
      run.endedAt === null ? windowEnd : Date.parse(run.endedAt),
      windowEnd,
    );
    if (end <= start) continue;
    if (start > cursor) push(null, "idle", start);
    push(run.taskId, segmentKindOf(taskById.get(run.taskId)), end);
  }
  if (cursor < windowEnd) push(null, "idle", windowEnd);
  return segments;
}
