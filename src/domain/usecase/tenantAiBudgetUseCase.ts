import type { Actor } from "../entity/actor";
import { actorRequireSuperAdmin } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import {
  BENEFIT_MONTHLY_CAP_YEN,
  BENEFIT_TENANT_LIMIT,
  benefitEndMonth,
} from "../entity/tenantAiBudget";
import type { AuditLogRepository } from "./adapter-interface/repository/auditLogRepository";
import type {
  TaskRunnerContractedEmployee,
  TaskRunnerTenantBudget,
} from "./adapter-interface/repository/taskRunnerRepository";
import type { TenantBenefitRepository } from "./adapter-interface/repository/tenantBenefitRepository";
import { auditLogAppend } from "./auditLogUseCase";
import type { TaskRunnerDependencies } from "./taskRunnerUseCase";

export const TENANT_AI_BUDGET_PROGRAMS = ["none", "venueHalfMonthly"] as const;

export async function setTenantAiBudget(
  deps: TaskRunnerDependencies,
  input: {
    actor: Actor;
    tenantId: string;
    monthlyCapYen: number;
    benefitProgram: TaskRunnerTenantBudget["benefitProgram"];
  },
): Promise<TaskRunnerTenantBudget> {
  actorRequireSuperAdmin(input.actor);
  if (!Number.isInteger(input.monthlyCapYen) || input.monthlyCapYen <= 0) {
    throw new DomainError("invalid", "月の上限は 1 円以上の整数です");
  }
  if (!TENANT_AI_BUDGET_PROGRAMS.includes(input.benefitProgram)) {
    throw new DomainError("invalid", "特典の種類が不正です");
  }
  const budget = {
    tenantId: input.tenantId,
    monthlyCapYen: input.monthlyCapYen,
    benefitProgram: input.benefitProgram,
  } as TaskRunnerTenantBudget;
  await deps.repository.saveTenantBudget(budget);
  return budget;
}

type TenantBenefitRepositoryCompat = TenantBenefitRepository & {
  saveTenantBudget?: (budget: TaskRunnerTenantBudget) => Promise<void>;
};
type TenantBenefitDependencies = Pick<
  TaskRunnerDependencies,
  "tenantBenefits"
> & {
  repository?: TenantBenefitRepositoryCompat;
  auditLogs: AuditLogRepository;
  now: () => Date;
};

function repositoryOf(
  deps: TenantBenefitDependencies,
): TenantBenefitRepositoryCompat {
  const repository = deps.tenantBenefits ?? deps.repository;
  if (!repository)
    throw new Error("tenant benefit repository is not configured");
  return repository as TenantBenefitRepositoryCompat;
}

export async function tenantBenefitUpdate(
  deps: TenantBenefitDependencies,
  actor: Actor,
  input: { tenantId: string; startMonth: string; employeeId?: string | null },
): Promise<TaskRunnerTenantBudget> {
  actorRequireSuperAdmin(actor);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.startMonth))
    throw new DomainError("invalid", "始まりの月が不正です");
  const repository = repositoryOf(deps);
  if (!((await repository.tenantExists?.(input.tenantId)) ?? false))
    throw new DomainError("not_found", "会社が見つかりません");
  const employees = await repository.listContractedEmployees(input.tenantId);
  const benefitEmployeeId = benefitEmployeeIdChosen(
    employees,
    input.employeeId,
  );
  const budget: TaskRunnerTenantBudget = {
    tenantId: input.tenantId,
    monthlyCapYen: BENEFIT_MONTHLY_CAP_YEN,
    benefitProgram: "venueHalfMonthly",
    startMonth: input.startMonth,
    endMonth: benefitEndMonth(input.startMonth),
    benefitEmployeeId,
  };
  let saved = false;
  if (repository.saveTenantBenefit) {
    saved = await repository.saveTenantBenefit(budget, BENEFIT_TENANT_LIMIT);
  } else if (repository.saveTenantBudget) {
    await repository.saveTenantBudget(budget);
    saved = true;
  }
  if (!saved) throw new DomainError("conflict", "特典の対象会社数が上限です");
  await auditLogAppend(
    { auditLogs: deps.auditLogs, now: deps.now },
    {
      tenantId: input.tenantId,
      actorUserId: actor.id,
      operation: "tenant.benefit.grant",
      objectType: "Tenant",
      objectId: input.tenantId,
      outcome: "succeeded",
    },
  );
  return budget;
}

function benefitEmployeeIdChosen(
  employees: readonly TaskRunnerContractedEmployee[],
  chosen: string | null | undefined,
): string | null {
  if (chosen) {
    if (!employees.some((employee) => employee.id === chosen))
      throw new DomainError(
        "invalid",
        "特典の対象は、その会社に契約中の AI社員から選んでください",
      );
    return chosen;
  }
  if (employees.length > 1)
    throw new DomainError("invalid", "特典の対象の AI社員を選んでください");
  return employees[0]?.id ?? null;
}

export async function tenantBenefitEmployeesFind(
  deps: TenantBenefitDependencies,
  actor: Actor,
  input: { tenantId: string },
): Promise<TaskRunnerContractedEmployee[]> {
  actorRequireSuperAdmin(actor);
  return repositoryOf(deps).listContractedEmployees(input.tenantId);
}

export async function tenantBenefitFind(
  deps: TenantBenefitDependencies,
  actor: Actor,
  input: { tenantId: string },
): Promise<TaskRunnerTenantBudget | null> {
  actorRequireSuperAdmin(actor);
  const budget = await repositoryOf(deps).findTenantBudget(input.tenantId);
  return budget?.benefitProgram === "venueHalfMonthly" ? budget : null;
}
