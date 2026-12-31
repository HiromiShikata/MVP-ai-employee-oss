import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

import { FormStatus } from "../../../shared/adapter/presentation/FormStatus";
import type { FormFailure } from "../../../shared/domain/types";
import { formatManYen, formatYen } from "../../domain/format";
import { occupationFigureOf } from "../../domain/occupationFigure";
import type {
  EmployeeHireInput,
  EmployeeHireOffers,
  OccupationOffer,
} from "../../domain/types";
import { EmployeePortrait } from "./EmployeeFigure";

const AI_MONTHLY_HOURS = 720;
const CHART_HEIGHT = 340;

function costItems(cost: NonNullable<OccupationOffer["employeeCost"]>) {
  return [
    {
      label: "採用費",
      yen: cost.recruitingYen,
      color: "var(--cost-recruiting)",
    },
    { label: "席と道具", yen: cost.seatAndToolsYen, color: "var(--cost-seat)" },
    {
      label: "福利厚生など",
      yen: cost.welfareYen,
      color: "var(--cost-welfare)",
    },
    {
      label: "社会保険料",
      yen: cost.socialInsuranceYen,
      color: "var(--cost-insurance)",
    },
    { label: "賞与", yen: cost.bonusYen, color: "var(--cost-bonus)" },
    { label: "月給", yen: cost.monthlyPayYen, color: "var(--design-primary)" },
  ];
}

function CostComparison({ offer }: { offer: OccupationOffer }) {
  const cost = offer.employeeCost;
  if (!cost) return null;
  const items = costItems(cost);
  const total = items.reduce((sum, item) => sum + item.yen, 0);
  const heightOf = (yen: number) => (yen / total) * CHART_HEIGHT;
  return (
    <>
      <div className="grid gap-2 border-t border-border pt-4">
        <div className="grid grid-cols-2 gap-3">
          <p className="text-sm font-bold">社員 月{formatManYen(total)}</p>
        </div>
        <div className="flex items-end justify-between gap-3">
          <ul className="grid flex-1 gap-px">
            {items.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-2 text-xs"
                style={{ minHeight: Math.max(20, heightOf(item.yen)) }}
              >
                <span
                  className="w-16 shrink-0 self-stretch sm:w-24"
                  style={{ background: item.color }}
                />
                <span>
                  {item.label} {formatYen(item.yen)}
                </span>
              </li>
            ))}
          </ul>
          <div className="grid w-20 shrink-0 gap-1 text-center sm:w-32">
            <p className="text-sm font-bold">
              <span className="block">AI社員</span>
              <span className="block whitespace-nowrap">
                月{formatManYen(offer.monthlySalaryYen)}
              </span>
            </p>
            <span
              className="block bg-state-success"
              style={{ height: heightOf(offer.monthlySalaryYen) }}
            />
          </div>
        </div>
      </div>
      <div className="grid gap-2 border-t border-border pt-4">
        <h3 className="font-bold">月の働く時間</h3>
        {[
          {
            label: "社員",
            hours: cost.monthlyWorkHours,
            bar: "bg-primary/65",
          },
          { label: "AI社員", hours: AI_MONTHLY_HOURS, bar: "bg-state-success" },
        ].map((row) => (
          <div key={row.label} className="flex items-center gap-2 text-sm">
            <span className="w-16 shrink-0 font-bold">{row.label}</span>
            <span className="h-3 flex-1 bg-background">
              <span
                className={`block h-full ${row.bar}`}
                style={{ width: `${(row.hours / AI_MONTHLY_HOURS) * 100}%` }}
              />
            </span>
            <span className="w-16 shrink-0 text-right">{row.hours}時間</span>
          </div>
        ))}
      </div>
    </>
  );
}

export function EmployeeHireView({
  offers,
  pending,
  failure,
  onHire,
  initialOccupationId = null,
}: {
  offers: EmployeeHireOffers;
  pending: boolean;
  failure?: FormFailure | null;
  onHire: (input: EmployeeHireInput) => void;
  initialOccupationId?: string | null;
}) {
  const [selected, setSelected] = useState(initialOccupationId);
  const [count, setCount] = useState("1");
  const countId = useId();
  const departmentId = useId();
  const [organizationId, setOrganizationId] = useState("");
  const department = organizationId || (offers.organizations[0]?.id ?? "");
  return (
    <>
      <h1 className="text-2xl font-bold md:text-[28px]">
        24時間働くAI社員を、月給で採用
      </h1>
      <FormStatus failure={failure} />
      <ul className="grid items-start gap-4 lg:grid-cols-2">
        {offers.occupations.map((offer) => (
          <li
            key={offer.id}
            className="grid gap-4 rounded-lg border border-border bg-surface p-4 md:p-5"
          >
            <div className="flex gap-4">
              <EmployeePortrait
                name={offer.name}
                figure={occupationFigureOf(offer.name)}
                photoUrl={null}
                className="h-36 w-24 sm:w-28"
              />
              <div className="grid min-w-0 flex-1 content-center gap-2">
                <h2 className="text-xl font-bold">{offer.name}</h2>
                <p>
                  <span className="text-sm font-bold">月給</span>{" "}
                  <span className="text-[28px] font-bold">
                    {formatManYen(offer.monthlySalaryYen)}
                  </span>
                </p>
                {selected === offer.id ? null : (
                  <Button
                    className="h-11 justify-self-start font-bold"
                    onClick={() => setSelected(offer.id)}
                  >
                    採用する
                  </Button>
                )}
              </div>
            </div>
            {offer.taskTypes.length > 0 ? (
              <div className="grid gap-2 border-t border-border pt-4">
                <h3 className="font-bold">仕事の種類</h3>
                <ul className="grid gap-2 text-sm">
                  {offer.taskTypes.map((taskType) => (
                    <li key={taskType.id} className="grid gap-1">
                      <span className="font-bold">{taskType.name}</span>
                      {taskType.checks.length > 0 ? (
                        <ul className="grid gap-1 pl-4 text-secondary">
                          {taskType.checks.map((check) => (
                            <li key={check}>{check}</li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {selected === offer.id ? (
              <form
                className="grid gap-3 sm:grid-cols-[6rem_1fr_auto] sm:items-end"
                onSubmit={(event) => {
                  event.preventDefault();
                  onHire({
                    occupationId: offer.id,
                    count: Number(count),
                    organizationId: department,
                  });
                }}
              >
                <div className="grid gap-1">
                  <Label htmlFor={countId}>人数</Label>
                  <Input
                    id={countId}
                    type="number"
                    min={1}
                    max={20}
                    required
                    className="h-11"
                    value={count}
                    onChange={(event) => setCount(event.target.value)}
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor={departmentId}>受ける部署</Label>
                  <Select
                    id={departmentId}
                    className="h-11"
                    required
                    value={department}
                    onChange={(event) => setOrganizationId(event.target.value)}
                  >
                    {offers.organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  type="submit"
                  className="h-11 font-bold"
                  disabled={pending || department === ""}
                >
                  月{formatManYen(offer.monthlySalaryYen * Number(count))}
                  で決定
                </Button>
              </form>
            ) : null}
            <CostComparison offer={offer} />
          </li>
        ))}
      </ul>
      <p className="text-sm text-secondary">
        社員は27歳・業界経験5年・架空都市の転職者の当社計算。税抜
      </p>
    </>
  );
}
