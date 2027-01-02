import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdtempSync, openSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = join(import.meta.dirname, "..");
const CONFIG_PATH = "wrangler.local.jsonc";
const PORT = 8811;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TENANT_ID = "seed-tenant-demo-tenant";
const ORGANIZATION_ID = "seed-development";
const TASK_TYPE_ID = "seed-task-fix";
const FIRST_EMPLOYEE_ID = "check-employee-1";
const SECOND_EMPLOYEE_ID = "check-employee-2";
const OWNER_EMAIL = "owner@example.test";
const SCRIPTED_WORK_DELAY_MS = 10000;
const RUNNER_WATCHDOG_MS = 4000;
const WAIT_LIMIT_MS = 300_000;
const NEXT_TASK_LIMIT_MS = 60_000;
const FLAG_OFF_OBSERVE_MS = 70_000;
const SERVER_READY_LIMIT_MS = 600_000;
const POLL_INTERVAL_MS = 1000;
const FAST_POLL_INTERVAL_MS = 100;
const SQLITE_BUSY_TIMEOUT_MS = 5000;
const DELIVERED_STATUS = "delivered";

type Row = Record<string, string | number | null>;
type Check = { name: string; passed: boolean; detail: string };

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} must be set to the local seed password`);
  }
  return value;
}

function queryD1(sql: string): Row[] {
  const output = execFileSync(
    "npx",
    [
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--local",
      "--config",
      CONFIG_PATH,
      "--json",
      "--command",
      sql,
    ],
    {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const parsed = JSON.parse(output.slice(output.indexOf("["))) as Array<{
    results: Row[];
  }>;
  return parsed[0]?.results ?? [];
}

let cachedDatabasePath: string | null = null;

function localDatabasePath(): string {
  if (cachedDatabasePath !== null) {
    return cachedDatabasePath;
  }
  const directory = join(
    ROOT,
    ".wrangler/state/v3/d1/miniflare-D1DatabaseObject",
  );
  for (const name of readdirSync(directory)) {
    if (!name.endsWith(".sqlite") || name === "metadata.sqlite") {
      continue;
    }
    const path = join(directory, name);
    const database = new DatabaseSync(path, {
      readOnly: true,
      timeout: SQLITE_BUSY_TIMEOUT_MS,
    });
    const found = database
      .prepare(
        "SELECT count(*) AS count FROM sqlite_master WHERE name = 'task_steps'",
      )
      .get();
    database.close();
    if (Number(found?.count) === 1) {
      cachedDatabasePath = path;
      return path;
    }
  }
  throw new Error("local D1 database file with task_steps was not found");
}

function readD1(sql: string): Row[] {
  const database = new DatabaseSync(localDatabasePath(), {
    readOnly: true,
    timeout: SQLITE_BUSY_TIMEOUT_MS,
  });
  try {
    return database.prepare(sql).all() as Row[];
  } finally {
    database.close();
  }
}

function quoteList(values: string[]): string {
  return values.map((value) => `'${value}'`).join(", ");
}

function ensureCheckEmployee(employeeId: string, name: string): void {
  const createdAt = new Date().toISOString();
  queryD1(
    `INSERT OR IGNORE INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES ('${employeeId}', '${TENANT_ID}', 'seed-engineer', '${name}', '${createdAt}')`,
  );
  queryD1(
    `INSERT OR IGNORE INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES ('${employeeId}-contract', '${TENANT_ID}', '${employeeId}', 140000, '${createdAt}', NULL)`,
  );
  queryD1(
    `INSERT OR IGNORE INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES ('${employeeId}-organization', '${TENANT_ID}', '${employeeId}', '${ORGANIZATION_ID}')`,
  );
}

function startServer(logPath: string, wakeEnabled: boolean): ChildProcess {
  const logFile = openSync(logPath, "a");
  return spawn(
    "npx",
    [
      "wrangler",
      "dev",
      "--config",
      CONFIG_PATH,
      "--var",
      "ENVIRONMENT:local",
      "--var",
      `APP_ORIGIN:http://localhost:${PORT}`,
      "--var",
      `SCRIPTED_WORK_DELAY_MS:${SCRIPTED_WORK_DELAY_MS}`,
      "--var",
      `RUNNER_WATCHDOG_MS:${RUNNER_WATCHDOG_MS}`,
      "--var",
      `EMPLOYEE_RUNNER_WAKE_ENABLED:${wakeEnabled}`,
      "--port",
      String(PORT),
    ],
    { cwd: ROOT, detached: true, stdio: ["ignore", logFile, logFile] },
  );
}

