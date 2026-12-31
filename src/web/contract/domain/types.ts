export type EmployeeContractView = {
  contractId: string;
  employeeId: string;
  employeeName: string;
  occupationName: string;
  monthlySalaryYen: number;
  startedAt: string;
  endedAt: string | null;
  state: "active" | "ending" | "retrievable" | "expired";
  retrievableUntil: string | null;
  invoices: { month: string; amountYen: number; status: "unpaid" | "paid" }[];
};
