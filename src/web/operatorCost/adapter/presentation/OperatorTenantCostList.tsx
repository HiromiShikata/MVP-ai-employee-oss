import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type OperatorTenantCost, yenText } from "../../domain/cost";

export function OperatorTenantCostList({
  tenants,
}: {
  tenants: OperatorTenantCost[];
}) {
  return (
    <Card>
      <ul className="divide-y divide-border">
        {tenants.map((tenant) => (
          <li
            key={tenant.tenantId}
            className="flex flex-wrap items-center justify-between gap-3 p-4 break-words"
          >
            <div className="min-w-0">
              <p className="font-bold">{tenant.tenantName}</p>
              <p>利用額 {yenText(tenant.costYen)}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">上限</span>
              <Input
                aria-label={`${tenant.tenantName}の上限（円）`}
                value={
                  tenant.monthlyCapYen === null
                    ? "—"
                    : yenText(tenant.monthlyCapYen)
                }
                disabled
                readOnly
                className="h-11 w-36"
              />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
