import type { EmployeeRunnerWaker } from "./taskDependencies";

export const EMPLOYEE_RUNNER_WAKE_BATCH_SIZE = 100;

export type EmployeeWithUnfinishedWork = {
  tenantId: string;
  employeeId: string;
};

export type EmployeeRunnerSweepDependencies = {
  unfinishedWork: {
    listEmployeesWithUnfinishedWork(): Promise<EmployeeWithUnfinishedWork[]>;
  };
  waker: EmployeeRunnerWaker;
};

export type EmployeeRunnerSweepResult = { wokenCount: number };

export async function employeeRunnerSweep(
  dependencies: EmployeeRunnerSweepDependencies,
): Promise<EmployeeRunnerSweepResult> {
  const employees =
    await dependencies.unfinishedWork.listEmployeesWithUnfinishedWork();
  const failures: { employee: EmployeeWithUnfinishedWork; error: unknown }[] =
    [];
  for (
    let start = 0;
    start < employees.length;
    start += EMPLOYEE_RUNNER_WAKE_BATCH_SIZE
  ) {
    const batch = employees.slice(
      start,
      start + EMPLOYEE_RUNNER_WAKE_BATCH_SIZE,
    );
    const outcomes = await Promise.all(
      batch.map(async (employee) => {
        try {
          await dependencies.waker.wake(employee.tenantId, employee.employeeId);
          return null;
        } catch (error) {
          return { employee, error };
        }
      }),
    );
    for (const outcome of outcomes) {
      if (outcome !== null) {
        failures.push(outcome);
      }
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures.map((failure) => failure.error),
      `AI社員 ${failures.length} 人を起こせませんでした: ${failures
        .map(
          (failure) =>
            `${failure.employee.tenantId}/${failure.employee.employeeId}`,
        )
        .join(", ")}`,
    );
  }
  return { wokenCount: employees.length };
}
