import { DataState } from "../shared/adapter/presentation/DataState";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { useResource } from "../shared/adapter/repository/useResource";

type AuditItem = {
  id: string;
  action?: string;
  actorName?: string;
  operation?: string;
  occurredAt?: string;
};

export function AuditLogPage() {
  const logs = useResource<{ items: AuditItem[] }>("/api/audit-logs");
  return (
    <>
      <PageHeading title="操作の記録" />
      <DataState
        loading={!logs.data}
        error={logs.error}
        empty={logs.data?.items.length === 0}
        emptyText="操作の記録はありません"
      />
      {logs.data && logs.data.items.length > 0 ? (
        <ul className="rounded-lg border border-border bg-background divide-y divide-border">
          {logs.data.items.map((item) => (
            <li key={item.id} className="grid gap-1 p-4">
              <span>{item.action ?? item.operation}</span>
              {item.actorName ? (
                <span className="text-sm text-muted-foreground">
                  {item.actorName}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
