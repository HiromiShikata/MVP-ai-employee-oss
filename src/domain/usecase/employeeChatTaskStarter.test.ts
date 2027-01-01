import { describe, expect, it } from "vitest";
import { actorOf } from "./chatTestDoubles";
import { employeeChatTaskStarterOf } from "./employeeChatTaskStarter";
import {
  taskTestDependenciesCreate,
  taskTestStateCreate,
} from "./taskTestDoubles";

describe("employeeChatTaskStarterOf", () => {
  it("creates an untyped task and returns its queue position and finish time", async () => {
    const state = taskTestStateCreate();
    state.employees.push({
      id: "employee-1",
      tenantId: "tenant-1",
      occupationId: "occupation-1",
      name: "社員",
      photoKey: null,
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    state.employeeContracts["employee-1"] = {
      id: "contract-1",
      tenantId: "tenant-1",
      employeeId: "employee-1",
      monthlySalaryYen: 300000,
      startedAt: "2026-12-01T00:00:00.000Z",
      endedAt: null,
    };
    state.servedOrganizations["employee-1"] = ["organization-1"];
    state.tasks.push({
      id: "existing",
      tenantId: "tenant-1",
      employeeId: "employee-1",
      organizationId: "organization-1",
      taskTypeId: null,
      title: "先の仕事",
      body: "先に終える",
      status: "waiting",
      heldReason: null,
      position: 1,
      sourceEmployeeChatMessageId: null,
      createdAt: "2026-12-30T00:00:00.000Z",
    });
    const dependencies = taskTestDependenciesCreate(state, {
      now: new Date("2026-12-30T01:00:00.000Z"),
      ids: ["task-2"],
    });
    const result = await employeeChatTaskStarterOf(dependencies).start({
      tenantId: "tenant-1",
      actor: actorOf({
        id: "user-1",
        tenantId: "tenant-1",
        permissions: ["task_request"],
        isOwner: true,
      }),
      employeeId: "employee-1",
      organizationId: "organization-1",
      title: "新しい仕事",
      body: "仕事の内容",
      sourceEmployeeChatMessageId: "message-1",
    });
    expect(result).toEqual({
      taskId: "task-2",
      position: 2,
      estimatedFinishAt: "2026-12-30T02:00:00.000Z",
    });
    expect(state.tasks.at(-1)).toMatchObject({
      taskTypeId: null,
      sourceEmployeeChatMessageId: "message-1",
    });
  });

  it("returns the waiting order when the employee already has a running task", async () => {
    const state = taskTestStateCreate();
    state.employees.push({
      id: "employee-1",
      tenantId: "tenant-1",
      occupationId: "occupation-1",
      name: "社員",
      photoKey: null,
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    state.employeeContracts["employee-1"] = {
      id: "contract-1",
      tenantId: "tenant-1",
      employeeId: "employee-1",
      monthlySalaryYen: 300000,
      startedAt: "2026-12-01T00:00:00.000Z",
      endedAt: null,
    };
    state.servedOrganizations["employee-1"] = ["organization-1"];
    state.tasks.push(
      {
        id: "running",
        tenantId: "tenant-1",
        employeeId: "employee-1",
        organizationId: "organization-1",
        taskTypeId: null,
        title: "実行中の仕事",
        body: "実行中",
        status: "working",
        heldReason: null,
        position: 1,
        sourceEmployeeChatMessageId: null,
        createdAt: "2026-12-30T00:00:00.000Z",
      },
      {
        id: "waiting-1",
        tenantId: "tenant-1",
        employeeId: "employee-1",
        organizationId: "organization-1",
        taskTypeId: null,
        title: "待っている仕事 1",
        body: "先に待つ",
        status: "waiting",
        heldReason: null,
        position: 2,
        sourceEmployeeChatMessageId: null,
        createdAt: "2026-12-30T00:01:00.000Z",
      },
      {
        id: "waiting-2",
        tenantId: "tenant-1",
        employeeId: "employee-1",
        organizationId: "organization-1",
        taskTypeId: null,
        title: "待っている仕事 2",
        body: "次に待つ",
        status: "waiting",
        heldReason: null,
        position: 3,
        sourceEmployeeChatMessageId: null,
        createdAt: "2026-12-30T00:02:00.000Z",
      },
    );
    const dependencies = taskTestDependenciesCreate(state, {
      now: new Date("2026-12-30T01:00:00.000Z"),
      ids: ["task-4"],
    });

    const result = await employeeChatTaskStarterOf(dependencies).start({
      tenantId: "tenant-1",
      actor: actorOf({
        id: "user-1",
        tenantId: "tenant-1",
        permissions: ["task_request"],
        isOwner: true,
      }),
      employeeId: "employee-1",
      organizationId: "organization-1",
      title: "新しい仕事",
      body: "仕事の内容",
      sourceEmployeeChatMessageId: "message-2",
    });

    expect(result.position).toBe(3);
  });

  it("reads the queue position of an already started task without creating one", async () => {
    const state = taskTestStateCreate();
    state.tasks.push({
      id: "task-1",
      tenantId: "tenant-1",
      employeeId: "employee-1",
      organizationId: "organization-1",
      taskTypeId: null,
      title: "既存の仕事",
      body: "既存の内容",
      status: "waiting",
      heldReason: null,
      position: 1,
      sourceEmployeeChatMessageId: "message-1",
      createdAt: "2026-12-30T00:00:00.000Z",
      estimatedFinishAt: "2026-12-30T02:00:00.000Z",
    });
    const dependencies = taskTestDependenciesCreate(state, {
      now: new Date("2026-12-30T01:00:00.000Z"),
    });

    const result = await employeeChatTaskStarterOf(
      dependencies,
    ).getQueuePosition({
      tenantId: "tenant-1",
      employeeId: "employee-1",
      taskId: "task-1",
    });

    expect(result).toEqual({
      taskId: "task-1",
      position: 1,
      estimatedFinishAt: "2026-12-30T02:00:00.000Z",
    });
    expect(state.tasks).toHaveLength(1);
  });
});
