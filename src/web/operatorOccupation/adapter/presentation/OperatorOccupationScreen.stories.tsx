import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorOccupationScreen } from "./OperatorOccupationScreen";
import { storyOccupations } from "./storyOccupation";

const meta = {
  title: "Operator Occupation",
  component: OperatorOccupationScreen,
  decorators: [
    (Story) => (
      <div className="grid min-w-0 content-start gap-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OperatorOccupationScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    occupations: storyOccupations,
    error: null,
    pending: false,
    failure: null,
    onOccupationCreate: () => {},
    onOccupationUpdate: () => {},
    onTaskTypeCreate: () => {},
    onTaskTypeUpdate: () => {},
  },
};
