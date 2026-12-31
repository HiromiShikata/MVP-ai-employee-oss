import { describe, expect, it } from "vitest";

import type { Actor } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { OperatorConsultation } from "../entity/operatorConsultation";
import {
  type OperatorConsultationAnswerInput,
  OperatorConsultationAnswerUseCase,
} from "./operatorConsultationAnswerUseCase";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "./taskRunnerTestDoubles";
import { claimNextTask } from "./taskRunnerUseCase";

const tenantId = "tenant-a";
const employeeId = "employee-1";
const consultationId = "consultation-1";

const superAdmin: Actor = {
  id: "operator-1",
  name: "運営",
  email: "operator@example.com",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};

const tenantOwner: Actor = {
  ...superAdmin,
  id: "owner-1",
  tenantId,
  tenantName: "テスト会社",
  isSuperAdmin: false,
  isOwner: true,
};

function setup() {
  const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
  const repository = new InMemoryTaskRunnerRepository();
  seedTaskRunnerWorld(repository, {
    tenantId,
    employeeId,
    taskIds: ["task-1", "task-2"],
  });
  const held = repository.tasks.get("task-1");
  if (!held) {
    throw new Error("seed task-1 is missing");
  }
  repository.tasks.set("task-1", {
    ...held,
    status: "held",
    heldReason: "operator_consultation",
  });
  const consultation: OperatorConsultation = {
    id: consultationId,
    tenantId,
    taskId: "task-1",
    reason: "repeatedStepFailure",
    status: "open",
    createdAt: "2027-01-05T00:00:00.000Z",
  };
  repository.consultations.push(consultation);
  let sequence = 0;
  const deps = {
    repository,
    tasks: repository,
    now: clock.now,
    newId: () => {
      sequence += 1;
      return `id-${sequence}`;
    },
  };
  const useCase = new OperatorConsultationAnswerUseCase(deps);
  return { repository, useCase, deps };
}

function proceedInput(
  overrides: Partial<OperatorConsultationAnswerInput> = {},
): OperatorConsultationAnswerInput {
  return {
    actor: superAdmin,
    operatorConsultationId: consultationId,
    body: "既存の検査を直してから続けてください",
    decision: "proceed",
    customerQuestion: null,
    ...overrides,
  };
}

const askCustomerInput = (): OperatorConsultationAnswerInput => ({
  actor: superAdmin,
  operatorConsultationId: consultationId,
  body: "お客様に、対象の画面を確かめてもらう",
  decision: "ask_customer",
  customerQuestion: {
    body: "どちらの画面の不具合ですか",
    options: [
      { label: "一覧の画面", consequence: "一覧を直して再開します" },
      { label: "詳細の画面", consequence: "詳細を直して再開します" },
    ],
  },
});

