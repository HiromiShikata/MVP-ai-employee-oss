import type { OperatorNotice } from "../entity/operatorNotice";
import {
  BENEFIT_SERVER_COST_YEN_PER_MONTH,
  benefitChargedFeeYen,
  benefitDeficitTotalYen,
  shouldNotifyBenefitDeficit,
} from "../entity/tenantAiBudget";
import type { TaskRunnerDependencies } from "./taskRunnerUseCase";

export const BENEFIT_DEFICIT_NOTICE_KIND = "benefitDeficitReached";

export async function benefitDeficitTotalFind(
  deps: TaskRunnerDependencies,
): Promise<number> {
  const tenants = await deps.repository.listBenefitTenantCosts(deps.now());
  return benefitDeficitTotalYen(
    tenants.map((tenant) => ({
      aiCostYen: tenant.costYen,
      serverCostYen: tenant.elapsedMonths * BENEFIT_SERVER_COST_YEN_PER_MONTH,
      chargedFeeYen: Array.from({ length: tenant.elapsedMonths }, (_, index) =>
        benefitChargedFeeYen({
          monthlySalaryYen: tenant.monthlySalaryYen,
          monthIndex: index + 1,
        }),
      ).reduce((total, fee) => total + fee, 0),
    })),
  );
}

export async function raiseBenefitDeficitNoticeIfReached(
  deps: TaskRunnerDependencies,
  input: { tenantId: string },
): Promise<OperatorNotice | null> {
  const budget = await deps.repository.findTenantBudget(input.tenantId);
  if (budget?.benefitProgram !== "venueHalfMonthly") {
    return null;
  }
  const existing = await deps.repository.findOperatorNotice(
    BENEFIT_DEFICIT_NOTICE_KIND,
  );
  if (existing) {
    if (deps.operatorEmail) {
      const claimed = await deps.repository.claimOperatorNoticeMail(
        existing.kind,
        deps.now().toISOString(),
      );
      if (claimed) {
        try {
          await deps.operatorNoticeMailer.sendOperatorNotice(
            deps.operatorEmail,
            "AI社員の特典赤字通知",
            existing.body,
          );
        } catch (error) {
          await deps.repository.releaseOperatorNoticeMail(existing.kind);
          console.error("operator notice mail was not delivered", error);
        }
      }
    }
    return existing;
  }
  const deficit = await benefitDeficitTotalFind(deps);
  if (!shouldNotifyBenefitDeficit(deficit)) {
    return null;
  }
  const notice: OperatorNotice = {
    id: deps.newId(),
    kind: BENEFIT_DEFICIT_NOTICE_KIND,
    body: `特典の会社の赤字の合計が ${deficit} 円になりました。180 万円を超える前に、運営者の承認が要ります`,
    createdAt: deps.now().toISOString(),
  };
  await deps.repository.insertOperatorNotice(notice);
  if (deps.operatorEmail) {
    const claimed = await deps.repository.claimOperatorNoticeMail(
      notice.kind,
      deps.now().toISOString(),
    );
    if (claimed) {
      try {
        await deps.operatorNoticeMailer.sendOperatorNotice(
          deps.operatorEmail,
          "AI社員の特典赤字通知",
          notice.body,
        );
      } catch (error) {
        await deps.repository.releaseOperatorNoticeMail(notice.kind);
        console.error("operator notice mail was not delivered", error);
      }
    }
  }
  return notice;
}
