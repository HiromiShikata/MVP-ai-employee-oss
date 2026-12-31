export type OccupationEmployeeCost = {
  monthlyPayYen: number;
  bonusYen: number;
  socialInsuranceYen: number;
  welfareYen: number;
  seatAndToolsYen: number;
  recruitingYen: number;
  monthlyWorkHours: number;
};

export type OccupationTaskType = {
  id: string;
  name: string;
  checks: string[];
};

export type Occupation = {
  id: string;
  name: string;
  monthlySalaryYen: number;
  employeeCost: OccupationEmployeeCost | null;
  taskTypes: OccupationTaskType[];
};

export function occupationEmployeeCostTotalYen(
  cost: OccupationEmployeeCost,
): number {
  return (
    cost.monthlyPayYen +
    cost.bonusYen +
    cost.socialInsuranceYen +
    cost.welfareYen +
    cost.seatAndToolsYen +
    cost.recruitingYen
  );
}
