import { describe, expect, it } from "vitest";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import { handleRunnerRoute } from "@/adapter/endpoint/rest/routes/runnerRoutes";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "@/domain/usecase/taskRunnerTestDoubles";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
  WORKSPACE_SNAPSHOT_COMMAND,
} from "./employeeRunnerLoop";
import { HttpRunnerGateway } from "./httpRunnerGateway";
import type { TaskPipeline } from "./taskPipelines";

const token = "contract-token";
let snapshots = 0;
const tenantId = "tenant-a";
const employeeId = "employee-1";

function routedFetch(
  repository: InMemoryTaskRunnerRepository,
  clock: TestTaskRunnerClock,
) {
  let sequence = 0;
  return (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const request = new Request(String(input), init);
    return handleRunnerRoute(request, {
      repository,
      token,
      now: clock.now,
      newId: () => {
        sequence += 1;
        return `route-${sequence}`;
      },
    }).then((response) => {
      if (response === null) {
        throw new Error("route not found");
      }
      return response;
    });
  };
}

describe("HttpRunnerGateway against the runner route", () => {
  it("gets the selected AI model through the runner gateway", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, { tenantId, employeeId, taskIds: [] });
    (
      repository as unknown as {
        findEmployeeSelectedAiModel: (
          tenantId: string,
          employeeId: string,
        ) => Promise<string | null>;
      }
    ).findEmployeeSelectedAiModel = async () => "claude-sonnet-5.6";
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token,
      fetch: routedFetch(repository, clock),
    });

    await expect(
      (
        gateway as unknown as {
          findEmployeeSelectedAiModel: (
            tenantId: string,
            employeeId: string,
          ) => Promise<string | null>;
        }
      ).findEmployeeSelectedAiModel(tenantId, employeeId),
    ).resolves.toBe("claude-sonnet-5.6");
  });

  it("persists a task type through the runner gateway", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, {
      tenantId,
      employeeId,
      taskIds: ["task-1"],
    });
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token,
      fetch: routedFetch(repository, clock),
    });

    await gateway.setTaskType({
      tenantId,
      taskId: "task-1",
      taskTypeId: "accounting-receipt-invoice-entry",
    });

    expect(repository.tasks.get("task-1")?.taskTypeId).toBe(
      "accounting-receipt-invoice-entry",
    );
  });

  it("delivers a task end to end through the same contract the Worker serves", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, {
      tenantId,
      employeeId,
      taskIds: ["task-1"],
    });
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token,
      fetch: routedFetch(repository, clock),
    });
    const scripted = new ScriptedEmployeeAiModel((request) => {
      if (request.purpose === "plan") {
        return JSON.stringify({
          ambiguous: false,
          decisionNeeded: null,
          estimatedMinutes: 20,
          steps: [{ kind: "work", instruction: "fix it" }],
        });
      }
      if (request.purpose === "review") {
        return JSON.stringify({ passed: true, findings: [] });
      }
      return "changed the file";
    }, 1);
    const pipelines: TaskPipeline[] = [
      {
        kind: "engineer",
        taskTypeId: "task-type-engineer",
        checkCommand: ["npm", "test"],
      },
    ];
    const dependencies: EmployeeRunnerDependencies = {
      gateway,
      models: {
        "gpt-6-luna": scripted,
        "gpt-6.1-terra": scripted,
        "claude-sonnet-5.6": scripted,
        scripted,
      },
      workspaces: {
        create: async () => ({
          directory: "/work/route",
          run: async (argv: readonly string[]) => {
            if (
              JSON.stringify(argv) ===
              JSON.stringify(WORKSPACE_SNAPSHOT_COMMAND)
            ) {
              snapshots += 1;
              return { exitCode: 0, output: `snapshot-${snapshots}` };
            }
            return { exitCode: 0, output: "" };
          },
          remove: async () => undefined,
          readBaselineSnapshot: async () => null,
          saveBaselineSnapshot: async () => undefined,
        }),
      },
      pipelines,
      now: clock.now,
      log: () => undefined,
    };
    const outcome = await runEmployeeLoop(dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(repository.tasks.get("task-1")?.status).toBe("delivered");
    expect(repository.aiUsages.length).toBe(3);
  });

  it("refuses a call without the token, so the runner cannot reach the route silently", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, {
      tenantId,
      employeeId,
      taskIds: ["task-1"],
    });
    const gateway = new HttpRunnerGateway({
      baseUrl: "https://worker.test",
      token: "wrong-token",
      fetch: routedFetch(repository, clock),
    });
    await expect(gateway.claimNextTask(tenantId, employeeId)).rejects.toThrow(
      /401/,
    );
  });
});
