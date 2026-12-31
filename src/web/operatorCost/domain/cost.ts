import type { OperatorCostReport } from "../../../domain/entity/operatorCostReport";

export type {
  OperatorEmployeeCost,
  OperatorTenantCost,
} from "../../../domain/entity/operatorCostReport";

export type OperatorCostView = OperatorCostReport & {
  tenantCapAvailable: boolean;
};

export function yenText(yen: number): string {
  return `${yen.toLocaleString("ja-JP")}円`;
}

export function ratioText(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
