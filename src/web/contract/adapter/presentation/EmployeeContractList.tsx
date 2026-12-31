import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { AppLink } from "../../../shared/adapter/presentation/AppLink";
import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";
import type { EmployeeContractView } from "../../domain/types";

const lastDayBefore = (instant: string) =>
  new Date(Date.parse(instant) - 1).toLocaleDateString("ja-JP");

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;

const monthLabel = (month: string) => {
  const [year, number] = month.split("-");
  return `${year}年${Number(number)}月`;
};

function contractStatus(contract: EmployeeContractView) {
  switch (contract.state) {
    case "active":
      return {
        label: "契約中",
        className: "bg-state-success-tint text-state-success",
      };
    case "ending":
      return {
        label: `${lastDayBefore(contract.endedAt ?? "")}で終了`,
        className: "bg-state-caution-tint text-state-caution",
      };
    default:
      return { label: "終了", className: "bg-background text-secondary" };
  }
}

function EmployeeContractItem({
  contract,
  monthEnd,
  pending,
  onEnd,
  initialConfirming,
  canRetrieve,
}: {
  contract: EmployeeContractView;
  monthEnd: string;
  pending: boolean;
  onEnd: (contractId: string) => void;
  initialConfirming: boolean;
  canRetrieve: boolean;
}) {
  const [confirming, setConfirming] = useState(initialConfirming);
  const status = contractStatus(contract);
  return (
    <li className="grid gap-3 rounded-lg border border-border bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">
            {contract.state === "expired" ? (
              contract.employeeName
            ) : (
              <AppLink
                href={`/employees/${contract.employeeId}`}
                className="flex min-h-11 items-center"
              >
                {contract.employeeName}
              </AppLink>
            )}
          </h2>
          <p className="text-sm text-secondary">{contract.occupationName}</p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-sm font-bold",
            status.className,
          )}
        >
          {status.label}
        </span>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <div>
          <dt className="text-sm text-secondary">月給</dt>
          <dd className="font-bold">{yen(contract.monthlySalaryYen)}</dd>
        </div>
        <div>
          <dt className="text-sm text-secondary">始めた日</dt>
          <dd className="font-bold">
            {new Date(contract.startedAt).toLocaleDateString("ja-JP")}
          </dd>
        </div>
        {contract.endedAt && contract.retrievableUntil ? (
          <div>
            <dt className="text-sm text-secondary">仕事と成果の取り出し期限</dt>
            <dd className="font-bold">
              {lastDayBefore(contract.retrievableUntil)}
            </dd>
          </div>
        ) : null}
      </dl>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-secondary">
            <th className="py-2 font-medium">請求の月</th>
            <th className="py-2 text-right font-medium">金額</th>
            <th className="py-2 text-right font-medium">支払い</th>
          </tr>
        </thead>
        <tbody>
          {contract.invoices.map((invoice) => (
            <tr key={invoice.month} className="border-b border-border">
              <td className="py-2">{monthLabel(invoice.month)}</td>
              <td className="py-2 text-right">{yen(invoice.amountYen)}</td>
              <td
                className={cn(
                  "py-2 text-right font-bold",
                  invoice.status === "paid"
                    ? "text-state-success"
                    : "text-state-caution",
                )}
              >
                {invoice.status === "paid" ? "支払い済み" : "未払い"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {canRetrieve &&
      (contract.state === "ending" || contract.state === "retrievable") ? (
        <Button asChild variant="outline" className="h-11 justify-self-end">
          <a href={`/api/employees/${contract.employeeId}/work`} download>
            仕事と成果を取り出す
          </a>
        </Button>
      ) : null}
      {contract.state !== "active" ? null : confirming ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="mr-auto font-bold">{lastDayBefore(monthEnd)}で終了</p>
          <Button
            variant="outline"
            className="h-11"
            onClick={() => setConfirming(false)}
          >
            戻る
          </Button>
          <Button
            className="h-11 bg-state-warning font-bold hover:bg-state-warning/90"
            disabled={pending}
            onClick={() => onEnd(contract.contractId)}
          >
            やめる
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          className="h-11 justify-self-end"
          onClick={() => setConfirming(true)}
        >
          やめる
        </Button>
      )}
    </li>
  );
}

export function EmployeeContractList({
  contracts,
  monthEnd,
  pending,
  failure,
  onEnd,
  initialConfirmingId = null,
  canRetrieve,
}: {
  contracts: EmployeeContractView[];
  monthEnd: string;
  pending: boolean;
  failure?: FormFailure | null;
  onEnd: (contractId: string) => void;
  initialConfirmingId?: string | null;
  canRetrieve: boolean;
}) {
  const monthlyTotal = contracts
    .filter((contract) => contract.state === "active")
    .reduce((sum, contract) => sum + contract.monthlySalaryYen, 0);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold md:text-[28px]">契約と請求</h1>
        <p>
          契約中の月給の合計 <b>{yen(monthlyTotal)}</b>
        </p>
      </div>
      <FormStatus failure={failure} />
      {contracts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-secondary">
          契約はありません
        </p>
      ) : (
        <ul className="grid gap-4">
          {contracts.map((contract) => (
            <EmployeeContractItem
              key={contract.contractId}
              contract={contract}
              monthEnd={monthEnd}
              pending={pending}
              onEnd={onEnd}
              initialConfirming={initialConfirmingId === contract.contractId}
              canRetrieve={canRetrieve}
            />
          ))}
        </ul>
      )}
    </>
  );
}
