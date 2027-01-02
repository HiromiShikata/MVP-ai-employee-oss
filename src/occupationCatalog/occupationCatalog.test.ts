import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { occupationCatalogMigrationText } from "../../scripts/generateOccupationCatalogMigration.ts";
import { employeeNameOfOccupation } from "./catalogLookup.ts";
import {
  OCCUPATION_TASK_TYPES_PER_ROLE,
  validateOccupationCatalog,
} from "./occupationDefinition.ts";
import { officeTaskPipelinesOf } from "./officeTaskPipeline.ts";
import { OCCUPATION_CATALOG } from "./roles/index.ts";

const EXPECTED_ROLES = [
  ["data-entry", "データ入力", "野々村 えま", 80000],
  ["translation", "翻訳", "長谷部 玲", 80000],
  ["general-affairs", "総務", "白川 航", 85000],
  ["sales-administration", "営業事務", "三輪 朔", 80000],
  ["ec-site-operation", "ECサイト運営", "西尾 かな", 85000],
  ["accounting", "経理", "八木澤 果歩", 90000],
  ["payroll", "給与計算", "戸塚 直哉", 90000],
  ["customer-support", "カスタマーサポート", "森川 ひかり", 90000],
  ["it-support", "ITサポート", "黒沢 慎", 90000],
  ["information-systems", "情シス", "矢代 陸", 95000],
] as const;

describe("occupation catalog", () => {
  it("passes the catalog validation", () => {
    expect(() => validateOccupationCatalog(OCCUPATION_CATALOG)).not.toThrow();
  });

  it("defines exactly the 10 roles with their names and salaries", () => {
    const actual = OCCUPATION_CATALOG.map((role) => [
      role.id,
      role.name,
      role.employeeName,
      role.monthlySalaryYen,
    ]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const expected = EXPECTED_ROLES.map((row) => [...row]).sort((a, b) =>
      String(a[0]).localeCompare(String(b[0])),
    );
    expect(actual).toEqual(expected);
  });

  it("gives each role the required number of task types with evaluation cases", () => {
    for (const role of OCCUPATION_CATALOG) {
      expect(role.taskTypes).toHaveLength(OCCUPATION_TASK_TYPES_PER_ROLE);
      for (const taskType of role.taskTypes) {
        expect(taskType.id.startsWith(`${role.id}-`)).toBe(true);
        expect(taskType.case.requiredInDeliverable.length).toBeGreaterThan(0);
      }
    }
  });

  it("no longer contains the engineer role from the initial data", () => {
    expect(OCCUPATION_CATALOG.map((role) => role.id)).not.toContain(
      "seed-engineer",
    );
  });

  it("derives one office pipeline per task type", () => {
    const pipelines = officeTaskPipelinesOf(OCCUPATION_CATALOG);
    expect(pipelines).toHaveLength(30);
    for (const pipeline of pipelines) {
      expect(pipeline.kind).toBe("office");
    }
  });

  it("keeps the committed migration in sync with the role definitions", () => {
    const committed = readFileSync(
      join(process.cwd(), "migrations", "0070_occupation_catalog.sql"),
      "utf8",
    );
    expect(committed).toBe(occupationCatalogMigrationText());
  });

  it("names a hired employee by the role table and falls back to the occupation name", () => {
    expect(employeeNameOfOccupation("it-support", "ITサポート")).toBe(
      "黒沢 慎",
    );
    expect(employeeNameOfOccupation("unknown-role", "未知の職種")).toBe(
      "未知の職種",
    );
  });
});
