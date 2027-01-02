import {
  OFFICE_REVIEWER,
  type OfficeTaskPipelineDefinition,
} from "../occupationCatalog/officeTaskPipeline";

export type MutationCheck = {
  file: string;
  find: string;
  replace: string;
};

export type EngineerTaskPipeline = {
  kind: "engineer";
  taskTypeId: string;
  checkCommand: readonly string[];
  mutation?: MutationCheck;
};

export type SupportSource = { id: string; text: string };

export type SupportTaskPipeline = {
  kind: "support";
  taskTypeId: string;
  sources: readonly SupportSource[];
};

export type TaskPipeline =
  EngineerTaskPipeline | SupportTaskPipeline | OfficeTaskPipelineDefinition;

export function requiredReviewersOf(pipeline: TaskPipeline): string[] {
  if (pipeline.kind === "support") {
    return ["citation-check"];
  }
  if (pipeline.kind === "office") {
    return [OFFICE_REVIEWER];
  }
  return pipeline.mutation
    ? ["change-check", "check-command", "mutation-check", "ai-review"]
    : ["change-check", "check-command", "ai-review"];
}
