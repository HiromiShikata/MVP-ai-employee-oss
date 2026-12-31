import type { RouteContext } from "../router";
export const chatRoutes: {
  method: string;
  pattern: RegExp;
  handle: (
    context: RouteContext,
    actor: import("../../../../domain/entity/actor").Actor,
  ) => Promise<Response>;
}[] = [];
