import { describe, expect, it } from "vitest";

import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "@/domain/usecase/taskRunnerTestDoubles";
import {
  handleRunnerRoute,
  type RunnerRouteDependencies,
} from "./runnerRoutes";

const token = "runner-test-token";

function responseOrThrow(response: Response | null): Response {
  if (!response) {
    throw new Error("runner route returned no response");
  }
  return response;
}
const tenantId = "tenant-a";
const employeeId = "employee-1";

function setup() {
  const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
  const repository = new InMemoryTaskRunnerRepository();
  seedTaskRunnerWorld(repository, {
    tenantId,
    employeeId,
    taskIds: ["task-1"],
  });
  let sequence = 0;
  const dependencies: RunnerRouteDependencies = {
    repository,
    tasks: repository,
    token,
    now: clock.now,
    newId: () => {
      sequence += 1;
      return `id-${sequence}`;
    },
    operatorNoticeMailer: {
      sendOperatorNotice: async () => undefined,
    },
    operatorEmail: null,
  };
  return { repository, dependencies };
}

function request(
  path: string,
  init: { method?: string; body?: unknown; authorized?: boolean } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (init.authorized !== false) {
    headers.authorization = `Bearer ${token}`;
  }
  return new Request(`https://example.test${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

describe("handleRunnerRoute", () => {
  it("refuses a request without the runner token and changes nothing", async () => {
    const { dependencies, repository } = setup();
    const response = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/employees/${employeeId}/claim`, {
        method: "POST",
        authorized: false,
      }),
      dependencies,
    );
    expect(response?.status).toBe(401);
    expect(repository.tasks.get("task-1")?.status).toBe("waiting");
  });

  it("refuses a wrong runner token with the same length", async () => {
    const { dependencies } = setup();
    const wrongToken = "runner-test-tokeN";
    expect(wrongToken).toHaveLength(token.length);

    const response = await handleRunnerRoute(
      new Request(
        `https://example.test/runner/tenants/${tenantId}/employees/${employeeId}/claim`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${wrongToken}`,
          },
        },
      ),
      dependencies,
    );
    expect(response?.status).toBe(401);
  });

  it("returns null for a path outside the runner API so the other routes handle it", async () => {
    const { dependencies } = setup();
    const response = await handleRunnerRoute(
      request("/api/tasks"),
      dependencies,
    );
    expect(response).toBeNull();
  });

  it("claims the next task for an employee and returns it with its steps", async () => {
    const { dependencies } = setup();
    const response = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/employees/${employeeId}/claim`, {
        method: "POST",
      }),
      dependencies,
    );
    expect(response?.status).toBe(200);
    const body = (await responseOrThrow(response).json()) as {
      task: { id: string; status: string } | null;
    };
    expect(body.task).toMatchObject({ id: "task-1", status: "working" });
  });

  it("sets a task type only for the requested tenant", async () => {
    const { dependencies, repository } = setup();
    const response = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/tasks/task-1/type`, {
        method: "PUT",
        body: { taskTypeId: "accounting-receipt-invoice-entry" },
      }),
      dependencies,
    );

    expect(response?.status).toBe(200);
    expect(repository.tasks.get("task-1")?.taskTypeId).toBe(
      "accounting-receipt-invoice-entry",
    );
    const otherTenantResponse = await handleRunnerRoute(
      request("/runner/tenants/tenant-b/tasks/task-1/type", {
        method: "PUT",
        body: { taskTypeId: "other-task-type" },
      }),
      dependencies,
    );
    expect(otherTenantResponse?.status).toBe(200);
    expect(repository.tasks.get("task-1")?.taskTypeId).toBe(
      "accounting-receipt-invoice-entry",
    );
  });

  it("answers 404 for an employee of another tenant", async () => {
    const { dependencies } = setup();
    const response = await handleRunnerRoute(
      request(`/runner/tenants/tenant-b/employees/${employeeId}/claim`, {
        method: "POST",
      }),
      dependencies,
    );
    expect(response?.status).toBe(404);
  });

  it("returns the selected AI model for an employee", async () => {
    const { dependencies, repository } = setup();
    (
      repository as unknown as {
        findEmployeeSelectedAiModel: (
          tenantId: string,
          employeeId: string,
        ) => Promise<string | null>;
      }
    ).findEmployeeSelectedAiModel = async () => "gpt-6.1-terra";

    const response = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/employees/${employeeId}/ai-model`),
      dependencies,
    );

    expect(response?.status).toBe(200);
    await expect(responseOrThrow(response).json()).resolves.toEqual({
      aiModel: "gpt-6.1-terra",
    });
  });

  it("answers 400 for a body that is not a valid plan, and does not save it", async () => {
    const { dependencies, repository } = setup();
    await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/employees/${employeeId}/claim`, {
        method: "POST",
      }),
      dependencies,
    );
    const response = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/tasks/task-1/steps`, {
        method: "POST",
        body: { estimatedMinutes: "thirty", steps: [] },
      }),
      dependencies,
    );
    expect(response?.status).toBe(400);
    expect(await repository.listSteps(tenantId, "task-1")).toEqual([]);
  });

  it("refuses a finished step run whose AI model name is not one of the known models", async () => {
    const { dependencies } = setup();
    await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/employees/${employeeId}/claim`, {
        method: "POST",
      }),
      dependencies,
    );
    await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/tasks/task-1/steps`, {
        method: "POST",
        body: {
          estimatedMinutes: 10,
          steps: [{ kind: "work", instruction: "x" }],
        },
      }),
      dependencies,
    );
    const steps = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/tasks/task-1/steps`, {
        method: "GET",
      }),
      dependencies,
    );
    const stepBody = (await responseOrThrow(steps).json()) as {
      steps: { id: string }[];
    };
    const started = await handleRunnerRoute(
      request(
        `/runner/tenants/${tenantId}/steps/${stepBody.steps[0]?.id}/runs`,
        { method: "POST" },
      ),
      dependencies,
    );
    const run = (
      (await responseOrThrow(started).json()) as { run: { id: string } }
    ).run;
    const response = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/runs/${run.id}/finish`, {
        method: "POST",
        body: {
          outcome: "passed",
          result: "ok",
          error: null,
          usages: [
            {
              model: "unknown-model",
              inputTokens: 1,
              outputTokens: 1,
              costYen: 1,
            },
          ],
        },
      }),
      dependencies,
    );
    expect(response?.status).toBe(400);
  });
});

