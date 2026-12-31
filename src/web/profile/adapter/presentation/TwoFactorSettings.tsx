import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "../../../shared/adapter/presentation/FormField";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";

export function TwoFactorSettings({
  setup,
  pending,
  failure,
  message,
  onStart,
  onConfirm,
  onDisable,
  recoveryCodes = [],
}: {
  setup: { secret: string; otpauthUri: string } | null;
  pending: boolean;
  failure: FormFailure | null;
  message: string | null;
  onStart: () => void;
  onConfirm: (code: string) => void;
  onDisable: (code: string) => void;
  recoveryCodes?: string[];
}) {
  return (
    <Card className="grid gap-4 p-4">
      <h2 className="font-semibold">二要素認証</h2>
      {!setup ? (
        <Button
          type="button"
          disabled={pending}
          onClick={onStart}
          className="justify-self-start"
        >
          二要素認証を設定
        </Button>
      ) : (
        <>
          <p className="text-sm">認証アプリに次の URI を登録してください。</p>
          <p className="break-all rounded bg-muted p-2 text-sm">
            秘密: <span>{setup.secret}</span>
          </p>
          <code className="break-all rounded bg-muted p-2 text-xs">
            {setup.otpauthUri}
          </code>
          <p className="text-sm">登録後、確認コードを入力してください。</p>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              onConfirm(String(data.get("code") ?? ""));
            }}
          >
            <FormField
              label="二要素認証コード"
              name="code"
              inputMode="numeric"
            />
            <Button
              type="submit"
              disabled={pending}
              className="justify-self-start"
            >
              二要素認証を確認
            </Button>
          </form>
        </>
      )}
      {recoveryCodes.length > 0 ? (
        <p className="break-all rounded bg-muted p-2 text-sm">
          リカバリーコード: <span>{recoveryCodes.join(" ")}</span>
        </p>
      ) : null}
      {recoveryCodes.length > 0 ? (
        <form
          className="grid gap-4 border-t pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            onDisable(String(data.get("disableCode") ?? ""));
          }}
        >
          <FormField
            label="二要素認証コード"
            name="disableCode"
            required={false}
          />
          <Button
            type="submit"
            disabled={pending}
            variant="outline"
            className="justify-self-start"
          >
            二要素認証を無効化
          </Button>
        </form>
      ) : null}
      <FormStatus failure={failure} message={message} />
    </Card>
  );
}
