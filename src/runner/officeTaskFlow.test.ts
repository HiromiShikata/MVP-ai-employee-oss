import { describe, expect, it } from "vitest";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "@/domain/usecase/taskRunnerTestDoubles";
import {
  OFFICE_REVIEWER,
  officeTaskPipelinesOf,
} from "@/occupationCatalog/officeTaskPipeline";
import { OCCUPATION_CATALOG } from "@/occupationCatalog/roles/index";
import { InProcessRunnerGateway } from "./inProcessRunnerGateway";
import { workOnOfficeTask } from "./officeTaskFlow";

const TENANT = "tenant-office";
const EMPLOYEE = "employee-office";
const TASK = "task-office";

describe("workOnOfficeTask", () => {
  it("delivers the AI deliverable after the source check passes", async () => {
    const repository = new InMemoryTaskRunnerRepository();
    seedTaskRunnerWorld(repository, {
      tenantId: TENANT,
      employeeId: EMPLOYEE,
      taskIds: [TASK],
    });
    const seeded = repository.tasks.get(TASK);
    if (!seeded) throw new Error("task fixture missing");
    const task = { ...seeded, status: "working" as const };
    repository.tasks.set(TASK, task);
    const clock = new TestTaskRunnerClock(new Date("2026-06-01T00:00:00.000Z"));
    let sequence = 0;
    const gateway = new InProcessRunnerGateway({
      repository,
      tasks: repository,
      now: clock.now,
      newId: () => {
        sequence += 1;
        return `id-${sequence}`;
      },
      tenantBenefits: repository,
      operatorNoticeMailer: { sendOperatorNotice: async () => undefined },
      operatorEmail: null,
    });
    const pipeline = officeTaskPipelinesOf(OCCUPATION_CATALOG)[0];
    if (!pipeline) throw new Error("pipeline missing");
    const purposes: string[] = [];
    const prompts: string[] = [];
    let reviewCount = 0;
    const result = await workOnOfficeTask({
      gateway,
      tenantId: TENANT,
      task,
      pipeline,
      ask: async ({ purpose, prompt }) => {
        purposes.push(purpose);
        prompts.push(prompt);
        if (purpose === "review") {
          reviewCount += 1;
          return reviewCount < 3
            ? JSON.stringify({
                passed: false,
                problems: [`指摘 ${reviewCount}`],
              })
            : JSON.stringify({ passed: true, problems: [] });
        }
        return JSON.stringify({
          deliverable: "| 項目 | 値 |",
          findings: [],
        });
      },
    });
    expect(result).toBe("delivered");
    expect(purposes).toEqual([
      "work",
      "review",
      "work",
      "review",
      "work",
      "review",
    ]);
    expect(prompts[2]).toContain("指摘 1");
    expect(prompts[1]).not.toContain(
      "前の検査の指摘に従って直した点を、逆の理由で不合格にしないでください。",
    );
    expect(prompts[4]).toContain("指摘 1");
    expect(prompts[4]).toContain("指摘 2");
    expect(prompts[5]).toContain("指摘 1");
    expect(prompts[5]).toContain("指摘 2");
    expect(prompts[5]).toContain("逆の理由で不合格にしない");
    expect(pipeline.kind).toBe("office");
    expect(OFFICE_REVIEWER).toBe("source-check");
    expect(repository.results.size).toBe(1);
  });
});
