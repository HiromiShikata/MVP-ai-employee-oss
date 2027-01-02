import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assignRole,
  createTestHarness,
  insertRole,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";
import { D1TaskRunnerRepository } from "./d1TaskRunnerRepository";

const password = "revision-progress-password";

async function login(harness: TestHarness): Promise<string> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.test", password }),
  });
  expect(response.status).toBe(200);
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function seedRevisionProgress(harness: TestHarness): Promise<void> {
  const now = "2026-12-01T00:00:00.000Z";
  await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
  await insertUser(harness.env.DB, {
    id: "owner",
    tenantId: "tenant-a",
    email: "owner@example.test",
    name: "Owner",
    password,
  });
  await insertRole(harness.env.DB, {
    id: "owner-role",
    tenantId: "tenant-a",
    name: "Owner",
    fixed: 1,
  });
  await assignRole(harness.env.DB, "owner", "owner-role");
  await harness.env.DB.batch([
    harness.env.DB.prepare(
      "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
    ).bind("occupation-a", "Analyst", 120000, now),
    harness.env.DB.prepare(
      "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind("org-a", "tenant-a", "Organization A", "org-a", null, now),
    harness.env.DB.prepare(
      "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind("employee-a", "tenant-a", "occupation-a", "Employee A", now),
    harness.env.DB.prepare(
      "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind("contract-a", "tenant-a", "employee-a", 120000, now, null),
    harness.env.DB.prepare(
      "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES (?, ?, ?, ?)",
    ).bind("employee-organization-a", "tenant-a", "employee-a", "org-a"),
    harness.env.DB.prepare(
      "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
    ).bind("task-type-a", "occupation-a", "Task type A", now),
    harness.env.DB.prepare(
      "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      "task-a",
      "tenant-a",
      "employee-a",
      "org-a",
      "task-type-a",
      "Task A",
      "Task body",
      "delivered",
      1,
      now,
    ),
    harness.env.DB.prepare(
      "INSERT INTO task_results (id, tenant_id, task_id, version, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      "result-v1",
      "tenant-a",
      "task-a",
      1,
      "first line\nsecond line",
      "passed",
      now,
    ),
    harness.env.DB.prepare(
      "INSERT INTO task_results (id, tenant_id, task_id, version, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      "result-v2",
      "tenant-a",
      "task-a",
      2,
      "revised first line\nrevised second line",
      "passed",
      "2026-12-01T01:00:00.000Z",
    ),
    harness.env.DB.prepare(
      "INSERT INTO task_result_reviews (id, tenant_id, task_result_id, reviewer, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind("review-v1", "tenant-a", "result-v1", "Reviewer A", "passed", now),
    harness.env.DB.prepare(
      "INSERT INTO task_result_reviews (id, tenant_id, task_result_id, reviewer, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(
      "review-v2",
      "tenant-a",
      "result-v2",
      "Reviewer A",
      "passed",
      "2026-12-01T01:00:00.000Z",
    ),
    harness.env.DB.prepare(
      "INSERT INTO task_result_revision_requests (id, tenant_id, task_result_id, start_line, end_line, body, requested_by_user_id, resolved_task_result_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      "revision-v1",
      "tenant-a",
      "result-v1",
      2,
      2,
      "Explain the second line",
      "owner",
      "result-v2",
      "2026-12-01T01:00:00.000Z",
    ),
    harness.env.DB.prepare(
      "INSERT INTO task_result_revision_requests (id, tenant_id, task_result_id, start_line, end_line, body, requested_by_user_id, resolved_task_result_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      "revision-v2",
      "tenant-a",
      "result-v2",
      1,
      1,
      "Use a concise heading",
      "owner",
      null,
      "2026-12-01T02:00:00.000Z",
    ),
  ]);
}

describe("task revision progress HTTP contract", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
    harness.env.TASK_REVISION_ENABLED = "true";
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    await seedRevisionProgress(harness);
  });

  it("returns version choices and request resolution for the selected version", async () => {
    const cookie = await login(harness);
    const response = await harness.request(
      "/api/tasks/task-a/progress?version=1",
      { headers: { cookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      resultVersions: { id: string; version: number; createdAt: string }[];
      result: {
        version: number;
        body: string;
        revisionRequests: { id: string; resolvedVersion: number | null }[];
      } | null;
      resolvedRevisionRequests: { id: string; requestedVersion: number }[];
    };
    expect(body.resultVersions.map(({ version }) => version)).toEqual([1, 2]);
    expect(body.result).toMatchObject({
      version: 1,
      body: "first line\nsecond line",
    });
    expect(body.result?.revisionRequests).toEqual([
      expect.objectContaining({ id: "revision-v1", resolvedVersion: 2 }),
    ]);
    expect(body.resolvedRevisionRequests).toEqual([]);
  });

  it("shows requests resolved by version two and rejects an unknown version", async () => {
    const cookie = await login(harness);
    const response = await harness.request(
      "/api/tasks/task-a/progress?version=2",
      { headers: { cookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { version: number } | null;
      resolvedRevisionRequests: { id: string; requestedVersion: number }[];
    };
    expect(body.result).toMatchObject({ version: 2 });
    expect(body.resolvedRevisionRequests).toEqual([
      expect.objectContaining({ id: "revision-v1", requestedVersion: 1 }),
    ]);

    const unknown = await harness.request(
      "/api/tasks/task-a/progress?version=9",
      { headers: { cookie } },
    );
    expect(unknown.status).toBe(404);
  });

  it("keeps an unresolved request from an earlier version in the latest view", async () => {
    await harness.env.DB.prepare(
      "INSERT INTO task_result_revision_requests (id, tenant_id, task_result_id, start_line, end_line, body, requested_by_user_id, resolved_task_result_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "revision-earlier-unresolved",
        "tenant-a",
        "result-v1",
        1,
        1,
        "Keep this earlier request visible",
        "owner",
        null,
        "2026-12-01T00:30:00.000Z",
      )
      .run();
    const cookie = await login(harness);
    const response = await harness.request("/api/tasks/task-a/progress", {
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { version: number; revisionRequests: { id: string }[] } | null;
    };
    expect(body.result?.version).toBe(2);
    expect(body.result?.revisionRequests).toEqual([
      expect.objectContaining({ id: "revision-earlier-unresolved" }),
      expect.objectContaining({ id: "revision-v2" }),
    ]);
  });

  it("returns each task step's revision round through the progress API", async () => {
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO task_steps (id, tenant_id, task_id, position, status, instruction, round) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "step-round-0",
        "tenant-a",
        "task-a",
        1,
        "done",
        "初回作業",
        0,
        "step-round-1",
        "tenant-a",
        "task-a",
        2,
        "current",
        "直し作業",
        1,
      ),
    ]);
    const cookie = await login(harness);
    const response = await harness.request("/api/tasks/task-a/progress", {
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      steps: { id: string; round?: number }[];
    };
    expect(body.steps).toEqual([
      expect.objectContaining({ id: "step-round-0", round: 0 }),
      expect.objectContaining({ id: "step-round-1", round: 1 }),
    ]);
  });

  it("atomically stores revision steps, request round, and estimate", async () => {
    const repository = new D1TaskRunnerRepository(
      harness.env.DB,
    ) as unknown as {
      startTaskRevisionRound(input: {
        tenantId: string;
        taskId: string;
        steps: {
          id: string;
          tenantId: string;
          taskId: string;
          position: number;
          round: number;
          kind: "work" | "check" | "deliver";
          status: "waiting" | "done";
          instruction: string;
        }[];
        revisionRequestIds: string[];
        estimatedMinutes: number;
        estimatedFinishAt: string;
      }): Promise<void>;
    };
    await repository.startTaskRevisionRound({
      tenantId: "tenant-a",
      taskId: "task-a",
      steps: [
        {
          id: "revision-step-work",
          tenantId: "tenant-a",
          taskId: "task-a",
          position: 3,
          round: 2,
          kind: "work",
          status: "waiting",
          instruction: "Revise the result",
        },
      ],
      revisionRequestIds: ["revision-v2"],
      estimatedMinutes: 17,
      estimatedFinishAt: "2026-12-01T02:17:00.000Z",
    });

    const step = await harness.env.DB.prepare(
      "SELECT round FROM task_steps WHERE id = ?",
    )
      .bind("revision-step-work")
      .first<{ round: number }>();
    const request = await harness.env.DB.prepare(
      "SELECT round FROM task_result_revision_requests WHERE id = ?",
    )
      .bind("revision-v2")
      .first<{ round: number }>();
    const task = await harness.env.DB.prepare(
      "SELECT estimated_minutes AS estimatedMinutes, estimated_finish_at AS estimatedFinishAt FROM tasks WHERE id = ?",
    )
      .bind("task-a")
      .first<{ estimatedMinutes: number; estimatedFinishAt: string }>();
    expect(step).toEqual({ round: 2 });
    expect(request).toEqual({ round: 2 });
    expect(task).toEqual({
      estimatedMinutes: 17,
      estimatedFinishAt: "2026-12-01T02:17:00.000Z",
    });
  });

  it("atomically delivers the round without changing its deliver step run, which the runner finishes", async () => {
    await harness.env.DB.prepare(
      "UPDATE task_results SET round = 2 WHERE id = ?",
    )
      .bind("result-v2")
      .run();
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO task_steps (id, tenant_id, task_id, position, status, instruction, round, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "deliver-round-one",
        "tenant-a",
        "task-a",
        3,
        "done",
        "old delivery",
        1,
        "deliver",
        "deliver-round-two",
        "tenant-a",
        "task-a",
        6,
        "current",
        "new delivery",
        2,
        "deliver",
        "deliver-round-three",
        "tenant-a",
        "task-a",
        9,
        "current",
        "later delivery",
        3,
        "deliver",
      ),
      harness.env.DB.prepare(
        "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, ended_at, result, error) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "deliver-round-two-run",
        "tenant-a",
        "deliver-round-two",
        "2026-12-01T02:00:00.000Z",
        null,
        null,
        null,
        "deliver-round-three-run",
        "tenant-a",
        "deliver-round-three",
        "2026-12-01T03:00:00.000Z",
        null,
        null,
        null,
      ),
    ]);

    const repository = new D1TaskRunnerRepository(harness.env.DB);
    await repository.deliverTaskResultAtomic({
      tenantId: "tenant-a",
      taskId: "task-a",
      taskResultId: "result-v2",
      revisionRequestIds: ["revision-v2"],
    });

    const steps = await harness.env.DB.prepare(
      "SELECT id, status FROM task_steps WHERE id IN (?, ?, ?)",
    )
      .bind("deliver-round-one", "deliver-round-two", "deliver-round-three")
      .all<{ id: string; status: string }>();
    expect(
      Object.fromEntries(steps.results.map((step) => [step.id, step.status])),
    ).toEqual({
      "deliver-round-one": "done",
      "deliver-round-two": "done",
      "deliver-round-three": "current",
    });
    const run = await harness.env.DB.prepare(
      "SELECT ended_at AS endedAt, result FROM task_step_runs WHERE id = ?",
    )
      .bind("deliver-round-two-run")
      .first<{ endedAt: string | null; result: string | null }>();
    expect(run).toEqual({ endedAt: null, result: null });
  });
});
