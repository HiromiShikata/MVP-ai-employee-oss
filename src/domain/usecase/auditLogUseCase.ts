import { type Actor, actorRequirePermission } from "../entity/actor";
import type {
  AuditLog,
  AuditLogEntry,
  AuditOperation,
} from "../entity/auditLog";
import { DomainError } from "../entity/domainError";
import { tokenGenerate } from "../entity/token";
import type { AuditLogDependencies } from "./auditLogDependencies";

export const AUDIT_LOG_PAGE_LIMIT_MAXIMUM = 100;

export type AuditLogListInput = {
  fromUtc: string;
  toUtc: string;
  userId: string | null;
  operation: AuditOperation | null;
  limit: number;
  offset: number;
};

export type AuditLogListItem = AuditLog & { actorName: string | null };
export type AuditLogListResult = {
  items: AuditLogListItem[];
  total: number;
  actors: { id: string; name: string }[];
};

function utcIsoRequire(text: string, label: string): string {
  const milliseconds = Date.parse(text);
  if (Number.isNaN(milliseconds)) {
    throw new DomainError("invalid", `${label}の日時の形式が正しくありません`);
  }
  return new Date(milliseconds).toISOString();
}

export async function auditLogAppend(
  dependencies: AuditLogDependencies,
  entry: AuditLogEntry,
): Promise<void> {
  await dependencies.auditLogs.append({
    ...entry,
    id: tokenGenerate(),
    occurredAt: dependencies.now().toISOString(),
  });
}

export async function auditLogList(
  dependencies: AuditLogDependencies,
  actor: Actor,
  input: AuditLogListInput,
): Promise<AuditLogListResult> {
  const owner = actorRequirePermission(actor, "audit_log_view");
  const fromUtc = utcIsoRequire(input.fromUtc, "期間の開始");
  const toUtc = utcIsoRequire(input.toUtc, "期間の終了");
  if (fromUtc > toUtc) {
    throw new DomainError("invalid", "期間の開始は終了より前にしてください");
  }
  if (
    !Number.isInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > AUDIT_LOG_PAGE_LIMIT_MAXIMUM
  ) {
    throw new DomainError(
      "invalid",
      "表示件数は 1 から 100 の整数で指定してください",
    );
  }
  if (!Number.isInteger(input.offset) || input.offset < 0) {
    throw new DomainError(
      "invalid",
      "表示位置は 0 以上の整数で指定してください",
    );
  }
  const result = await dependencies.auditLogs.list({
    tenantId: owner.tenantId,
    fromUtc,
    toUtc,
    userId: input.userId,
    operation: input.operation,
    limit: input.limit,
    offset: input.offset,
  });
  const actors = dependencies.auditLogs.listActors
    ? await dependencies.auditLogs.listActors(owner.tenantId)
    : [];
  return {
    items: result.items.map((item) => ({
      ...item,
      actorName:
        "actorName" in item && typeof item.actorName === "string"
          ? item.actorName
          : null,
    })),
    total: result.total,
    actors,
  };
}
