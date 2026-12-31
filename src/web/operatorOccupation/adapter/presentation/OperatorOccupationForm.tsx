import { Button } from "@/components/ui/button";
import { formFieldsClassName } from "../../../shared/adapter/presentation/controlClassNames";

import { FormField } from "../../../shared/adapter/presentation/FormField";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import type {
  OperatorOccupation,
  OperatorOccupationInput,
} from "../../domain/occupation";

export function OperatorOccupationForm({
  occupation,
  pending,
  onSubmit,
}: {
  occupation: OperatorOccupation | null;
  pending: boolean;
  onSubmit: (input: OperatorOccupationInput) => void;
}) {
  return (
    <form
      className={`grid gap-3 ${formFieldsClassName}`}
      onSubmit={formSubmitHandler((data) =>
        onSubmit({
          name: formText(data, "name"),
          monthlySalaryYen: Number(formText(data, "monthlySalaryYen")),
        }),
      )}
    >
      <FormField label="役割" name="name" defaultValue={occupation?.name} />
      <FormField
        label="月給（円）"
        name="monthlySalaryYen"
        type="number"
        inputMode="numeric"
        defaultValue={occupation?.monthlySalaryYen.toString()}
      />
      <Button
        type="submit"
        className="h-11 justify-self-end text-base"
        disabled={pending}
      >
        {occupation ? "保存" : "追加"}
      </Button>
    </form>
  );
}
