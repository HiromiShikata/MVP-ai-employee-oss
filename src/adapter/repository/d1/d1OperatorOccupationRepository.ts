import type {
  OperatorOccupation,
  OperatorOccupationRepository,
} from "../../../domain/usecase/adapter-interface/repository/operatorOccupationRepository";

export class D1OperatorOccupationRepository
  implements OperatorOccupationRepository
{
  constructor(private readonly database: D1Database) {}

  async list(): Promise<OperatorOccupation[]> {
    const [occupations, taskTypes, checks] = await Promise.all([
      this.database
        .prepare(
          "SELECT id, name, monthly_salary_yen AS monthlySalaryYen FROM occupations ORDER BY created_at, id",
        )
        .all<{ id: string; name: string; monthlySalaryYen: number }>(),
      this.database
        .prepare(
          "SELECT id, occupation_id AS occupationId, name FROM task_types ORDER BY created_at, id",
        )
        .all<{ id: string; occupationId: string; name: string }>(),
      this.database
        .prepare(
          "SELECT task_type_id AS taskTypeId, name FROM task_type_checks ORDER BY position",
        )
        .all<{ taskTypeId: string; name: string }>(),
    ]);
    return occupations.results.map((occupation) => ({
      ...occupation,
      taskTypes: taskTypes.results
        .filter((taskType) => taskType.occupationId === occupation.id)
        .map((taskType) => ({
          id: taskType.id,
          name: taskType.name,
          checks: checks.results
            .filter((check) => check.taskTypeId === taskType.id)
            .map((check) => check.name),
        })),
    }));
  }

  async create(input: {
    id: string;
    name: string;
    monthlySalaryYen: number;
    createdAt: string;
  }): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(input.id, input.name, input.monthlySalaryYen, input.createdAt)
      .run();
  }

  async update(
    id: string,
    input: { name: string; monthlySalaryYen: number },
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE occupations SET name = ?, monthly_salary_yen = ? WHERE id = ?",
      )
      .bind(input.name, input.monthlySalaryYen, id)
      .run();
    return result.meta.changes > 0;
  }

  async createTaskType(input: {
    id: string;
    occupationId: string;
    name: string;
    checks: string[];
    createdAt: string;
  }): Promise<boolean> {
    const occupation = await this.database
      .prepare("SELECT id FROM occupations WHERE id = ?")
      .bind(input.occupationId)
      .first();
    if (!occupation) return false;
    await this.database.batch([
      this.database
        .prepare(
          "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind(input.id, input.occupationId, input.name, input.createdAt),
      ...this.checkInserts(input.id, input.checks),
    ]);
    return true;
  }

  async updateTaskType(
    id: string,
    input: { name: string; checks: string[] },
  ): Promise<boolean> {
    const taskType = await this.database
      .prepare("SELECT id FROM task_types WHERE id = ?")
      .bind(id)
      .first();
    if (!taskType) return false;
    await this.database.batch([
      this.database
        .prepare("UPDATE task_types SET name = ? WHERE id = ?")
        .bind(input.name, id),
      this.database
        .prepare("DELETE FROM task_type_checks WHERE task_type_id = ?")
        .bind(id),
      ...this.checkInserts(id, input.checks),
    ]);
    return true;
  }

  private checkInserts(
    taskTypeId: string,
    checks: string[],
  ): D1PreparedStatement[] {
    return checks.map((check, position) =>
      this.database
        .prepare(
          "INSERT INTO task_type_checks (id, task_type_id, name, position) VALUES (?, ?, ?, ?)",
        )
        .bind(crypto.randomUUID(), taskTypeId, check, position),
    );
  }
}
