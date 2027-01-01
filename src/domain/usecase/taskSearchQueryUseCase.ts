import type { Actor } from "../entity/actor";
import { actorRequireTenant } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type {
  TaskContext,
  TaskContextRepository,
} from "./adapter-interface/repository/taskContextRepository";
import type {
  TaskSearchHit,
  TaskSearchRepository,
} from "./adapter-interface/repository/taskSearchRepository";
import { listPageValidate } from "./listPageValidate";
import {
  type OrganizationVisibility,
  organizationScopeOf,
} from "./organizationVisibility";

export const TASK_SEARCH_QUERY_MAX_LENGTH = 100;

function canReadMessages(actor: Actor): boolean {
  return actor.isOwner || actor.permissions.includes("task_view");
}

export async function taskSearch(
  dependencies: {
    taskSearch: TaskSearchRepository;
    users: OrganizationVisibility;
  },
  actor: Actor,
  input: { query: string; limit: number; offset: number },
): Promise<{ items: TaskSearchHit[]; total: number }> {
  const tenantActor = actorRequireTenant(actor);
  const query = input.query.trim();
  if (!query || query.length > TASK_SEARCH_QUERY_MAX_LENGTH) {
    throw new DomainError(
      "invalid",
      `検索は 1 から ${TASK_SEARCH_QUERY_MAX_LENGTH} 文字で入力してください`,
    );
  }
  listPageValidate(input);
  return dependencies.taskSearch.search({
    tenantId: tenantActor.tenantId,
    organizationIds: await organizationScopeOf(dependencies.users, tenantActor),
    viewerUserId: tenantActor.id,
    includeMessages: canReadMessages(tenantActor),
    query,
    limit: input.limit,
    offset: input.offset,
  });
}

export async function taskContextGet(
  dependencies: {
    taskContext: TaskContextRepository;
    users: OrganizationVisibility;
  },
  actor: Actor,
  taskId: string,
): Promise<TaskContext> {
  const tenantActor = actorRequireTenant(actor);
  const context = await dependencies.taskContext.find({
    tenantId: tenantActor.tenantId,
    taskId,
    organizationIds: await organizationScopeOf(dependencies.users, tenantActor),
    viewerUserId: tenantActor.id,
    includeMessages: canReadMessages(tenantActor),
  });
  if (!context) throw new DomainError("not_found", "見つかりません");
  return context;
}
