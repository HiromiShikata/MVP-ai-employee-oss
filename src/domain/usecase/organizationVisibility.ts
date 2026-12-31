import type { Actor } from "../entity/actor";
import type { UserRepository } from "./adapter-interface/repository/userRepository";
import { organizationVisibleIds } from "./organizationAccessUseCase";
import type { TaskDependencies } from "./taskDependencies";
import { taskMembershipLoad } from "./taskMembership";

export type OrganizationVisibility = Pick<
  UserRepository,
  "viewableOrganizationIds"
>;

export function organizationVisibilityOf(
  dependencies: Pick<TaskDependencies, "users" | "organizations">,
  actor: Actor,
): OrganizationVisibility {
  return {
    viewableOrganizationIds: async () =>
      organizationVisibleIds(await taskMembershipLoad(dependencies, actor)),
  };
}

export async function organizationScopeOf(
  users: OrganizationVisibility,
  actor: Actor,
): Promise<string[] | null> {
  return actor.isOwner ? null : users.viewableOrganizationIds(actor.id);
}
