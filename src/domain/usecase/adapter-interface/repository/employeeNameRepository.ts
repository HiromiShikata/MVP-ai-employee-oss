export interface EmployeeNameRepository {
  findName(tenantId: string, employeeId: string): Promise<string | null>;
}
