import type {
  EmployeeAiModelName,
  OperatorSelectableAiModelName,
} from "./employeeAiModel";
import type { OperatorConsultationReason } from "./operatorConsultation";

export type OperatorConsultationFacts = {
  stepRunFailures: number;
  checkFailures: number;
  ambiguousRequest: boolean;
  decisionNeeded: "money" | "contract" | "personalData" | null;
  elapsedMinutes: number;
  estimatedMinutes: number;
};

export const REPEATED_STEP_FAILURE_LIMIT = 3;
export const REPEATED_CHECK_FAILURE_LIMIT = 6;
export const OVER_ESTIMATE_RATIO_LIMIT = 3;

export function operatorConsultationReasonOf(
  facts: OperatorConsultationFacts,
): OperatorConsultationReason | null {
  if (facts.stepRunFailures >= REPEATED_STEP_FAILURE_LIMIT) {
    return "repeatedStepFailure";
  }
  if (facts.checkFailures >= REPEATED_CHECK_FAILURE_LIMIT) {
    return "repeatedCheckFailure";
  }
  if (facts.ambiguousRequest) {
    return "ambiguousRequest";
  }
  if (facts.decisionNeeded !== null) {
    return "decisionNeeded";
  }
  if (
    facts.elapsedMinutes >
    facts.estimatedMinutes * OVER_ESTIMATE_RATIO_LIMIT
  ) {
    return "overEstimate";
  }
  return null;
}

export function nextStepToRun<T extends { status?: "waiting" | "done" }>(
  steps: readonly T[],
): T | null {
  return steps.find((step) => step.status !== "done") ?? null;
}

export type EmployeeAiModelChoiceFacts = {
  checkFailures: number;
  operatorGuided: boolean;
  capReached: boolean;
  operatorSelected: OperatorSelectableAiModelName | null;
};

export const CHECK_FAILURES_FOR_ESCALATION = 3;

export function chooseEmployeeAiModel(
  facts: EmployeeAiModelChoiceFacts,
): EmployeeAiModelName {
  if (facts.capReached) {
    return "gpt-6-luna";
  }
  if (facts.operatorSelected !== null) {
    return facts.operatorSelected;
  }
  if (facts.operatorGuided) {
    return "claude-sonnet-5.6";
  }
  if (facts.checkFailures >= CHECK_FAILURES_FOR_ESCALATION) {
    return "gpt-6.1-terra";
  }
  return "gpt-6-luna";
}
