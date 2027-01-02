import type { OccupationDefinition } from "./occupationDefinition.ts";

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export function occupationCatalogStatements(
  catalog: readonly OccupationDefinition[],
  createdAt: string,
): string[] {
  return catalog.flatMap((occupation) => [
    `INSERT OR IGNORE INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (${sqlText(occupation.id)}, ${sqlText(occupation.name)}, ${occupation.monthlySalaryYen}, ${sqlText(createdAt)})`,
    ...occupation.taskTypes.map(
      (taskType) =>
        `INSERT OR IGNORE INTO task_types (id, occupation_id, name, created_at) VALUES (${sqlText(taskType.id)}, ${sqlText(occupation.id)}, ${sqlText(taskType.name)}, ${sqlText(createdAt)})`,
    ),
  ]);
}

export const OCCUPATION_CATALOG_MIGRATION_CREATED_AT =
  "2027-01-02T00:00:00.000Z";
