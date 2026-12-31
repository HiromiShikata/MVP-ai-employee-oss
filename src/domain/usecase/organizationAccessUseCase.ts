import type { Actor } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { PermissionCode } from "../entity/permissionScope";
export type OrganizationScopedResource = {
  id: string;
  tenantId: string;
  organizationId: string;
};
export type OrganizationMembership = {
  organizations: {
    id: string;
    tenantId: string;
    parentOrganizationId: string | null;
  }[];
  workingOrganizationIds: string[];
  viewableOrganizationIds: string[];
};
const companyWide = new Set<PermissionCode>([
  "tenant_settings",
  "employment_contract_management",
]);
export function organizationVisibleIds(m: OrganizationMembership): string[] {
  const out = new Set([...m.viewableOrganizationIds]);
  const walk = (id: string) => {
    out.add(id);
    for (const o of m.organizations)
      if (o.parentOrganizationId === id) walk(o.id);
  };
  for (const id of m.workingOrganizationIds) walk(id);
  return [...out];
}
function allowed(
  actor: Actor,
  code: PermissionCode,
  m: OrganizationMembership,
  resource: OrganizationScopedResource,
  changing: boolean,
) {
  if (actor.isSuperAdmin) return companyWide.has(code);
  if (!actor.tenantId || resource.tenantId !== actor.tenantId) return false;
  if (actor.isOwner) return true;
  if (!actor.isOwner && !actor.permissions.includes(code))
    throw new DomainError("forbidden", "この操作の権限がありません");
  if (changing && code === "task_view")
    throw new DomainError("forbidden", "閲覧権限では変更できません");
  return (
    companyWide.has(code) ||
    organizationVisibleIds(m).includes(resource.organizationId)
  );
}
export async function organizationAccessList<
  T extends OrganizationScopedResource,
>(
  actor: Actor,
  code: PermissionCode,
  m: OrganizationMembership,
  resources: T[],
): Promise<T[]> {
  if (!actor.isSuperAdmin && !actor.tenantId) return [];
  if (
    !actor.isSuperAdmin &&
    !actor.isOwner &&
    !actor.permissions.includes(code)
  )
    throw new DomainError("forbidden", "この操作の権限がありません");
  return resources.filter((r) => {
    if (actor.isSuperAdmin) return companyWide.has(code);
    if (r.tenantId !== actor.tenantId) return false;
    if (!actor.isOwner && !actor.permissions.includes(code)) {
      throw new DomainError("forbidden", "この操作の権限がありません");
    }
    return (
      actor.isOwner ||
      companyWide.has(code) ||
      organizationVisibleIds(m).includes(r.organizationId)
    );
  });
}
export async function organizationAccessRead<
  T extends OrganizationScopedResource,
>(
  actor: Actor,
  code: PermissionCode,
  m: OrganizationMembership,
  resource: T,
): Promise<T> {
  if (!allowed(actor, code, m, resource, false))
    throw new DomainError("not_found", "見つかりません");
  return resource;
}
export async function organizationAccessChange<
  T extends OrganizationScopedResource,
>(
  actor: Actor,
  code: PermissionCode,
  m: OrganizationMembership,
  resource: T,
): Promise<T> {
  if (!allowed(actor, code, m, resource, true))
    throw new DomainError("not_found", "見つかりません");
  return resource;
}
