import { describe, expect, it } from "vitest";
import type { EmployeeContract } from "./employeeContract";
import {
  type EmployeeWorkRun,
  type EmployeeWorkTask,
  employeeStateOf,
  employeeTimeline,
} from "./employeeWork";

const contract: EmployeeContract = {
  id: "c",
  tenantId: "t",
  employeeId: "e",
  monthlySalaryYen: 1,
  startedAt: "2026-12-01T00:00:00.000Z",
  endedAt: null,
};
const task = (
  status: EmployeeWorkTask["status"],
  heldReason: string | null = null,
  id = status,
): EmployeeWorkTask => ({
  id,
  employeeId: "e",
  organizationId: "org",
  title: id,
  status,
  heldReason,
  position: 1,
  estimatedFinishAt: null,
});

describe("employee work state and timeline", () => {
  it.each([
    [[], "idle"],
    [[task("waiting")], "idle"],
    [[task("working")], "working"],
    [[task("held", "operator_consultation")], "consulting"],
    [[task("held", "customer_consultation")], "consulting"],
    [[task("held", "other")], "held"],
  ] as [EmployeeWorkTask[], string][])(
    "derives %s as %s",
    (tasks, expected) => {
      expect(
        employeeStateOf(tasks, contract, new Date("2026-12-30T00:00:00.000Z")),
      ).toBe(expected);
    },
  );

  it("retires an employee whose contract no longer accepts work", () => {
    expect(
      employeeStateOf(
        [task("working")],
        { ...contract, endedAt: "2026-12-01T00:00:00.000Z" },
        new Date("2027-02-01T00:00:00.000Z"),
      ),
    ).toBe("retired");
  });

  it("clips runs, fills gaps, orders segments, and covers exactly 24 hours", () => {
    const now = new Date("2026-12-30T12:00:00.000Z");
    const tasks = [
      task("working", null, "work"),
      task("held", "operator_consultation", "consult"),
    ];
    const runs: EmployeeWorkRun[] = [
      {
        taskId: "work",
        employeeId: "e",
        startedAt: "2026-12-29T10:00:00.000Z",
        endedAt: "2026-12-30T01:00:00.000Z",
      },
      {
        taskId: "consult",
        employeeId: "e",
        startedAt: "2026-12-30T03:00:00.000Z",
        endedAt: null,
      },
    ];
    const segments = employeeTimeline(runs, tasks, now);
    expect(segments[0]).toMatchObject({
      taskId: "work",
      kind: "working",
      startedAt: "2026-12-29T12:00:00.000Z",
      endedAt: "2026-12-30T01:00:00.000Z",
    });
    expect(segments.map((segment) => segment.kind)).toEqual([
      "working",
      "idle",
      "consulting",
    ]);
    expect(segments.reduce((sum, segment) => sum + segment.minutes, 0)).toBe(
      1440,
    );
    expect(segments[0].startedAt).toBe("2026-12-29T12:00:00.000Z");
    expect(segments.at(-1)?.endedAt).toBe(now.toISOString());
  });
});
