import { type Actor, actorRequirePermission } from "../entity/actor";
import type { Employee } from "../entity/employee";
import {
  type EmployeeState,
  type EmployeeTimelineSegment,
  type EmployeeWorkRun,
  type EmployeeWorkStep,
  type EmployeeWorkTask,
  employeeStateOf,
  employeeTimeline,
  employeeWorkTaskIsConsulting,
} from "../entity/employeeWork";
import type { EmployeeRosterEntry } from "./adapter-interface/repository/employeeRosterRepository";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";
import {
  employeeEntryVisible,
  employeeOrganizationVisibility,
  employeeVisibleEntryGet,
  type OrganizationVisibility,
} from "./employeeVisibility";

export type EmployeeCard = Employee & {
  departments: { id: string; name: string }[];
  occupationName: string;
  state: EmployeeState;
  currentTask: {
    id: string;
    title: string;
    estimatedFinishAt: string | null;
    startedAt: string | null;
  } | null;
  waitingCount: number;
  consultingCount: number;
  idleSince: string | null;
};

export type EmployeeCardTimeline = {
  employeeId: string;
  name: string;
  segments: EmployeeTimelineSegment[];
};

export type EmployeeDetail = {
  employee: EmployeeCard;
  currentSteps: EmployeeWorkStep[];
  timeline: EmployeeTimelineSegment[];
  waiting: { id: string; title: string; position: number }[];
  consulting: { id: string; title: string; heldReason: string | null }[];
  finished: { id: string; title: string; finishedAt: string | null }[];
};

const latest = (instants: (string | null)[]): string | null =>
  instants.reduce<string | null>(
    (found, instant) =>
      instant !== null && (found === null || instant > found) ? instant : found,
    null,
  );

function cardOf(
  entry: EmployeeRosterEntry,
  occupationName: string,
  tasks: EmployeeWorkTask[],
  runs: EmployeeWorkRun[],
  visible: OrganizationVisibility,
  now: Date,
  departments: { id: string; name: string }[],
): EmployeeCard {
  const state = employeeStateOf(tasks, entry.contract, now);
  const shown = tasks.filter((task) => visible(task.organizationId));
  const working = shown.find((task) => task.status === "working") ?? null;
  return {
    ...entry.employee,
    departments,
    occupationName,
    state,
    currentTask: working && {
      id: working.id,
      title: working.title,
      estimatedFinishAt: working.estimatedFinishAt,
      startedAt:
        runs
          .filter((run) => run.taskId === working.id)
          .map((run) => run.startedAt)
          .sort()[0] ?? null,
    },
    waitingCount: shown.filter((task) => task.status === "waiting").length,
    consultingCount: shown.filter(employeeWorkTaskIsConsulting).length,
    idleSince:
      state === "idle"
        ? (latest(runs.map((run) => run.endedAt)) ?? entry.contract.startedAt)
        : null,
  };
}

async function employeeWorkLoad(
  dependencies: EmployeeRosterDependencies,
  tenantId: string,
  entries: EmployeeRosterEntry[],
) {
  const ids = entries.map((entry) => entry.employee.id);
  const [occupations, tasks, runs] = await Promise.all([
    dependencies.employeeRoster.listOccupations(),
    dependencies.employeeRoster.listTasks(tenantId, ids),
    dependencies.employeeRoster.listRuns(tenantId, ids),
  ]);
  return { occupations, tasks, runs };
}

export async function employeeCardList(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
): Promise<{ items: EmployeeCard[]; timeline: EmployeeCardTimeline[] }> {
  const tenantActor = actorRequirePermission(actor, "task_view");
  const now = dependencies.now();
  const visible = await employeeOrganizationVisibility(
    dependencies,
    tenantActor,
  );
  const entries = (
    await dependencies.employeeRoster.listEntries(tenantActor.tenantId)
  ).filter((entry) => employeeEntryVisible(entry, tenantActor, visible, now));
  const organizations = await dependencies.organizations.list(
    tenantActor.tenantId,
  );
  const { occupations, tasks, runs } = await employeeWorkLoad(
    dependencies,
    tenantActor.tenantId,
    entries,
  );
  const items = entries.map((entry) =>
    cardOf(
      entry,
      occupations.find((o) => o.id === entry.employee.occupationId)?.name ?? "",
      tasks.filter((task) => task.employeeId === entry.employee.id),
      runs.filter((run) => run.employeeId === entry.employee.id),
      visible,
      now,
      organizations
        .filter(
          (organization) =>
            entry.organizationIds.includes(organization.id) &&
            visible(organization.id),
        )
        .map(({ id, name }) => ({ id, name })),
    ),
  );
  return {
    items,
    timeline: entries.map((entry) => ({
      employeeId: entry.employee.id,
      name: entry.employee.name,
      segments: employeeTimeline(
        runs.filter((run) => run.employeeId === entry.employee.id),
        tasks,
        now,
      ),
    })),
  };
}

export async function employeeDetailGet(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
): Promise<EmployeeDetail> {
  const tenantActor = actorRequirePermission(actor, "task_view");
  const now = dependencies.now();
  const { entry, visible } = await employeeVisibleEntryGet(
    dependencies,
    tenantActor,
    employeeId,
  );
  const { occupations, tasks, runs } = await employeeWorkLoad(
    dependencies,
    tenantActor.tenantId,
    [entry],
  );
  const card = cardOf(
    entry,
    occupations.find((o) => o.id === entry.employee.occupationId)?.name ?? "",
    tasks,
    runs,
    visible,
    now,
    (await dependencies.organizations.list(tenantActor.tenantId))
      .filter(
        (organization) =>
          entry.organizationIds.includes(organization.id) &&
          visible(organization.id),
      )
      .map(({ id, name }) => ({ id, name })),
  );
  const shown = tasks.filter((task) => visible(task.organizationId));
  return {
    employee: card,
    currentSteps: card.currentTask
      ? await dependencies.employeeRoster.listSteps(
          tenantActor.tenantId,
          card.currentTask.id,
        )
      : [],
    timeline: employeeTimeline(runs, tasks, now),
    waiting: shown
      .filter((task) => task.status === "waiting")
      .sort((left, right) => left.position - right.position)
      .map(({ id, title, position }) => ({ id, title, position })),
    consulting: shown
      .filter((task) => task.status === "held")
      .map(({ id, title, heldReason }) => ({ id, title, heldReason })),
    finished: shown
      .filter(
        (task) => task.status === "delivered" || task.status === "completed",
      )
      .map(({ id, title }) => ({
        id,
        title,
        finishedAt: latest(
          runs.filter((run) => run.taskId === id).map((run) => run.endedAt),
        ),
      }))
      .sort((left, right) =>
        (right.finishedAt ?? "").localeCompare(left.finishedAt ?? ""),
      ),
  };
}
