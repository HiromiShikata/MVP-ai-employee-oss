export function EmployeeSummary({
  employeeName,
  organizationName,
}: {
  employeeName: string;
  organizationName: string;
}) {
  return (
    <span className="flex min-w-0 flex-wrap gap-x-3 text-sm text-muted-foreground">
      <span className="break-words font-bold">{employeeName}</span>
      <span className="break-words">{organizationName}</span>
    </span>
  );
}
