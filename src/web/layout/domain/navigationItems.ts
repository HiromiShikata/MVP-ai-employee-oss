import type { Actor } from "@/domain/entity/actor";
import type { PermissionCode } from "@/domain/entity/permissionScope";

const items: { label: string; path: string; code: PermissionCode }[] = [
  { label: "社員", path: "/employees", code: "task_view" },
  { label: "仕事", path: "/tasks", code: "task_view" },
  { label: "会話", path: "/chats", code: "task_view" },
  { label: "相談", path: "/consultations", code: "task_request" },
  { label: "契約", path: "/contracts", code: "employment_contract_management" },
  { label: "ユーザー", path: "/users", code: "user_role_management" },
  { label: "ロール", path: "/roles", code: "user_role_management" },
  { label: "部署", path: "/organizations", code: "organization_management" },
  { label: "設定", path: "/settings", code: "tenant_settings" },
  { label: "操作の記録", path: "/audit-logs", code: "audit_log_view" },
];
export function navigationItems(
  actor: Actor,
  chatEnabled = true,
): { label: string; path: string }[] {
  if (actor.isSuperAdmin)
    return [
      { label: "会社", path: "/operator/tenants" },
      { label: "役割と月給", path: "/operator/occupations" },
      { label: "費用", path: "/operator/costs" },
      { label: "相談", path: "/operator/consultations" },
    ];
  return items
    .filter((item) => chatEnabled || item.path !== "/chats")
    .filter((i) => actor.isOwner || actor.permissions.includes(i.code))
    .map(({ label, path }) => ({ label, path }));
}