function stopServer(server: ChildProcess): void {
  if (server.pid === undefined) {
    return;
  }
  try {
    process.kill(-server.pid, "SIGKILL");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ESRCH") {
      throw error;
    }
  }
}

async function waitForServer(password: string): Promise<void> {
  const deadline = Date.now() + SERVER_READY_LIMIT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: OWNER_EMAIL, password }),
      });
      if (response.status === 200) {
        return;
      }
    } catch (error) {
      void error;
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error("wrangler dev did not answer within the wait limit");
}

async function login(password: string): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: OWNER_EMAIL, password }),
  });
  const session =
    (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  if (response.status !== 200 || !session.startsWith("session=")) {
    throw new Error(`login returned ${response.status}`);
  }
  return session;
}

async function createTask(
  cookie: string,
  employeeId: string,
  title: string,
): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({
      employeeId,
      organizationId: ORGANIZATION_ID,
      taskTypeId: TASK_TYPE_ID,
      title,
      body: "Sort the list newest first.",
    }),
  });
  if (response.status !== 201) {
    throw new Error(`task create returned ${response.status}`);
  }
  const created = (await response.json()) as { id: string };
  return created.id;
}

async function taskStatus(cookie: string, taskId: string): Promise<string> {
  const response = await fetch(`${BASE_URL}/api/tasks/${taskId}`, {
    headers: { cookie },
  });
  const task = (await response.json()) as { status: string };
  return task.status;
}

async function waitForDelivered(
  cookie: string,
  taskId: string,
): Promise<string> {
  const deadline = Date.now() + WAIT_LIMIT_MS;
  let status = await taskStatus(cookie, taskId);
  while (status !== DELIVERED_STATUS && Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    status = await taskStatus(cookie, taskId);
  }
  return status;
}

type RunningStep = { taskId: string; stepId: string };

async function waitForRunningStepOfBothTasks(
  taskIds: string[],
): Promise<RunningStep[]> {
  const deadline = Date.now() + WAIT_LIMIT_MS;
  const runningSql = `SELECT s.task_id AS taskId, s.id AS stepId FROM task_step_runs r JOIN task_steps s ON s.id = r.task_step_id AND s.tenant_id = r.tenant_id WHERE r.ended_at IS NULL AND s.task_id IN (${quoteList(taskIds)})`;
  while (Date.now() < deadline) {
    const running = readD1(runningSql).map((row) => ({
      taskId: String(row.taskId),
      stepId: String(row.stepId),
    }));
    const runningTaskIds = new Set(running.map((step) => step.taskId));
    if (taskIds.every((taskId) => runningTaskIds.has(taskId))) {
      return running;
    }
    await sleep(FAST_POLL_INTERVAL_MS);
  }
  throw new Error("both tasks did not reach a running step in time");
}

type StepRun = {
  taskId: string;
  runId: string;
  startedAt: string;
  endedAt: string | null;
};

function stepRunsOf(taskIds: string[]): StepRun[] {
  return readD1(
    `SELECT s.task_id AS taskId, r.id AS runId, r.started_at AS startedAt, r.ended_at AS endedAt FROM task_step_runs r JOIN task_steps s ON s.id = r.task_step_id AND s.tenant_id = r.tenant_id WHERE s.task_id IN (${quoteList(taskIds)})`,
  ).map((row) => ({
    taskId: String(row.taskId),
    runId: String(row.runId),
    startedAt: String(row.startedAt),
    endedAt: row.endedAt === null ? null : String(row.endedAt),
  }));
}

