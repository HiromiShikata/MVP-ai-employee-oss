import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type {
  FormFailure,
  UserNotificationPreference,
} from "../../../shared/domain/types";

export function NotificationPreferenceForm({
  inApp,
  email,
  pending,
  failure,
  message,
  onSubmit,
}: {
  inApp: boolean;
  email: boolean;
  pending: boolean;
  failure: FormFailure | null;
  message: string | null;
  onSubmit: (preference: UserNotificationPreference) => void;
}) {
  const [selectedInApp, setSelectedInApp] = useState(inApp);
  const [selectedEmail, setSelectedEmail] = useState(email);
  return (
    <Card className="p-4">
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit({ inApp: selectedInApp, email: selectedEmail });
        }}
      >
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">知らせの受け方</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={selectedInApp}
              disabled={!selectedEmail}
              onChange={(event) => setSelectedInApp(event.target.checked)}
            />
            画面の知らせ
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={selectedEmail}
              disabled={!selectedInApp}
              onChange={(event) => setSelectedEmail(event.target.checked)}
            />
            メール
          </label>
        </fieldset>
        <FormStatus failure={failure} message={message} />
        <Button type="submit" disabled={pending} className="justify-self-start">
          知らせの受け方を保存
        </Button>
      </form>
    </Card>
  );
}
