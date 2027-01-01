import type { OperatorSelectableAiModelName } from "../../../entity/employeeAiModel";

export type OperatorEmployeeContractRow = {
  employeeId: string;
  employeeName: string;
  tenantId: string;
  tenantName: string;
  occupationName: string;
  monthlySalaryYen: number;
  aiModel: OperatorSelectableAiModelName | null;
};

export type OperatorAiUsageRow = {
  employeeId: string;
  tenantId: string;
  taskId: string;
  taskTypeName: string | null;
  taskTitle: string;
  consulted: boolean;
  createdAt: string;
  costYen: number;
};

export type OperatorTaskRow = {
  taskId: string;
  tenantName: string;
  employeeName: string;
  taskTypeName: string | null;
  taskTitle: string | null;
  consulted: boolean;
  createdAt: string;
  costYen: number;
};

export interface OperatorCostRepository {
  listActiveContracts(range: {
    fromIso: string;
    toIso: string;
  }): Promise<OperatorEmployeeContractRow[]>;
  listAiUsages(range: {
    fromIso: string;
    toIso: string;
  }): Promise<OperatorAiUsageRow[]>;
  findAiUsageTask(taskId: string): Promise<OperatorTaskRow | null>;
  updateActiveContractSalary(
    employeeId: string,
    monthlySalaryYen: number,
    nowIso: string,
  ): Promise<boolean>;
  updateEmployeeAiModel(
    employeeId: string,
    aiModel: OperatorSelectableAiModelName | null,
  ): Promise<boolean>;
}