function stepCountsOf(taskIds: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of readD1(
    `SELECT task_id AS taskId, COUNT(*) AS count FROM task_steps WHERE task_id IN (${quoteList(taskIds)}) GROUP BY task_id`,
  )) {
    counts.set(String(row.taskId), Number(row.count));
  }
  return counts;
}

function intervalsOverlap(left: StepRun, right: StepRun, now: number): boolean {
  const leftStart = Date.parse(left.startedAt);
  const rightStart = Date.parse(right.startedAt);
  const leftEnd = left.endedAt === null ? now : Date.parse(left.endedAt);
  const rightEnd = right.endedAt === null ? now : Date.parse(right.endedAt);
  return leftStart < rightEnd && rightStart < leftEnd;
}

function sameEmployeeChecksOf(
  runs: StepRun[],
  firstTaskId: string,
  followUpTaskId: string,
  now: number,
): Check[] {
  const firstRuns = runs.filter((run) => run.taskId === firstTaskId);
  const followUpRuns = runs.filter((run) => run.taskId === followUpTaskId);
  const firstFinished = firstRuns.every((run) => run.endedAt !== null);
  const firstEndMs = Math.max(
    ...firstRuns.map((run) => Date.parse(run.endedAt ?? run.startedAt)),
  );
  const followUpStartMs = Math.min(
    ...followUpRuns.map((run) => Date.parse(run.startedAt)),
  );
  const gapMs = followUpStartMs - firstEndMs;
  const sameEmployeeOverlap = firstRuns.some((left) =>
    followUpRuns.some((right) => intervalsOverlap(left, right, now)),
  );
  return [
    {
      name: "the two tasks of one employee never ran at the same time",
      passed: followUpRuns.length > 0 && !sameEmployeeOverlap,
      detail: `firstRuns=${firstRuns.length} followUpRuns=${followUpRuns.length}`,
    },
    {
      name: "the next task of one employee started within one minute of the previous end",
      passed:
        firstFinished &&
        followUpRuns.length > 0 &&
        gapMs >= 0 &&
        gapMs <= NEXT_TASK_LIMIT_MS,
      detail: `gapMs=${gapMs} limitMs=${NEXT_TASK_LIMIT_MS}`,
    },
  ];
}

function oneTaskAtATimeChecks(input: {
  taskIds: [string, string];
  statuses: string[];
  runs: StepRun[];
}): Check[] {
  const [firstTaskId, followUpTaskId] = input.taskIds;
  return [
    {
      name: "every task reached delivered",
      passed: input.statuses.every((status) => status === DELIVERED_STATUS),
      detail: `statuses=${input.statuses.join(",")}`,
    },
    ...sameEmployeeChecksOf(
      input.runs,
      firstTaskId,
      followUpTaskId,
      Date.now(),
    ),
  ];
}

function flagOffChecks(input: {
  statusAtCreate: string;
  statusAfterWait: string;
  stepRunCount: number;
}): Check[] {
  return [
    {
      name: "with the setting off the task stays as it was created",
      passed: input.statusAfterWait === input.statusAtCreate,
      detail: `statusAtCreate=${input.statusAtCreate} statusAfterWait=${input.statusAfterWait} waitMs=${FLAG_OFF_OBSERVE_MS}`,
    },
    {
      name: "with the setting off no step of the task runs",
      passed: input.stepRunCount === 0,
      detail: `stepRuns=${input.stepRunCount}`,
    },
  ];
}

