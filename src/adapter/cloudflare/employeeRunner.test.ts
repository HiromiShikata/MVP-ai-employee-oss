import { beforeEach, describe, expect, it, vi } from "vitest";
import { runEmployeeLoop } from "../../runner/employeeRunnerLoop";
import { reportUnhandledError } from "../error-report/reportUnhandledError";
import { EmployeeRunner } from "./employeeRunner";
import { RETRY_DELAY_MS, WATCHDOG_MS_DEFAULT } from "./employeeRunnerSchedule";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    public readonly ctx: unknown;
    public readonly env: unknown;
    public constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

vi.mock("../../runner/employeeRunnerLoop", () => ({
  runEmployeeLoop: vi.fn(),
}));

vi.mock("../error-report/reportUnhandledError", () => ({
  reportUnhandledError: vi.fn(),
}));

vi.mock("./runnerRuntime", () => ({
  employeeAiModelsOf: vi.fn(() => ({})),
  taskPipelinesOf: vi.fn(() => []),
  taskRunnerDependenciesOf: vi.fn(() => ({})),
}));

const NOW_MS = 1_000_000;
const EMPLOYEE = { tenantId: "tenant-1", employeeId: "employee-1" };
const IDENTITY_KEY = "employee";
const WAKE_REQUESTED_KEY = "wakeRequested";

function fakeDurableObjectState() {
  const values = new Map<string, unknown>();
  const alarm: { at: number | null } = { at: null };
  const storage = {
    get: async (key: string) => values.get(key),
    put: async (key: string, value: unknown) => {
      values.set(key, value);
    },
    delete: async (key: string) => values.delete(key),
    setAlarm: vi.fn(async (at: number) => {
      alarm.at = at;
    }),
    deleteAlarm: vi.fn(async () => {
      alarm.at = null;
    }),
  };
  return { state: { storage }, values, storage, alarm };
}

function runnerWith(state: ReturnType<typeof fakeDurableObjectState>) {
  return new EmployeeRunner(
    state.state as unknown as DurableObjectState,
    { DB: {} } as never,
  );
}

describe("EmployeeRunner.wake", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);
    vi.mocked(runEmployeeLoop).mockReset();
    vi.mocked(reportUnhandledError).mockReset();
  });

  it("stores the employee, requests a wake, and schedules the alarm now", async () => {
    const fake = fakeDurableObjectState();
    await runnerWith(fake).wake(EMPLOYEE.tenantId, EMPLOYEE.employeeId);

    expect(fake.values.get(IDENTITY_KEY)).toEqual(EMPLOYEE);
    expect(fake.values.get(WAKE_REQUESTED_KEY)).toBe(true);
    expect(fake.alarm.at).toBe(NOW_MS);
  });
});

describe("EmployeeRunner.alarm", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);
    vi.mocked(runEmployeeLoop).mockReset();
    vi.mocked(reportUnhandledError).mockReset();
  });

  it("does nothing when no employee has been woken", async () => {
    const fake = fakeDurableObjectState();
    await runnerWith(fake).alarm();

    expect(runEmployeeLoop).not.toHaveBeenCalled();
    expect(fake.storage.setAlarm).not.toHaveBeenCalled();
    expect(fake.alarm.at).toBeNull();
  });

  it("runs the loop for the woken employee and clears the alarm when no wake arrives during the run", async () => {
    const fake = fakeDurableObjectState();
    await runnerWith(fake).wake(EMPLOYEE.tenantId, EMPLOYEE.employeeId);
    vi.mocked(runEmployeeLoop).mockResolvedValue({ delivered: [], held: [] });

    await runnerWith(fake).alarm();

    expect(runEmployeeLoop).toHaveBeenCalledWith(expect.anything(), EMPLOYEE);
    expect(fake.values.get(WAKE_REQUESTED_KEY)).toBeUndefined();
    expect(fake.alarm.at).toBeNull();
  });

  it("arms the watchdog before the loop runs", async () => {
    const fake = fakeDurableObjectState();
    await runnerWith(fake).wake(EMPLOYEE.tenantId, EMPLOYEE.employeeId);
    const armedAtStart: number[] = [];
    vi.mocked(runEmployeeLoop).mockImplementation(async () => {
      armedAtStart.push(fake.alarm.at ?? -1);
      return { delivered: [], held: [] };
    });

    await runnerWith(fake).alarm();

    expect(armedAtStart).toEqual([NOW_MS + WATCHDOG_MS_DEFAULT]);
  });

  it("runs again at once when a wake arrives during the run", async () => {
    const fake = fakeDurableObjectState();
    await runnerWith(fake).wake(EMPLOYEE.tenantId, EMPLOYEE.employeeId);
    vi.mocked(runEmployeeLoop).mockImplementation(async () => {
      fake.values.set(WAKE_REQUESTED_KEY, true);
      return { delivered: [], held: [] };
    });

    await runnerWith(fake).alarm();

    expect(fake.alarm.at).toBe(NOW_MS);
  });

  it("reports a failed run and retries after the retry delay", async () => {
    const fake = fakeDurableObjectState();
    await runnerWith(fake).wake(EMPLOYEE.tenantId, EMPLOYEE.employeeId);
    const failure = new Error("model unavailable");
    vi.mocked(runEmployeeLoop).mockRejectedValue(failure);

    await runnerWith(fake).alarm();

    expect(reportUnhandledError).toHaveBeenCalledWith(
      expect.anything(),
      `AI社員の仕事 ${EMPLOYEE.employeeId}`,
      failure,
    );
    expect(fake.alarm.at).toBe(NOW_MS + RETRY_DELAY_MS);
  });
});
