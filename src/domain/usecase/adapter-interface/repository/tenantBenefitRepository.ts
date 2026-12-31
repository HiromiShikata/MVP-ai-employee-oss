import type {
  TaskRunnerContractedEmployee,
  TaskRunnerTenantBudget,
} from "./taskRunnerRepository";

export interface TenantBenefitRepository {
  tenantExists(tenantId: string): Promise<boolean>;
  findTenantBudget(tenantId: string): Promise<TaskRunnerTenantBudget | null>;
  saveTenantBenefit(
    budget: TaskRunnerTenantBudget,
    tenantLimit: number,
  ): Promise<boolean>;
  listContractedEmployees(
    tenantId: string,
  ): Promise<TaskRunnerContractedEmployee[]>;
}
