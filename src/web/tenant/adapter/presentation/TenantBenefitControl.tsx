import { Button } from "@/components/ui/button";

import { secondaryButtonClassName } from "../../../shared/adapter/presentation/controlClassNames";

export function TenantBenefitControl({
  tenantName,
  startMonth,
  onStartMonthChange,
  employees,
  employeeId,
  onEmployeeIdChange,
  onApply,
  appliedStartMonth,
  appliedEndMonth,
  message,
}: {
  tenantName: string;
  startMonth: string;
  onStartMonthChange: (startMonth: string) => void;
  employees: { id: string; name: string }[];
  employeeId: string;
  onEmployeeIdChange: (employeeId: string) => void;
  onApply: () => void;
  appliedStartMonth?: string;
  appliedEndMonth?: string;
  message?: string | null;
}) {
  return (
    <span className="flex w-full min-w-0 basis-full flex-wrap items-center gap-2">
      {employees.length > 0 ? (
        <label>
          <span className="sr-only">{tenantName}の特典の対象 AI社員</span>
          <select
            aria-label={`${tenantName}の特典の対象 AI社員`}
            value={employeeId}
            onChange={(event) => onEmployeeIdChange(event.target.value)}
            className="h-11 rounded-md border border-input bg-surface px-3"
          >
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          対象：最初に雇った 1 人
        </span>
      )}
      <label>
        <span className="sr-only">{tenantName}の特典開始月</span>
        <input
          aria-label={`${tenantName}の特典開始月`}
          type="month"
          value={startMonth}
          onChange={(event) => onStartMonthChange(event.target.value)}
          className="h-11 rounded-md border border-input bg-surface px-3"
        />
      </label>
      <Button
        variant="outline"
        className={secondaryButtonClassName}
        disabled={!startMonth}
        onClick={onApply}
      >
        特典を付ける
      </Button>
      {appliedStartMonth && appliedEndMonth ? (
        <span className="whitespace-nowrap text-sm text-muted-foreground">{`適用中：${appliedStartMonth}〜${appliedEndMonth}`}</span>
      ) : null}
      {message ? <span role="alert">{message}</span> : null}
    </span>
  );
}
