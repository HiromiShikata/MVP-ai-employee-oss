import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { secondaryButtonClassName } from "../../../shared/adapter/presentation/controlClassNames";
import type { TenantSummary } from "../../../shared/domain/types";

export function TenantList({
  tenants,
  onStatusChange,
  benefitControlOf,
}: {
  tenants: TenantSummary[];
  onStatusChange: (tenant: TenantSummary) => void;
  benefitControlOf: (tenant: TenantSummary) => ReactNode;
}) {
  return (
    <Card>
      <ul className="divide-y divide-border">
        {tenants.map((tenant) => (
          <li
            key={tenant.id}
            className="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <span className="min-w-0">
              <span className="block font-medium">{tenant.name}</span>
              <span className="block text-sm text-muted-foreground">
                ユーザー {tenant.userCount} 名 ・ 作成{" "}
                {new Date(tenant.createdAt).toLocaleDateString("ja-JP")}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <Badge>{tenant.status === "active" ? "利用中" : "停止"}</Badge>
              <Button
                variant="outline"
                className={secondaryButtonClassName}
                onClick={() => onStatusChange(tenant)}
              >
                {tenant.status === "active" ? "停止する" : "再開する"}
              </Button>
            </span>
            {benefitControlOf(tenant)}
          </li>
        ))}
      </ul>
    </Card>
  );
}