function runChecks(input: {
  taskIds: string[];
  sameEmployeeTaskIds: [string, string];
  runningStepsBeforeKill: RunningStep[];
  finishedRunsBeforeKill: StepRun[];
  stepCountsBeforeKill: Map<string, number>;
  unfinishedAtKill: string[];
  killedAt: string;
  statuses: string[];
}): Check[] {
  const { taskIds, runningStepsBeforeKill, finishedRunsBeforeKill } = input;
  const allTaskIds = [...taskIds, input.sameEmployeeTaskIds[1]];
  const rawRunsAfter = stepRunsOf(allTaskIds);
  const runsAfterById = new Map(rawRunsAfter.map((run) => [run.runId, run]));
  const killedAtMs = Date.parse(input.killedAt);
  const runsAfter: StepRun[] = rawRunsAfter.map((run) => ({
    ...run,
    endedAt:
      run.endedAt ??
      (Date.parse(run.startedAt) < killedAtMs ? input.killedAt : null),
  }));
  const stepCountsAfter = stepCountsOf(allTaskIds);
  const now = Date.now();

  const concurrentBeforeKill = taskIds.every((taskId) =>
    runningStepsBeforeKill.some((step) => step.taskId === taskId),
  );
  const overlapping = runsAfter.some((left) =>
    runsAfter.some(
      (right) =>
        left.taskId !== right.taskId && intervalsOverlap(left, right, now),
    ),
  );
  const finishedRunsKept = finishedRunsBeforeKill.every((run) => {
    const after = runsAfterById.get(run.runId);
    return after !== undefined && after.startedAt === run.startedAt;
  });
  const stepsUnchanged = taskIds.every(
    (taskId) =>
      (stepCountsAfter.get(taskId) ?? 0) ===
      (input.stepCountsBeforeKill.get(taskId) ?? 0),
  );
  const resumedAfterRestart = input.unfinishedAtKill.every((taskId) =>
    runsAfter.some(
      (run) => run.taskId === taskId && Date.parse(run.startedAt) > killedAtMs,
    ),
  );

  const [firstTaskId, followUpTaskId] = input.sameEmployeeTaskIds;

  return [
    {
      name: "ask to delivered for every task",
      passed: input.statuses.every((status) => status === DELIVERED_STATUS),
      detail: `statuses=${input.statuses.join(",")}`,
    },
    {
      name: "both tasks had a running step when the server was killed",
      passed: concurrentBeforeKill,
      detail: `runningSteps=${runningStepsBeforeKill.length}`,
    },
    {
      name: "finished steps were not re-run after restart",
      passed: finishedRunsKept,
      detail: `finishedRunsBeforeKill=${finishedRunsBeforeKill.length}`,
    },
    {
      name: "task steps were not re-created after restart",
      passed: stepsUnchanged,
      detail: `before=${JSON.stringify([...input.stepCountsBeforeKill])} after=${JSON.stringify([...stepCountsAfter])}`,
    },
    {
      name: "each task with steps left at the kill continued after restart",
      passed: resumedAfterRestart,
      detail: `killedAt=${input.killedAt} unfinishedAtKill=${JSON.stringify(input.unfinishedAtKill)}`,
    },
    ...sameEmployeeChecksOf(runsAfter, firstTaskId, followUpTaskId, now),
    {
      name: "work of the two employees overlapped in time",
      passed: overlapping,
      detail: `stepRuns=${runsAfter.length}`,
    },
  ];
}

function unfinishedTaskIdsOf(taskIds: string[]): string[] {
  const rows = readD1(
    `SELECT s.task_id AS taskId, count(DISTINCT s.id) AS total, count(DISTINCT CASE WHEN r.ended_at IS NOT NULL THEN s.id END) AS done FROM task_steps s LEFT JOIN task_step_runs r ON r.task_step_id = s.id AND r.tenant_id = s.tenant_id WHERE s.task_id IN (${quoteList(taskIds)}) GROUP BY s.task_id`,
  );
  return rows
    .filter((row) => Number(row.done) < Number(row.total))
    .map((row) => String(row.taskId));
}

const SCENARIOS = ["resume", "one-task-at-a-time", "flag-off"] as const;
type Scenario = (typeof SCENARIOS)[number];

function scenarioOf(argument: string | undefined): Scenario {
  const found = SCENARIOS.find((scenario) => scenario === argument);
  if (found === undefined) {
    throw new Error(
      `usage: node scripts/employeeRunnerLocalCheck.ts <${SCENARIOS.join("|")}>`,
    );
  }
  return found;
}

