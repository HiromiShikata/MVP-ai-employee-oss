import { DataState } from "../shared/adapter/presentation/DataState";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
export function ChatPage() {
  return (
    <>
      <PageHeading title="会話" />
      <DataState
        loading={false}
        error={null}
        empty={true}
        emptyText="会話はありません"
      />
    </>
  );
}
