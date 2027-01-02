import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sharedTestHarness, type TestHarness } from "@/test/harness";
import { D1CustomerConsultationInboxRepository } from "./d1CustomerConsultationInboxRepository";
import { D1TaskContextRepository } from "./d1TaskContextRepository";
import { D1TaskSearchRepository } from "./d1TaskSearchRepository";

const at = (minute: number) =>
  `2026-12-30T00:${String(minute).padStart(2, "0")}:00.000Z`;

describe("task search, context and consultation inbox D1 visibility", {
  timeout: 60000,
}, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await sharedTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    const run = (sql: string, ...binds: (string | number)[]) =>
      harness.env.DB.prepare(sql).bind(...binds);
    const statements: D1PreparedStatement[] = [
      run(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES ('occupation-a', 'Occupation A', 140000, ?)",
        at(0),
      ),
    ];
    for (const tenant of ["tenant-a", "tenant-b"]) {
      statements.push(
        run(
          "INSERT INTO tenants (id, name, status, created_at) VALUES (?, ?, 'active', ?)",
          tenant,
          tenant,
          at(0),
        ),
        run(
          "INSERT INTO employees (id, tenant_id, occupation_id, name, photo_key, created_at) VALUES (?, ?, 'occupation-a', 'AI 1', ?, ?)",
          `employee-${tenant}`,
          tenant,
          `photo-${tenant}`,
          at(0),
        ),
      );
    }
    statements.push(
      run(
        "INSERT INTO users (id, tenant_id, email, name, status, created_at) VALUES ('user-a', 'tenant-a', 'user-a@example.test', 'User A', 'active', ?)",
        at(0),
      ),
      run(
        "INSERT INTO users (id, tenant_id, email, name, status, created_at) VALUES ('user-b', 'tenant-a', 'user-b@example.test', 'User B', 'active', ?)",
        at(0),
      ),
    );
    for (const [id, tenant] of [
      ["org-a", "tenant-a"],
      ["org-b", "tenant-a"],
      ["org-x", "tenant-b"],
    ]) {
      statements.push(
        run(
          "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
          id,
          tenant,
          id,
          id,
          at(0),
        ),
      );
    }
    const tasks: [string, string, string, number][] = [
      ["task-a1", "tenant-a", "org-a", 1],
      ["task-b", "tenant-a", "org-b", 2],
      ["task-a2", "tenant-a", "org-a", 3],
      ["task-x", "tenant-b", "org-x", 4],
    ];
    for (const [id, tenant, organization, minute] of tasks) {
      statements.push(
        run(
          "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, title, body, status, position, created_at) VALUES (?, ?, ?, ?, ?, '', 'waiting', ?, ?)",
          id,
          tenant,
          `employee-${tenant}`,
          organization,
          `決算 ${id}`,
          minute,
          at(minute),
        ),
        run(
          "INSERT INTO customer_consultations (id, tenant_id, task_id, question, created_at) VALUES (?, ?, ?, '確認', ?)",
          `consultation-${id}`,
          tenant,
          id,
          at(minute),
        ),
      );
    }
    const chats: [string, string, string][] = [
      ["chat-origin", "tenant-a", "org-a"],
      ["chat-other", "tenant-a", "org-a"],
      ["chat-hidden", "tenant-a", "org-b"],
    ];
    for (const [id, tenant, organization] of chats) {
      statements.push(
        run(
          "INSERT INTO employee_chats (id, tenant_id, employee_id, organization_id, title, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          id,
          tenant,
          `employee-${tenant}`,
          organization,
          id,
          at(0),
        ),
      );
    }
    statements.push(
      run(
        "INSERT INTO employee_chats (id, tenant_id, employee_id, organization_id, title, created_at, direct_user_id) VALUES ('chat-direct-b', 'tenant-a', 'employee-tenant-a', 'org-a', 'direct', ?, 'user-b')",
        at(0),
      ),
    );
    const messages: [string, string, string, string | null, number][] = [
      ["message-origin", "chat-origin", "依頼の発言", "task-a1", 10],
      ["message-other", "chat-other", "別の会話の秘密", null, 11],
      ["message-hidden", "chat-hidden", "他部署の秘密", "task-a2", 12],
    ];
    for (const [id, chat, body, task, minute] of messages) {
      statements.push(
        harness.env.DB.prepare(
          "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, body, task_id, created_at) VALUES (?, 'tenant-a', ?, ?, ?, ?)",
        ).bind(id, chat, body, task, at(minute)),
      );
    }
    statements.push(
      run(
        "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, body, task_id, created_at) VALUES ('message-direct-b', 'tenant-a', 'chat-direct-b', 'another persons private request', NULL, ?)",
        at(13),
      ),
      run(
        "UPDATE tasks SET source_chat_message_id = 'message-direct-b' WHERE id = 'task-a1'",
      ),
    );
    await harness.env.DB.batch(statements);
  }, 60000);

  const search = async (
    query: string,
    criteria: {
      tenantId?: string;
      organizationIds?: string[] | null;
      includeMessages?: boolean;
      viewerUserId?: string;
    } = {},
  ) => {
    const result = await new D1TaskSearchRepository(harness.env.DB).search({
      tenantId: "tenant-a",
      organizationIds: ["org-a"],
      includeMessages: true,
      query,
      limit: 20,
      offset: 0,
      viewerUserId: "user-a",
      ...criteria,
    });
    expect(result.total).toBe(result.items.length);
    return result.items.map((item) => item.taskId);
  };

  it.each([
    { query: "決算", criteria: {}, expected: ["task-a2", "task-a1"] },
    {
      query: "決算",
      criteria: { organizationIds: null },
      expected: ["task-a2", "task-b", "task-a1"],
    },
    { query: "決算", criteria: { organizationIds: [] }, expected: [] },
    {
      query: "決算",
      criteria: { tenantId: "tenant-b", organizationIds: null },
      expected: ["task-x"],
    },
    { query: "依頼の発言", criteria: {}, expected: ["task-a1"] },
    {
      query: "依頼の発言",
      criteria: { includeMessages: false },
      expected: [],
    },
    { query: "別の会話の秘密", criteria: {}, expected: [] },
    { query: "他部署の秘密", criteria: {}, expected: [] },
    {
      query: "他部署の秘密",
      criteria: { organizationIds: null },
      expected: ["task-a2"],
    },
  ])(
    "searches $query with $criteria within visibility",
    async ({ query, criteria, expected }) => {
      await expect(search(query, criteria)).resolves.toEqual(expected);
    },
  );

  const context = (
    taskId: string,
    criteria: {
      tenantId?: string;
      includeMessages?: boolean;
      viewerUserId?: string;
    } = {},
  ) =>
    new D1TaskContextRepository(harness.env.DB).find({
      tenantId: "tenant-a",
      taskId,
      organizationIds: ["org-a"],
      includeMessages: true,
      viewerUserId: "user-a",
      ...criteria,
    });

  it("hides the context of another tenant or organization", async () => {
    await expect(
      context("task-a1", { tenantId: "tenant-b" }),
    ).resolves.toBeNull();
    await expect(context("task-b")).resolves.toBeNull();
  });

  it("returns only visible neighbors and the conversation the task came from", async () => {
    await expect(context("task-a1")).resolves.toMatchObject({
      previous: null,
      next: { id: "task-a2" },
      messages: [{ id: "message-origin" }],
    });
    await expect(context("task-a2")).resolves.toMatchObject({
      previous: { id: "task-a1" },
      next: null,
      messages: [],
    });
    await expect(
      context("task-a1", { includeMessages: false }),
    ).resolves.toMatchObject({ messages: [] });
  });

  it("does not expose another person's direct-chat message in task search or context", async () => {
    await expect(
      search("another persons private request", { viewerUserId: "user-a" }),
    ).resolves.toEqual([]);
    await expect(
      search("another persons private request", { viewerUserId: "user-b" }),
    ).resolves.toEqual(["task-a1"]);
    const viewerContext = await context("task-a1", {
      viewerUserId: "user-a",
    });
    expect(viewerContext).not.toBeNull();
    expect(viewerContext?.messages.map((message) => message.id)).not.toContain(
      "message-direct-b",
    );
    expect(
      viewerContext?.messages.map((message) => message.body),
    ).not.toContain("another persons private request");
  });

  it.each([
    {
      tenantId: "tenant-a",
      organizationIds: ["org-a"],
      expected: ["consultation-task-a1", "consultation-task-a2"],
    },
    {
      tenantId: "tenant-a",
      organizationIds: null,
      expected: [
        "consultation-task-a1",
        "consultation-task-b",
        "consultation-task-a2",
      ],
    },
    { tenantId: "tenant-a", organizationIds: [], expected: [] },
    {
      tenantId: "tenant-b",
      organizationIds: null,
      expected: ["consultation-task-x"],
    },
  ])(
    "lists the inbox of $tenantId for $organizationIds",
    async ({ tenantId, organizationIds, expected }) => {
      const result = await new D1CustomerConsultationInboxRepository(
        harness.env.DB,
      ).list({ tenantId, organizationIds, limit: 20, offset: 0 });

      expect(result.total).toBe(expected.length);
      expect(result.items.map((item) => item.id)).toEqual(expected);
      for (const item of result.items) {
        expect(item).toMatchObject({
          employeeId: `employee-${tenantId}`,
          employeePhotoKey: `photo-${tenantId}`,
        });
      }
    },
  );
});
