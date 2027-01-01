import { describe, expect, it } from "vitest";
import {
  EMPLOYEE_RUNNER_WAKE_BATCH_SIZE,
  type EmployeeWithUnfinishedWork,
  employeeRunnerSweep,
} from "./employeeRunnerSweepUseCase";

function employeesOf(count: number): EmployeeWithUnfinishedWork[] {
  return Array.from({ length: count }, (_, index) => ({
    tenantId: `tenant-${index % 3}`,
    employeeId: `employee-${index}`,
  }));
}

function sweepDependencies(
  employees: EmployeeWithUnfinishedWork[],
  failingEmployeeIds: string[] = [],
) {
  const woken: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  return {
    woken,
    maxInFlight: () => maxInFlight,
    dependencies: {
      unfinishedWork: {
        listEmployeesWithUnfinishedWork: async () => employees,
      },
      waker: {
        wake: async (tenantId: string, employeeId: string) => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 0));
          inFlight -= 1;
          if (failingEmployeeIds.includes(employeeId)) {
            throw new Error(`wake failed: ${tenantId}/${employeeId}`);
          }
          woken.push(`${tenantId}/${employeeId}`);
        },
      },
    },
  };
}

describe("employeeRunnerSweep", () => {
  it.each([
    { name: "no employee has unfinished work", count: 0, expectedWoken: 0 },
    { name: "one employee has unfinished work", count: 1, expectedWoken: 1 },
    {
      name: "more employees than one batch",
      count: EMPLOYEE_RUNNER_WAKE_BATCH_SIZE * 2 + 5,
      expectedWoken: EMPLOYEE_RUNNER_WAKE_BATCH_SIZE * 2 + 5,
    },
  ])(
    "wakes every employee once when $name",
    async ({ count, expectedWoken }) => {
      const employees = employeesOf(count);
      const sweep = sweepDependencies(employees);

      const result = await employeeRunnerSweep(sweep.dependencies);

      expect(result).toEqual({ wokenCount: expectedWoken });
      expect([...sweep.woken].sort()).toEqual(
        employees
          .map((employee) => `${employee.tenantId}/${employee.employeeId}`)
          .sort(),
      );
      expect(sweep.maxInFlight()).toBeLessThanOrEqual(
        EMPLOYEE_RUNNER_WAKE_BATCH_SIZE,
      );
    },
  );

  it("keeps waking the other employees and raises every failure together", async () => {
    const employees = employeesOf(3);
    const sweep = sweepDependencies(employees, ["employee-1"]);

    const error = await employeeRunnerSweep(sweep.dependencies).catch(
      (caught: unknown) => caught,
    );

    expect(sweep.woken.sort()).toEqual([
      "tenant-0/employee-0",
      "tenant-2/employee-2",
    ]);
    expect(error).toBeInstanceOf(AggregateError);
    const aggregate = error as AggregateError;
    expect(aggregate.message).toContain("tenant-1/employee-1");
    expect(aggregate.errors).toHaveLength(1);
    expect((aggregate.errors[0] as Error).message).toBe(
      "wake failed: tenant-1/employee-1",
    );
  });
});
