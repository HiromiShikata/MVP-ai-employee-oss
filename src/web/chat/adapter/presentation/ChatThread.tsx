import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { EmployeePortrait } from "../../../employee/adapter/presentation/EmployeeFigure";
import { occupationFigureOf } from "../../../employee/domain/occupationFigure";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";
import type { ChatThreadMessage } from "../../domain/chatThread";

export function ChatThread({
  title,
  messages,
  employeeName,
  employeeOccupationName,
  channelLabel,
  pending,
  failure,
  onSend,
}: {
  title: string;
  messages: ChatThreadMessage[];
  employeeName: string;
  employeeOccupationName: string;
  channelLabel: string | null;
  pending: boolean;
  failure: FormFailure | null;
  onSend: (body: string) => void;
}) {
  const [body, setBody] = useState("");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = body.trim();
    if (text === "") return;
    onSend(text);
    setBody("");
  };
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
      <header className="flex min-w-0 items-baseline justify-between gap-2 border-b border-border pb-2">
        <h2 className="min-w-0 truncate font-semibold">{title}</h2>
        {channelLabel ? (
          <span className="shrink-0 text-sm text-muted-foreground">
            {channelLabel}
          </span>
        ) : null}
      </header>
      <ol
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto"
        aria-label="発言"
      >
        {messages.map((message) => (
          <li
            key={message.id}
            className={`flex min-w-0 flex-col gap-1 ${message.speaker === "you" ? "items-end" : "items-start"}`}
          >
            <div className="flex min-w-0 max-w-full items-start gap-2">
              {message.speaker === "employee" ? (
                <EmployeePortrait
                  name={employeeName}
                  figure={occupationFigureOf(employeeOccupationName)}
                  photoUrl={message.speakerPhotoUrl}
                  className="h-12 w-9"
                />
              ) : null}
              <div
                className={`min-w-0 max-w-full break-words whitespace-pre-wrap rounded-lg px-4 py-3 text-sm ${message.speaker === "you" ? "ml-[12%] bg-chat-user-bubble" : "bg-chat-employee-bubble"}`}
              >
                <p className="font-semibold">
                  <span>{message.speakerName}</span> ・ {message.sourceLabel} ・{" "}
                  {message.createdAt}
                </p>
                <p>{message.body}</p>
              </div>
            </div>
            {message.taskHref ? (
              <a href={message.taskHref} className="text-sm underline">
                仕事を開く
              </a>
            ) : null}
          </li>
        ))}
      </ol>
      <form className="grid min-w-0 shrink-0 gap-2" onSubmit={submit}>
        <label className="sr-only" htmlFor="chat-body">
          発言
        </label>
        <Textarea
          id="chat-body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="発言"
          className="min-h-20"
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={pending || body.trim() === ""}>
            送る
          </Button>
        </div>
      </form>
      <FormStatus failure={failure} message={null} />
    </section>
  );
}
