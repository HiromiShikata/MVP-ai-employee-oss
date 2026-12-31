export type EmployeeInstruction = {
  id: string;
  tenantId: string;
  employeeId: string;
  version: number;
  body: string;
  createdAt: string;
};

export const EMPLOYEE_INSTRUCTION_MAX_LENGTH = 10000;
