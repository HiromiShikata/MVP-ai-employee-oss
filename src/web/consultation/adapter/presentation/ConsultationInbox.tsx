import { type ReactNode, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { EmployeeFigure } from "../../../shared/adapter/presentation/EmployeeFigure";
import { StatusChip } from "../../../shared/adapter/presentation/StatusChip";
import { durationLabel } from "../../../shared/domain/durationLabel";
import { taskEmployeePhotoUrl } from "../../../shared/domain/employeePhoto";
import type { CustomerConsultationInboxItem } from "../../../shared/domain/types";

export function ConsultationInbox({
  items,
  total,
  offset,
  pageSize,
  selectedId,
  focusDetail,
  onOffsetChange,
  detail,
}: {
  items: CustomerConsultationInboxItem[];
  total: number;
  offset: number;
  pageSize: number;
  selectedId: string | null;
  focusDetail: boolean;
  onOffsetChange: (offset: number) => void;
  detail: ReactNode;
}) {
  const detailElement = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusDetail && window.matchMedia?.("(max-width: 1023px)").matches) {
      detailElement.current?.scrollIntoView();
    }
  }, [focusDetail]);
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-5">
      <div className="grid min-w-0 gap-2">
        {items.length > 0 ? (
          <Card className="overflow-hidden p-0">
            <ul>
              {items.map((item) => (
                <li
                  key={item.id}
                  className="border-b border-border last:border-b-0"
                >
                  <AppLink
                    href={`/consultations/${item.id}`}
                    aria-current={item.id === selectedId ? "true" : undefined}
                    className={`flex gap-3 border-l-4 p-4 ${
                      item.id === selectedId
                        ? "border-primary bg-state-info-tint"
                        : "border-transparent"
                    }`}
                  >
                    <EmployeeFigure
                      occupationName={item.occupationName}
                      name={item.employeeName}
                      photoUrl={taskEmployeePhotoUrl(item)}
                      className="size-12 self-start"
                    />
                    <span className="grid min-w-0 flex-1 gap-1">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-muted-foreground">
                          {item.employeeName}
                        </span>
                        <StatusChip
                          tone={item.answeredAt ? "neutral" : "consulting"}
                          label={
                            item.answeredAt
                              ? "回答済み"
                              : durationLabel(item.stoppedMinutes)
                          }
                        />
                      </span>
                      <span className="font-bold wrap-anywhere">
                        {item.taskTitle}
                      </span>
                    </span>
                  </AppLink>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        {total > pageSize ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="h-11 bg-surface"
              disabled={offset === 0}
              onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
            >
              前へ
            </Button>
            <Button
              variant="outline"
              className="h-11 bg-surface"
              disabled={offset + pageSize >= total}
              onClick={() => onOffsetChange(offset + pageSize)}
            >
              次へ
            </Button>
          </div>
        ) : null}
      </div>
      <div ref={detailElement} className="min-w-0 scroll-mt-4">
        {detail}
      </div>
    </div>
  );
}
