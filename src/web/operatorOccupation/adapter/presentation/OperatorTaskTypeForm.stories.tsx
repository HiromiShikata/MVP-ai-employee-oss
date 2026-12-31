import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorTaskTypeForm } from "./OperatorTaskTypeForm";
import { storyOccupations } from "./storyOccupation";

const meta = {
  title: "OperatorTaskTypeForm",
  component: OperatorTaskTypeForm,
} satisfies Meta<typeof OperatorTaskTypeForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    taskType: storyOccupations[0]?.taskTypes[0] ?? null,
    pending: false,
    onSubmit: () => {},
  },
};
