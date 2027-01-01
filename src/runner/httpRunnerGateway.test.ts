import { describe, expect, it } from "vitest";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import { handleRunnerRoute } from "@/adapter/endpoint/rest/routes/runnerRoutes";
import { D1TaskRepository } from "@/adapter/repository/d1/d1TaskRepository";
import { D1TaskRunnerRepository } from "@/adapter/repository/d1/d1TaskRunnerRepository";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "@/domain/usecase/taskRunnerTestDoubles";
import { createTestHarness, type TestHarness } from "@/test/harness";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
  WORKSPACE_SNAPSHOT_COMMAND,
} from "./employeeRunnerLoop";
import { HttpRunnerGateway } from "./httpRunnerGateway";
import type { TaskPipeline } from "./taskPipelines";

const token = "contract-token";
let snapshots = 0;
const tenantId = "tenant-a";
const employeeId = "employee-1";

function routedFetch(
  repository: InMemoryTaskRunnerRepository,
  clock: TestTaskRunnerClock,
) {
  let sequence = 0;
  return (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const request = new Request(String(input), init);
    return handleRunnerRoute(request, {
      repository,
      token,
      now: clock.now,
      newId: () => {
        sequence += 1;
        return `route-${sequence}`;
      },
    }).then((response) => {
      if (response === null) {
        throw new Error("route not found");
      }
      return response;
    });
  };
}

