import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { secondaryButtonClassName } from "../../../shared/adapter/presentation/controlClassNames";

import { DataState } from "../../../shared/adapter/presentation/DataState";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import { PageHeading } from "../../../shared/adapter/presentation/PageHeading";
import type { FormFailure } from "../../../shared/domain/types";
import type {
  OperatorOccupation,
  OperatorOccupationInput,
  OperatorTaskTypeInput,
} from "../../domain/occupation";
import { OperatorOccupationForm } from "./OperatorOccupationForm";
import { OperatorTaskTypeForm } from "./OperatorTaskTypeForm";

type Selection =
  { kind: "first" } | { kind: "new" } | { kind: "existing"; id: string };

function selectedOf<Item extends { id: string }>(
  items: Item[],
  selection: Selection,
): Item | null {
  if (selection.kind === "new") return null;
  if (selection.kind === "first") return items[0] ?? null;
  return items.find((item) => item.id === selection.id) ?? null;
}

const rowClass = (selected: boolean) =>
  cn(
    "flex min-h-11 w-full flex-wrap items-center justify-between gap-2 border-l-4 px-4 py-2 text-left break-words",
    selected ? "border-primary bg-state-info-tint" : "border-transparent",
  );

export function OperatorOccupationScreen({
  occupations,
  error,
  pending,
  failure,
  onOccupationCreate,
  onOccupationUpdate,
  onTaskTypeCreate,
  onTaskTypeUpdate,
}: {
  occupations: OperatorOccupation[] | null;
  error: string | null;
  pending: boolean;
  failure: FormFailure | null;
  onOccupationCreate: (
    input: OperatorOccupationInput,
    onCreated: (id: string) => void,
  ) => void;
  onOccupationUpdate: (id: string, input: OperatorOccupationInput) => void;
  onTaskTypeCreate: (
    occupationId: string,
    input: OperatorTaskTypeInput,
    onCreated: (id: string) => void,
  ) => void;
  onTaskTypeUpdate: (id: string, input: OperatorTaskTypeInput) => void;
}) {
  const [occupationSelection, setOccupationSelection] = useState<Selection>({
    kind: "first",
  });
  const [taskTypeSelection, setTaskTypeSelection] = useState<Selection>({
    kind: "first",
  });
  const occupation = selectedOf(occupations ?? [], occupationSelection);
  const taskType = selectedOf(occupation?.taskTypes ?? [], taskTypeSelection);
  const occupationSelect = (selection: Selection) => {
    setOccupationSelection(selection);
    setTaskTypeSelection({ kind: "first" });
  };
  return (
    <>
      <PageHeading title="役割と月給" />
      <DataState
        loading={!occupations}
        error={error}
        empty={false}
        emptyText=""
      />
      <FormStatus failure={failure} />
      {occupations ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-5">
          <Card className="min-w-0 self-start overflow-hidden">
            <ul className="divide-y divide-border">
              {occupations.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={rowClass(item.id === occupation?.id)}
                    aria-pressed={item.id === occupation?.id}
                    onClick={() =>
                      occupationSelect({ kind: "existing", id: item.id })
                    }
                  >
                    <span className="font-bold">{item.name}</span>
                    <span className="text-sm">
                      {`${item.monthlySalaryYen.toLocaleString("ja-JP")}円`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex justify-end border-t border-border p-3">
              <Button
                variant="outline"
                className={secondaryButtonClassName}
                onClick={() => occupationSelect({ kind: "new" })}
              >
                追加
              </Button>
            </div>
          </Card>
          <div className="grid min-w-0 content-start gap-4">
            <Card className="p-4 md:p-6">
              <OperatorOccupationForm
                key={occupation?.id ?? "new"}
                occupation={occupation}
                pending={pending}
                onSubmit={(input) =>
                  occupation
                    ? onOccupationUpdate(occupation.id, input)
                    : onOccupationCreate(input, (id) =>
                        occupationSelect({ kind: "existing", id }),
                      )
                }
              />
            </Card>
            {occupation ? (
              <Card className="overflow-hidden">
                <ul className="divide-y divide-border border-b border-border">
                  {occupation.taskTypes.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={rowClass(item.id === taskType?.id)}
                        aria-pressed={item.id === taskType?.id}
                        onClick={() =>
                          setTaskTypeSelection({
                            kind: "existing",
                            id: item.id,
                          })
                        }
                      >
                        <span className="font-bold">{item.name}</span>
                        <span className="text-sm">{`検査 ${item.checks.length}`}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="grid gap-3 p-4 md:p-6">
                  {taskType ? (
                    <Button
                      variant="outline"
                      className={`justify-self-end ${secondaryButtonClassName}`}
                      onClick={() => setTaskTypeSelection({ kind: "new" })}
                    >
                      追加
                    </Button>
                  ) : null}
                  <OperatorTaskTypeForm
                    key={`${occupation.id}:${taskType?.id ?? "new"}`}
                    taskType={taskType}
                    pending={pending}
                    onSubmit={(input) =>
                      taskType
                        ? onTaskTypeUpdate(taskType.id, input)
                        : onTaskTypeCreate(occupation.id, input, (id) =>
                            setTaskTypeSelection({ kind: "existing", id }),
                          )
                    }
                  />
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
