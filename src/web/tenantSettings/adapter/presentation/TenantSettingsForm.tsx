import { Button } from "@/components/ui/button";
import { FileField } from "../../../shared/adapter/presentation/FileField";

import { FormField } from "../../../shared/adapter/presentation/FormField";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import type { FormFailure } from "../../../shared/domain/types";

export type TenantSettingsValues = {
  name: string;
};

export function TenantSettingsForm({
  settings,
  pending,
  failure,
  message,
  onSubmit,
  onLogoChange,
}: {
  settings: TenantSettingsValues;
  pending: boolean;
  failure: FormFailure | null;
  message: string | null;
  onSubmit: (input: TenantSettingsValues) => void;
  onLogoChange?: (file: File) => void;
}) {
  return (
    <form
      className="grid gap-4"
      onSubmit={formSubmitHandler((data) => {
        onSubmit({
          name: formText(data, "name"),
        });
      })}
    >
      <FormField label="テナント名" name="name" defaultValue={settings.name} />
      <FileField
        id="tenant-logo"
        name="logo"
        label="会社ロゴ"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onLogoChange?.(file);
        }}
      />
      <FormStatus failure={failure} message={message} />
      <Button type="submit" disabled={pending} className="justify-self-start">
        保存
      </Button>
    </form>
  );
}
