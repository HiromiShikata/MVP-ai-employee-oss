import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorTenantCostList } from "./OperatorTenantCostList";
import { storyCostReport } from "./storyCost";

const meta = {
  title: "OperatorTenantCostList",
  component: OperatorTenantCostList,
} satisfies Meta<typeof OperatorTenantCostList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    tenants: storyCostReport.tenants,
  },
};
