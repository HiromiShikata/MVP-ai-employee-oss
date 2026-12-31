import { Button } from "@/components/ui/button";
import { formFieldsClassName } from "../../../shared/adapter/presentation/controlClassNames";

import { FormField } from "../../../shared/adapter/presentation/FormField";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import type { FormFailure } from "../../../shared/domain/types";

export type TenantCreateInput = {
  name: string;
  ownerName: string;
  ownerEmail: string;
};

export function TenantCreateForm({
  pending,
  failure,
  onSubmit,
}: {
  pending: boolean;
  failure: FormFailure | null;
  onSubmit: (input: TenantCreateInput) => void;
}) {
  return (
    <form
      className={`grid gap-4 ${formFieldsClassName}`}
      onSubmit={formSubmitHandler((data) =>
        onSubmit({
          name: formText(data, "name"),
          ownerName: formText(data, "ownerName"),
          ownerEmail: formText(data, "ownerEmail"),
        }),
      )}
    >
      <FormField label="会社名" name="name" />
      <FormField label="Owner の氏名" name="ownerName" />
      <FormField
        label="Owner のメールアドレス"
        name="ownerEmail"
        type="email"
      />
      <FormStatus failure={failure} />
      <Button
        type="submit"
        disabled={pending}
        className="h-11 justify-self-start text-base"
      >
        登録して招待を作る
      </Button>
    </form>
  );
}
