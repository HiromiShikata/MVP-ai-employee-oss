export const AUDIT_OPERATIONS = [
  "session.create",
  "session.complete_two_factor",
  "session.delete",
  "two_factor.setup",
  "two_factor.confirm",
  "two_factor.disable",
  "sso.configure",
  "sso.sign_in",
  "tenant.create",
  "tenant.status_update",
  "tenant.settings_update",
  "tenant.benefit.grant",
  "organization.create",
  "organization.update",
  "organization.delete",
  "profile.update",
  "role.create",
  "role.update",
  "role.delete",
  "user.invite",
  "user.update",
  "user_invitation.send",
  "user_invitation.resend",
  "user_invitation.accept",
  "user_notification.read",
  "user_password.reset_request",
  "user_password.reset_confirm",
  "user_password.change",
  "file_import.create",
  "employee.hire",
  "employee.update",
  "employee_contract.end",
] as const;

export type AuditOperation = (typeof AUDIT_OPERATIONS)[number];

const auditOperationLabels: Record<AuditOperation, string> = {
  "session.create": "ログイン",
  "session.complete_two_factor": "二要素認証完了",
  "session.delete": "ログアウト",
  "two_factor.setup": "二要素認証設定開始",
  "two_factor.confirm": "二要素認証設定確認",
  "two_factor.disable": "二要素認証無効化",
  "sso.configure": "SSO設定",
  "sso.sign_in": "SSOログイン",
  "tenant.create": "会社作成",
  "tenant.status_update": "会社状態更新",
  "tenant.settings_update": "会社設定更新",
  "tenant.benefit.grant": "会社特典付与",
  "organization.create": "組織作成",
  "organization.update": "組織更新",
  "organization.delete": "組織削除",
  "profile.update": "プロフィール更新",
  "role.create": "ロール作成",
  "role.update": "ロール更新",
  "role.delete": "ロール削除",
  "user.invite": "ユーザー招待",
  "user.update": "ユーザー更新",
  "user_invitation.send": "招待送信",
  "user_invitation.resend": "招待再送信",
  "user_invitation.accept": "招待承諾",
  "user_notification.read": "通知既読",
  "user_password.reset_request": "パスワード再設定依頼",
  "user_password.reset_confirm": "パスワード再設定確認",
  "user_password.change": "パスワード変更",
  "file_import.create": "ファイル取込",
  "employee.hire": "AI社員採用",
  "employee.update": "AI社員更新",
  "employee_contract.end": "AI社員契約終了",
};

export const AUDIT_OPERATION_LABELS = Object.assign(auditOperationLabels, {
  tenant: {
    settings_update: auditOperationLabels["tenant.settings_update"],
  },
  session: {
    delete: auditOperationLabels["session.delete"],
  },
}) as Record<AuditOperation, string> & {
  tenant: { settings_update: string };
  session: { delete: string };
};

export const AUDIT_OBJECT_TYPES = [
  "Tenant",
  "User",
  "UserInvitation",
  "Role",
  "Organization",
  "UserNotification",
  "PasswordResetToken",
  "TwoFactorCredential",
  "FileImport",
  "Employee",
  "EmployeeContract",
] as const;

export type AuditObjectType = (typeof AUDIT_OBJECT_TYPES)[number];

export const AUDIT_OUTCOMES = ["succeeded", "failed"] as const;

export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export type AuditLog = {
  id: string;
  tenantId: string | null;
  actorUserId: string | null;
  operation: AuditOperation;
  objectType: AuditObjectType;
  objectId: string | null;
  outcome: AuditOutcome;
  occurredAt: string;
};

export type AuditLogEntry = Omit<AuditLog, "id" | "occurredAt">;

export type AuditLogQuery = {
  tenantId: string;
  fromUtc: string;
  toUtc: string;
  userId: string | null;
  operation: AuditOperation | null;
  limit: number;
  offset: number;
};
