import { Button } from "@/components/ui/button";
import { FormField } from "../../../shared/adapter/presentation/FormField";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import type { FormFailure } from "../../../shared/domain/types";

export function TwoFactorChallengeForm({
  pending,
  failure,
  onSubmit,
}: {
  pending: boolean;
  failure: FormFailure | null;
  onSubmit: (input: { code?: string; recoveryCode?: string }) => void;
}) {
  return (
    <form
      className="grid gap-4"
      onSubmit={formSubmitHandler((data) => {
        const recoveryCode = formText(data, "recoveryCode");
        onSubmit(
          recoveryCode ? { recoveryCode } : { code: formText(data, "code") },
        );
      })}
    >
      <p className="text-sm text-muted-foreground">
        認証アプリの確認コードを入力してください。リカバリーコードも使えます。
      </p>
      <FormField
        label="二要素認証コード"
        name="code"
        inputMode="numeric"
        required={false}
      />
      <FormField
        label="リカバリーコード"
        name="recoveryCode"
        required={false}
      />
      <FormStatus failure={failure} />
      <Button type="submit" disabled={pending}>
        確認
      </Button>
    </form>
  );
}
