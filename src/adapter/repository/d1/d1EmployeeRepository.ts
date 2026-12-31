import type { EmployeeRepository } from "../../../domain/usecase/adapter-interface/repository/employeeRepository";

export class D1EmployeeRepository implements EmployeeRepository {
  constructor(private readonly database: D1Database) {}

  async occupationTaskTypeIds(occupationId: string): Promise<string[]> {
    const rows = await this.database
      .prepare("SELECT id FROM task_types WHERE occupation_id = ?")
      .bind(occupationId)
      .all<{ id: string }>();
    return rows.results.map((row) => row.id);
  }
}
