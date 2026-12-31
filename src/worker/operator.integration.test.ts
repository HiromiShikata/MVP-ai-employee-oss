import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "@/domain/password";
import {
  createTestHarness,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const password = "Password-123";
const names = { company: "星川工房株式会社", person: "高橋健一" };

async function login(harness: TestHarness, email: string): Promise<string> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie");
  if (!cookie) throw new Error("session cookie missing");
  return cookie.split(";", 1)[0];
}

function json(method: string, body: unknown, cookie?: string): RequestInit {
  return method === "GET"
    ? { method, headers: { ...(cookie ? { cookie } : {}) } }
    : {
        method,
        headers: {
          "content-type": "application/json",
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      };
}

describe("operator HTTP contract", () => {
  let harness: TestHarness;
  let passwordHash: string;
  beforeAll(async () => {
    harness = await createTestHarness();
    passwordHash = await hashPassword(password);
  }, 60000);
  beforeEach(async () => {
    await harness.reset();
    await insertTenant(harness.env.DB, "tenant", names.company);
    await insertUser(harness.env.DB, {
      id: "owner",
      tenantId: "tenant",
      email: "owner@example.test",
      name: names.person,
      passwordHash,
      isSuperAdmin: 0,
    });
    await insertUser(harness.env.DB, {
      id: "operator",
      tenantId: null,
      email: "operator@example.test",
      name: names.person,
      passwordHash,
      isSuperAdmin: 1,
    });
  }, 60000);
  afterAll(async () => {
    await harness?.close();
  });

  it("requires authentication and SuperAdmin for every operator endpoint, including admin tenant administration", async () => {
    const paths = [
      ["GET", "/api/operator/consultations"],
      ["GET", "/api/operator/consultations/missing"],
      ["POST", "/api/operator/consultations/missing/messages"],
      ["POST", "/api/operator/consultations/missing/answer"],
      ["GET", "/api/operator/occupations"],
      ["POST", "/api/operator/occupations"],
      ["PUT", "/api/operator/occupations/missing"],
      ["POST", "/api/operator/occupations/missing/task-types"],
      ["PUT", "/api/operator/task-types/missing"],
      ["GET", "/api/operator/costs"],
      ["PUT", "/api/operator/employees/missing/monthly-salary"],
      ["PUT", "/api/operator/employees/missing/ai-model"],
      ["GET", "/api/admin/tenants"],
    ] as const;
    for (const [method, path] of paths) {
      expect(
        (await harness.request(path, json(method, {}, undefined))).status,
      ).toBe(401);
    }
    const ownerCookie = await login(harness, "owner@example.test");
    for (const [method, path] of paths) {
      expect(
        (await harness.request(path, json(method, {}, ownerCookie))).status,
      ).toBe(403);
    }
  });

  it("serves consultation, occupation, cost, and privacy contracts to SuperAdmin", async () => {
    const cookie = await login(harness, "operator@example.test");
    for (const path of [
      "/api/operator/consultations",
      "/api/operator/occupations",
      "/api/operator/costs",
    ]) {
      expect(
        (await harness.request(path, { headers: { cookie } })).status,
      ).toBe(200);
    }
    const consultation = await harness.request(
      "/api/operator/consultations/missing",
      { headers: { cookie } },
    );
    expect(consultation.status).toBe(404);
    const message = await harness.request(
      "/api/operator/consultations/missing/messages",
      json("POST", { body: "返事" }, cookie),
    );
    expect(message.status).toBe(404);
    const occupation = await harness.request(
      "/api/operator/occupations",
      json("POST", { name: "経理", monthlySalaryYen: 280000 }, cookie),
    );
    expect(occupation.status).toBe(200);
    expect((await occupation.json()).id).toEqual(expect.any(String));
    const report = await harness.request("/api/operator/costs", {
      headers: { cookie },
    });
    const reportBody = await report.text();
    expect(reportBody).not.toContain("仕事の本文");
    expect(reportBody).not.toContain("会話の中身");
  });

  it("pins the existing tenant list and status screens and keeps the admin paths", async () => {
    const cookie = await login(harness, "operator@example.test");
    const list = await harness.request("/api/admin/tenants", {
      headers: { cookie },
    });
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      items: [{ id: "tenant", name: names.company, status: "active" }],
    });
    const suspended = await harness.request(
      "/api/admin/tenants/tenant/status",
      json("PUT", { status: "suspended" }, cookie),
    );
    expect(suspended.status).toBe(200);
    expect((await suspended.json()).status).toBe("suspended");
    const resumed = await harness.request(
      "/api/admin/tenants/tenant/status",
      json("PUT", { status: "active" }, cookie),
    );
    expect(resumed.status).toBe(200);
    expect((await resumed.json()).status).toBe("active");
  });

  it("returns only the created company after mailing the Owner invitation", async () => {
    const cookie = await login(harness, "operator@example.test");
    const created = await harness.request(
      "/api/admin/tenants",
      json(
        "POST",
        {
          name: names.company,
          ownerName: names.person,
          ownerEmail: "new-owner@example.test",
        },
        cookie,
      ),
    );
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ name: names.company });
    expect(body).not.toHaveProperty("invitationPath");
    expect(body).not.toHaveProperty("token");
  });

  it("lists consultations and appends operator messages without exposing task bodies", async () => {
    const database = harness.env.DB;
    const createdAt = new Date().toISOString();
    await database.batch([
      database
        .prepare(
          "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind("occupation-consultation", "経理", 280000, createdAt),
      database
        .prepare(
          "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind(
          "task-type-consultation",
          "occupation-consultation",
          "月次処理",
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "organization-consultation",
          "tenant",
          names.company,
          "CONSULTATION",
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "employee-consultation",
          "tenant",
          "occupation-consultation",
          names.person,
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "task-open",
          "tenant",
          "employee-consultation",
          "organization-consultation",
          "task-type-consultation",
          "相談中の仕事",
          "working",
          1,
          createdAt,
          "task-answered",
          "tenant",
          "employee-consultation",
          "organization-consultation",
          "task-type-consultation",
          "回答済みの仕事",
          "waiting",
          2,
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO operator_consultations (id, tenant_id, task_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "consultation-open",
          "tenant",
          "task-open",
          "repeatedStepFailure",
          "open",
          createdAt,
          "consultation-answered",
          "tenant",
          "task-answered",
          "decisionNeeded",
          "answered",
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, body, created_at, author) VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "message-open-employee",
          "tenant",
          "consultation-open",
          "社員の相談内容",
          createdAt,
          "employee",
          "message-open-operator",
          "tenant",
          "consultation-open",
          "運営の返事",
          createdAt,
          "operator",
          "message-answered-employee",
          "tenant",
          "consultation-answered",
          "回答済みの相談",
          createdAt,
          "employee",
        ),
    ]);

    const cookie = await login(harness, "operator@example.test");
    const list = await harness.request(
      "/api/operator/consultations",
      json("GET", {}, cookie),
    );
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      items: [
        {
          id: "consultation-open",
          tenantName: names.company,
          occupationName: "経理",
          taskTitle: "相談中の仕事",
        },
      ],
    });

    const open = await harness.request(
      "/api/operator/consultations/consultation-open",
      json("GET", {}, cookie),
    );
    expect(open.status).toBe(200);
    const openBody = await open.json();
    expect(openBody).toMatchObject({
      id: "consultation-open",
      status: "open",
      answerAvailable: true,
      reason: "repeatedStepFailure",
      taskTitle: "相談中の仕事",
      messages: [
        { author: "employee", body: "社員の相談内容" },
        { author: "operator", body: "運営の返事" },
      ],
    });
    expect(JSON.stringify(openBody)).not.toContain("仕事の本文");

    const answered = await harness.request(
      "/api/operator/consultations/consultation-answered",
      json("GET", {}, cookie),
    );
    expect(answered.status).toBe(200);
    expect(await answered.json()).toMatchObject({
      id: "consultation-answered",
      status: "answered",
      taskTitle: "回答済みの仕事",
      messages: [{ author: "employee", body: "回答済みの相談" }],
    });
    const appended = await harness.request(
      "/api/operator/consultations/consultation-open/messages",
      json("POST", { body: "追加の返事" }, cookie),
    );
    expect(appended.status).toBe(204);
    const afterAppend = await harness.request(
      "/api/operator/consultations/consultation-open",
      json("GET", {}, cookie),
    );
    expect((await afterAppend.json()).messages).toContainEqual(
      expect.objectContaining({ author: "operator", body: "追加の返事" }),
    );
    expect(
      (
        await harness.request(
          "/api/operator/consultations/consultation-answered/messages",
          json("POST", { body: "遅い返事" }, cookie),
        )
      ).status,
    ).toBe(409);
  });

  it("creates and updates occupations and task types with checks", async () => {
    const cookie = await login(harness, "operator@example.test");
    const created = await harness.request(
      "/api/operator/occupations",
      json("POST", { name: "経理", monthlySalaryYen: 280000 }, cookie),
    );
    expect(created.status).toBe(200);
    const occupationId = (await created.json()).id as string;
    const taskType = await harness.request(
      `/api/operator/occupations/${occupationId}/task-types`,
      json(
        "POST",
        { name: "月次処理", checks: ["金額を確認", "資料を確認"] },
        cookie,
      ),
    );
    expect(taskType.status).toBe(200);
    const taskTypeId = (await taskType.json()).id as string;
    expect(
      await (
        await harness.request(
          "/api/operator/occupations",
          json("GET", {}, cookie),
        )
      ).json(),
    ).toMatchObject({
      items: [
        {
          id: occupationId,
          name: "経理",
          monthlySalaryYen: 280000,
          taskTypes: [
            {
              id: taskTypeId,
              name: "月次処理",
              checks: ["金額を確認", "資料を確認"],
            },
          ],
        },
      ],
    });
    expect(
      (
        await harness.request(
          `/api/operator/occupations/${occupationId}`,
          json("PUT", { name: "総務", monthlySalaryYen: 320000 }, cookie),
        )
      ).status,
    ).toBe(204);
    expect(
      (
        await harness.request(
          `/api/operator/task-types/${taskTypeId}`,
          json("PUT", { name: "月次確認", checks: ["更新した検査"] }, cookie),
        )
      ).status,
    ).toBe(204);
    expect(
      await (
        await harness.request(
          "/api/operator/occupations",
          json("GET", {}, cookie),
        )
      ).json(),
    ).toMatchObject({
      items: [
        {
          id: occupationId,
          name: "総務",
          monthlySalaryYen: 320000,
          taskTypes: [
            { id: taskTypeId, name: "月次確認", checks: ["更新した検査"] },
          ],
        },
      ],
    });
  });

  it("reports this month's costs and flags consulted and unconsulted cause tasks", async () => {
    const database = harness.env.DB;
    const current = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const currentMonth = new Date(
      Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 15, 12),
    );
    const lastMonth = new Date(
      Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 15, 12),
    );
    const createdAt = currentMonth.toISOString();
    await database.batch([
      database
        .prepare(
          "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind("occupation-cost", "経理", 1000, createdAt),
      database
        .prepare(
          "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind("task-type-cost", "occupation-cost", "費用計算", createdAt),
      database
        .prepare(
          "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind("organization-cost", "tenant", names.company, "COST", createdAt),
      database
        .prepare(
          "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "employee-cost",
          "tenant",
          "occupation-cost",
          names.person,
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "contract-cost",
          "tenant",
          "employee-cost",
          1000,
          new Date(
            Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 2, 1),
          ).toISOString(),
        ),
      database
        .prepare(
          "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "task-consulted",
          "tenant",
          "employee-cost",
          "organization-cost",
          "task-type-cost",
          "相談済みの仕事",
          "working",
          1,
          createdAt,
          "task-unconsulted",
          "tenant",
          "employee-cost",
          "organization-cost",
          "task-type-cost",
          "未相談の仕事",
          "waiting",
          2,
          createdAt,
        ),
      database
        .prepare(
          "INSERT INTO task_steps (id, tenant_id, task_id, position, status, instruction) VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "step-consulted",
          "tenant",
          "task-consulted",
          1,
          "done",
          "相談済みの工程",
          "step-unconsulted",
          "tenant",
          "task-unconsulted",
          1,
          "done",
          "未相談の工程",
        ),
      database
        .prepare(
          "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, ended_at, result, error) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "run-consulted-current",
          "tenant",
          "step-consulted",
          currentMonth.toISOString(),
          createdAt,
          null,
          null,
          "run-unconsulted-current",
          "tenant",
          "step-unconsulted",
          currentMonth.toISOString(),
          createdAt,
          null,
          null,
          "run-last-month",
          "tenant",
          "step-consulted",
          lastMonth.toISOString(),
          createdAt,
          null,
          null,
        ),
      database
        .prepare(
          "INSERT INTO task_step_run_ai_usages (id, tenant_id, task_step_run_id, model, input_tokens, output_tokens, cost_yen) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          "usage-consulted-current",
          "tenant",
          "run-consulted-current",
          "model",
          1,
          1,
          800,
          "usage-unconsulted-current",
          "tenant",
          "run-unconsulted-current",
          "model",
          1,
          1,
          100,
          "usage-last-month",
          "tenant",
          "run-last-month",
          "model",
          1,
          1,
          900,
        ),
      database
        .prepare(
          "INSERT INTO operator_consultations (id, tenant_id, task_id, status, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "consultation-cost",
          "tenant",
          "task-consulted",
          "open",
          createdAt,
        ),
    ]);
    const cookie = await login(harness, "operator@example.test");
    const response = await harness.request(
      "/api/operator/costs",
      json("GET", {}, cookie),
    );
    expect(response.status).toBe(200);
    const report = await response.json();
    expect(report).toMatchObject({
      month: `${current.getUTCFullYear()}-${String(current.getUTCMonth() + 1).padStart(2, "0")}`,
      employees: [
        {
          employeeId: "employee-cost",
          costYen: 900,
          monthlySalaryYen: 1000,
          ratio: 0.9,
          overThreshold: true,
          causeTasks: [
            { taskId: "task-consulted", title: "相談済みの仕事", costYen: 800 },
            { taskId: "task-unconsulted", title: null, costYen: 100 },
          ],
        },
      ],
      tenants: [
        {
          tenantId: "tenant",
          tenantName: names.company,
          costYen: 900,
          monthlyCapYen: null,
        },
      ],
      benefitDeficitTotalYen: 0,
      notices: [],
    });
    expect(JSON.stringify(report)).not.toContain("未相談の仕事");

    const updated = await harness.request(
      "/api/operator/employees/employee-cost/monthly-salary",
      json("PUT", { monthlySalaryYen: 2000 }, cookie),
    );
    expect(updated.status).toBe(200);
    const updatedReport = await harness.request(
      "/api/operator/costs",
      json("GET", {}, cookie),
    );
    expect(updatedReport.status).toBe(200);
    expect(await updatedReport.json()).toMatchObject({
      employees: [
        {
          employeeId: "employee-cost",
          monthlySalaryYen: 2000,
          ratio: 0.45,
          overThreshold: false,
        },
      ],
    });

    const selected = await harness.request(
      "/api/operator/employees/employee-cost/ai-model",
      json("PUT", { aiModel: "gpt-6.1-terra" }, cookie),
    );
    expect(selected.status).toBe(200);
    const selectedReport = await harness.request(
      "/api/operator/costs",
      json("GET", {}, cookie),
    );
    expect(await selectedReport.json()).toMatchObject({
      employees: [{ employeeId: "employee-cost", aiModel: "gpt-6.1-terra" }],
    });

    const automatic = await harness.request(
      "/api/operator/employees/employee-cost/ai-model",
      json("PUT", { aiModel: null }, cookie),
    );
    expect(automatic.status).toBe(200);
    const invalid = await harness.request(
      "/api/operator/employees/employee-cost/ai-model",
      json("PUT", { aiModel: "other" }, cookie),
    );
    expect(invalid.status).toBe(400);
    const unknown = await harness.request(
      "/api/operator/employees/unknown/ai-model",
      json("PUT", { aiModel: null }, cookie),
    );
    expect(unknown.status).toBe(404);
  });
});
