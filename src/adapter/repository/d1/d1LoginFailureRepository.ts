import type { LoginFailureRepository } from "../../../domain/usecase/adapter-interface/repository/loginFailureRepository";

export class D1LoginFailureRepository implements LoginFailureRepository {
  constructor(private readonly database: D1Database) {}

  async countSince(scopeKey: string, sinceIso: string): Promise<number> {
    const row = await this.database
      .prepare(
        "SELECT COUNT(*) AS count FROM login_failures WHERE scope_key = ? AND failed_at >= ?",
      )
      .bind(scopeKey, sinceIso)
      .first<{ count: number }>();
    return row?.count ?? 0;
  }

  async record(scopeKey: string, failedAtIso: string): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO login_failures (scope_key, failed_at) VALUES (?, ?)",
      )
      .bind(scopeKey, failedAtIso)
      .run();
  }

  async deleteScope(scopeKey: string): Promise<void> {
    await this.database
      .prepare("DELETE FROM login_failures WHERE scope_key = ?")
      .bind(scopeKey)
      .run();
  }

  async pruneBefore(scopeKey: string, beforeIso: string): Promise<void> {
    await this.database
      .prepare(
        "DELETE FROM login_failures WHERE scope_key = ? AND failed_at < ?",
      )
      .bind(scopeKey, beforeIso)
      .run();
  }
}
