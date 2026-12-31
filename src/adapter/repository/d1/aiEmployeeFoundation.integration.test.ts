import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sharedTestHarness, type TestHarness } from "@/test/harness";

describe("AI employee D1 invariants", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await sharedTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
  });

  it("rejects a second working task for one employee, while waiting plus working and another employee are allowed", async () => {
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO tenants (id, name, status, created_at) VALUES (?, ?, 'active', ?)",
      ).bind("tenant-a", "Tenant A", new Date().toISOString()),
      harness.env.DB.prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      ).bind("occupation-a", "Occupation A", 140000, new Date().toISOString()),
      harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        "employee-a",
        "tenant-a",
        "occupation-a",
        "AI Employee A",
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        "employee-b",
        "tenant-a",
        "occupation-a",
        "AI Employee B",
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        "organization-a",
        "tenant-a",
        "Organization A",
        "organization-a",
        null,
      ),
      harness.env.DB.prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      ).bind(
        "task-type-a",
        "occupation-a",
        "Task type A",
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "task-working",
        "tenant-a",
        "employee-a",
        "organization-a",
        "task-type-a",
        "Working",
        "working",
        1,
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "task-waiting",
        "tenant-a",
        "employee-a",
        "organization-a",
        "task-type-a",
        "Waiting",
        "waiting",
        2,
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "task-other-employee",
        "tenant-a",
        "employee-b",
        "organization-a",
        "task-type-a",
        "Other employee",
        "working",
        1,
        new Date().toISOString(),
      ),
    ]);

    await expect(
      harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(
          "task-second-working",
          "tenant-a",
          "employee-a",
          "organization-a",
          "task-type-a",
          "Second working",
          "working",
          3,
          new Date().toISOString(),
        )
        .run(),
    ).rejects.toThrow();
    await expect(
      harness.env.DB.prepare(
        "SELECT id FROM tasks WHERE employee_id = ? ORDER BY id",
      )
        .bind("employee-a")
        .all(),
    ).resolves.toMatchObject({
      results: [{ id: "task-waiting" }, { id: "task-working" }],
    });
  });

  it("requires tenant ownership for cross-company references", async () => {
    await expect(
      harness.env.DB.prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(
          "organization-a",
          "tenant-a",
          "Organization A",
          "organization-a",
          null,
        )
        .run(),
    ).rejects.toThrow();
  });

  it("deduplicates the same outside message and starts at most one task", async () => {
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO tenants (id, name, status, created_at) VALUES (?, ?, 'active', ?)",
      ).bind("tenant-a", "Tenant A", new Date().toISOString()),
      harness.env.DB.prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      ).bind("occupation-a", "Occupation A", 140000, new Date().toISOString()),
      harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        "employee-a",
        "tenant-a",
        "occupation-a",
        "AI Employee A",
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id) VALUES (?, ?, ?, ?, ?)",
      ).bind(
        "organization-a",
        "tenant-a",
        "Organization A",
        "organization-a",
        null,
      ),
      harness.env.DB.prepare(
        "INSERT INTO employee_chats (id, tenant_id, employee_id, organization_id, title, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(
        "chat-a",
        "tenant-a",
        "employee-a",
        "organization-a",
        "Chat",
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      ).bind(
        "task-type-a",
        "occupation-a",
        "Task type A",
        new Date().toISOString(),
      ),
      harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "task-a",
        "tenant-a",
        "employee-a",
        "organization-a",
        "task-type-a",
        "Task",
        "waiting",
        1,
        new Date().toISOString(),
      ),
    ]);
    const first = await harness.env.DB.prepare(
      "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, external_message_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "message-a",
        "tenant-a",
        "chat-a",
        "outside-1",
        "message",
        new Date().toISOString(),
      )
      .run();
    expect(first.success).toBe(true);
    await expect(
      harness.env.DB.prepare(
        "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, external_message_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          "message-b",
          "tenant-a",
          "chat-a",
          "outside-1",
          "message",
          new Date().toISOString(),
        )
        .run(),
    ).rejects.toThrow();
    await expect(
      harness.env.DB.prepare(
        "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, body, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          "message-c",
          "tenant-a",
          "chat-a",
          "message",
          "task-a",
          new Date().toISOString(),
        )
        .run(),
    ).resolves.toMatchObject({ success: true });
    await expect(
      harness.env.DB.prepare(
        "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, body, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          "message-d",
          "tenant-a",
          "chat-a",
          "message",
          "task-a",
          new Date().toISOString(),
        )
        .run(),
    ).rejects.toThrow();
  });
});
