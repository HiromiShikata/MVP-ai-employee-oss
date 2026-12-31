import { type Actor, actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import {
  isPermissionCode,
  PERMISSION_CODES,
  type PermissionCode,
  type PermissionScope,
} from "../entity/permissionScope";
import { OWNER_ROLE_NAME, type Role } from "../entity/role";
import type { Dependencies } from "./dependencies";

export type RoleInput = {
  name: string;
  permissionCodes: string[];
};

export async function roleList(
  dependencies: Dependencies,
  actor: Actor,
): Promise<Role[]> {
  const manager = actorRequirePermission(actor, "user_role_management");
  return dependencies.roles.list(manager.tenantId);
}

export async function permissionScopeList(
  dependencies: Dependencies,
  actor: Actor,
): Promise<PermissionScope[]> {
  actorRequirePermission(actor, "user_role_management");
  return dependencies.roles.permissionScopes();
}

async function roleBuild(
  dependencies: Dependencies,
  tenantId: string,
  id: string,
  input: RoleInput,
  actorPermissions: PermissionCode[] = [...PERMISSION_CODES],
): Promise<Role> {
  const name = input.name.trim();
  if (!name) {
    throw new DomainError("invalid", "ロール名を入力してください");
  }
  if (name.toLowerCase() === OWNER_ROLE_NAME.toLowerCase()) {
    throw new DomainError("conflict", "同じ名前のロールがあります");
  }
  const permissionCodes = [...new Set(input.permissionCodes)].map((code) => {
    if (!isPermissionCode(code)) {
      throw new DomainError("invalid", "不明な権限範囲です");
    }
    if (!actorPermissions.includes(code))
      throw new DomainError("forbidden", "自分が持たない権限は与えられません");
    return code;
  });
  const sameName = await dependencies.roles.findByName(tenantId, name);
  if (sameName && sameName.id !== id) {
    throw new DomainError("conflict", "同じ名前のロールがあります");
  }
  return { id, name, fixed: 0, permissionCodes };
}

async function roleRequireEditable(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
): Promise<string> {
  const manager = actorRequirePermission(actor, "user_role_management");
  if (!dependencies.roles?.findById)
    throw new DomainError("forbidden", "対象を変更できません");
  const role = await dependencies.roles.findById(manager.tenantId, id);
  if (!role) {
    throw new DomainError("not_found", "ロールが見つかりません");
  }
  if (role.fixed === 1) {
    throw new DomainError("conflict", "固定ロールは変更も削除もできません");
  }
  return manager.tenantId;
}

export async function roleCreate(
  dependencies: Dependencies,
  actor: Actor,
  input: RoleInput,
): Promise<Role> {
  const owner = actorRequirePermission(actor, "user_role_management");
  const role = await roleBuild(
    dependencies,
    owner.tenantId,
    crypto.randomUUID(),
    input,
    owner.permissions,
  );
  await dependencies.roles.save(
    owner.tenantId,
    role,
    dependencies.now().toISOString(),
  );
  return role;
}

export async function roleUpdate(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
  input: RoleInput,
): Promise<Role> {
  const tenantId = await roleRequireEditable(dependencies, actor, id);
  const role = await roleBuild(
    dependencies,
    tenantId,
    id,
    input,
    actorRequirePermission(actor, "user_role_management").permissions,
  );
  await dependencies.roles.save(
    tenantId,
    role,
    dependencies.now().toISOString(),
  );
  return role;
}

export async function roleDelete(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
): Promise<void> {
  await roleRequireEditable(dependencies, actor, id);
  await dependencies.roles.delete(id);
}
