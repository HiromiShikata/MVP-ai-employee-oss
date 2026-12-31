import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";
import { formatClock, formatDate } from "../../domain/format";
import type { OccupationFigure } from "../../domain/occupationFigure";
import type { EmployeeInstructionView } from "../../domain/types";
import { EmployeePortrait } from "./EmployeeFigure";

export function EmployeeInstructionForm({
  view,
  figure,
  pending,
  failure,
  message,
  onSave,
  onPhotoSelect,
  initialShownVersion = null,
}: {
  view: EmployeeInstructionView;
  figure: OccupationFigure;
  pending: boolean;
  failure?: FormFailure | null;
  message?: string | null;
  onSave: (input: { name: string; body: string }) => void;
  onPhotoSelect: (file: File) => void;
  initialShownVersion?: number | null;
}) {
  const latest = view.versions[0];
  const photoId = useId();
  const nameId = useId();
  const bodyId = useId();
  const [name, setName] = useState(view.employee.name);
  const [body, setBody] = useState(latest?.body ?? "");
  const [shown, setShown] = useState(initialShownVersion);
  const past = view.versions.find(
    (version) => version.version === shown && version !== latest,
  );
  return (
    <>
      <h1 className="text-2xl font-bold md:text-[28px]">担当する仕事</h1>
      <FormStatus failure={failure} message={message} />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_16rem]">
        <form
          className="grid gap-4 rounded-lg border border-border bg-surface p-4 md:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            onSave({ name, body });
          }}
        >
          <div className="flex items-end gap-4">
            <EmployeePortrait
              name={view.employee.name}
              figure={figure}
              photoUrl={
                view.employee.photoKey
                  ? `/api/employees/${view.employee.id}/photo`
                  : null
              }
              className="h-32 w-24"
            />
            <label
              htmlFor={photoId}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-border px-4 font-bold text-primary"
            >
              写真を選ぶ
              <input
                id={photoId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onPhotoSelect(file);
                }}
              />
            </label>
          </div>
          <div className="grid gap-1">
            <Label htmlFor={nameId}>名前</Label>
            <Input
              id={nameId}
              required
              maxLength={50}
              className="h-11"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          {past ? (
            <div className="grid gap-1">
              <p className="text-sm font-bold">
                版 {past.version} の担当する仕事と守ること
              </p>
              <p className="min-h-48 whitespace-pre-wrap rounded-md border border-border bg-background p-3">
                {past.body}
              </p>
            </div>
          ) : (
            <div className="grid gap-1">
              <Label htmlFor={bodyId}>担当する仕事と守ること</Label>
              <Textarea
                id={bodyId}
                maxLength={10000}
                className="min-h-64 text-base"
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </div>
          )}
          <Button
            type="submit"
            className="h-11 justify-self-start font-bold"
            disabled={pending || past !== undefined}
          >
            保存
          </Button>
        </form>
        <section className="grid gap-2 rounded-lg border border-border bg-surface p-4">
          <h2 className="text-xl font-bold">版</h2>
          <ul>
            {view.versions.map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  aria-pressed={(past ?? latest) === version}
                  className={cn(
                    "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm",
                    (past ?? latest) === version && "bg-state-info-tint",
                  )}
                  onClick={() => setShown(version.version)}
                >
                  <b>版 {version.version}</b>
                  <span className="text-secondary">
                    {formatDate(version.createdAt)}{" "}
                    {formatClock(version.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
