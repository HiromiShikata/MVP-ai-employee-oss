import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  fieldClassName,
  secondaryButtonClassName,
} from "../../../shared/adapter/presentation/controlClassNames";

import { formSubmitHandler } from "../../../shared/adapter/presentation/formValues";
import type { OperatorConsultationCustomerQuestion } from "../../domain/consultation";

function emptyOption() {
  return { id: crypto.randomUUID(), label: "", consequence: "" };
}

export function OperatorCustomerQuestionForm({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (question: OperatorConsultationCustomerQuestion) => void;
}) {
  const [body, setBody] = useState("");
  const [options, setOptions] = useState(() => [emptyOption(), emptyOption()]);
  const change = (index: number, value: Partial<(typeof options)[number]>) =>
    setOptions(
      options.map((option, position) =>
        position === index ? { ...option, ...value } : option,
      ),
    );
  return (
    <form
      className="grid gap-3 border-t border-border pt-4"
      onSubmit={formSubmitHandler(() =>
        onSubmit({
          body,
          options: options.map(({ label, consequence }) => ({
            label,
            consequence,
          })),
        }),
      )}
    >
      <Textarea
        aria-label="質問"
        placeholder="質問"
        className={`min-h-24 ${fieldClassName}`}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      {options.map((option, index) => (
        <div key={option.id} className="grid gap-2 sm:grid-cols-2">
          <Input
            aria-label={`選択肢${index + 1}`}
            placeholder={`選択肢${index + 1}`}
            className={`h-11 ${fieldClassName}`}
            value={option.label}
            onChange={(event) => change(index, { label: event.target.value })}
          />
          <Input
            aria-label={`起きること${index + 1}`}
            placeholder={`起きること${index + 1}`}
            className={`h-11 ${fieldClassName}`}
            value={option.consequence}
            onChange={(event) =>
              change(index, { consequence: event.target.value })
            }
          />
        </div>
      ))}
      <div className="flex flex-wrap justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          className={secondaryButtonClassName}
          onClick={() => setOptions([...options, emptyOption()])}
        >
          選択肢を追加
        </Button>
        <Button type="submit" className="h-11 text-base" disabled={pending}>
          送る
        </Button>
      </div>
    </form>
  );
}
