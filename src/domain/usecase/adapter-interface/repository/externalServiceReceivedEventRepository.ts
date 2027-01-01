import type { ExternalServiceReceivedEvent } from "../../../entity/externalServiceReceivedEvent";

export interface ExternalServiceReceivedEventRepository {
  claim(
    event: ExternalServiceReceivedEvent,
    now: string,
    claimUntil: string,
  ): Promise<boolean>;
  release(externalServiceId: string, eventId: string): Promise<void>;
  complete(externalServiceId: string, eventId: string): Promise<void>;
}
