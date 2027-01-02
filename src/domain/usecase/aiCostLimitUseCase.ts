import { isAiCostLimitReached } from "../entity/aiCostLimit";
import type { OperatorNotice } from "../entity/operatorNotice";
import type { Task } from "../entity/task";
import type { TaskRunnerDependencies } from "./taskRunnerUseCase";

export const AI_COST_LIMIT_NOTICE_KIND = "aiCostLimitReached";
const mailedDependencies = new WeakSet<object>();

async function notifyAiCostLimitReached(
  deps: TaskRunnerDependencies,
): Promise<OperatorNotice> {
  const existing = await deps.repository.findOperatorNotice(
    AI_COST_LIMIT_NOTICE_KIND,
  );
  if (existing) {
    await sendAiCostLimitNoticeMail(deps, existing);
    return existing;
  }
  const notice: OperatorNotice = {
    id: deps.newId(),
    kind: AI_COST_LIMIT_NOTICE_KIND,
    body: `記録した AI 費用の合計が ${deps.aiCostLimitYen} 円の上限に達しました。`,
    createdAt: deps.now().toISOString(),
  };
  await deps.repository.insertOperatorNotice(notice);
  await sendAiCostLimitNoticeMail(deps, notice);
  return notice;
}

async function sendAiCostLimitNoticeMail(
  deps: TaskRunnerDependencies,
  notice: OperatorNotice,
): Promise<void> {
  if (!deps.operatorEmail) return;
  if (mailedDependencies.has(deps)) return;
  const claimed = await deps.repository.claimOperatorNoticeMail(
    notice.kind,
    deps.now().toISOString(),
  );
  if (!claimed) return;
  try {
    await deps.operatorNoticeMailer.sendOperatorNotice(
      deps.operatorEmail,
      "AI社員の費用上限通知",
      notice.body,
    );
    mailedDependencies.add(deps);
  } catch (error) {
    await deps.repository.releaseOperatorNoticeMail(notice.kind);
    console.error("operator notice mail was not delivered", error);
  }
}

export async function aiCostLimitReachedNow(
  deps: TaskRunnerDependencies,
): Promise<boolean> {
  if (deps.aiCostLimitYen === undefined || deps.aiCostLimitYen === null) {
    return false;
  }
  const reached = isAiCostLimitReached({
    limitYen: deps.aiCostLimitYen,
    recordedCostYen: await deps.repository.sumRecordedAiCostYen(),
  });
  if (reached) await notifyAiCostLimitReached(deps);
  return reached;
}

export async function holdWorkingTaskForAiCostLimit(
  deps: TaskRunnerDependencies,
  input: { tenantId: string; employeeId: string },
): Promise<void> {
  const task = await deps.repository.findWorkingTask(
    input.tenantId,
    input.employeeId,
  );
  if (!task) return;
  const held: Task = { ...task, costLimitHeld: true };
  await deps.repository.saveTask(held);
}
