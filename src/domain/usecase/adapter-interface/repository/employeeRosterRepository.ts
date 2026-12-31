import type { Employee } from "../../../entity/employee";
import type { EmployeeContract } from "../../../entity/employeeContract";
import type { EmployeeContractInvoice } from "../../../entity/employeeContractInvoice";
import type { EmployeeInstruction } from "../../../entity/employeeInstruction";
import type {
  EmployeeWorkResult,
  EmployeeWorkRun,
  EmployeeWorkStep,
  EmployeeWorkTask,
} from "../../../entity/employeeWork";
import type { Occupation } from "../../../entity/occupation";

export type EmployeeRosterEntry = {
  employee: Employee;
  contract: EmployeeContract;
  organizationIds: string[];
};

export type EmployeeHireRecord = {
  employee: Employee;
  contract: EmployeeContract;
  invoice: EmployeeContractInvoice;
  organizationId: string;
  instruction: EmployeeInstruction | null;
};

export interface EmployeeRosterRepository {
  listEntries(tenantId: string): Promise<EmployeeRosterEntry[]>;
  findEntry(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeRosterEntry | null>;
  findEntryByContractId(
    tenantId: string,
    contractId: string,
  ): Promise<EmployeeRosterEntry | null>;
  listOccupations(): Promise<Occupation[]>;
  listTasks(
    tenantId: string,
    employeeIds: string[],
  ): Promise<EmployeeWorkTask[]>;
  listSteps(tenantId: string, taskId: string): Promise<EmployeeWorkStep[]>;
  listRuns(tenantId: string, employeeIds: string[]): Promise<EmployeeWorkRun[]>;
  listResults(
    tenantId: string,
    taskIds: string[],
  ): Promise<EmployeeWorkResult[]>;
  hire(records: EmployeeHireRecord[]): Promise<void>;
  updateEmployee(employee: Employee): Promise<void>;
  listInstructions(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeInstruction[]>;
  addInstruction(instruction: EmployeeInstruction): Promise<void>;
  listInvoices(tenantId: string): Promise<EmployeeContractInvoice[]>;
  endContract(
    tenantId: string,
    contractId: string,
    endedAt: string,
  ): Promise<void>;
  listContractsEndedBefore(instant: string): Promise<EmployeeContract[]>;
  deleteEmployeeWork(tenantId: string, employeeId: string): Promise<void>;
}
