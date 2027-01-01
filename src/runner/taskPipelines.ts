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

export type TaskPipeline = EngineerTaskPipeline | SupportTaskPipeline;

export function requiredReviewersOf(pipeline: TaskPipeline): string[] {
  if (pipeline.kind === "support") {
    return ["citation-check"];
  }
  return pipeline.mutation
    ? ["change-check", "check-command", "mutation-check", "ai-review"]
    : ["change-check", "check-command", "ai-review"];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function mutationCheckOf(value: unknown, index: number): MutationCheck {
  if (
    !isRecord(value) ||
    typeof value.file !== "string" ||
    typeof value.find !== "string" ||
    typeof value.replace !== "string"
  ) {
    throw new Error(`仕事の進め方 ${index} の mutation が不正です`);
  }
  return { file: value.file, find: value.find, replace: value.replace };
}

function taskPipelineOf(value: unknown, index: number): TaskPipeline {
  if (!isRecord(value) || typeof value.taskTypeId !== "string") {
    throw new Error(`仕事の進め方 ${index} に taskTypeId がありません`);
  }
  const taskTypeId = value.taskTypeId;
  if (value.kind === "engineer") {
    if (!isStringArray(value.checkCommand) || value.checkCommand.length === 0) {
      throw new Error(`仕事の進め方 ${index} の checkCommand が不正です`);
    }
    const pipeline: EngineerTaskPipeline = {
      kind: "engineer",
      taskTypeId,
      checkCommand: value.checkCommand,
    };
    if (value.mutation !== undefined) {
      pipeline.mutation = mutationCheckOf(value.mutation, index);
    }
    return pipeline;
  }
  if (value.kind === "support" && Array.isArray(value.sources)) {
    const sources = value.sources.map((source: unknown) => {
      if (
        !isRecord(source) ||
        typeof source.id !== "string" ||
        typeof source.text !== "string"
      ) {
        throw new Error(`仕事の進め方 ${index} の sources が不正です`);
      }
      return { id: source.id, text: source.text };
    });
    return { kind: "support", taskTypeId, sources };
  }
  throw new Error(`仕事の進め方 ${index} の kind が不正です`);
}

export function taskPipelinesOfJson(text: string): TaskPipeline[] {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value)) {
    throw new Error("仕事の進め方は配列で指定してください");
  }
  return value.map((item: unknown, index) => taskPipelineOf(item, index));
}
