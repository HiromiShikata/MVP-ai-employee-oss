import { DataState } from "../shared/adapter/presentation/DataState";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { ConsultationInbox } from "./adapter/presentation/ConsultationInbox";
import {
  CONSULTATION_INBOX_PAGE_SIZE,
  useConsultationInbox,
} from "./adapter/repository/useConsultationInbox";
import { ConsultationAnswerPanel } from "./ConsultationAnswerPanel";

export function ConsultationListPage({
  consultationId,
  onAnswered = async () => undefined,
}: {
  consultationId?: string;
  onAnswered?: () => Promise<void>;
}) {
  const inbox = useConsultationInbox();
  const items = inbox.data?.items;
  const selectedId = consultationId ?? items?.[0]?.id ?? null;
  return (
    <>
      <PageHeading title="相談">
        {inbox.data ? (
          <span className="font-bold">{inbox.data.total}件</span>
        ) : null}
      </PageHeading>
      <DataState
        loading={!inbox.data}
        error={inbox.error}
        empty={inbox.data?.total === 0 && !consultationId}
        emptyText="相談はありません"
      />
      {selectedId ? (
        <ConsultationInbox
          items={items ?? []}
          total={inbox.data?.total ?? 0}
          offset={inbox.offset}
          pageSize={CONSULTATION_INBOX_PAGE_SIZE}
          selectedId={selectedId}
          focusDetail={consultationId !== undefined}
          onOffsetChange={inbox.changeOffset}
          detail={
            <ConsultationAnswerPanel
              key={selectedId}
              consultationId={selectedId}
              summary={items?.find((item) => item.id === selectedId)}
              onAnswered={async () => {
                await inbox.reload();
                await onAnswered();
              }}
              showTask
            />
          }
        />
      ) : null}
    </>
  );
}

export function ConsultationPage({
  consultationId,
  onAnswered,
}: {
  consultationId: string;
  onAnswered?: () => Promise<void>;
}) {
  return (
    <ConsultationListPage
      consultationId={consultationId}
      onAnswered={onAnswered}
    />
  );
}
