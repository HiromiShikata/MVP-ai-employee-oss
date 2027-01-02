import { type Actor, actorRequireSuperAdmin } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { OperatorTaskView } from "../entity/operatorTaskView";
import type { Dependencies } from "./dependencies";

export async function operatorTaskGet(
  dependencies: Dependencies,
  actor: Actor,
  taskId: string,
): Promise<OperatorTaskView> {
  actorRequireSuperAdmin(actor);
  const task = await dependencies.operatorCosts.findAiUsageTask(taskId);
  if (!task) throw new DomainError("not_found", "仕事が見つかりません");
  return {
    taskId: task.taskId,
    tenantName: task.tenantName,
    employeeName: task.employeeName,
    taskTypeName: task.taskTypeName,
    title: task.consulted ? task.taskTitle : null,
    createdAt: task.createdAt,
    costYen: task.costYen,
    consulted: task.consulted,
  };
}
