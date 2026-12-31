import { cn } from "@/lib/utils";

import { DataState } from "../../../shared/adapter/presentation/DataState";
import { PageHeading } from "../../../shared/adapter/presentation/PageHeading";
import type { FormFailure } from "../../../shared/domain/types";
import type {
  OperatorConsultationCustomerQuestion,
  OperatorConsultationSummary,
  OperatorConsultationView,
} from "../../domain/consultation";
import { OperatorConsultationList } from "./OperatorConsultationList";
import { OperatorConsultationThread } from "./OperatorConsultationThread";

export function OperatorConsultationScreen({
  consultations,
  listError,
  consultation,
  detailError,
  consultationId,
  now,
  pending,
  failure,
  onMessageCreate,
  onProceed,
  onCustomerAsk,
}: {
  consultations: OperatorConsultationSummary[] | null;
  listError: string | null;
  consultation: OperatorConsultationView | null;
  detailError: string | null;
  consultationId: string | null;
  now: Date;
  pending: boolean;
  failure: FormFailure | null;
  onMessageCreate: (body: string, onCreated: () => void) => void;
  onProceed: (body: string) => void;
  onCustomerAsk: (
    body: string,
    question: OperatorConsultationCustomerQuestion,
  ) => void;
}) {
  const selectedId = consultationId ?? consultations?.[0]?.id ?? null;
  return (
    <>
      <PageHeading title="社員からの相談">
        {consultations ? (
          <strong className="text-xl">{`${consultations.length}件`}</strong>
        ) : null}
      </PageHeading>
      <DataState
        loading={!consultations}
        error={listError}
        empty={consultations?.length === 0 && selectedId === null}
        emptyText="相談はありません"
      />
      <DataState
        loading={false}
        error={detailError}
        empty={false}
        emptyText=""
      />
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-5">
        {consultations && consultations.length > 0 ? (
          <OperatorConsultationList
            consultations={consultations}
            selectedId={selectedId}
            now={now}
          />
        ) : null}
        {consultation && consultation.id === selectedId ? (
          <div
            className={cn(
              "min-w-0",
              consultationId === null && "hidden lg:block",
            )}
          >
            <OperatorConsultationThread
              key={consultation.id}
              consultation={consultation}
              pending={pending}
              failure={failure}
              onMessageCreate={onMessageCreate}
              onProceed={onProceed}
              onCustomerAsk={onCustomerAsk}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
