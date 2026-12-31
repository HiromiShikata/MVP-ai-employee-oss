import type { ExternalServiceReceivedEvent } from "../../../domain/entity/externalServiceReceivedEvent";
import type { ExternalServiceReceivedEventRepository } from "../../../domain/usecase/adapter-interface/repository/externalServiceReceivedEventRepository";

export class D1ExternalServiceReceivedEventRepository
  implements ExternalServiceReceivedEventRepository
{
  constructor(private readonly database: D1Database) {}

  async claim(
    event: ExternalServiceReceivedEvent,
    now: string,
    claimUntil: string,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        `INSERT INTO external_service_received_events (external_service_id, event_id, received_at, processing_status, processing_claimed_until) VALUES (?, ?, ?, 'processing', ?)
       ON CONFLICT(external_service_id, event_id) DO UPDATE SET processing_status = 'processing', processing_claimed_until = ?
       WHERE external_service_received_events.processing_status != 'completed' AND (external_service_received_events.processing_status = 'pending' OR external_service_received_events.processing_claimed_until <= ?)`,
      )
      .bind(
        event.externalServiceId,
        event.eventId,
        event.receivedAt,
        claimUntil,
        claimUntil,
        now,
      )
      .run();
    return result.meta.changes === 1;
  }

  async release(externalServiceId: string, eventId: string): Promise<void> {
    await this.database
      .prepare(
        "UPDATE external_service_received_events SET processing_status = 'pending', processing_claimed_until = NULL WHERE external_service_id = ? AND event_id = ? AND processing_status = 'processing'",
      )
      .bind(externalServiceId, eventId)
      .run();
  }

  async complete(externalServiceId: string, eventId: string): Promise<void> {
    await this.database
      .prepare(
        "UPDATE external_service_received_events SET processing_status = 'completed', processing_claimed_until = NULL WHERE external_service_id = ? AND event_id = ? AND processing_status = 'processing'",
      )
      .bind(externalServiceId, eventId)
      .run();
  }
}
