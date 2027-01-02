import { describe, expect, it } from "vitest";
import { officeResultDocumentOf } from "../runner/officeReplies.ts";
import {
  officeCaseVerdictOf,
  officeEvaluationTaskTypeIds,
  officePipelineOf,
  officeTaskTypeOf,
} from "./officeEvaluation.ts";

describe("office evaluation cases", () => {
  it("has one evaluation case for every role task type", () => {
    expect(officeEvaluationTaskTypeIds()).toHaveLength(30);
  });

  it("passes a reply that carries every requirement of its own case", () => {
    for (const taskTypeId of officeEvaluationTaskTypeIds()) {
      const evaluationCase = officeTaskTypeOf(taskTypeId).case;
      const reply = officeResultDocumentOf({
        deliverable: evaluationCase.requiredInDeliverable.join("\n"),
        findings: evaluationCase.requiredFindingKeywords.map((group) => ({
          subject: group.join(" "),
          reason: group.join(" "),
        })),
      });
      expect(officeCaseVerdictOf(evaluationCase, reply)).toEqual({
        passed: true,
        problems: [],
      });
    }
  });

  it("fails a reply that states a forbidden item", () => {
    const evaluationCase = officeTaskTypeOf(
      officeEvaluationTaskTypeIds()[0] ?? "",
    ).case;
    const forbidden = evaluationCase.forbiddenInDeliverable[0] ?? "";
    const reply = officeResultDocumentOf({
      deliverable: `${evaluationCase.requiredInDeliverable.join("\n")}\n${forbidden}`,
      findings: [],
    });
    const verdict = officeCaseVerdictOf(evaluationCase, reply);
    expect(verdict.passed).toBe(false);
  });

  it("fails an unparsable reply", () => {
    const evaluationCase = officeTaskTypeOf(
      officeEvaluationTaskTypeIds()[0] ?? "",
    ).case;
    expect(officeCaseVerdictOf(evaluationCase, "not json").passed).toBe(false);
  });

  it("derives the office pipeline with the matching task type id", () => {
    const id = officeEvaluationTaskTypeIds()[0] ?? "";
    expect(officePipelineOf(id).taskTypeId).toBe(id);
  });
});
