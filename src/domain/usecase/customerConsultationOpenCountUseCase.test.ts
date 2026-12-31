import { describe, expect, it } from "vitest";

import type { Actor } from "../entity/actor";
import type { Task } from "../entity/task";
import { customerConsultationOpenCount } from "./customerConsultationOpenCountUseCase";
import {
  taskTestDependenciesCreate,
  taskTestStateCreate,
} from "./taskTestDoubles";

const owner: Actor = {
  id: "owner",
  name: "Owner",
  email: "owner@example.test",
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

const requester: Actor = {
  ...owner,
  id: "requester",
  isOwner: false,
  permissions: ["task_request"],
};

const viewer: Actor = {
  ...requester,
  id: "viewer",
  permissions: ["task_view"],
};

function taskOf(
  id: string,
  organizationId: string,
  status: Task["status"] = "held",
): Task {
  return {
    id,
    tenantId: "tenant-a",
    employeeId: "employee-a",
    organizationId,
    taskTypeId: null,
    title: id,
    body: id,
    status,
    heldReason: "customer_consultation",
    position: 1,
    sourceEmployeeChatMessageId: null,
    createdAt: "2026-12-30T01:00:00.000Z",
  };
}

describe("customerConsultationOpenCount", () => {
  it("counts unanswered consultations for visible organizations and excludes answered, canceled, and other tenants", async () => {
    const state = taskTestStateCreate();
    state.tasks = [
      taskOf("visible-open", "org-visible"),
      taskOf("visible-answered", "org-visible"),
      taskOf("visible-canceled", "org-visible", "canceled"),
      taskOf("hidden-open", "org-hidden"),
      { ...taskOf("other-tenant", "org-visible"), tenantId: "tenant-b" },
    ];
    state.consultations = [
      ...state.tasks.map((task) => ({
        id: `consult-${task.id}`,
        tenantId: task.tenantId,
        taskId: task.id,
        question: task.id,
        answer:
          task.id === "visible-answered"
            ? {
                kind: "text" as const,
                text: "回答済み",
                answeredAt: "2026-12-30T02:00:00.000Z",
              }
            : null,
        createdAt: "2026-12-30T01:00:00.000Z",
      })),
    ];
    state.workingOrganizations = { requester: ["org-visible"] };
    const deps = taskTestDependenciesCreate(state, {
      now: new Date("2026-12-30T03:00:00.000Z"),
    });

    await expect(
      customerConsultationOpenCount(deps, requester),
    ).resolves.toEqual({ count: 1 });
    await expect(customerConsultationOpenCount(deps, owner)).resolves.toEqual({
      count: 2,
    });
  });

  it("returns zero without task_request permission", async () => {
    const state = taskTestStateCreate();
    state.tasks = [taskOf("open", "org-visible")];
    state.consultations = [
      {
        id: "consult-open",
        tenantId: "tenant-a",
        taskId: "open",
        question: "質問",
        answer: null,
        createdAt: "2026-12-30T01:00:00.000Z",
      },
    ];
    state.workingOrganizations = { viewer: ["org-visible"] };
    const deps = taskTestDependenciesCreate(state, {
      now: new Date("2026-12-30T03:00:00.000Z"),
    });

    await expect(customerConsultationOpenCount(deps, viewer)).resolves.toEqual({
      count: 0,
    });
  });
});
