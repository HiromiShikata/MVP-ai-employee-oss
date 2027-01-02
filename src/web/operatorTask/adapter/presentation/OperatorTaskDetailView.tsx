import { Card } from "@/components/ui/card";
import { yenText } from "../../../operatorCost/domain/cost";
import { PageHeading } from "../../../shared/adapter/presentation/PageHeading";
import type { OperatorTaskView } from "../../domain/task";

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

export function OperatorTaskDetailView({ task }: { task: OperatorTaskView }) {
  return (
    <>
      <PageHeading title="仕事" />
      <Card className="grid gap-4 p-4 md:p-6">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">会社</dt>
            <dd className="font-bold">{task.tenantName}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">AI社員</dt>
            <dd className="font-bold">{task.employeeName}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">種類</dt>
            <dd>{task.taskTypeName ?? "種類の指定なし"}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">作成日時</dt>
            <dd>{dateTimeText(task.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">費用</dt>
            <dd>{yenText(task.costYen)}</dd>
          </div>
        </dl>
        {task.consulted && task.title ? (
          <div>
            <h2 className="text-sm text-muted-foreground">仕事の題名</h2>
            <p className="wrap-anywhere">{task.title}</p>
          </div>
        ) : null}
      </Card>
    </>
  );
}
