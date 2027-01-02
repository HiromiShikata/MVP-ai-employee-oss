import { AUDIT_OPERATION_LABELS } from "@/domain/entity/auditLog";
import type { AuditLogListItem } from "@/domain/usecase/auditLogUseCase";
import { formatTokyoDateTime } from "../../formatTokyoDateTime";

export function AuditLogList({ items }: { items: AuditLogListItem[] }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-background">
      {items.map((item) => (
        <li key={item.id} className="grid gap-1 p-4">
          <span>
            {item.operation
              ? AUDIT_OPERATION_LABELS[item.operation]
              : (item as AuditLogListItem & { action?: string }).action}
          </span>
          <span className="text-sm text-muted-foreground">
            {item.actorName ?? "—"}
          </span>
          {item.occurredAt ? (
            <time
              dateTime={item.occurredAt}
              className="text-sm text-muted-foreground"
            >
              {formatTokyoDateTime(item.occurredAt)}
            </time>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
