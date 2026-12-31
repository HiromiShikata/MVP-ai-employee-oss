import type { Meta, StoryObj } from "@storybook/react-vite";

import type { EmployeeContractView } from "../../domain/types";
import { EmployeeContractList } from "./EmployeeContractList";

const contract: EmployeeContractView = {
  contractId: "contract-1",
  employeeId: "employee-1",
  employeeName: "オープン系エンジニア 1",
  occupationName: "オープン系エンジニア",
  monthlySalaryYen: 120000,
  startedAt: "2026-12-01T00:00:00.000Z",
  endedAt: null,
  state: "active",
  retrievableUntil: null,
  invoices: [{ month: "2026-12", amountYen: 120000, status: "unpaid" }],
};

const meta = {
  title: "EmployeeContractList",
  component: EmployeeContractList,
} satisfies Meta<typeof EmployeeContractList>;
export default meta;
type Story = StoryObj<typeof meta>;

const args = {
  contracts: [contract],
  monthEnd: "2026-12-31T15:00:00.000Z",
  pending: false,
  canRetrieve: true,
  onEnd: () => {},
};

export const Default: Story = { args };
export const Confirming: Story = {
  args: { ...args, initialConfirmingId: "contract-1" },
};
export const Ending: Story = {
  args: {
    ...args,
    contracts: [
      {
        ...contract,
        state: "ending",
        endedAt: "2026-12-31T15:00:00.000Z",
        retrievableUntil: "2027-01-30T15:00:00.000Z",
      },
    ],
  },
};