function finish(
  checks: Check[],
  logDirectory: string,
  summary: Record<string, unknown>,
): void {
  const failed = checks.filter((check) => !check.passed);
  console.log(JSON.stringify({ ...summary, checks }, null, 2));
  if (failed.length > 0) {
    console.error(`FAILED: ${failed.map((check) => check.name).join("; ")}`);
    console.error(`logs kept at ${logDirectory}`);
    process.exitCode = 1;
    return;
  }
  rmSync(logDirectory, { recursive: true, force: true });
  console.log("PASSED: all local checks");
}

async function main(): Promise<void> {
  const scenario = scenarioOf(process.argv[2]);
  const password = requiredEnv("SEED_PASSWORD");
  const logDirectory = mkdtempSync(join(tmpdir(), "employee-runner-check-"));
  const logPath = join(logDirectory, "wrangler-dev.log");
  let server = startServer(logPath, scenario !== "flag-off");
  try {
    ensureCheckEmployee(FIRST_EMPLOYEE_ID, "AI employee 1");
    ensureCheckEmployee(SECOND_EMPLOYEE_ID, "AI employee 2");
    await waitForServer(password);
    let cookie = await login(password);
    if (scenario === "flag-off") {
      const taskId = await createTask(
        cookie,
        FIRST_EMPLOYEE_ID,
        "Sort the first list",
      );
      const statusAtCreate = await taskStatus(cookie, taskId);
      await sleep(FLAG_OFF_OBSERVE_MS);
      const checks = flagOffChecks({
        statusAtCreate,
        statusAfterWait: await taskStatus(cookie, taskId),
        stepRunCount: stepRunsOf([taskId]).length,
      });
      finish(checks, logDirectory, { taskIds: [taskId] });
      return;
    }
    if (scenario === "one-task-at-a-time") {
      const firstTaskId = await createTask(
        cookie,
        FIRST_EMPLOYEE_ID,
        "Sort the first list",
      );
      const followUpTaskId = await createTask(
        cookie,
        FIRST_EMPLOYEE_ID,
        "Sort the first list again",
      );
      const statuses = [
        await waitForDelivered(cookie, firstTaskId),
        await waitForDelivered(cookie, followUpTaskId),
      ];
      const checks = oneTaskAtATimeChecks({
        taskIds: [firstTaskId, followUpTaskId],
        statuses,
        runs: stepRunsOf([firstTaskId, followUpTaskId]),
      });
      finish(checks, logDirectory, {
        taskIds: [firstTaskId, followUpTaskId],
      });
      return;
    }
    const firstEmployeeTaskId = await createTask(
      cookie,
      FIRST_EMPLOYEE_ID,
      "Sort the first list",
    );
    const taskIds = [
      firstEmployeeTaskId,
      await createTask(cookie, SECOND_EMPLOYEE_ID, "Sort the second list"),
    ];
    const followUpTaskId = await createTask(
      cookie,
      FIRST_EMPLOYEE_ID,
      "Sort the first list again",
    );
    const allTaskIds = [...taskIds, followUpTaskId];

    const runningStepsBeforeKill = await waitForRunningStepOfBothTasks(taskIds);
    const finishedRunsBeforeKill = stepRunsOf(allTaskIds).filter(
      (run) => run.endedAt !== null,
    );
    const stepCountsBeforeKill = stepCountsOf(allTaskIds);
    const unfinishedAtKill = unfinishedTaskIdsOf(allTaskIds);
    const killedAt = new Date().toISOString();
    stopServer(server);
    await sleep(2000);

    server = startServer(logPath, true);
    await waitForServer(password);
    cookie = await login(password);
    const statuses: string[] = [];
    for (const taskId of allTaskIds) {
      statuses.push(await waitForDelivered(cookie, taskId));
    }

    const checks = runChecks({
      taskIds,
      sameEmployeeTaskIds: [firstEmployeeTaskId, followUpTaskId],
      runningStepsBeforeKill,
      finishedRunsBeforeKill,
      stepCountsBeforeKill,
      unfinishedAtKill,
      killedAt,
      statuses,
    });
    finish(checks, logDirectory, { taskIds });
  } finally {
    stopServer(server);
  }
}

await main();