describe("HttpRunnerGateway against the runner route", () => {
  it("gets the selected AI model through the runner gateway", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, { tenantId, employeeId, taskIds: [] });
    (
      repository as unknown as {
        findEmployeeSelectedAiModel: (
          tenantId: string,
          employeeId: string,
        ) => Promise<string | null>;
      }
    ).findEmployeeSelectedAiModel = async () => "claude-sonnet-5.6";
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token,
      fetch: routedFetch(repository, clock),
    });

    await expect(
      (
        gateway as unknown as {
          findEmployeeSelectedAiModel: (
            tenantId: string,
            employeeId: string,
          ) => Promise<string | null>;
        }
      ).findEmployeeSelectedAiModel(tenantId, employeeId),
    ).resolves.toBe("claude-sonnet-5.6");
  });

  it("delivers a task end to end through the same contract the Worker serves", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, {
      tenantId,
      employeeId,
      taskIds: ["task-1"],
    });
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token,
      fetch: routedFetch(repository, clock),
    });
    const scripted = new ScriptedEmployeeAiModel((request) => {
      if (request.purpose === "plan") {
        return JSON.stringify({
          ambiguous: false,
          decisionNeeded: null,
          estimatedMinutes: 20,
          steps: [{ kind: "work", instruction: "fix it" }],
        });
      }
      if (request.purpose === "review") {
        return JSON.stringify({ passed: true, findings: [] });
      }
      return "changed the file";
    }, 1);
    const pipelines: TaskPipeline[] = [
      {
        kind: "engineer",
        taskTypeId: "task-type-engineer",
        checkCommand: ["npm", "test"],
      },
    ];
    const dependencies: EmployeeRunnerDependencies = {
      gateway,
      models: {
        "gpt-6-luna": scripted,
        "gpt-6.1-terra": scripted,
        "claude-sonnet-5.6": scripted,
        scripted,
      },
      workspaces: {
        create: async () => ({
          directory: "/work/route",
          run: async (argv: readonly string[]) => {
            if (
              JSON.stringify(argv) ===
              JSON.stringify(WORKSPACE_SNAPSHOT_COMMAND)
            ) {
              snapshots += 1;
              return { exitCode: 0, output: `snapshot-${snapshots}` };
            }
            return { exitCode: 0, output: "" };
          },
          remove: async () => undefined,
          readBaselineSnapshot: async () => null,
          saveBaselineSnapshot: async () => undefined,
        }),
      },
      pipelines,
      now: clock.now,
      log: () => undefined,
    };
    const outcome = await runEmployeeLoop(dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(repository.tasks.get("task-1")?.status).toBe("delivered");
    expect(repository.aiUsages.length).toBe(3);
  });

  it("resolves the current request, handles a request added during revision, and terminates after version three on D1", async () => {
    const harness: TestHarness = await createTestHarness();
    const token = "d1-http-runner-token";
    harness.env.RUNNER_TOKEN = token;
    const database = harness.env.DB;
    const timestamp = "2027-01-05T00:00:00.000Z";
    await database.batch([
      database
        .prepare("INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)")
        .bind("tenant-http", "HTTP runner tenant", timestamp),
      database
        .prepare(
          "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind("occupation-http", "HTTP runner occupation", 120000, timestamp),
      database
        .prepare(
          "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind("task-type-http", "occupation-http", "HTTP task", timestamp),
      database
        .prepare(
          "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "organization-http",
          "tenant-http",
          "HTTP org",
          "http",
          timestamp,
        ),
      database
        .prepare(
          "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "employee-http",
          "tenant-http",
          "occupation-http",
          "HTTP employee",
          timestamp,
        ),
      database
        .prepare(
          "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, position, created_at, operator_guided) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "task-http",
          "tenant-http",
          "employee-http",
          "organization-http",
          "task-type-http",
          "Revise through HTTP",
          "Task body",
          "waiting",
          1,
          timestamp,
          0,
        ),
      database
        .prepare(
          "INSERT INTO task_results (id, tenant_id, task_id, version, round, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "result-http-v1",
          "tenant-http",
          "task-http",
          1,
          0,
          "first version",
          "delivered",
          timestamp,
        ),
      database
        .prepare(
          "INSERT INTO task_result_revision_requests (id, tenant_id, task_result_id, start_line, end_line, body, requested_by_user_id, resolved_task_result_id, round, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "request-http-v1",
          "tenant-http",
          "result-http-v1",
          1,
          1,
          "revise the first version",
          null,
          null,
          1,
          timestamp,
        ),
    ]);
    let workCalls = 0;
    let claimRequests = 0;
    let revisionRequestInjected = false;
    const routedFetch = async (
      input: string | URL | Request,
      init?: RequestInit,
    ): Promise<Response> => {
      const request = new Request(String(input), init);
      if (new URL(request.url).pathname.endsWith("/claim")) {
        claimRequests += 1;
        if (claimRequests > 8) {
          throw new Error(
            "runner exceeded the deterministic claim request bound",
          );
        }
      }
      const response = await harness.request(new URL(request.url).pathname, {
        method: request.method,
        headers: request.headers,
        body: request.method === "GET" ? undefined : await request.text(),
      });
      if (
        new URL(request.url).pathname.endsWith("/deliver") &&
        !revisionRequestInjected &&
        (
          await database
            .prepare(
              "SELECT COUNT(*) AS count FROM task_results WHERE tenant_id = ? AND task_id = ? AND version = 2",
            )
            .bind("tenant-http", "task-http")
            .first<{ count: number }>()
        )?.count === 1
      ) {
        revisionRequestInjected = true;
        const result = await database
          .prepare(
            "SELECT id FROM task_results WHERE tenant_id = ? AND task_id = ? AND version = 2",
          )
          .bind("tenant-http", "task-http")
          .first<{ id: string }>();
        if (!result) throw new Error("version two result was not recorded");
        await database
          .prepare(
            "INSERT INTO task_result_revision_requests (id, tenant_id, task_result_id, start_line, end_line, body, requested_by_user_id, resolved_task_result_id, round, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            "request-http-v2",
            "tenant-http",
            result.id,
            1,
            1,
            "revise the second version",
            null,
            null,
            2,
            "2027-01-05T00:01:00.000Z",
          )
          .run();
      }
      return response;
    };
    const gateway = new HttpRunnerGateway({
      baseUrl: "http://worker.test",
      token,
      fetch: routedFetch,
    });
    const model = new ScriptedEmployeeAiModel((request) => {
      if (request.purpose === "plan") {
        return JSON.stringify({
          ambiguous: false,
          decisionNeeded: null,
          estimatedMinutes: 10,
          steps: [{ kind: "work", instruction: "revise" }],
        });
      }
      if (request.purpose === "review") {
        return JSON.stringify({ passed: true, findings: [] });
      }
      workCalls += 1;
      return `version work ${workCalls}`;
    }, 1);
    const workspace = {
      directory: "/work/http-runner",
      run: async (argv: readonly string[]) =>
        JSON.stringify(argv) === JSON.stringify(WORKSPACE_SNAPSHOT_COMMAND)
          ? { exitCode: 0, output: `snapshot-${workCalls}` }
          : { exitCode: 0, output: "checks passed" },
      remove: async () => undefined,
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    };
    const dependencies: EmployeeRunnerDependencies = {
      gateway,
      models: {
        "gpt-6-luna": model,
        "gpt-6.1-terra": model,
        "claude-sonnet-5.6": model,
        scripted: model,
      },
      workspaces: {
        create: async () => workspace,
        open: async () => workspace,
      },
      pipelines: [
        {
          kind: "engineer",
          taskTypeId: "task-type-http",
          checkCommand: ["check"],
        },
      ],
      now: () => new Date(timestamp),
      log: () => undefined,
      archiveWorkspaces: true,
    };
    const outcome = await runEmployeeLoop(dependencies, {
      tenantId: "tenant-http",
      employeeId: "employee-http",
    });
    const repository = new D1TaskRunnerRepository(database);
    const tasks = new D1TaskRepository(database);
    expect(outcome.delivered).toEqual(["task-http"]);
    expect(
      (await repository.listResults("tenant-http", "task-http")).map(
        (result) => result.version,
      ),
    ).toEqual([1, 2, 3]);
    const results = await repository.listResults("tenant-http", "task-http");
    expect(
      (await repository.listRevisionRequests("tenant-http", "task-http")).map(
        (request) => request.resolvedTaskResultId,
      ),
    ).toEqual([results[1]?.id, results[2]?.id]);
    expect((await tasks.findById("tenant-http", "task-http"))?.status).toBe(
      "delivered",
    );
    expect(claimRequests).toBeLessThanOrEqual(8);
  }, 180000);

  it("claims an empty D1 queue through the worker runner route without a SQL error", async () => {
    const harness: TestHarness = await createTestHarness();
    const token = "empty-d1-runner-token";
    harness.env.RUNNER_TOKEN = token;
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)",
      ).bind("tenant-empty", "Empty queue tenant", "2027-01-05T00:00:00.000Z"),
      harness.env.DB.prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      ).bind(
        "occupation-empty",
        "Empty queue occupation",
        120000,
        "2027-01-05T00:00:00.000Z",
      ),
      harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        "employee-empty",
        "tenant-empty",
        "occupation-empty",
        "Empty employee",
        "2027-01-05T00:00:00.000Z",
      ),
    ]);
    const response = await harness.request(
      "/runner/tenants/tenant-empty/employees/employee-empty/claim",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ task: null, steps: [] });
  });

  it("refuses a call without the token, so the runner cannot reach the route silently", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, {
      tenantId,
      employeeId,
      taskIds: ["task-1"],
    });
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token: "wrong-token",
      fetch: routedFetch(repository, clock),
    });
    await expect(gateway.claimNextTask(tenantId, employeeId)).rejects.toThrow(
      /401/,
    );
  });
});
