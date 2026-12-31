import { Button } from "@/components/ui/button";

import { secondaryButtonClassName } from "../../../shared/adapter/presentation/controlClassNames";

export function TenantBenefitControl({
  tenantName,
  startMonth,
  onStartMonthChange,
  onApply,
  appliedStartMonth,
  appliedEndMonth,
  message,
}: {
  tenantName: string;
  startMonth: string;
  onStartMonthChange: (startMonth: string) => void;
  onApply: () => void;
  appliedStartMonth?: string;
  appliedEndMonth?: string;
  message?: string | null;
}) {
  return (
    <span className="flex w-full min-w-0 basis-full flex-wrap items-center gap-2">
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
