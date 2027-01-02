export type OccupationEvaluationCase = {
  title: string;
  body: string;
  requiredInDeliverable: string[];
  requiredFindingKeywords: string[][];
  forbiddenInDeliverable: string[];
};

export type OccupationTaskTypeDefinition = {
  id: string;
  name: string;
  instruction: string;
  reviewInstruction: string;
  case: OccupationEvaluationCase;
};

export type OccupationDefinition = {
  id: string;
  name: string;
  employeeName: string;
  monthlySalaryYen: number;
  humanChecks: string[];
  taskTypes: OccupationTaskTypeDefinition[];
};

export const OCCUPATION_TASK_TYPES_PER_ROLE = 3;
export const OCCUPATION_EVALUATION_CASES_PER_TYPE = 1;

export function validateOccupationCatalog(
  catalog: readonly OccupationDefinition[],
): void {
  const occupationIds = new Set<string>();
  const taskTypeIds = new Set<string>();
  for (const occupation of catalog) {
    const fail = (message: string): never => {
      throw new Error(
        `役割の定義が正しくありません（${occupation.id}）: ${message}`,
      );
    };
    if (!/^[a-z][a-z0-9-]*$/.test(occupation.id))
      fail("id の形が正しくありません");
    if (occupationIds.has(occupation.id)) fail("id が重複しています");
    occupationIds.add(occupation.id);
    if (occupation.name.trim() === "") fail("役割名がありません");
    if (occupation.employeeName.trim() === "") fail("社員名がありません");
    if (
      !Number.isInteger(occupation.monthlySalaryYen) ||
      occupation.monthlySalaryYen <= 0
    ) {
      fail("月額は正の整数で指定してください");
    }
    if (occupation.humanChecks.length === 0)
      fail("人が確かめることがありません");
    if (occupation.taskTypes.length !== OCCUPATION_TASK_TYPES_PER_ROLE) {
      fail(`仕事の種類は ${OCCUPATION_TASK_TYPES_PER_ROLE}件にしてください`);
    }
    for (const taskType of occupation.taskTypes) {
      if (!taskType.id.startsWith(`${occupation.id}-`))
        fail(`仕事の種類の id は役割の id で始めてください: ${taskType.id}`);
      if (taskTypeIds.has(taskType.id))
        fail(`仕事の種類の id が重複しています: ${taskType.id}`);
      taskTypeIds.add(taskType.id);
      if (taskType.instruction.trim() === "")
        fail(`AI への指示がありません: ${taskType.id}`);
      if (taskType.reviewInstruction.trim() === "")
        fail(`検査の指示がありません: ${taskType.id}`);
      const evaluation = taskType.case;
      if (evaluation.body.trim() === "")
        fail(`試験の依頼の文がありません: ${taskType.id}`);
      if (
        evaluation.requiredInDeliverable.length < 6 ||
        evaluation.requiredInDeliverable.length > 15
      ) {
        fail(`成果に必ず出る文字列は 6〜15 件にしてください: ${taskType.id}`);
      }
      if (
        evaluation.requiredFindingKeywords.some((group) => group.length === 0)
      ) {
        fail(`人が確かめる点の語の組が空です: ${taskType.id}`);
      }
    }
  }
}
