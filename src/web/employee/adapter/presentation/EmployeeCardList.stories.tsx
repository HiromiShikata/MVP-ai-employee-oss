import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeCardList } from "./EmployeeCardList";
import { storyOverview } from "./storyEmployees";

const meta = {
  title: "EmployeeCardList",
  component: EmployeeCardList,
} satisfies Meta<typeof EmployeeCardList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { overview: storyOverview, canRequest: true, canHire: true },
};
export const Empty: Story = {
  args: {
    overview: { items: [], timeline: [] },
    canRequest: true,
    canHire: true,
  },
};
