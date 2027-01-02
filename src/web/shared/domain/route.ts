import type { Actor } from "../domain/types";
export function actorCanManageSettings(actor: Actor): boolean {
  return actor.isOwner || actor.permissions.includes("tenant_settings");
}
export function actorCanManageUsers(actor: Actor): boolean {
  return actor.isOwner || actor.permissions.includes("user_role_management");
}
export function actorCanViewTasks(actor: Actor): boolean {
  return actor.isOwner || actor.permissions.includes("task_view");
}
export function actorCanManageEmployeeAccounts(actor: Actor): boolean {
  return actor.isOwner || actor.permissions.includes("employee_management");
}
export function actorHomePath(actor: Actor): string {
  return actor.isSuperAdmin ? "/operator/tenants" : "/employees";
}
export function routeMatch(
  pattern: string,
  pathname: string,
): RegExpMatchArray | null {
  const prefix = pattern.endsWith("/*") ? pattern.slice(0, -1) : pattern;
  return pathname.startsWith(prefix)
    ? ([
        pathname.slice(prefix.length).replace(/^\//, "").split("/")[0],
      ] as unknown as RegExpMatchArray)
    : null;
}
