import {
  AUDIT_OPERATION_LABELS,
  AUDIT_OPERATIONS,
} from "@/domain/entity/auditLog";

export type AuditLogFilterValues = {
  fromDate: string;
  toDate: string;
  userId: string;
  operation: string;
};

export function AuditLogFilters({
  values,
  actors,
  onChange,
}: {
  values: AuditLogFilterValues;
  actors: { id: string; name: string }[];
  onChange: (values: AuditLogFilterValues) => void;
}) {
  const update = (key: keyof AuditLogFilterValues, value: string) =>
    onChange({ ...values, [key]: value });
  return (
    <form className="mb-4 grid gap-3 rounded-lg border border-border bg-background p-4 sm:grid-cols-4">
      <label className="grid gap-1 text-sm">
        期間（開始）
        <input
          type="date"
          value={values.fromDate}
          onChange={(event) => update("fromDate", event.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm">
        期間（終了）
        <input
          type="date"
          value={values.toDate}
          onChange={(event) => update("toDate", event.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm">
        人物
        <select
          value={values.userId}
          onChange={(event) => update("userId", event.target.value)}
        >
          <option value="">すべて</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        操作
        <select
          value={values.operation}
          onChange={(event) => update("operation", event.target.value)}
        >
          <option value="">すべて</option>
          {AUDIT_OPERATIONS.map((operation) => (
            <option key={operation} value={operation}>
              {AUDIT_OPERATION_LABELS[operation]}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}
