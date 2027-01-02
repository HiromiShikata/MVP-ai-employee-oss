import { employeeNameOfOccupation } from "../../occupationCatalog/catalogLookup";
import { OCCUPATION_CATALOG } from "../../occupationCatalog/roles/index";
import { type Actor, actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { Employee } from "../entity/employee";
import { employeeContractMonth } from "../entity/employeeContract";
import type { Occupation } from "../entity/occupation";
import type { EmployeeHireRecord } from "./adapter-interface/repository/employeeRosterRepository";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";

export const EMPLOYEE_HIRE_MAX_COUNT = 20;

export async function occupationOfferList(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
): Promise<{
  occupations: Occupation[];
  organizations: { id: string; name: string }[];
}> {
  const { tenantId } = actorRequirePermission(
    actor,
    "employment_contract_management",
  );
  const [occupations, organizations] = await Promise.all([
    dependencies.employeeRoster.listOccupations(),
    dependencies.organizations.list(tenantId),
  ]);
  const catalogOccupationIds = new Set(
    OCCUPATION_CATALOG.map((occupation) => occupation.id),
  );
  return {
    occupations: occupations.filter((occupation) =>
      catalogOccupationIds.has(occupation.id),
    ),
    organizations: organizations.map(({ id, name }) => ({ id, name })),
  };
}

export async function employeeHire(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  input: { occupationId: string; count: number; organizationId: string },
): Promise<Employee[]> {
  const { tenantId } = actorRequirePermission(
    actor,
    "employment_contract_management",
  );
  const { occupationId, count, organizationId } = input;
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > EMPLOYEE_HIRE_MAX_COUNT
  ) {
    throw new DomainError(
      "invalid",
      `人数は 1〜${EMPLOYEE_HIRE_MAX_COUNT} で指定してください`,
    );
  }
  const occupation = (await dependencies.employeeRoster.listOccupations()).find(
    (candidate) => candidate.id === occupationId,
  );
  if (!occupation) {
    throw new DomainError("not_found", "役割が見つかりません");
  }
  const organization = await dependencies.organizations.findById(
    tenantId,
    organizationId,
  );
  if (!organization) {
    throw new DomainError("not_found", "部署が見つかりません");
  }
  const takenNames = new Set(
    (await dependencies.employeeRoster.listEntries(tenantId)).map(
      (entry) => entry.employee.name,
    ),
  );
  const now = dependencies.now();
  const createdAt = now.toISOString();
  const baseName = employeeNameOfOccupation(occupation.id, occupation.name);
  const names = Array.from({ length: count }, () => {
    const name = freeEmployeeNameOf(baseName, takenNames);
    takenNames.add(name);
    return name;
  });
  const records: EmployeeHireRecord[] = Array.from(
    { length: count },
    (_, index) => {
      const employee: Employee = {
        id: crypto.randomUUID(),
        tenantId,
        name: names[index] ?? baseName,
        occupationId,
        photoKey: null,
        createdAt,
      };
      return {
        employee,
        contract: {
          id: crypto.randomUUID(),
          tenantId,
          employeeId: employee.id,
          monthlySalaryYen: occupation.monthlySalaryYen,
          startedAt: createdAt,
          endedAt: null,
        },
        invoice: {
          id: crypto.randomUUID(),
          tenantId,
          employeeId: employee.id,
          month: employeeContractMonth(now),
          amountYen: occupation.monthlySalaryYen,
          status: "unpaid",
          issuedAt: createdAt,
        },
        organizationId,
        instruction: null,
      };
    },
  );
  await dependencies.employeeRoster.hire(records);
  return records.map((record) => record.employee);
}

export function freeEmployeeNameOf(
  baseName: string,
  takenNames: ReadonlySet<string>,
): string {
  if (!takenNames.has(baseName)) return baseName;
  let suffix = 2;
  while (takenNames.has(`${baseName} ${suffix}`)) {
    suffix++;
  }
  return `${baseName} ${suffix}`;
}
