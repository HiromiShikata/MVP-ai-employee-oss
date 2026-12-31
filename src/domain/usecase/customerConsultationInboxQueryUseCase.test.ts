import { describe, expect, it, vi } from "vitest";

import type { Actor } from "../entity/actor";
import { customerConsultationInbox } from "./customerConsultationInboxQueryUseCase";

const owner: Actor = {
  id: "owner",
  name: "山田花子",
  email: "owner@example.test",
  tenantId: "tenant-a",
  tenantName: "海野制作株式会社",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

describe("customerConsultationInbox", () => {
  it("puts unanswered consultations first and calculates stopped and expected minutes", async () => {
    const dependencies = {
      customerConsultationInbox: {
        list: vi.fn().mockResolvedValue({
          items: [
            {
              id: "consult-open",
              taskId: "task-open",
              taskTitle: "回答を待つ仕事",
              question: "どちらにしますか",
              employeeName: "AI 花子",
              occupationName: "営業",
              answeredAt: null,
              createdAt: "2026-12-30T01:00:00.000Z",
              stoppedMinutes: 60,
              expectedFinishAt: "2026-12-30T04:30:00.000Z",
            },
            {
              id: "consult-answered",
              taskId: "task-answered",
              taskTitle: "回答済みの仕事",
              question: "確認できますか",
              employeeName: "AI 花子",
              occupationName: "営業",
              answeredAt: "2026-12-30T01:40:00.000Z",
              createdAt: "2026-12-30T00:00:00.000Z",
              stoppedMinutes: 100,
              expectedFinishAt: "2026-12-30T03:00:00.000Z",
            },
          ],
          total: 2,
        }),
      },
      users: { viewableOrganizationIds: vi.fn().mockResolvedValue([]) },
      now: () => new Date("2026-12-30T02:00:00.000Z"),
    };

    await expect(
      customerConsultationInbox(dependencies as never, owner, {
        limit: 20,
        offset: 0,
      }),
    ).resolves.toMatchObject({
      total: 2,
      items: [
        expect.objectContaining({
          id: "consult-open",
          answeredAt: null,
          stoppedMinutes: 60,
        }),
        expect.objectContaining({
          id: "consult-answered",
          stoppedMinutes: 100,
        }),
      ],
    });
  });

  it("returns an empty inbox for an actor without task_request", async () => {
    const dependencies = {
      customerConsultationInbox: { list: vi.fn() },
      users: { viewableOrganizationIds: vi.fn() },
      now: () => new Date("2026-12-30T02:00:00.000Z"),
    };
    const viewer = {
      ...owner,
      isOwner: false,
      permissions: ["task_view"] as const,
    };

    await expect(
      customerConsultationInbox(dependencies as never, viewer, {
        limit: 20,
        offset: 0,
      }),
    ).resolves.toEqual({ items: [], total: 0 });
    expect(dependencies.customerConsultationInbox.list).not.toHaveBeenCalled();
  });
});
