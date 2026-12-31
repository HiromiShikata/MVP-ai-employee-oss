import { Mic, Square } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { EmployeeSummary } from "../../../shared/adapter/presentation/EmployeeSummary";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import { StatusChip } from "../../../shared/adapter/presentation/StatusChip";
import { durationLabel } from "../../../shared/domain/durationLabel";
import { taskTimeLabel } from "../../../shared/domain/taskTimeLabel";
import type {
  CustomerConsultation,
  CustomerConsultationOption,
  FormFailure,
  TaskListItem,
} from "../../../shared/domain/types";
import { useSpeechInput } from "./useSpeechInput";

export type ConsultationWaiting = {
  stoppedMinutes: number;
  expectedFinishAt: string | null;
};

export function ConsultationAnswerView({
  task,
  waiting,
  consultation,
  options,
  pending,
  failure,
  onChoose,
  onAnswerText,
}: {
  task?: Pick<
    TaskListItem,
    "id" | "title" | "employeeName" | "organizationName"
  >;
  waiting?: ConsultationWaiting;
  consultation: CustomerConsultation;
  options: CustomerConsultationOption[];
  pending: boolean;
  failure: FormFailure | null;
  onChoose: (optionId: string) => void;
  onAnswerText: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const effectIdPrefix = useId();
  const speech = useSpeechInput((spoken) =>
    setText((current) => `${current}${spoken}`.slice(0, 2000)),
  );
  const answer = consultation.answer;
  const adoptedOption =
    answer?.kind === "option"
      ? options.find((option) => option.id === answer.optionId)
      : undefined;
  return (
    <Card className="grid min-w-0 content-start gap-3 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">お客様への相談</h2>
        <StatusChip
          tone={answer ? "neutral" : "consulting"}
          label={answer ? "回答済み" : "回答待ち"}
        />
      </div>
      {task ? (
        <div className="grid min-w-0 gap-1">
          <EmployeeSummary
            employeeName={task.employeeName}
            organizationName={task.organizationName}
          />
          <AppLink
            href={`/tasks/${task.id}`}
            className="flex min-h-11 items-center break-words text-xl font-bold underline-offset-4 wrap-anywhere hover:underline"
          >
            {task.title}
          </AppLink>
        </div>
      ) : null}
      {waiting ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">止まっている時間</dt>
          <dd className="font-bold">{durationLabel(waiting.stoppedMinutes)}</dd>
          <dt className="text-muted-foreground">答えた後の見込み</dt>
          <dd className="font-bold">
            {waiting.expectedFinishAt
              ? `${taskTimeLabel(waiting.expectedFinishAt, new Date())} 完了`
              : "未定"}
          </dd>
        </dl>
      ) : null}
      <h3 className="whitespace-pre-wrap break-words rounded-lg bg-background p-4">
        {consultation.question}
      </h3>
      {answer ? (
        <p className="break-words rounded-lg bg-state-info-tint p-4">
          採用された答え:{" "}
          {answer.kind === "option"
            ? (adoptedOption?.label ?? "")
            : answer.text}
        </p>
      ) : (
        <>
          <ul className="grid gap-3">
            {options.map((option, index) => (
              <li key={option.id}>
                <Button
                  variant="outline"
                  className="h-auto min-h-11 w-full justify-start whitespace-normal border-primary/40 bg-surface px-4 py-3 text-left"
                  disabled={pending}
                  aria-label={`${option.label} を選ぶ`}
                  aria-describedby={`${effectIdPrefix}-${index}`}
                  onClick={() => onChoose(option.id)}
                >
                  <span className="grid min-w-0 break-words">
                    <span className="text-base font-bold text-primary">
                      {option.label}
                    </span>
                    <span
                      id={`${effectIdPrefix}-${index}`}
                      className="text-sm font-normal text-muted-foreground"
                    >
                      {option.effect}
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              onAnswerText(text);
            }}
          >
            <Textarea
              aria-label="自由に書く"
              placeholder="自由に書く"
              className="border-primary/40 bg-surface text-base"
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
              maxLength={2000}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                className="h-11 px-5 text-base font-bold"
                disabled={pending || text.trim() === ""}
              >
                回答する
              </Button>
              {speech.available ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 bg-surface px-4"
                  aria-pressed={speech.listening}
                  onClick={speech.listening ? speech.stop : speech.start}
                >
                  {speech.listening ? (
                    <Square aria-hidden="true" />
                  ) : (
                    <Mic aria-hidden="true" />
                  )}
                  {speech.listening ? "止める" : "声で入力"}
                </Button>
              ) : null}
            </div>
            {speech.failed ? (
              <p role="alert" className="text-sm text-danger">
                声を聞き取れませんでした
              </p>
            ) : null}
          </form>
        </>
      )}
      <FormStatus failure={failure} />
    </Card>
  );
}
