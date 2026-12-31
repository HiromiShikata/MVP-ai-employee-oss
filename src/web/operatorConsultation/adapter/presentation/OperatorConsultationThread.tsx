import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  fieldClassName,
  secondaryButtonClassName,
} from "../../../shared/adapter/presentation/controlClassNames";

import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";
import type {
  OperatorConsultationCustomerQuestion,
  OperatorConsultationView,
} from "../../domain/consultation";
import { consultationReasonLabel } from "../../domain/consultation";
import { OperatorCustomerQuestionForm } from "./OperatorCustomerQuestionForm";

export function OperatorConsultationThread({
  consultation,
  pending,
  failure,
  onMessageCreate,
  onProceed,
  onCustomerAsk,
}: {
  consultation: OperatorConsultationView;
  pending: boolean;
  failure: FormFailure | null;
  onMessageCreate: (body: string, onCreated: () => void) => void;
  onProceed: (body: string) => void;
  onCustomerAsk: (
    body: string,
    question: OperatorConsultationCustomerQuestion,
  ) => void;
}) {
  const [body, setBody] = useState("");
  const [asking, setAsking] = useState(false);
  return (
    <Card className="grid min-w-0 content-start gap-4 p-4 break-words md:p-6">
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">
          {`${consultation.tenantName} ・ ${consultation.occupationName}`}
        </p>
        <h2 className="text-xl font-bold">{consultation.taskTitle}</h2>
        {consultation.reason ? (
          <p className="text-sm text-muted-foreground">
            {`理由：${consultationReasonLabel(consultation.reason)}`}
          </p>
        ) : null}
      </div>
      <ul className="grid gap-4">
        {consultation.messages.map((message) => (
          <li
            key={message.id}
            className={cn(
              "rounded-lg p-4",
              message.author === "operator"
                ? "ml-[12%] bg-state-info-tint"
                : "bg-background",
            )}
          >
            <p className="font-bold">
              {message.author === "operator" ? "運営" : "AI社員"}
              <time dateTime={message.createdAt} className="ml-4">
                {new Date(message.createdAt).toLocaleTimeString("ja-JP", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </p>
            <p className="whitespace-pre-wrap">{message.body}</p>
          </li>
        ))}
      </ul>
      <FormStatus failure={failure} />
      {consultation.status === "open" ? (
        <>
          <Textarea
            aria-label="メッセージ"
            placeholder="メッセージを入力"
            className={cn("min-h-24", fieldClassName)}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button
              variant="outline"
              className={secondaryButtonClassName}
              disabled={false}
              onClick={() => onMessageCreate(body, () => setBody(""))}
            >
              送信
            </Button>
            <Button
              variant="outline"
              className={secondaryButtonClassName}
              disabled={false}
              onClick={() => onProceed(body)}
            >
              この方針で進める
            </Button>
            <Button
              className="h-11 text-base"
              aria-expanded={asking}
              disabled={false}
              onClick={() => setAsking(!asking)}
            >
              お客様に相談する
            </Button>
          </div>
          {asking ? (
            <OperatorCustomerQuestionForm
              pending={pending}
              onSubmit={(question) => onCustomerAsk(body, question)}
            />
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
