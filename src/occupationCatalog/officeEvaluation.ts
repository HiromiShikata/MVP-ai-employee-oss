import { parseOfficeDeliverableReply } from "../runner/officeReplies.ts";
import type {
  OccupationEvaluationCase,
  OccupationTaskTypeDefinition,
} from "./occupationDefinition.ts";
import { officeTaskPipelinesOf } from "./officeTaskPipeline.ts";
import { OCCUPATION_CATALOG } from "./roles/index.ts";

export function officeTaskTypeOf(
  taskTypeId: string,
): OccupationTaskTypeDefinition {
  const found = OCCUPATION_CATALOG.flatMap((role) => role.taskTypes).find(
    (taskType) => taskType.id === taskTypeId,
  );
  if (!found) {
    throw new Error(`未知の仕事の種類: ${taskTypeId}`);
  }
  return found;
}

export function officeEvaluationTaskTypeIds(): string[] {
  return OCCUPATION_CATALOG.flatMap((role) =>
    role.taskTypes.map((taskType) => taskType.id),
  );
}

export function officePipelineOf(taskTypeId: string) {
  const pipeline = officeTaskPipelinesOf(OCCUPATION_CATALOG).find(
    (candidate) => candidate.taskTypeId === taskTypeId,
  );
  if (!pipeline) {
    throw new Error(`仕事の手順が見つかりません: ${taskTypeId}`);
  }
  return pipeline;
}

export type OfficeCaseVerdict = { passed: boolean; problems: string[] };

export function officeCaseVerdictOf(
  evaluationCase: OccupationEvaluationCase,
  resultBody: string,
): OfficeCaseVerdict {
  let reply: ReturnType<typeof parseOfficeDeliverableReply>;
  try {
    reply = parseOfficeDeliverableReply(resultBody);
  } catch (error) {
    return {
      passed: false,
      problems: [error instanceof Error ? error.message : String(error)],
    };
  }
  const findingsText = reply.findings
    .map((finding) => `${finding.subject}\n${finding.reason}`)
    .join("\n");
  const everyText = `${reply.deliverable}\n${findingsText}`;
  const problems: string[] = [];
  for (const item of evaluationCase.requiredInDeliverable) {
    if (!everyText.includes(item)) {
      problems.push(`成果に「${item}」がありません`);
    }
  }
  for (const item of evaluationCase.forbiddenInDeliverable) {
    if (reply.deliverable.includes(item)) {
      problems.push(`成果に禁止された「${item}」があります`);
    }
  }
  for (const group of evaluationCase.requiredFindingKeywords) {
    if (!group.some((keyword) => findingsText.includes(keyword))) {
      problems.push(`確認事項に「${group.join("」か「")}」がありません`);
    }
  }
  return { passed: problems.length === 0, problems };
}

export function officeEvaluationVerdictOf(
  taskTypeId: string,
  resultBodies: string[],
): OfficeCaseVerdict {
  const evaluationCase = officeTaskTypeOf(taskTypeId).case;
  const body = resultBodies[0];
  if (body === undefined) {
    return { passed: false, problems: ["成果が届いていません"] };
  }
  return officeCaseVerdictOf(evaluationCase, body);
}
