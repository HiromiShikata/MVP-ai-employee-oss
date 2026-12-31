export type EmployeeContractInvoiceStatus = "unpaid" | "paid";

export type EmployeeContractInvoice = {
  id: string;
  tenantId: string;
  employeeId: string;
  month: string;
  amountYen: number;
  status: EmployeeContractInvoiceStatus;
  issuedAt: string;
};
