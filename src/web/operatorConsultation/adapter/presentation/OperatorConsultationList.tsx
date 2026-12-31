import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import {
  consultationWaitingTime,
  type OperatorConsultationSummary,
} from "../../domain/consultation";

export function OperatorConsultationList({
  consultations,
  selectedId,
  now,
}: {
  consultations: OperatorConsultationSummary[];
  selectedId: string | null;
  now: Date;
}) {
  return (
    <Card className="min-w-0 self-start overflow-hidden">
      <ul className="divide-y divide-border">
        {consultations.map((consultation) => (
          <li key={consultation.id}>
            <AppLink
              href={`/operator/consultations/${consultation.id}`}
              aria-current={consultation.id === selectedId ? "page" : undefined}
              className={cn(
                "grid min-h-11 gap-1 border-l-4 p-4 break-words",
                consultation.id === selectedId
                  ? "border-primary bg-state-info-tint"
                  : "border-transparent",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 font-bold">
                  {consultation.tenantName}
                </span>
                <Badge
                  tone="caution"
                  className="gap-2 border-0 px-3 py-1 text-sm font-bold before:size-2 before:rounded-full before:bg-current"
                >
                  {consultationWaitingTime(consultation.createdAt, now)}
                </Badge>
              </span>
              <span className="text-sm">{consultation.occupationName}</span>
              <span className="font-bold">{consultation.taskTitle}</span>
            </AppLink>
          </li>
        ))}
      </ul>
    </Card>
  );
}
