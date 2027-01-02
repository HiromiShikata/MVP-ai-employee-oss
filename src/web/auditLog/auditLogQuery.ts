export type AuditLogFilter = {
  fromDate: string;
  toDate: string;
  userId: string;
  operation: string;
};

function utcEdge(date: string, endOfDay: boolean): string | null {
  if (date === "") return null;
  const suffix = endOfDay ? "T23:59:59.999+09:00" : "T00:00:00.000+09:00";
  return new Date(`${date}${suffix}`).toISOString();
}

export function auditLogQueryString(filter: AuditLogFilter): string {
  const parameters = new URLSearchParams();
  const from = utcEdge(filter.fromDate, false);
  const to = utcEdge(filter.toDate, true);
  if (from) parameters.set("from", from);
  if (to) parameters.set("to", to);
  if (filter.userId) parameters.set("userId", filter.userId);
  if (filter.operation) parameters.set("operation", filter.operation);
  return parameters.toString();
}
