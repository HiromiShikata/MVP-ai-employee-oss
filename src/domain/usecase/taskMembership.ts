import type { Actor } from "../entity/actor";
import {
  type OrganizationMembership,
  organizationVisibleIds,
} from "./organizationAccessUseCase";
import type { TaskDependencies } from "./taskDependencies";

export async function taskMembershipLoad(
  dependencies: Pick<TaskDependencies, "users" | "organizations">,
  actor: Actor,
): Promise<OrganizationMembership> {
  if (actor.tenantId === null) {
    return {
      organizations: [],
      workingOrganizationIds: [],
      viewableOrganizationIds: [],
    };
  }
  const [organizations, workingOrganizationIds, viewableOrganizationIds] =
    await Promise.all([
      dependencies.organizations.list(actor.tenantId),
      dependencies.users.organizationIds(actor.id),
      dependencies.users.viewableOrganizationIds(actor.id),
    ]);
  return {
    organizations: organizations.map((o) => ({
      id: o.id,
      tenantId: o.tenantId,
      parentOrganizationId: o.parentOrganizationId,
    })),
    workingOrganizationIds,
    viewableOrganizationIds,
  };
}

export function taskOrganizationVisible(
  actor: Actor,
  membership: OrganizationMembership,
  organizationId: string,
): boolean {
  return (
    actor.isOwner || organizationVisibleIds(membership).includes(organizationId)
  );
}
