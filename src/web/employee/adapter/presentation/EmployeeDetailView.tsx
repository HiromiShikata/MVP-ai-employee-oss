import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { formatClock, formatElapsed } from "../../domain/format";
import { occupationFigureOf } from "../../domain/occupationFigure";
import type { EmployeeDetail } from "../../domain/types";
import { EmployeeDeskFigure, EmployeePortrait } from "./EmployeeFigure";
import { EmployeeStateTag } from "./EmployeeStateTag";
import { EmployeeTimeline } from "./EmployeeTimeline";

const HELD_REASONS: Record<string, string> = {
  operator_consultation: "運営に相談中",
  customer_consultation: "お客様に相談中",
  account_expired: "アカウントが切れた",
  contract_stopped: "契約が止まった",
};

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid content-start gap-2 rounded-lg border border-border bg-surface p-4 md:p-6">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function TaskRow({
  id,
  lead,
  title,
  trail,
}: {
  id: string;
  lead?: number;
  title: string;
  trail?: string;
}) {
  return (
    <li className="border-b border-border last:border-b-0">
      <AppLink
        href={`/tasks/${id}`}
        className="flex min-h-11 items-center gap-3 py-2"
      >
        {lead ? (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-sm">
            {lead}
          </span>
        ) : null}
        <span className="min-w-0 flex-1">{title}</span>
        {trail ? <span className="text-sm">{trail}</span> : null}
      </AppLink>
    </li>
  );
}

export function EmployeeDetailView({
  detail,
  now,
  canRequest,
  canManage,
  chatEnabled = true,
}: {
  detail: EmployeeDetail;
  now: Date;
  canRequest: boolean;
  canManage: boolean;
  chatEnabled?: boolean;
}) {
  const { employee, currentSteps, waiting, consulting, finished } = detail;
  const figure = occupationFigureOf(employee.occupationName);
  const task = employee.currentTask;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <EmployeePortrait
            name={employee.name}
            figure={figure}
            photoUrl={
              employee.photoKey ? `/api/employees/${employee.id}/photo` : null
            }
            className="size-16"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold md:text-[28px]">
              {employee.name}
            </h1>
            <p className="text-sm text-secondary">{employee.occupationName}</p>
          </div>
          <EmployeeStateTag state={employee.state} />
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && employee.state !== "retired" ? (
            <Button asChild variant="outline" className="h-11 font-bold">
              <AppLink href={`/employees/${employee.id}/instruction`}>
                担当する仕事
              </AppLink>
            </Button>
          ) : null}
          {chatEnabled ? (
            <Button asChild variant="outline" className="h-11 font-bold">
              <AppLink href={`/chats?employee=${employee.id}`}>
                会話を開く
              </AppLink>
            </Button>
          ) : null}
          {canRequest && employee.state !== "retired" ? (
            <Button asChild className="h-11 font-bold">
              <AppLink href="/tasks">仕事を頼む</AppLink>
            </Button>
          ) : null}
        </div>
      </div>
      <section
        className={cn(
          "flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4 md:p-6",
          task && "border-l-4 border-l-state-success",
        )}
      >
        <div className="grid min-w-0 flex-1 gap-2">
          <h2 className="text-xl font-bold">いまの仕事</h2>
          {task ? (
            <>
              <AppLink
                href={`/tasks/${task.id}`}
                className="flex min-h-11 items-center text-xl font-bold"
              >
                {task.title}
              </AppLink>
              <p className="text-secondary">
                {task.startedAt
                  ? `開始 ${formatClock(task.startedAt)}　・　経過 ${formatElapsed(task.startedAt, now)}　・　`
                  : ""}
                終わる見込み{" "}
                {task.estimatedFinishAt
                  ? formatClock(task.estimatedFinishAt)
                  : "未定"}
              </p>
              {currentSteps.length > 0 ? (
                <ol className="grid gap-1">
                  {currentSteps.map((step) => (
                    <li
                      key={step.position}
                      className="flex items-center gap-3 border-t border-border py-2"
                    >
                      <span
                        className={cn(
                          "w-12 shrink-0 text-sm font-bold",
                          step.status === "done"
                            ? "text-state-success"
                            : "text-secondary",
                        )}
                      >
                        {step.status === "done" ? "済" : "未"}
                      </span>
                      <span className="min-w-0">{step.instruction}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </>
          ) : (
            <p className="text-secondary">なし</p>
          )}
        </div>
        {task ? (
          <div className="hidden sm:block">
            <EmployeeDeskFigure figure={figure} />
          </div>
        ) : null}
      </section>
      <EmployeeTimeline
        rows={[
          { employeeId: employee.id, name: null, segments: detail.timeline },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`次の仕事　${waiting.length}件`}>
          <ol>
            {waiting.map((item, index) => (
              <TaskRow
                key={item.id}
                id={item.id}
                lead={index + 1}
                title={item.title}
              />
            ))}
          </ol>
        </Panel>
        <Panel title={`止まっている仕事　${consulting.length}件`}>
          <ul>
            {consulting.map((item) => (
              <TaskRow
                key={item.id}
                id={item.id}
                title={item.title}
                trail={HELD_REASONS[item.heldReason ?? ""]}
              />
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title="終わった仕事">
        <ul>
          {finished.map((item) => (
            <TaskRow
              key={item.id}
              id={item.id}
              title={item.title}
              trail={item.finishedAt ? formatClock(item.finishedAt) : undefined}
            />
          ))}
        </ul>
      </Panel>
    </>
  );
}
