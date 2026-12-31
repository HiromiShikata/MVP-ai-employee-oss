import type { TenantActor } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import { employeeContractState } from "../entity/employeeContract";
import type { EmployeeRosterEntry } from "./adapter-interface/repository/employeeRosterRepository";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";
import { organizationVisibleIds } from "./organizationAccessUseCase";

export type OrganizationVisibility = (organizationId: string) => boolean;

export async function employeeOrganizationVisibility(
  dependencies: EmployeeRosterDependencies,
  actor: TenantActor,
): Promise<OrganizationVisibility> {
  if (actor.isOwner) return () => true;
  const [organizations, workingOrganizationIds, viewableOrganizationIds] =
    await Promise.all([
      dependencies.organizations.list(actor.tenantId),
      dependencies.users.organizationIds(actor.id),
      dependencies.users.viewableOrganizationIds(actor.id),
    ]);
  const visible = new Set(
    organizationVisibleIds({
      organizations,
      workingOrganizationIds,
      viewableOrganizationIds,
    }),
  );
  return (organizationId) => visible.has(organizationId);
}

export function employeeEntryVisible(
  entry: EmployeeRosterEntry,
  actor: TenantActor,
  visible: OrganizationVisibility,
  now: Date,
): boolean {
  return (
    employeeContractState(entry.contract, now) !== "expired" &&
    (actor.isOwner || entry.organizationIds.some(visible))
  );
}

export async function employeeVisibleEntryGet(
  dependencies: EmployeeRosterDependencies,
  actor: TenantActor,
  employeeId: string,
): Promise<{
  entry: EmployeeRosterEntry;
  visible: OrganizationVisibility;
}> {
  const visible = await employeeOrganizationVisibility(dependencies, actor);
  const entry = await dependencies.employeeRoster.findEntry(
    actor.tenantId,
    employeeId,
  );
  if (
    entry === null ||
    !employeeEntryVisible(entry, actor, visible, dependencies.now())
  ) {
    throw new DomainError("not_found", "社員が見つかりません");
  }
  return { entry, visible };
}
