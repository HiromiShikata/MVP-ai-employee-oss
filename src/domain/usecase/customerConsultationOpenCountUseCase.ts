import type { Actor } from "../entity/actor";
import { actorRequireTenant } from "../entity/actor";
import { organizationVisibleIds } from "./organizationAccessUseCase";
import type { TaskDependencies } from "./taskDependencies";
import { taskMembershipLoad } from "./taskMembership";

export async function customerConsultationOpenCount(
  dependencies: TaskDependencies,
  actor: Actor,
): Promise<{ count: number }> {
  const tenantActor = actorRequireTenant(actor);
  if (
    !tenantActor.isOwner &&
    !tenantActor.permissions.includes("task_request")
  ) {
    return { count: 0 };
  }
  const organizationIds = tenantActor.isOwner
    ? null
    : organizationVisibleIds(
        await taskMembershipLoad(dependencies, tenantActor),
      );
  const count = await dependencies.customerConsultations.countOpen({
    tenantId: tenantActor.tenantId,
    organizationIds,
  });
  return { count };
}
