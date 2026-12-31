export type ChatIdentityPrompt = {
  externalServiceId: string;
  externalUserId: string;
  promptedAt: string;
};

export interface ChatIdentityPromptRepository {
  claim(
    prompt: ChatIdentityPrompt,
    now: string,
    claimUntil: string,
  ): Promise<boolean>;
  release(externalServiceId: string, externalUserId: string): Promise<void>;
  complete(externalServiceId: string, externalUserId: string): Promise<void>;
}