describe("operator consultation answer route", () => {
  const consultationId = "consultation-1";
  const answerPath = `/runner/tenants/${tenantId}/tasks/task-1/operator-consultations/${consultationId}/answer`;

  function holdForOperatorConsultation(
    repository: InMemoryTaskRunnerRepository,
  ): void {
    const task = repository.tasks.get("task-1");
    if (!task) {
      throw new Error("seed task-1 is missing");
    }
    repository.tasks.set("task-1", {
      ...task,
      status: "held",
      heldReason: "operator_consultation",
    });
    repository.consultations.push({
      id: consultationId,
      tenantId,
      taskId: "task-1",
      reason: "repeatedStepFailure",
      status: "open",
      createdAt: "2027-01-05T00:00:00.000Z",
    });
  }

  it("records the operator's answer and returns the held task so the next claim takes it", async () => {
    const { dependencies, repository } = setup();
    holdForOperatorConsultation(repository);

    const response = await handleRunnerRoute(
      request(answerPath, {
        method: "POST",
        body: { body: "既存の検査を直してから続けてください" },
      }),
      dependencies,
    );
    expect(response?.status).toBe(200);
    expect(await responseOrThrow(response).json()).not.toHaveProperty("error");
    expect(repository.consultations[0]?.status).toBe("answered");
    expect(repository.tasks.get("task-1")?.status).toBe("waiting");

    const claimed = await handleRunnerRoute(
      request(`/runner/tenants/${tenantId}/employees/${employeeId}/claim`, {
        method: "POST",
      }),
      dependencies,
    );
    const claimedBody = (await responseOrThrow(claimed).json()) as {
      task: { id: string } | null;
    };
    expect(claimedBody.task?.id).toBe("task-1");
  });

  it.each([
    { name: "a missing body", body: {} },
    { name: "an empty body", body: { body: "" } },
    { name: "a body of spaces only", body: { body: "   " } },
  ])(
    "answers 400 for $name and changes neither the consultation nor the task",
    async ({ body }) => {
      const { dependencies, repository } = setup();
      holdForOperatorConsultation(repository);

      const response = await handleRunnerRoute(
        request(answerPath, { method: "POST", body }),
        dependencies,
      );

      expect(response?.status).toBe(400);
      expect(await responseOrThrow(response).json()).toEqual({
        error: expect.any(String),
      });
      expect(repository.consultations[0]?.status).toBe("open");
      expect(repository.tasks.get("task-1")?.status).toBe("held");
    },
  );
});
