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

// Wakes the runner of every employee that still has a waiting or working task.
// This covers tasks returned to waiting by an answer, and runners whose alarm
// was lost, so that no employee waits longer than one sweep interval.
// Each wake is attempted even when another one fails; the failures are then
// raised together so the caller sees every employee that was not woken.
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
