import type { EmployeeNameRepository } from "../../../domain/usecase/adapter-interface/repository/employeeNameRepository";

export class D1EmployeeNameRepository implements EmployeeNameRepository {
  constructor(private readonly database: D1Database) {}

  async findName(tenantId: string, employeeId: string): Promise<string | null> {
    const row = await this.database
      .prepare("SELECT name FROM employees WHERE tenant_id = ? AND id = ?")
      .bind(tenantId, employeeId)
      .first<{ name: string }>();
    return row?.name ?? null;
  }
}
