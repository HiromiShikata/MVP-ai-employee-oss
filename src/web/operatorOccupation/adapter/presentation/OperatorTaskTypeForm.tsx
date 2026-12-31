import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  fieldClassName,
  formFieldsClassName,
} from "../../../shared/adapter/presentation/controlClassNames";

import { FormField } from "../../../shared/adapter/presentation/FormField";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import {
  type OperatorTaskType,
  type OperatorTaskTypeInput,
  taskTypeChecksOfLines,
} from "../../domain/occupation";

export function OperatorTaskTypeForm({
  taskType,
  pending,
  onSubmit,
}: {
  taskType: OperatorTaskType | null;
  pending: boolean;
  onSubmit: (input: OperatorTaskTypeInput) => void;
}) {
  const checksId = useId();
  return (
    <form
      className={`grid gap-3 ${formFieldsClassName}`}
      onSubmit={formSubmitHandler((data) =>
        onSubmit({
          name: formText(data, "name"),
          checks: taskTypeChecksOfLines(formText(data, "checks")),
        }),
      )}
    >
      <FormField label="仕事の種類" name="name" defaultValue={taskType?.name} />
      <div className="grid gap-1">
        <Label htmlFor={checksId}>検査</Label>
        <Textarea
          id={checksId}
          name="checks"
          className={fieldClassName}
          defaultValue={taskType?.checks.join("\n")}
        />
      </div>
      <Button
        type="submit"
        className="h-11 justify-self-end text-base"
        disabled={pending}
      >
        {taskType ? "保存" : "追加"}
      </Button>
    </form>
  );
}
