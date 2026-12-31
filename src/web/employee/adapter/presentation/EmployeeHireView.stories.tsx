import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeHireView } from "./EmployeeHireView";
import { storyOffers } from "./storyEmployees";

const meta = {
  title: "EmployeeHireView",
  component: EmployeeHireView,
} satisfies Meta<typeof EmployeeHireView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { offers: storyOffers, pending: false, onHire: () => {} },
};
export const Selected: Story = {
  args: {
    offers: storyOffers,
    pending: false,
    onHire: () => {},
    initialOccupationId: "engineer",
  },
};
