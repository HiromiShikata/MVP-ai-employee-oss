import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

import {
  fieldClassName,
  secondaryButtonClassName,
} from "../../../shared/adapter/presentation/controlClassNames";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import {
  type OperatorEmployeeCost,
  ratioText,
  yenText,
} from "../../domain/cost";

const dateTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function dateTimeText(value: string): string {
  const parts = Object.fromEntries(
    dateTimeFormatter
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}

export function OperatorEmployeeCostList({
  employees,
  pending,
  onSalaryUpdate,
  onAiModelUpdate,
}: {
  employees: OperatorEmployeeCost[];
  pending: boolean;
  onSalaryUpdate: (employeeId: string, monthlySalaryYen: number) => void;
  onAiModelUpdate: (employeeId: string, aiModel: string | null) => void;
}) {
  return (
    <Card>
      <ul className="divide-y divide-border">
        {employees.map((employee) => (
          <li key={employee.employeeId} className="grid gap-2 p-4 break-words">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold">{employee.employeeName}</p>
                <p className="text-sm text-muted-foreground">
                  {`${employee.tenantName} ・ ${employee.occupationName}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "text-xl font-bold",
                    employee.overThreshold && "text-state-warning",
                  )}
                >
                  {ratioText(employee.ratio)}
                </span>
                {employee.overThreshold ? (
                  <Badge tone="warning" className="px-3 py-1 text-sm font-bold">
                    7割超
                  </Badge>
                ) : null}
              </div>
            </div>
            <dl className="flex flex-wrap gap-x-6 gap-y-1">
              <div className="flex gap-2">
                <dt className="text-muted-foreground">費用</dt>
                <dd>{yenText(employee.costYen)}</dd>
              </div>
            </dl>
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={formSubmitHandler((data) =>
                onSalaryUpdate(
                  employee.employeeId,
                  Number(formText(data, "salary")),
                ),
              )}
            >
              <span className="shrink-0 text-muted-foreground">月給</span>
              <Input
                key={employee.monthlySalaryYen}
                name="salary"
                type="number"
                inputMode="numeric"
                min={1}
                required
                aria-label={`${employee.employeeName}の月給（円）`}
                className={`h-11 w-36 ${fieldClassName}`}
                defaultValue={employee.monthlySalaryYen}
              />
              <Button
                type="submit"
                variant="outline"
                className={secondaryButtonClassName}
                disabled={pending}
              >
                月給を直す
              </Button>
            </form>
            <label
              className="flex min-w-0 flex-wrap items-center gap-2"
              htmlFor={`${employee.employeeId}-ai-model`}
            >
              <span className="shrink-0 text-muted-foreground">使う AI</span>
              <Select
                key={employee.aiModel ?? "automatic"}
                id={`${employee.employeeId}-ai-model`}
                aria-label={`${employee.employeeName}の使う AI`}
                className="w-56 max-w-full"
                value={employee.aiModel ?? ""}
                disabled={pending}
                onChange={(event) =>
                  onAiModelUpdate(
                    employee.employeeId,
                    event.target.value === "" ? null : event.target.value,
                  )
                }
              >
                <option value="">自動</option>
                <option value="gpt-6-luna">gpt-6-luna</option>
                <option value="gpt-6.1-terra">gpt-6.1-terra</option>
                <option value="claude-sonnet-5.6">claude-sonnet-5.6</option>
              </Select>
            </label>
            {employee.causeTasks.length > 0 ? (
              <ul className="grid gap-1 rounded-lg bg-background p-3 text-sm">
                {employee.causeTasks.map((task) => (
                  <li key={task.taskId}>
                    <a
                      href={`/operator/tasks/${task.taskId}`}
                      className="flex justify-between gap-3 rounded p-1 underline-offset-2 hover:underline"
                    >
                      <span className="min-w-0">
                        {task.title ?? task.taskTypeName ?? "種類の指定なし"}
                        <span className="ml-2 text-muted-foreground">
                          {dateTimeText(task.createdAt)}
                        </span>
                      </span>
                      <span className="shrink-0">{yenText(task.costYen)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
