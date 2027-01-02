import { afterEach, describe, expect, it, vi } from "vitest";

const runEmployeeRunnerSweep = vi.hoisted(() => vi.fn());

vi.mock("@/adapter/cloudflare/runnerRuntime", async () => {
  const actual = await vi.importActual<
    typeof import("@/adapter/cloudflare/runnerRuntime")
  >("@/adapter/cloudflare/runnerRuntime");
  return { ...actual, runEmployeeRunnerSweep };
});

import worker, {
  dependenciesOf,
  EMPLOYEE_RUNNER_SWEEP_CRON,
  type Env,
  handleRequest,
} from "@/worker/index";

function fakeEnv(assetBody: string): Env {
  return {
    ASSETS: {
      fetch: async () => new Response(assetBody, { status: 200 }),
    } as unknown as Fetcher,
    DB: {} as D1Database,
    FILES: {} as R2Bucket,
  };
}

function unavailableDatabaseEnv(overrides: Partial<Env> = {}): Env {
  return {
    ...fakeEnv("asset"),
    DB: {
      prepare: () => {
        throw new Error("D1 unavailable");
      },
    } as unknown as D1Database,
    ...overrides,
  };
}

describe("handleRequest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    {
      path: "/api/health",
      expectedStatus: 200,
      expectedBody: { status: "ok" },
    },
  ])(
    "answers $path with the JSON body $expectedBody",
    async ({ path, expectedStatus, expectedBody }) => {
      const response = await handleRequest(
        new Request(`https://example.test${path}`),
        fakeEnv("asset"),
      );

      expect(response.status).toBe(expectedStatus);
      expect(await response.json()).toEqual(expectedBody);
    },
  );

  it("passes other paths to the static asset binding", async () => {
    const response = await handleRequest(
      new Request("https://example.test/login"),
      fakeEnv("<html>app</html>"),
    );

    expect(await response.text()).toBe("<html>app</html>");
  });

  it("answers an unhandled error with the same 500 body and no report header when OPERATOR_EMAIL is unset", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handleRequest(
      new Request("https://example.test/api/users", {
        headers: { cookie: "session=abc" },
      }),
      unavailableDatabaseEnv(),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "処理に失敗しました" });
    expect(response.headers.get("x-error-report-id")).toBeNull();
    expect(logged).toHaveBeenCalled();
  });

  it("returns the report id header and the unchanged 500 body when the operator mail cannot be sent", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handleRequest(
      new Request("https://example.test/api/users", {
        headers: { cookie: "session=abc" },
      }),
      unavailableDatabaseEnv({ OPERATOR_EMAIL: "operator@example.test" }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "処理に失敗しました" });
    expect(response.headers.get("x-error-report-id")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(logged).toHaveBeenCalledWith(
      "operator error report was not delivered",
      expect.any(String),
      new Error("D1 unavailable"),
    );
  });

  it("does not report an expected domain error", async () => {
    const response = await handleRequest(
      new Request("https://example.test/api/users"),
      unavailableDatabaseEnv({ OPERATOR_EMAIL: "operator@example.test" }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("x-error-report-id")).toBeNull();
  });
});

describe("employee runner sweep schedule", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { wakeEnabled: "true", shouldRun: true },
    { wakeEnabled: "false", shouldRun: false },
    { wakeEnabled: undefined, shouldRun: false },
  ])(
    "runs the sweep only when EMPLOYEE_RUNNER_WAKE_ENABLED is $wakeEnabled",
    async ({ wakeEnabled, shouldRun }) => {
      const env = {
        ...fakeEnv("asset"),
        EMPLOYEE_RUNNER: {} as DurableObjectNamespace,
        ...(wakeEnabled === undefined
          ? {}
          : { EMPLOYEE_RUNNER_WAKE_ENABLED: wakeEnabled }),
      } as Env;

      await worker.scheduled(
        { cron: EMPLOYEE_RUNNER_SWEEP_CRON } as ScheduledController,
        env,
      );

      if (shouldRun) {
        expect(runEmployeeRunnerSweep).toHaveBeenCalledWith({
          ...env,
          EMPLOYEE_RUNNER: env.EMPLOYEE_RUNNER,
        });
      } else {
        expect(runEmployeeRunnerSweep).not.toHaveBeenCalled();
      }
    },
  );
});

describe("task creation employee runner wake", () => {
  it.each([
    { wakeEnabled: undefined, shouldWake: false },
    { wakeEnabled: "false", shouldWake: false },
    { wakeEnabled: "true", shouldWake: true },
  ])(
    "$wakeEnabled wires the task-creation wake only when EMPLOYEE_RUNNER_WAKE_ENABLED is true",
    ({ wakeEnabled, shouldWake }) => {
      const env = {
        ...fakeEnv("asset"),
        EMPLOYEE_RUNNER: {} as DurableObjectNamespace,
        ...(wakeEnabled === undefined
          ? {}
          : { EMPLOYEE_RUNNER_WAKE_ENABLED: wakeEnabled }),
      } as Env;

      const waker = dependenciesOf(
        env,
        "https://example.test",
      ).employeeRunnerWaker;
      if (shouldWake) {
        expect(waker).toEqual({ wake: expect.any(Function) });
      } else {
        expect(waker).toBeUndefined();
      }
    },
  );
});
