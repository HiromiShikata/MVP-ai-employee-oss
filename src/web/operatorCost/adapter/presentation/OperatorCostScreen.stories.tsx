import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorCostScreen } from "./OperatorCostScreen";
import { storyCostReport } from "./storyCost";

const meta = {
  title: "Operator Cost",
  component: OperatorCostScreen,
  decorators: [
    (Story) => (
      <div className="grid min-w-0 content-start gap-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OperatorCostScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    report: storyCostReport,
    error: null,
    pending: false,
    failure: null,
    onSalaryUpdate: () => {},
    onAiModelUpdate: () => {},
  },
};
