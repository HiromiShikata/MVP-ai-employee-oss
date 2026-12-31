import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeInstructionForm } from "./EmployeeInstructionForm";
import { storyInstruction } from "./storyEmployees";

const meta = {
  title: "EmployeeInstructionForm",
  component: EmployeeInstructionForm,
} satisfies Meta<typeof EmployeeInstructionForm>;
export default meta;
type Story = StoryObj<typeof meta>;

const args = {
  view: storyInstruction,
  figure: "engineer" as const,
  pending: false,
  onSave: () => {},
  onPhotoSelect: () => {},
};

export const Default: Story = { args };
export const PastVersion: Story = {
  args: { ...args, initialShownVersion: 1 },
};
