import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";

export function SlackConnectButton({
  failure,
  onConnect,
}: {
  failure?: FormFailure | null;
  onConnect: () => void;
}) {
  return (
    <div className="grid gap-2">
      <button
        type="button"
        className="min-h-11 rounded-md border-2 border-foreground px-3 py-2 text-sm"
        onClick={onConnect}
      >
        自分の Slack をつなぐ
      </button>
      <FormStatus failure={failure} message={null} />
    </div>
  );
}
