import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorOccupationForm } from "./OperatorOccupationForm";
import { storyOccupations } from "./storyOccupation";

const meta = {
  title: "OperatorOccupationForm",
  component: OperatorOccupationForm,
} satisfies Meta<typeof OperatorOccupationForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    occupation: storyOccupations[0] ?? null,
    pending: false,
    onSubmit: () => {},
  },
};
