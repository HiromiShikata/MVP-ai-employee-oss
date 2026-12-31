export interface EmployeeRepository {
  occupationTaskTypeIds(occupationId: string): Promise<string[]>;
}
