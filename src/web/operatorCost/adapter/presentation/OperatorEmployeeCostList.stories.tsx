import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorEmployeeCostList } from "./OperatorEmployeeCostList";
import { storyCostReport } from "./storyCost";

const meta = {
  title: "OperatorEmployeeCostList",
  component: OperatorEmployeeCostList,
} satisfies Meta<typeof OperatorEmployeeCostList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    employees: storyCostReport.employees,
    pending: false,
    onSalaryUpdate: () => {},
    onAiModelUpdate: () => {},
  },
};
