import type { Actor } from "../entity/actor";
import { actorRequireTenant } from "../entity/actor";
import type {
  CustomerConsultationInboxEntry,
  CustomerConsultationInboxRepository,
} from "./adapter-interface/repository/customerConsultationInboxRepository";
import { listPageValidate } from "./listPageValidate";
import {
  type OrganizationVisibility,
  organizationScopeOf,
} from "./organizationVisibility";

export type CustomerConsultationInboxItem = Omit<
  CustomerConsultationInboxEntry,
  "estimatedMinutes" | "startedAt"
> & { stoppedMinutes: number };

const minutesBetween = (from: string, to: number): number =>
  Math.max(0, Math.round((to - Date.parse(from)) / 60_000));

function itemOf(
  entry: CustomerConsultationInboxEntry,
  now: Date,
): CustomerConsultationInboxItem {
  const { estimatedMinutes, startedAt, ...shared } = entry;
  const answeredAt = entry.answeredAt;
  const expectedFinishAt =
    answeredAt === null && estimatedMinutes != null && startedAt
      ? new Date(
          now.getTime() +
            Math.max(
              0,
              estimatedMinutes -
                minutesBetween(startedAt, Date.parse(entry.createdAt)),
            ) *
              60_000,
        ).toISOString()
      : entry.expectedFinishAt;
  return {
    ...shared,
    expectedFinishAt,
    stoppedMinutes: minutesBetween(
      entry.createdAt,
      answeredAt === null ? now.getTime() : Date.parse(answeredAt),
    ),
  };
}

export async function customerConsultationInbox(
  dependencies: {
    customerConsultationInbox: CustomerConsultationInboxRepository;
    users: OrganizationVisibility;
    now: () => Date;
  },
  actor: Actor,
  page: { limit: number; offset: number },
): Promise<{ items: CustomerConsultationInboxItem[]; total: number }> {
  const tenantActor = actorRequireTenant(actor);
  listPageValidate(page);
  if (
    !tenantActor.isOwner &&
    !tenantActor.permissions.includes("task_request")
  ) {
    return { items: [], total: 0 };
  }
  const { items, total } = await dependencies.customerConsultationInbox.list({
    tenantId: tenantActor.tenantId,
    organizationIds: await organizationScopeOf(dependencies.users, tenantActor),
    ...page,
  });
  const now = dependencies.now();
  return { items: items.map((entry) => itemOf(entry, now)), total };
}
