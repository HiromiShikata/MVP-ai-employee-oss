import type { Meta, StoryObj } from "@storybook/react-vite";

import { TenantBenefitControl } from "./TenantBenefitControl";

const meta = {
  title: "TenantBenefitControl",
  component: TenantBenefitControl,
} satisfies Meta<typeof TenantBenefitControl>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithBenefit: Story = {
  args: {
    tenantName: "星川工房株式会社",
    startMonth: "2026-12",
    onStartMonthChange: () => {},
    employees: [{ id: "employee-1", name: "オープン系エンジニア 1" }],
    employeeId: "employee-1",
    onEmployeeIdChange: () => {},
    onApply: () => {},
    appliedStartMonth: "2026-12",
    appliedEndMonth: "2027-02",
  },
};

export const ChooseEmployee: Story = {
  args: {
    tenantName: "星川工房株式会社",
    startMonth: "2027-01",
    onStartMonthChange: () => {},
    employees: [
      { id: "employee-1", name: "オープン系エンジニア 1" },
      { id: "employee-2", name: "カスタマーサポート 1" },
    ],
    employeeId: "employee-2",
    onEmployeeIdChange: () => {},
    onApply: () => {},
  },
};

export const NoEmployeeYet: Story = {
  args: {
    tenantName: "星川工房株式会社",
    startMonth: "2027-01",
    onStartMonthChange: () => {},
    employees: [],
    employeeId: "",
    onEmployeeIdChange: () => {},
    onApply: () => {},
  },
};
