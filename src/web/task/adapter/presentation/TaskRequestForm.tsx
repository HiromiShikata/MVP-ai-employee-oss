import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";

export type TaskRequestInput = {
  employeeId: string;
  organizationId: string;
  taskTypeId: string | null;
  title: string;
  body: string;
};

export function TaskRequestForm({
  employees,
  pending,
  failure,
  onSubmit,
}: {
  employees: {
    id: string;
    name: string;
    departments: { id: string; name: string }[];
  }[];
  pending: boolean;
  failure: FormFailure | null;
  onSubmit: (input: TaskRequestInput) => void;
}) {
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? "");
  const departments =
    employees.find((employee) => employee.id === employeeId)?.departments ?? [];
  return (
    <Card className="p-4 md:p-6">
      <form
        className="grid gap-4"
        aria-labelledby="task-request-heading"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          onSubmit({
            employeeId: String(form.get("employeeId") ?? ""),
            organizationId: String(form.get("organizationId") ?? ""),
            taskTypeId: null,
            title: String(form.get("title") ?? ""),
            body: String(form.get("body") ?? ""),
          });
        }}
      >
        <h2 id="task-request-heading" className="text-xl font-bold">
          仕事を頼む
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="task-employee">AI社員</Label>
            <select
              id="task-employee"
              name="employeeId"
              value={employeeId}
              onChange={(event) => setEmployeeId(event.currentTarget.value)}
              required
              className="h-11 w-full min-w-0 rounded-md border border-input bg-surface px-3 text-base"
            >
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="task-organization">部署</Label>
            <select
              id="task-organization"
              name="organizationId"
              required
              className="h-11 w-full min-w-0 rounded-md border border-input bg-surface px-3 text-base"
            >
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="task-title">題名</Label>
          <Input
            id="task-title"
            name="title"
            className="h-11 bg-surface text-base"
            required
            maxLength={200}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="task-body">内容</Label>
          <Textarea
            id="task-body"
            name="body"
            className="bg-surface text-base"
            required
            maxLength={10000}
          />
        </div>
        <FormStatus failure={failure} />
        <Button
          type="submit"
          className="h-11 justify-self-start px-5 text-base font-bold"
          disabled={pending}
        >
          頼む
        </Button>
      </form>
    </Card>
  );
}
