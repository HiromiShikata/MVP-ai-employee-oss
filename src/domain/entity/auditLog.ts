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
