import { type Actor, actorRequirePermission } from "../entity/actor";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";
import { employeeVisibleEntryGet } from "./employeeVisibility";

const RETRIEVABLE_RESULT_STATUSES = new Set(["passed", "delivered"]);

export type EmployeeWorkExport = {
  employee: { id: string; name: string };
  tasks: {
    id: string;
    title: string;
    status: string;
    results: { version: number; body: string }[];
  }[];
};

export async function employeeWorkExportGet(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
): Promise<EmployeeWorkExport> {
  const tenantActor = actorRequirePermission(actor, "task_view");
  const { entry, visible } = await employeeVisibleEntryGet(
    dependencies,
    tenantActor,
    employeeId,
  );
  const tasks = (
    await dependencies.employeeRoster.listTasks(tenantActor.tenantId, [
      entry.employee.id,
    ])
  ).filter((task) => visible(task.organizationId));
  const results = (
    await dependencies.employeeRoster.listResults(
      tenantActor.tenantId,
      tasks.map((task) => task.id),
    )
  ).filter((result) => RETRIEVABLE_RESULT_STATUSES.has(result.status));
  return {
    employee: { id: entry.employee.id, name: entry.employee.name },
    tasks: tasks.map(({ id, title, status }) => ({
      id,
      title,
      status,
      results: results
        .filter((result) => result.taskId === id)
        .map(({ version, body }) => ({ version, body })),
    })),
  };
}
