import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeSummary } from "./EmployeeSummary";

const meta = {
  title: "EmployeeSummary",
  component: EmployeeSummary,
} satisfies Meta<typeof EmployeeSummary>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { employeeName: "AI社員 1", organizationName: "開発部" },
};
