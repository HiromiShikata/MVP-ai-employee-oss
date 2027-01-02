import type {
  ChatIdentityPrompt,
  ChatIdentityPromptRepository,
} from "../../../domain/usecase/adapter-interface/repository/chatIdentityPromptRepository";

export class D1ChatIdentityPromptRepository
  implements ChatIdentityPromptRepository
{
  constructor(private readonly database: D1Database) {}

  async claim(
    prompt: ChatIdentityPrompt,
    now: string,
    claimUntil: string,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        `INSERT INTO chat_identity_prompts (external_service_id, external_user_id, prompted_at, processing_status, processing_claimed_until) VALUES (?, ?, ?, 'processing', ?)
       ON CONFLICT(external_service_id, external_user_id) DO UPDATE SET processing_status = 'processing', processing_claimed_until = ?
       WHERE chat_identity_prompts.processing_status != 'completed' AND (chat_identity_prompts.processing_status = 'pending' OR chat_identity_prompts.processing_claimed_until <= ?)`,
      )
      .bind(
        prompt.externalServiceId,
        prompt.externalUserId,
        prompt.promptedAt,
        claimUntil,
        claimUntil,
        now,
      )
      .run();
    return result.meta.changes === 1;
  }

  async release(
    externalServiceId: string,
    externalUserId: string,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE chat_identity_prompts SET processing_status = 'pending', processing_claimed_until = NULL WHERE external_service_id = ? AND external_user_id = ? AND processing_status = 'processing'",
      )
      .bind(externalServiceId, externalUserId)
      .run();
  }

  async complete(
    externalServiceId: string,
    externalUserId: string,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE chat_identity_prompts SET processing_status = 'completed', processing_claimed_until = NULL WHERE external_service_id = ? AND external_user_id = ? AND processing_status = 'processing'",
      )
      .bind(externalServiceId, externalUserId)
      .run();
  }
}
