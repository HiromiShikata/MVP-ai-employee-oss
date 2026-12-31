import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { FormField } from "../../../shared/adapter/presentation/FormField";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import {
  formSubmitHandler,
  formText,
} from "../../../shared/adapter/presentation/formValues";
import type { FormFailure, Organization } from "../../../shared/domain/types";

export function OrganizationForm({
  organization,
  pending,
  failure,
  onSubmit,
  onCancel,
  organizations = [],
}: {
  organization: Organization | null;
  pending: boolean;
  failure: FormFailure | null;
  onSubmit: (input: {
    code: string;
    name: string;
    parentOrganizationId: string | null;
  }) => void;
  onCancel?: (() => void) | undefined;
  organizations?: Organization[];
}) {
  return (
    <Card className="p-4">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end"
        onSubmit={formSubmitHandler((data) =>
          onSubmit({
            code: formText(data, "code"),
            name: formText(data, "name"),
            parentOrganizationId:
              formText(data, "parentOrganizationId") || null,
          }),
        )}
      >
        <FormField
          label="部署コード"
          name="code"
          defaultValue={organization?.code}
        />
        <FormField
          label="部署名"
          name="name"
          defaultValue={organization?.name}
        />
        <label className="grid gap-1.5 sm:col-span-3">
          <span className="text-sm font-medium">親部署</span>
          <select
            name="parentOrganizationId"
            defaultValue={organization?.parentOrganizationId ?? ""}
            className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="">なし</option>
            {organizations
              .filter((item) => item.id !== organization?.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {organization ? "保存" : "追加"}
          </Button>
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
          ) : null}
        </div>
        <div className="sm:col-span-3">
          <FormStatus failure={failure} />
        </div>
      </form>
    </Card>
  );
}
