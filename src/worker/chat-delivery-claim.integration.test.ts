import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { D1ChatIdentityPromptRepository } from "@/adapter/repository/d1/d1ChatIdentityPromptRepository";
import { D1EmployeeChatMessageRepository } from "@/adapter/repository/d1/d1EmployeeChatMessageRepository";
import { D1ExternalServiceReceivedEventRepository } from "@/adapter/repository/d1/d1ExternalServiceReceivedEventRepository";
import type { EmployeeChatMessage } from "@/domain/entity/employeeChatMessage";
import type { ExternalServiceReceivedEvent } from "@/domain/entity/externalServiceReceivedEvent";
import type { ChatIdentityPrompt } from "@/domain/usecase/adapter-interface/repository/chatIdentityPromptRepository";
import { createTestHarness, type TestHarness } from "@/test/harness";

const NOW = "2026-12-31T00:00:00.000Z";
const CLAIM_UNTIL = "2026-12-31T00:05:00.000Z";
const AFTER_CLAIM_WINDOW = "2026-12-31T00:05:00.001Z";

describe("D1 chat delivery claims", { timeout: 120000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.env.DB.prepare(
      "INSERT INTO external_services (id, name) VALUES ('slack', 'Slack')",
    ).run();
    await harness.env.DB.prepare(
      "INSERT INTO tenants (id, name, status, created_at) VALUES ('tenant-1', 'Tenant', 'active', ?) ",
    )
      .bind(NOW)
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_chats (id, tenant_id, employee_id, organization_id, title, created_at) VALUES ('chat-1', 'tenant-1', 'employee-1', 'organization-1', 'Chat', ?)",
    )
      .bind(NOW)
      .run();
  });

  it("claims, releases, expires, and completes external service events", async () => {
    const repository = new D1ExternalServiceReceivedEventRepository(
      harness.env.DB,
    );
    const event: ExternalServiceReceivedEvent = {
      externalServiceId: "slack",
      eventId: "event-1",
      receivedAt: NOW,
    };

    expect(await repository.claim(event, NOW, CLAIM_UNTIL)).toBe(true);
    expect(await repository.claim(event, NOW, CLAIM_UNTIL)).toBe(false);
    await repository.release(event.externalServiceId, event.eventId);
    expect(await repository.claim(event, NOW, CLAIM_UNTIL)).toBe(true);
    expect(
      await repository.claim(
        event,
        AFTER_CLAIM_WINDOW,
        "2026-12-31T00:10:00.000Z",
      ),
    ).toBe(true);
    await repository.complete(event.externalServiceId, event.eventId);
    expect(
      await repository.claim(
        event,
        "2026-12-31T00:20:00.000Z",
        "2026-12-31T00:25:00.000Z",
      ),
    ).toBe(false);

    await harness.env.DB.prepare(
      "INSERT INTO external_service_received_events (external_service_id, event_id, received_at) VALUES (?, ?, ?)",
    )
      .bind("slack", "event-plain", NOW)
      .run();
    expect(
      await repository.claim(
        { ...event, eventId: "event-plain" },
        NOW,
        CLAIM_UNTIL,
      ),
    ).toBe(false);
  });

  it("claims, releases, expires, and completes identity prompts", async () => {
    const repository = new D1ChatIdentityPromptRepository(harness.env.DB);
    const prompt: ChatIdentityPrompt = {
      externalServiceId: "slack",
      externalUserId: "user-1",
      promptedAt: NOW,
    };

    expect(await repository.claim(prompt, NOW, CLAIM_UNTIL)).toBe(true);
    expect(await repository.claim(prompt, NOW, CLAIM_UNTIL)).toBe(false);
    await repository.release(prompt.externalServiceId, prompt.externalUserId);
    expect(await repository.claim(prompt, NOW, CLAIM_UNTIL)).toBe(true);
    expect(
      await repository.claim(
        prompt,
        AFTER_CLAIM_WINDOW,
        "2026-12-31T00:10:00.000Z",
      ),
    ).toBe(true);
    await repository.complete(prompt.externalServiceId, prompt.externalUserId);
    expect(
      await repository.claim(
        prompt,
        "2026-12-31T00:20:00.000Z",
        "2026-12-31T00:25:00.000Z",
      ),
    ).toBe(false);

    await harness.env.DB.prepare(
      "INSERT INTO chat_identity_prompts (external_service_id, external_user_id, prompted_at) VALUES (?, ?, ?)",
    )
      .bind("slack", "user-plain", NOW)
      .run();
    expect(
      await repository.claim(
        { ...prompt, externalUserId: "user-plain" },
        NOW,
        CLAIM_UNTIL,
      ),
    ).toBe(false);
  });

  it("claims, releases, expires, and completes employee chat messages", async () => {
    const repository = new D1EmployeeChatMessageRepository(harness.env.DB);
    const message: EmployeeChatMessage = {
      id: "message-1",
      tenantId: "tenant-1",
      employeeChatId: "chat-1",
      senderKind: "user",
      externalServiceId: "slack",
      externalMessageId: "external-1",
      externalThreadId: null,
      externalSenderId: "user-1",
      senderUserId: null,
      body: "本文",
      taskId: null,
      createdAt: NOW,
    };

    expect(await repository.claimForResponse(message, NOW, CLAIM_UNTIL)).toBe(
      "claimed",
    );
    expect(await repository.claimForResponse(message, NOW, CLAIM_UNTIL)).toBe(
      "in_progress",
    );
    await repository.releaseResponseClaim(message.tenantId, message.id);
    expect(await repository.claimForResponse(message, NOW, CLAIM_UNTIL)).toBe(
      "claimed",
    );
    expect(
      await repository.claimForResponse(
        message,
        AFTER_CLAIM_WINDOW,
        "2026-12-31T00:10:00.000Z",
      ),
    ).toBe("claimed");
    await repository.completeResponse(message.tenantId, message.id);
    expect(
      await repository.claimForResponse(
        message,
        "2026-12-31T00:20:00.000Z",
        "2026-12-31T00:25:00.000Z",
      ),
    ).toBe("completed");

    await harness.env.DB.prepare(
      "INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, sender_kind, external_service_id, external_message_id, external_sender_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "message-plain",
        "tenant-1",
        "chat-1",
        "user",
        "slack",
        "external-plain",
        "user-1",
        "本文",
        NOW,
      )
      .run();
    expect(
      await repository.claimForResponse(
        {
          ...message,
          id: "message-plain",
          externalMessageId: "external-plain",
        },
        NOW,
        CLAIM_UNTIL,
      ),
    ).toBe("completed");
  });
});
