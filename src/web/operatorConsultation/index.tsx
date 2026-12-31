import { navigate } from "../shared/adapter/presentation/navigation";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import { useResource } from "../shared/adapter/repository/useResource";
import { OperatorConsultationScreen } from "./adapter/presentation/OperatorConsultationScreen";
import type {
  OperatorConsultationCustomerQuestion,
  OperatorConsultationSummary,
  OperatorConsultationView,
} from "./domain/consultation";

type ConsultationOperation =
  | { kind: "message"; body: string; onCreated: () => void }
  | {
      kind: "answer";
      body: string;
      customerQuestion: OperatorConsultationCustomerQuestion | null;
    };

export function OperatorConsultationPage({
  consultationId,
}: {
  consultationId: string | null;
}) {
  const list = useResource<{ items: OperatorConsultationSummary[] }>(
    "/api/operator/consultations",
  );
  const selectedId = consultationId ?? list.data?.items[0]?.id ?? null;
  const path = selectedId ? `/api/operator/consultations/${selectedId}` : null;
  const detail = useResource<OperatorConsultationView>(path);
  const operation = useMutation<ConsultationOperation>(async (input) => {
    if (input.kind === "message") {
      await apiRequest("POST", `${path}/messages`, { body: input.body });
      input.onCreated();
      await detail.reload();
      return null;
    }
    await apiRequest("POST", `${path}/answer`, {
      body: input.body,
      decision: input.customerQuestion ? "ask_customer" : "proceed",
      customerQuestion: input.customerQuestion,
    });
    if (consultationId) {
      navigate("/operator/consultations");
    } else {
      await list.reload();
    }
    return null;
  });
  return (
    <OperatorConsultationScreen
      consultations={list.data?.items ?? null}
      listError={list.error}
      consultation={detail.data}
      detailError={detail.error}
      consultationId={consultationId}
      now={new Date()}
      pending={operation.pending}
      failure={operation.failure}
      onMessageCreate={(body, onCreated) =>
        void operation.submit({ kind: "message", body, onCreated })
      }
      onProceed={(body) =>
        void operation.submit({
          kind: "answer",
          body,
          customerQuestion: null,
        })
      }
      onCustomerAsk={(body, customerQuestion) =>
        void operation.submit({ kind: "answer", body, customerQuestion })
      }
    />
  );
}
