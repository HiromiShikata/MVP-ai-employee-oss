import type { OperatorSelectableAiModelName } from "./employeeAiModel";
import type { OperatorNotice } from "./operatorNotice";

export type OperatorCostCauseTask = {
  taskId: string;
  taskTypeName: string | null;
  title: string | null;
  createdAt: string;
  costYen: number;
};

export type OperatorEmployeeCost = {
  employeeId: string;
  employeeName: string;
  tenantId: string;
  tenantName: string;
  occupationName: string;
  costYen: number;
  monthlySalaryYen: number;
  aiModel: OperatorSelectableAiModelName | null;
  ratio: number;
  overThreshold: boolean;
  causeTasks: OperatorCostCauseTask[];
};

export type OperatorTenantCost = {
  tenantId: string;
  tenantName: string;
  costYen: number;
  monthlyCapYen: number | null;
};

export type OperatorCostReport = {
  month: string;
  employees: OperatorEmployeeCost[];
  tenants: OperatorTenantCost[];
  benefitDeficitTotalYen: number;
  notices: OperatorNotice[];
};
