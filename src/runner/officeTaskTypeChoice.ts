import type { EmployeeAiJsonSchema } from "@/domain/usecase/adapter-interface/employeeAiModel";
import type { OccupationDefinition } from "@/occupationCatalog/occupationDefinition";

export function officeTaskTypeChoiceSchemaOf(
  occupation: OccupationDefinition,
): EmployeeAiJsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: ["taskTypeId"],
    properties: {
      taskTypeId: {
        anyOf: [
          { type: "string", enum: occupation.taskTypes.map((type) => type.id) },
          { type: "null" },
        ],
      },
    },
  };
}

export function officeTaskTypeChoicePromptOf(
  occupation: OccupationDefinition,
  task: { title: string; body: string },
): string {
  return [
    "次の依頼が、下の仕事の種類のどれに当たるかを選んでください。JSON だけで答えてください。",
    'どれにも当たらない場合は taskTypeId を null にしてください。答えは {"taskTypeId": "<id>"} の形です。',
    `title: ${task.title}`,
    `body: ${task.body}`,
    "仕事の種類:",
    ...occupation.taskTypes.map(
      (type) => `- id: ${type.id}, name: ${type.name}`,
    ),
  ].join("\n");
}

export function parseOfficeTaskTypeChoice(
  text: string,
  occupation: OccupationDefinition,
): string | null {
  const parsed: unknown = JSON.parse(text);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("taskTypeId" in parsed)
  )
    throw new Error("taskTypeId がありません");
  const taskTypeId = parsed.taskTypeId;
  if (taskTypeId === null) return null;
  if (
    typeof taskTypeId === "string" &&
    occupation.taskTypes.some((type) => type.id === taskTypeId)
  )
    return taskTypeId;
  throw new Error(
    `taskTypeId が仕事の種類に当たりません: ${String(taskTypeId)}`,
  );
}
