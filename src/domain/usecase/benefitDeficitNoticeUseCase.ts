import type { OperatorNotice } from "../entity/operatorNotice";
import {
  BENEFIT_SERVER_COST_YEN_PER_MONTH,
  benefitBilledFeeYen,
  benefitDeficitTotalYen,
  benefitTermOf,
  shouldNotifyBenefitDeficit,
} from "../entity/tenantAiBudget";
import type { TaskRunnerBenefitTenantCost } from "./adapter-interface/repository/taskRunnerRepository";
import type { TaskRunnerDependencies } from "./taskRunnerUseCase";

export const BENEFIT_DEFICIT_NOTICE_KIND = "benefitDeficitReached";

export function benefitTenantBilledFeeYen(
  tenant: TaskRunnerBenefitTenantCost,
  now: Date,
): number {
  return benefitBilledFeeYen({
    contracts: tenant.contracts,
    invoices: tenant.invoices,
    now,
    period: { startMonth: tenant.startMonth, endMonth: tenant.endMonth },
    benefit: benefitTermOf(tenant, tenant.contracts),
  });
}

export function benefitDeficitTotalOfTenants(
  tenants: readonly TaskRunnerBenefitTenantCost[],
  now: Date,
): number {
  return benefitDeficitTotalYen(
    tenants.map((tenant) => ({
      aiCostYen: tenant.costYen,
      serverCostYen: tenant.elapsedMonths * BENEFIT_SERVER_COST_YEN_PER_MONTH,
      chargedFeeYen: benefitTenantBilledFeeYen(tenant, now),
    })),
  );
}

export async function benefitDeficitTotalFind(
  deps: TaskRunnerDependencies,
): Promise<number> {
  const now = deps.now();
  const tenants = await deps.repository.listBenefitTenantCosts(now);
  return benefitDeficitTotalOfTenants(tenants, now);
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
