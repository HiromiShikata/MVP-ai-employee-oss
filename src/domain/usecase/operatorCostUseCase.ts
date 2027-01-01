import { type Actor, actorRequireSuperAdmin } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import {
  OPERATOR_SELECTABLE_AI_MODEL_NAMES,
  type OperatorSelectableAiModelName,
} from "../entity/employeeAiModel";
import type {
  OperatorCostCauseTask,
  OperatorCostReport,
  OperatorEmployeeCost,
} from "../entity/operatorCostReport";
import type {
  OperatorAiUsageRow,
  OperatorEmployeeContractRow,
} from "./adapter-interface/repository/operatorCostRepository";
import {
  BENEFIT_DEFICIT_NOTICE_KIND,
  benefitDeficitTotalOfTenants,
} from "./benefitDeficitNoticeUseCase";
import type { Dependencies } from "./dependencies";
import { tenantBenefitFind } from "./tenantAiBudgetUseCase";

export type { OperatorCostReport };

const JAPAN_OFFSET_MILLISECONDS = 9 * 60 * 60 * 1000;
const OVER_THRESHOLD_RATIO = 0.7;
const CAUSE_TASK_LIMIT = 3;

function japanMonth(now: Date): {
  month: string;
  range: { fromIso: string; toIso: string };
} {
  const japan = new Date(now.getTime() + JAPAN_OFFSET_MILLISECONDS);
  const year = japan.getUTCFullYear();
  const monthIndex = japan.getUTCMonth();
  const startOf = (index: number) =>
    new Date(
      Date.UTC(year, index, 1) - JAPAN_OFFSET_MILLISECONDS,
    ).toISOString();
  return {
    month: japan.toISOString().slice(0, 7),
    range: { fromIso: startOf(monthIndex), toIso: startOf(monthIndex + 1) },
  };
}

function totalCostYen(usages: OperatorAiUsageRow[]): number {
  return usages.reduce((total, usage) => total + usage.costYen, 0);
}

function causeTasksOf(usages: OperatorAiUsageRow[]): OperatorCostCauseTask[] {
  const tasks = new Map<string, OperatorCostCauseTask>();
  for (const usage of usages) {
    const task = tasks.get(usage.taskId);
    tasks.set(usage.taskId, {
      taskId: usage.taskId,
      taskTypeName: usage.taskTypeName,
      title: usage.consulted ? usage.taskTitle : null,
      createdAt: usage.createdAt,
      costYen: (task?.costYen ?? 0) + usage.costYen,
    });
  }
  return [...tasks.values()]
    .sort((left, right) => right.costYen - left.costYen)
    .slice(0, CAUSE_TASK_LIMIT);
}

function employeeCostOf(
  contract: OperatorEmployeeContractRow,
  usages: OperatorAiUsageRow[],
): OperatorEmployeeCost {
  const costYen = totalCostYen(usages);
  const ratio = costYen / contract.monthlySalaryYen;
  return {
    employeeId: contract.employeeId,
    employeeName: contract.employeeName,
    tenantId: contract.tenantId,
    tenantName: contract.tenantName,
    occupationName: contract.occupationName,
    costYen,
    monthlySalaryYen: contract.monthlySalaryYen,
    aiModel: contract.aiModel,
    ratio,
    overThreshold: ratio > OVER_THRESHOLD_RATIO,
    causeTasks: causeTasksOf(usages),
  };
}

export async function operatorCostReport(
  dependencies: Dependencies,
  actor: Actor,
): Promise<OperatorCostReport> {
  actorRequireSuperAdmin(actor);
  const now = dependencies.now();
  const { month, range } = japanMonth(now);
  const taskRunner = dependencies.taskRunner;
  if (!taskRunner) {
    throw new DomainError("unavailable", "この操作はまだ利用できません");
  }
  const [contracts, usages, benefitTenants, notice] = await Promise.all([
    dependencies.operatorCosts.listActiveContracts(range),
    dependencies.operatorCosts.listAiUsages(range),
    taskRunner.repository.listBenefitTenantCosts(now),
    taskRunner.repository.findOperatorNotice(BENEFIT_DEFICIT_NOTICE_KIND),
  ]);
  const deficit = benefitDeficitTotalOfTenants(benefitTenants, now);
  const latestContracts = new Map(
    contracts.map((contract) => [contract.employeeId, contract]),
  );
  const tenantNames = new Map(
    contracts.map((contract) => [contract.tenantId, contract.tenantName]),
  );
  return {
    month,
    employees: [...latestContracts.values()]
      .map((contract) =>
        employeeCostOf(
          contract,
          usages.filter((usage) => usage.employeeId === contract.employeeId),
        ),
      )
      .sort((left, right) => right.ratio - left.ratio),
    tenants: await Promise.all(
      [...tenantNames].map(async ([tenantId, tenantName]) => ({
        tenantId,
        tenantName,
        costYen: totalCostYen(
          usages.filter((usage) => usage.tenantId === tenantId),
        ),
        monthlyCapYen:
          (
            await tenantBenefitFind(
              { ...taskRunner, auditLogs: dependencies.auditLogs },
              actor,
              { tenantId },
            )
          )?.monthlyCapYen ?? null,
      })),
    ),
    benefitDeficitTotalYen: deficit,
    notices: notice ? [notice] : [],
  };
}

export async function operatorEmployeeMonthlySalaryUpdate(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string,
  monthlySalaryYen: number,
): Promise<void> {
  actorRequireSuperAdmin(actor);
  if (!Number.isInteger(monthlySalaryYen) || monthlySalaryYen <= 0) {
    throw new DomainError("invalid", "入力内容を確認してください");
  }
  const updated = await dependencies.operatorCosts.updateActiveContractSalary(
    employeeId,
    monthlySalaryYen,
    dependencies.now().toISOString(),
  );
  if (!updated) {
    throw new DomainError("not_found", "契約中の AI社員が見つかりません");
  }
}

export async function operatorEmployeeAiModelUpdate(
  dependencies: Dependencies,
  actor: Actor,
  employeeId: string,
  aiModel: string | null,
): Promise<void> {
  actorRequireSuperAdmin(actor);
  if (
    aiModel !== null &&
    !(OPERATOR_SELECTABLE_AI_MODEL_NAMES as readonly string[]).includes(aiModel)
  ) {
    throw new DomainError("invalid", "入力内容を確認してください");
  }
  const updated = await dependencies.operatorCosts.updateEmployeeAiModel(
    employeeId,
    aiModel as OperatorSelectableAiModelName | null,
  );
  if (!updated) {
    throw new DomainError("not_found", "AI社員が見つかりません");
  }
}
