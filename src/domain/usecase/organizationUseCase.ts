import { type Actor, actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { Organization } from "../entity/organization";
import type { Dependencies } from "./dependencies";
import { userVisibility } from "./userUseCase";

export async function organizationList(
  dependencies: Dependencies,
  actor: Actor,
): Promise<Organization[]> {
  const manager = actorRequirePermission(actor, "organization_management");
  const visibility = await userVisibility(dependencies, manager);
  const organizations = await dependencies.organizations.list(manager.tenantId);
  return visibility
    ? organizations.filter((item) =>
        visibility.organizationIds.includes(item.id),
      )
    : organizations;
}

async function organizationRequire(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
): Promise<{ tenantId: string; organization: Organization }> {
  const manager = actorRequirePermission(actor, "organization_management");
  if (!dependencies.organizations || !dependencies.users) {
    throw new DomainError("forbidden", "部署を変更できません");
  }
  const organization = (await organizationList(dependencies, actor)).find(
    (item) => item.id === id,
  );
  if (!organization) {
    throw new DomainError("not_found", "部署が見つかりません");
  }
  return { tenantId: manager.tenantId, organization };
}

async function organizationValidate(
  dependencies: Dependencies,
  actor: Actor,
  tenantId: string,
  id: string,
  input: { name: string; code: string; parentOrganizationId: string | null },
  preservedParentOrganizationId: string | null = null,
): Promise<Organization> {
  const name = input.name.trim();
  const code = input.code.trim();
  if (!name || !code) {
    throw new DomainError("invalid", "部署コードと部署名を入力してください");
  }
  const sameCode = await dependencies.organizations.findByCode(tenantId, code);
  if (sameCode && sameCode.id !== id) {
    throw new DomainError("conflict", "同じ部署コードがあります");
  }
  const organizations = await dependencies.organizations.list(tenantId);
  const parentOrganizationId = input.parentOrganizationId;
  if (parentOrganizationId !== null) {
    const parent = organizations.find(
      (item) => item.id === parentOrganizationId,
    );
    if (!parent) {
      throw new DomainError("invalid", "親部署が見つかりません");
    }
    if (!actor.isOwner) {
      const visibleOrganizationIds =
        await dependencies.users.viewableOrganizationIds(actor.id);
      if (!visibleOrganizationIds.includes(parent.id)) {
        if (parent.id !== preservedParentOrganizationId) {
          throw new DomainError("invalid", "親部署が見つかりません");
        }
      }
    }
    const descendants = new Set<string>();
    const pending = [id];
    while (pending.length > 0) {
      const ancestorId = pending.pop();
      if (!ancestorId) continue;
      for (const organization of organizations) {
        if (
          organization.parentOrganizationId === ancestorId &&
          !descendants.has(organization.id)
        ) {
          descendants.add(organization.id);
          pending.push(organization.id);
        }
      }
    }
    if (parent.id === id || descendants.has(parent.id)) {
      throw new DomainError("invalid", "親部署により循環が発生します");
    }
  }
  return { id, tenantId, name, code, parentOrganizationId };
}

export async function organizationCreate(
  dependencies: Dependencies,
  actor: Actor,
  input: { name: string; code: string; parentOrganizationId: string | null },
): Promise<Organization> {
  const manager = actorRequirePermission(actor, "organization_management");
  if (!manager.isOwner) {
    throw new DomainError("forbidden", "部署の追加権限がありません");
  }
  const organization = await organizationValidate(
    dependencies,
    manager,
    manager.tenantId,
    crypto.randomUUID(),
    input,
  );
  await dependencies.organizations.create(
    manager.tenantId,
    organization,
    dependencies.now().toISOString(),
  );
  return organization;
}

export async function organizationUpdate(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
  input: {
    name: string;
    code: string;
    parentOrganizationId?: string | null;
  },
): Promise<Organization> {
  const { tenantId, organization: currentOrganization } =
    await organizationRequire(dependencies, actor, id);
  let parentOrganizationId = input.parentOrganizationId;
  let preservedParentOrganizationId: string | null = null;
  if (parentOrganizationId === undefined) {
    parentOrganizationId = currentOrganization.parentOrganizationId;
    preservedParentOrganizationId = parentOrganizationId;
  } else if (parentOrganizationId === null && !actor.isOwner) {
    const visibleOrganizationIds =
      await dependencies.users.viewableOrganizationIds(actor.id);
    if (
      currentOrganization.parentOrganizationId !== null &&
      !visibleOrganizationIds.includes(currentOrganization.parentOrganizationId)
    ) {
      parentOrganizationId = currentOrganization.parentOrganizationId;
      preservedParentOrganizationId = parentOrganizationId;
    }
  }
  const organization = await organizationValidate(
    dependencies,
    actor,
    tenantId,
    id,
    { ...input, parentOrganizationId: parentOrganizationId ?? null },
    preservedParentOrganizationId,
  );
  await dependencies.organizations.update(organization);
  return organization;
}

export async function organizationDelete(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
): Promise<void> {
  await organizationRequire(dependencies, actor, id);
  await dependencies.organizations.delete(id);
}
