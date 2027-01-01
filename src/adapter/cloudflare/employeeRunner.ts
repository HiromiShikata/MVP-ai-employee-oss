import { DurableObject } from "cloudflare:workers";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
} from "../../runner/employeeRunnerLoop";
import { InProcessRunnerGateway } from "../../runner/inProcessRunnerGateway";
import { reportUnhandledError } from "../error-report/reportUnhandledError";
import {
  ContainerTaskWorkspaceFactory,
  type TaskBaselineStore,
} from "../workspace/containerTaskWorkspace";
import {
  employeeAiModelsOf,
  type RunnerBindings,
  taskPipelinesOf,
  taskRunnerDependenciesOf,
} from "./runnerRuntime";

const IDENTITY_KEY = "employee";
const BASELINE_KEY_PREFIX = "baseline:";
const RETRY_DELAY_MS = 60_000;
const WATCHDOG_MS_DEFAULT = 120_000;
const WAKE_REQUESTED_KEY = "wakeRequested";
const SCRIPTED_WORK_DELAY_MS_DEFAULT = 0;
const SCRIPTED_OUTPUT_PATH = "scripted-output.txt";
// Runs inside the task container: records whether the container can reach an
// outside address and whether an AI key is visible to it. The local check
// requires "blocked" and "no-keys" before a task is delivered.
const SCRIPTED_PROBE_SCRIPT = [
  "node -e \"fetch('https://example.com/').then(() => process.exit(0), () => process.exit(1))\" && echo reachable > network-probe.txt || echo blocked > network-probe.txt",
  'if [ -z "$OPENAI_API_KEY$ANTHROPIC_API_KEY" ]; then echo no-keys > keys-probe.txt; else echo keys-visible > keys-probe.txt; fi',
].join("; ");
const SCRIPTED_PLAN_REPLY = JSON.stringify({
  ambiguous: false,
  decisionNeeded: null,
  estimatedMinutes: 30,
  steps: [{ kind: "work", instruction: "write the scripted output file" }],
});
const SCRIPTED_REVIEW_REPLY = JSON.stringify({ passed: true, findings: [] });

type EmployeeIdentity = { tenantId: string; employeeId: string };

function scriptedWorkDelayMsOf(env: RunnerBindings): number {
  const value = Number(
    env.SCRIPTED_WORK_DELAY_MS ?? SCRIPTED_WORK_DELAY_MS_DEFAULT,
  );
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function watchdogMsOf(env: RunnerBindings): number {
  const value = Number(env.RUNNER_WATCHDOG_MS ?? WATCHDOG_MS_DEFAULT);
  return Number.isFinite(value) && value > 0 ? value : WATCHDOG_MS_DEFAULT;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

class ClaimTrackingGateway extends InProcessRunnerGateway {
  public claimedTaskId: string | null = null;

  public override async claimNextTask(tenantId: string, employeeId: string) {
    const claimed = await super.claimNextTask(tenantId, employeeId);
    if (claimed !== null) {
      this.claimedTaskId = claimed.task.id;
    }
    return claimed;
  }
}

export class EmployeeRunner extends DurableObject<RunnerBindings> {
  public async wake(tenantId: string, employeeId: string): Promise<void> {
    await this.ctx.storage.put<EmployeeIdentity>(IDENTITY_KEY, {
      tenantId,
      employeeId,
    });
    await this.ctx.storage.put(WAKE_REQUESTED_KEY, true);
    await this.ctx.storage.setAlarm(Date.now());
  }

  public async alarm(): Promise<void> {
    const identity = await this.ctx.storage.get<EmployeeIdentity>(IDENTITY_KEY);
    if (identity === undefined) {
      return;
    }
    await this.ctx.storage.delete(WAKE_REQUESTED_KEY);
    await this.ctx.storage.setAlarm(Date.now() + watchdogMsOf(this.env));
    try {
      await runEmployeeLoop(this.dependenciesOf(identity), identity);
    } catch (error) {
      await reportUnhandledError(
        this.env,
        `AI社員の仕事 ${identity.employeeId}`,
        error,
      );
      await this.ctx.storage.setAlarm(Date.now() + RETRY_DELAY_MS);
      return;
    }
    await this.ctx.storage.deleteAlarm();
    if ((await this.ctx.storage.get<boolean>(WAKE_REQUESTED_KEY)) === true) {
      await this.ctx.storage.setAlarm(Date.now());
    }
  }

  private dependenciesOf(
    identity: EmployeeIdentity,
  ): EmployeeRunnerDependencies {
    const gateway = new ClaimTrackingGateway(
      taskRunnerDependenciesOf(this.env),
    );
    const scripted = new ScriptedEmployeeAiModel(async (request) => {
      if (request.purpose === "plan") return SCRIPTED_PLAN_REPLY;
      if (request.purpose === "review") return SCRIPTED_REVIEW_REPLY;
      const taskId = gateway.claimedTaskId;
      if (taskId === null) {
        throw new Error("作業中の仕事がありません");
      }
      await sleep(scriptedWorkDelayMsOf(this.env));
      const workspace = this.env.TASK_CONTAINER.getByName(taskId);
      await workspace.writeFile(SCRIPTED_OUTPUT_PATH, `written for ${taskId}`);
      await workspace.exec(["sh", "-c", SCRIPTED_PROBE_SCRIPT]);
      return `wrote ${SCRIPTED_OUTPUT_PATH}`;
    }, 0);
    return {
      gateway,
      models: employeeAiModelsOf(this.env, scripted),
      workspaces: new ContainerTaskWorkspaceFactory({
        sandboxOf: (taskId) => this.env.TASK_CONTAINER.getByName(taskId),
        baselines: this.baselinesOf(),
      }),
      pipelines: taskPipelinesOf(this.env),
      now: () => new Date(),
      log: (line) => console.log(`${identity.employeeId}: ${line}`),
    };
  }

  private baselinesOf(): TaskBaselineStore {
    return {
      read: async (taskId) =>
        (await this.ctx.storage.get<string>(BASELINE_KEY_PREFIX + taskId)) ??
        null,
      write: async (taskId, snapshot) => {
        await this.ctx.storage.put(BASELINE_KEY_PREFIX + taskId, snapshot);
      },
      delete: async (taskId) => {
        await this.ctx.storage.delete(BASELINE_KEY_PREFIX + taskId);
      },
    };
  }
}
