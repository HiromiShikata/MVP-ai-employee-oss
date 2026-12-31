import { DataState } from "../shared/adapter/presentation/DataState";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import type {
  CustomerConsultation,
  CustomerConsultationInboxItem,
  CustomerConsultationOption,
  TaskListItem,
} from "../shared/domain/types";
import { ConsultationAnswerView } from "./adapter/presentation/ConsultationAnswerView";

type ConsultationDetail = {
  consultation: CustomerConsultation;
  options: CustomerConsultationOption[];
  task: TaskListItem;
};

export function ConsultationAnswerPanel({
  consultationId,
  showTask = false,
  summary,
  onAnswered,
}: {
  consultationId: string;
  showTask?: boolean;
  summary?: CustomerConsultationInboxItem;
  onAnswered: () => Promise<void>;
}) {
  const detail = useResource<ConsultationDetail>(
    `/api/consultations/${consultationId}`,
  );
  const answer = useMutation<{ optionId: string } | { text: string }>(
    async (body) => {
      await apiRequest(
        "POST",
        `/api/consultations/${consultationId}/answer`,
        body,
      );
      await detail.reload();
      await onAnswered();
      return null;
    },
  );
  return (
    <div className="grid min-w-0 content-start gap-4">
      <DataState
        loading={!detail.data}
        error={detail.error}
        empty={false}
        emptyText=""
      />
      {detail.data ? (
        <ConsultationAnswerView
          task={
            showTask
              ? {
                  ...detail.data.task,
                  employeeName:
                    summary?.employeeName ?? detail.data.task.employeeName,
                }
              : undefined
          }
          waiting={summary}
          consultation={detail.data.consultation}
          options={detail.data.options}
          pending={answer.pending}
          failure={answer.failure}
          onChoose={(optionId) => void answer.submit({ optionId })}
          onAnswerText={(text) => void answer.submit({ text })}
        />
      ) : null}
    </div>
  );
}
