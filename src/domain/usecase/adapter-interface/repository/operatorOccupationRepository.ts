export type OperatorTaskType = {
  id: string;
  name: string;
  checks: string[];
};

export type OperatorOccupation = {
  id: string;
  name: string;
  monthlySalaryYen: number;
  taskTypes: OperatorTaskType[];
};

export interface OperatorOccupationRepository {
  list(): Promise<OperatorOccupation[]>;
  create(input: {
    id: string;
    name: string;
    monthlySalaryYen: number;
    createdAt: string;
  }): Promise<void>;
  update(
    id: string,
    input: { name: string; monthlySalaryYen: number },
  ): Promise<boolean>;
  createTaskType(input: {
    id: string;
    occupationId: string;
    name: string;
    checks: string[];
    createdAt: string;
  }): Promise<boolean>;
  updateTaskType(
    id: string,
    input: { name: string; checks: string[] },
  ): Promise<boolean>;
}
