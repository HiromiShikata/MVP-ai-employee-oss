export interface LoginFailureRepository {
  countSince(scopeKey: string, sinceIso: string): Promise<number>;
  record(scopeKey: string, failedAtIso: string): Promise<void>;
  deleteScope(scopeKey: string): Promise<void>;
  pruneBefore(scopeKey: string, beforeIso: string): Promise<void>;
}
