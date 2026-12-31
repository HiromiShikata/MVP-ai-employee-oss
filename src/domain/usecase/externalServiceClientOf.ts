import { DomainError } from "../entity/domainError";
import type { ExternalServiceClient } from "./adapter-interface/externalServiceClient";
import type { ChatDependencies } from "./chatDependencies";

export function externalServiceClientOf(
  chat: ChatDependencies,
  externalServiceId: string,
): ExternalServiceClient {
  if (externalServiceId === "slack") return chat.externalServiceClients.slack;
  throw new DomainError("invalid", "この外のサービスにはまだつながりません");
}
