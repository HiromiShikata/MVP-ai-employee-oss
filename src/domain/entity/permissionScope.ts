export const PERMISSION_CODES = [
  "task_view",
  "task_request",
  "employee_management",
  "employment_contract_management",
  "user_role_management",
  "organization_management",
  "tenant_settings",
  "audit_log_view",
] as const;
export type PermissionCode = (typeof PERMISSION_CODES)[number];
export type PermissionScope = { code: PermissionCode; name: string };
export const PERMISSION_SCOPE_NAMES: Record<PermissionCode, string> = {
  task_view: "仕事の閲覧",
  task_request: "仕事の依頼",
  employee_management: "AI社員の管理",
  employment_contract_management: "採用と契約",
  user_role_management: "ユーザーとロール",
  organization_management: "部署の管理",
  tenant_settings: "会社の設定",
  audit_log_view: "操作の記録",
};
export function isPermissionCode(value: string): value is PermissionCode {
  return (PERMISSION_CODES as readonly string[]).includes(value);
}