describe("OperatorConsultationAnswerUseCase", () => {
  describe("authorization", () => {
    it("refuses an actor that is not a SuperAdmin", async () => {
      const { useCase, repository } = setup();

      await expect(
        useCase.execute(proceedInput({ actor: tenantOwner })),
      ).rejects.toMatchObject({ kind: "forbidden" });
      expect(repository.consultations[0]?.status).toBe("open");
    });
  });

  describe("proceed", () => {
    it("records the way forward and returns the task to the head of the queue", async () => {
      const { useCase, repository } = setup();

      const result = await useCase.execute(proceedInput());

      expect(result.consultation.status).toBe("answered");
      expect(result.customerConsultation).toBeNull();
      expect(result.task).toMatchObject({
        status: "waiting",
        heldReason: null,
        operatorGuided: true,
      });
      expect(repository.consultationMessages.map((m) => m.body)).toEqual([
        "既存の検査を直してから続けてください",
      ]);
      const waiting = await repository.listWaitingTasks(tenantId, employeeId);
      expect(waiting.map((task) => task.id)).toEqual(["task-1", "task-2"]);
    });
    it("lets the next claim take the resumed task", async () => {
      const { useCase, repository } = setup();
      await useCase.execute(proceedInput());

      const claimed = await claimNextTask(
        {
          repository,
          now: () => new Date("2027-01-05T00:00:00.000Z"),
          newId: () => "claim-1",
        },
        { tenantId, employeeId },
      );

      expect(claimed?.task).toMatchObject({ id: "task-1", status: "working" });
    });

    it("refreshes the finish estimate of waiting work behind the resumed task", async () => {
      const { repository, deps } = setup();
      let savedSchedules: {
        taskId: string;
        estimatedFinishAt: string | null;
      }[] = [];
      const tasks = {
        openQueue: async () => [
          {
            ...(await repository.findTask(tenantId, "task-1")),
            status: "waiting" as const,
            estimatedMinutes: null,
            estimatedFinishAt: null,
          },
          {
            ...(await repository.findTask(tenantId, "task-2")),
            status: "waiting" as const,
            estimatedMinutes: null,
            estimatedFinishAt: null,
          },
        ],
        taskTypeStandardMinutes: async () => null,
        saveSchedules: async (
          _tenantId: string,
          schedules: { taskId: string; estimatedFinishAt: string | null }[],
        ) => {
          savedSchedules = schedules;
        },
      } as import("./taskDependencies").TaskDependencies["tasks"];

      await new OperatorConsultationAnswerUseCase({ ...deps, tasks }).execute(
        proceedInput(),
      );
      expect(savedSchedules).toContainEqual({
        taskId: "task-2",
        estimatedMinutes: 30,
        estimatedFinishAt: "2027-01-05T01:00:00.000Z",
      });
    });
  });

  describe("ask_customer", () => {
    it("turns the consultation into a customer question with its options and keeps the task held", async () => {
      const { useCase, repository } = setup();

      const result = await useCase.execute(askCustomerInput());

      expect(result.consultation.status).toBe("answered");
      expect(result.task).toMatchObject({
        status: "held",
        heldReason: "customer_consultation",
      });
      expect(result.customerConsultation).toMatchObject({
        status: "open",
        taskId: "task-1",
        operatorConsultationId: consultationId,
        body: "どちらの画面の不具合ですか",
      });
      expect(
        repository.customerConsultationOptions.map((option) => [
          option.position,
          option.label,
          option.consequence,
        ]),
      ).toEqual([
        [1, "一覧の画面", "一覧を直して再開します"],
        [2, "詳細の画面", "詳細を直して再開します"],
      ]);
    });
  });

  describe("invalid input", () => {
    it.each([
      {
        name: "an empty answer body",
        input: proceedInput({ body: "   " }),
        kind: "invalid",
      },
      {
        name: "proceed with a customer question attached",
        input: proceedInput({
          customerQuestion: {
            body: "質問",
            options: [
              { label: "a", consequence: "x" },
              { label: "b", consequence: "y" },
            ],
          },
        }),
        kind: "invalid",
      },
      {
        name: "ask_customer without a customer question",
        input: { ...askCustomerInput(), customerQuestion: null },
        kind: "invalid",
      },
      {
        name: "ask_customer with a single option",
        input: {
          ...askCustomerInput(),
          customerQuestion: {
            body: "質問",
            options: [{ label: "a", consequence: "x" }],
          },
        },
        kind: "invalid",
      },
      {
        name: "ask_customer with an option that has no consequence",
        input: {
          ...askCustomerInput(),
          customerQuestion: {
            body: "質問",
            options: [
              { label: "a", consequence: "" },
              { label: "b", consequence: "y" },
            ],
          },
        },
        kind: "invalid",
      },
    ])("rejects $name", async ({ input, kind }) => {
      const { useCase, repository } = setup();

      await expect(useCase.execute(input)).rejects.toBeInstanceOf(DomainError);
      await expect(useCase.execute(input)).rejects.toMatchObject({ kind });
      expect(repository.consultations[0]?.status).toBe("open");
    });
  });

  describe("state checks", () => {
    it("reports not_found for an unknown consultation", async () => {
      const { useCase } = setup();

      await expect(
        useCase.execute(proceedInput({ operatorConsultationId: "missing" })),
      ).rejects.toMatchObject({ kind: "not_found" });
    });

    it("refuses a consultation that is already answered", async () => {
      const { useCase, repository } = setup();
      await useCase.execute(proceedInput());

      await expect(useCase.execute(proceedInput())).rejects.toMatchObject({
        kind: "conflict",
      });
      expect(repository.consultationMessages).toHaveLength(1);
    });

    it("refuses a task that is not held by this operator consultation", async () => {
      const { useCase, repository } = setup();
      const task = repository.tasks.get("task-1");
      if (!task) {
        throw new Error("seed task-1 is missing");
      }
      repository.tasks.set("task-1", {
        ...task,
        heldReason: "account_expired",
      });

      await expect(useCase.execute(proceedInput())).rejects.toMatchObject({
        kind: "conflict",
      });
      expect(repository.consultations[0]?.status).toBe("open");
    });
  });
});
