import type { OccupationDefinition } from "./occupationDefinition.ts";

export const OFFICE_REVIEWER = "source-check";

export type OfficeTaskPipelineDefinition = {
  kind: "office";
  taskTypeId: string;
  instruction: string;
  reviewInstruction: string;
  humanChecks: readonly string[];
};

export function officeTaskPipelinesOf(
  catalog: readonly OccupationDefinition[],
): OfficeTaskPipelineDefinition[] {
  return catalog.flatMap((occupation) =>
    occupation.taskTypes.map((taskType) => ({
      kind: "office" as const,
      taskTypeId: taskType.id,
      instruction: taskType.instruction,
      reviewInstruction: taskType.reviewInstruction,
      humanChecks: occupation.humanChecks,
    })),
  );
}
