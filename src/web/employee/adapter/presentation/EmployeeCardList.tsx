import { Button } from "@/components/ui/button";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { formatClock } from "../../domain/format";
import { occupationFigureOf } from "../../domain/occupationFigure";
import type { EmployeeCard, EmployeeOverview } from "../../domain/types";
import { EmployeePortrait } from "./EmployeeFigure";
import { EmployeeStateTag } from "./EmployeeStateTag";
import { EmployeeTimeline } from "./EmployeeTimeline";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-secondary">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  );
}

function EmployeeCardItem({
  employee,
  canRequest,
}: {
  employee: EmployeeCard;
  canRequest: boolean;
}) {
  const href = `/employees/${employee.id}`;
  return (
    <li className="flex gap-4 rounded-lg border border-border bg-surface p-4 md:p-5">
      <AppLink href={href} className="flex" tabIndex={-1} aria-hidden="true">
        <EmployeePortrait
          name={employee.name}
          figure={occupationFigureOf(employee.occupationName)}
          photoUrl={
            employee.photoKey ? `/api/employees/${employee.id}/photo` : null
          }
          className="h-full min-h-40 w-20 sm:w-28"
        />
      </AppLink>
      <div className="grid min-w-0 flex-1 content-start gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xl font-bold">
              <AppLink href={href} className="flex min-h-11 items-center">
                {employee.name}
              </AppLink>
            </h2>
            <p className="text-sm text-secondary">{employee.occupationName}</p>
          </div>
          <EmployeeStateTag state={employee.state} />
        </div>
        {employee.currentTask ? (
          <div>
            <p className="text-sm text-secondary">いまの仕事</p>
            <p className="text-lg font-bold">{employee.currentTask.title}</p>
          </div>
        ) : employee.idleSince ? (
          <div>
            <p className="text-sm text-secondary">待機開始</p>
            <p className="text-lg font-bold">
              {formatClock(employee.idleSince)}
            </p>
          </div>
        ) : null}
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          {employee.currentTask ? (
            <Stat
              label="終わる見込み"
              value={
                employee.currentTask.estimatedFinishAt
                  ? formatClock(employee.currentTask.estimatedFinishAt)
                  : "未定"
              }
            />
          ) : null}
          <Stat label="次の仕事" value={`${employee.waitingCount}件`} />
          <Stat label="相談中" value={`${employee.consultingCount}件`} />
        </dl>
        {canRequest && employee.state !== "retired" ? (
          <Button asChild className="h-11 justify-self-start font-bold">
            <AppLink href="/tasks">仕事を頼む</AppLink>
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function EmployeeCardList({
  overview,
  canRequest,
  canHire,
}: {
  overview: EmployeeOverview;
  canRequest: boolean;
  canHire: boolean;
}) {
  const working = overview.items.filter((e) => e.state === "working").length;
  const idle = overview.items.filter((e) => e.state === "idle").length;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold md:text-[28px]">社員</h1>
        <div className="flex flex-wrap items-center gap-4">
          <p>
            仕事中 <b>{working}人</b>、待機中 <b>{idle}人</b>
          </p>
          {canHire ? (
            <Button asChild variant="outline" className="h-11 font-bold">
              <AppLink href="/employees/new">採用</AppLink>
            </Button>
          ) : null}
        </div>
      </div>
      {overview.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-secondary">
          社員はありません
        </p>
      ) : (
        <ul className="grid gap-4 @min-[760px]:grid-cols-2">
          {overview.items.map((employee) => (
            <EmployeeCardItem
              key={employee.id}
              employee={employee}
              canRequest={canRequest}
            />
          ))}
        </ul>
      )}
      <EmployeeTimeline rows={overview.timeline} />
    </>
  );
}
